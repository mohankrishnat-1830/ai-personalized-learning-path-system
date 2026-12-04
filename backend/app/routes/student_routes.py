from datetime import timedelta
import os
from uuid import uuid4
from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import ASCENDING, DESCENDING
from werkzeug.utils import secure_filename
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.user_model import (
    ensure_user_referral_code,
    find_user_by_id,
    mask_email,
    record_audit_log,
    serialize_doc,
    serialize_user,
    utc_now,
)
from app.utils.response import error_response, success_response
from app.utils.validators import ALLOWED_THEMES, is_valid_hex_color, validate_full_name

student_bp = Blueprint("students", __name__, url_prefix="/students")


def _detect_image_extension(header: bytes) -> str | None:
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if header.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if header.startswith(b"RIFF") and len(header) >= 12 and header[8:12] == b"WEBP":
        return ".webp"
    return None


@student_bp.get("/dashboard")
@jwt_required
@roles_required("student")
def get_dashboard():
    db = get_db()
    user = g.current_user
    user_oid = ObjectId(user["id"])

    enrolled_count = db.enrollments.count_documents({"user_id": user_oid})
    completed_count = db.enrollments.count_documents({"user_id": user_oid, "status": "completed"})

    progress_docs = list(db.progress.find({"user_id": user_oid}).sort("updated_at", DESCENDING).limit(20))
    overall_progress = 0
    if progress_docs:
        overall_progress = round(
            sum(float(doc.get("completion_percentage", 0)) for doc in progress_docs) / len(progress_docs),
            1,
        )

    quiz_results = list(
        db.quiz_results.find({"user_id": user_oid, "invalidated": {"$ne": True}})
        .sort("created_at", DESCENDING)
        .limit(30)
    )
    avg_quiz_accuracy = None
    if quiz_results:
        avg_quiz_accuracy = round(
            sum(float(q.get("accuracy", 0)) for q in quiz_results) / len(quiz_results),
            1,
        )

    coding_subs = list(
        db.coding_submissions.find({"user_id": user_oid, "invalidated": {"$ne": True}})
        .sort("created_at", DESCENDING)
        .limit(30)
    )
    coding_count = db.coding_submissions.count_documents({"user_id": user_oid, "invalidated": {"$ne": True}})
    coding_passed = db.coding_submissions.count_documents(
        {"user_id": user_oid, "passed_all": True, "invalidated": {"$ne": True}}
    )
    coding_pass_rate = round((coding_passed / coding_count) * 100, 1) if coding_count else 0.0

    mock_attempts = list(
        db.mock_test_attempts.find({"user_id": user_oid, "invalidated": {"$ne": True}})
        .sort("created_at", DESCENDING)
        .limit(20)
    )
    mock_test_count = db.mock_test_attempts.count_documents({"user_id": user_oid, "invalidated": {"$ne": True}})
    interview_count = db.interview_sessions.count_documents({"user_id": user_oid})

    weak_topics = [serialize_doc(doc) for doc in db.weak_topics.find({"user_id": user_oid}).limit(5)]
    recommendations = [
        serialize_doc(doc)
        for doc in db.revision_recommendations.find({"user_id": user_oid}).sort("priority_score", DESCENDING).limit(5)
    ]
    notifications = [
        serialize_doc(doc)
        for doc in db.notifications.find({"user_id": user_oid}).sort("created_at", DESCENDING).limit(8)
    ]
    upcoming_events = [serialize_doc(doc) for doc in db.events.find({}).sort("start_date", 1).limit(4)]

    # Recent enrollments joined with course details + split ongoing/completed
    all_enrollments = list(db.enrollments.find({"user_id": user_oid}).sort("updated_at", DESCENDING).limit(20))
    enrolled_courses = []
    ongoing_courses = []
    completed_courses = []
    for enr in all_enrollments:
        course = db.courses.find_one({"_id": enr.get("course_id")})
        if course:
            coid = course["_id"]
            banner_ref = course.get("banner_url") or course.get("cover_image_url") or ""
            item = {
                "enrollment_id": str(enr["_id"]),
                "course_id": str(coid),
                "title": course.get("title", "Untitled Course"),
                "category": course.get("category", "General"),
                "difficulty": course.get("difficulty", "Intermediate"),
                "banner_theme": course.get("banner_theme", ""),
                "banner_url": banner_ref,
                "cover_image_url": banner_ref,
                "thumbnail_url": course.get("thumbnail_url") or banner_ref,
                "modules_count": db.modules.count_documents({"course_id": coid}),
                "topics_count": db.topics.count_documents({"course_id": coid}),
                "skills": list(course.get("skills") or []),
                "duration_hours": course.get("duration_hours", 8),
                "progress_percentage": enr.get("progress_percentage", 0),
                "status": enr.get("status", "in_progress"),
                "is_demo": course.get("is_demo", False),
            }
            enrolled_courses.append(item)
            if item["status"] == "completed":
                completed_courses.append(item)
            else:
                ongoing_courses.append(item)

    recent_activities = [
        serialize_doc(doc)
        for doc in db.audit_logs.find({"actor_id": user["id"]}).sort("created_at", DESCENDING).limit(6)
    ]

    # Skill performance across subjects / topics for Recharts bar/radar visualization
    topic_perfs = list(db.topic_performance.find({"user_id": user_oid}).sort("accuracy", ASCENDING))
    skill_analytics = [
        {
            "subject": (tp.get("topic_title") or "Topic")[:24],
            "accuracy": round(float(tp.get("accuracy", 0)), 1),
            "attempts": int(tp.get("attempts", 0)),
        }
        for tp in topic_perfs[:8]
    ]

    # 7-day learning activity timeline (Quiz + Coding + Mock scores & counts)
    now = utc_now()
    activity_timeline = []
    for offset in range(6, -1, -1):
        day_dt = now - timedelta(days=offset)
        day_key = day_dt.strftime("%Y-%m-%d")
        day_quizzes = [q for q in quiz_results if q.get("created_at") and q["created_at"].strftime("%Y-%m-%d") == day_key]
        day_coding = [c for c in coding_subs if c.get("created_at") and c["created_at"].strftime("%Y-%m-%d") == day_key]
        day_mocks = [m for m in mock_attempts if m.get("created_at") and m["created_at"].strftime("%Y-%m-%d") == day_key]
        q_score = round(sum(float(x.get("accuracy", 0)) for x in day_quizzes) / len(day_quizzes), 1) if day_quizzes else None
        c_score = round(sum(float(x.get("pass_percentage", 0)) for x in day_coding) / len(day_coding), 1) if day_coding else None
        activity_timeline.append(
            {
                "date": day_dt.strftime("%b %d"),
                "quizzes": len(day_quizzes),
                "coding": len(day_coding),
                "mocks": len(day_mocks),
                "activities": len(day_quizzes) + len(day_coding) + len(day_mocks),
                "quiz_score": q_score if q_score is not None else (avg_quiz_accuracy or 0),
                "coding_score": c_score if c_score is not None else coding_pass_rate,
            }
        )

    latest_pred = db.ml_predictions.find_one({"user_id": user_oid}, sort=[("created_at", DESCENDING)])
    pending_trigger = db.interview_triggers.find_one({"user_id": user_oid, "status": "pending"}, sort=[("created_at", DESCENDING)])

    return success_response(
        data={
            "profile": user,
            "summary": {
                "overall_progress": overall_progress,
                "enrolled_courses": enrolled_count,
                "ongoing_courses": len(ongoing_courses),
                "completed_courses": completed_count,
                "learning_streak": user.get("learning_streak", 0),
                "quiz_accuracy": avg_quiz_accuracy,
                "coding_submissions": coding_count,
                "coding_pass_rate": coding_pass_rate,
                "mock_tests_taken": mock_test_count,
                "interview_sessions": interview_count,
                "total_study_minutes": sum(int(p.get("time_spent_minutes", 0)) for p in progress_docs),
            },
            "enrolled_courses": enrolled_courses[:6],
            "ongoing_courses": ongoing_courses,
            "completed_courses": completed_courses,
            "skill_analytics": skill_analytics,
            "activity_timeline": activity_timeline,
            "ml_insights": serialize_doc(latest_pred) if latest_pred else None,
            "pending_course_interview": serialize_doc(pending_trigger) if pending_trigger else None,
            "weak_topics": weak_topics,
            "recommendations": recommendations,
            "notifications": notifications,
            "upcoming_events": upcoming_events,
            "recent_activities": recent_activities,
        },
        message="Student dashboard data loaded from MongoDB.",
    )


@student_bp.get("/profile")
@jwt_required
@roles_required("student")
def get_profile():
    return success_response(data={"profile": g.current_user}, message="Student profile loaded.")


@student_bp.put("/profile")
@jwt_required
@roles_required("student")
def update_profile():
    body = request.get_json(silent=True) or {}
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])

    updates: dict = {"updated_at": utc_now()}

    if "full_name" in body:
        valid, err = validate_full_name(body["full_name"])
        if not valid:
            return error_response(err, status=400, code="VALIDATION_ERROR")
        updates["full_name"] = body["full_name"].strip()

    if "phone" in body:
        updates["phone"] = str(body["phone"]).strip()[:24]

    if "qualification" in body:
        updates["qualification"] = str(body["qualification"]).strip()[:80]

    if "college" in body:
        updates["college"] = str(body["college"]).strip()[:140]

    if "academic_year" in body:
        updates["academic_year"] = str(body["academic_year"]).strip()[:40]

    if "department" in body:
        updates["department"] = str(body["department"]).strip()[:80]

    if "semester" in body:
        updates["semester"] = str(body["semester"]).strip()[:40]

    if "headline" in body:
        updates["headline"] = str(body["headline"]).strip()[:120]

    if "bio" in body:
        updates["bio"] = str(body["bio"]).strip()[:500]

    if "skills" in body and isinstance(body["skills"], list):
        updates["skills"] = [str(s).strip()[:40] for s in body["skills"][:20] if str(s).strip()]

    if "career_interests" in body and isinstance(body["career_interests"], list):
        updates["career_interests"] = [str(s).strip()[:50] for s in body["career_interests"][:15] if str(s).strip()]

    if "avatar_url" in body:
        raw_avatar = str(body["avatar_url"] or "").strip()[:300]
        if raw_avatar and not raw_avatar.startswith("/api/v1/uploads/"):
            return error_response("avatar_url must reference a validated platform upload.", status=400, code="VALIDATION_ERROR")
        updates["avatar_url"] = raw_avatar

    if "profile_completed" in body and isinstance(body["profile_completed"], bool):
        updates["profile_completed"] = body["profile_completed"]
    elif "qualification" in updates or "college" in updates or "career_interests" in updates:
        updates["profile_completed"] = True

    if "theme_preference" in body:
        theme = str(body["theme_preference"]).strip().lower()
        if theme not in ALLOWED_THEMES:
            return error_response("Unsupported theme preference.", status=400, code="VALIDATION_ERROR")
        updates["theme_preference"] = theme

    if "custom_accent" in body:
        hex_val = str(body["custom_accent"]).strip()
        if not is_valid_hex_color(hex_val):
            return error_response("custom_accent must be a valid #RRGGBB hex color.", status=400, code="VALIDATION_ERROR")
        updates["custom_accent"] = hex_val

    if "custom_secondary" in body:
        hex_val = str(body["custom_secondary"]).strip()
        if not is_valid_hex_color(hex_val):
            return error_response("custom_secondary must be a valid #RRGGBB hex color.", status=400, code="VALIDATION_ERROR")
        updates["custom_secondary"] = hex_val

    if "account_performance" in body and isinstance(body["account_performance"], dict):
        ap = body["account_performance"]
        try:
            weekly_hours = max(1, min(60, int(ap.get("weekly_study_goal_hours", 10))))
        except (ValueError, TypeError):
            weekly_hours = 10
        try:
            speed = round(max(0.75, min(1.5, float(ap.get("preferred_playback_speed", 1.25)))), 2)
        except (ValueError, TypeError):
            speed = 1.25
        diff = str(ap.get("target_difficulty", "Intermediate")).strip()
        if diff not in ("Beginner", "Intermediate", "Advanced"):
            diff = "Intermediate"
        updates["account_performance"] = {
            "weekly_study_goal_hours": weekly_hours,
            "preferred_playback_speed": speed,
            "target_difficulty": diff,
        }

    if "visibility_settings" in body and isinstance(body["visibility_settings"], dict):
        vs = body["visibility_settings"]
        updates["visibility_settings"] = {
            "public_portfolio": bool(vs.get("public_portfolio", True)),
            "show_in_cohorts": bool(vs.get("show_in_cohorts", True)),
            "show_online_status": bool(vs.get("show_online_status", True)),
            "allow_mentor_discovery": bool(vs.get("allow_mentor_discovery", True)),
        }

    if "data_privacy_settings" in body and isinstance(body["data_privacy_settings"], dict):
        dp = body["data_privacy_settings"]
        updates["data_privacy_settings"] = {
            "personalized_ml_recommendations": bool(dp.get("personalized_ml_recommendations", True)),
            "research_telemetry_opt_in": bool(dp.get("research_telemetry_opt_in", False)),
            "search_history_enabled": bool(dp.get("search_history_enabled", True)),
        }

    if "notification_preferences" in body and isinstance(body["notification_preferences"], dict):
        np = body["notification_preferences"]
        updates["notification_preferences"] = {
            "in_app_alerts": bool(np.get("in_app_alerts", True)),
            "mail_notifications": bool(np.get("mail_notifications", True)),
            "assessment_reminders": bool(np.get("assessment_reminders", True)),
            "cohort_activity": bool(np.get("cohort_activity", True)),
        }

    db.users.update_one({"_id": user_oid}, {"$set": updates})
    updated_doc = find_user_by_id(db, user_oid)

    record_audit_log(
        db,
        action="student.profile_updated",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="user",
        target_id=g.current_user["id"],
        details={"updated_fields": [k for k in updates.keys() if k != "updated_at"]},
        ip_address=request.remote_addr,
    )

    return success_response(
        data={"profile": serialize_user(updated_doc)},
        message="Profile updated in MongoDB.",
    )


@student_bp.get("/export-data")
@jwt_required
@roles_required("student")
def export_my_data():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    user_doc = find_user_by_id(db, user_oid)
    if not user_doc:
        return error_response("Student account not found.", status=404, code="NOT_FOUND")

    enrollments = [serialize_doc(doc) for doc in db.enrollments.find({"user_id": user_oid}).limit(100)]
    quizzes = [serialize_doc(doc) for doc in db.quiz_results.find({"user_id": user_oid}).limit(200)]
    coding = [serialize_doc(doc) for doc in db.coding_submissions.find({"user_id": user_oid}).limit(200)]
    mocks = [serialize_doc(doc) for doc in db.mock_test_attempts.find({"user_id": user_oid}).limit(100)]
    interviews = [serialize_doc(doc) for doc in db.interview_sessions.find({"user_id": user_oid}).limit(100)]
    notes = [serialize_doc(doc) for doc in db.study_notes.find({"user_id": user_oid}).limit(200)]

    export_payload = {
        "exported_at": utc_now().isoformat(),
        "software_version": "4.2.0",
        "compliance_standard": "DPDP / GDPR / FERPA Personal Data Portability Export",
        "profile": serialize_user(user_doc),
        "enrollments": enrollments,
        "quiz_results": quizzes,
        "coding_submissions": coding,
        "mock_test_attempts": mocks,
        "interview_sessions": interviews,
        "study_notes": notes,
    }
    record_audit_log(
        db,
        action="student.data_exported",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="user",
        target_id=g.current_user["id"],
        ip_address=request.remote_addr,
    )
    return success_response(data={"export": export_payload}, message="Personal academic archive prepared.")


@student_bp.post("/avatar")
@jwt_required
@roles_required("student")
def upload_student_avatar():
    file_obj = request.files.get("file") or request.files.get("avatar")
    if not file_obj or not file_obj.filename:
        return error_response("Please select an image file to upload.", status=400, code="VALIDATION_ERROR")

    raw_bytes = file_obj.read(2 * 1024 * 1024 + 1)
    if len(raw_bytes) > 2 * 1024 * 1024:
        return error_response("Profile image must not exceed 2 MB.", status=400, code="FILE_TOO_LARGE")

    ext = _detect_image_extension(raw_bytes[:16])
    if ext is None:
        return error_response("Only PNG, JPEG, or WEBP images are supported.", status=400, code="INVALID_FILE_TYPE")

    safe_stem = secure_filename(os.path.splitext(file_obj.filename)[0])[:32] or "avatar"
    avatars_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "uploads", "avatars"))
    os.makedirs(avatars_dir, exist_ok=True)
    filename = f"{g.current_user['id']}_{uuid4().hex[:10]}_{safe_stem}{ext}"
    with open(os.path.join(avatars_dir, filename), "wb") as fh:
        fh.write(raw_bytes)

    avatar_url = f"/api/v1/uploads/avatars/{filename}"
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    db.users.update_one({"_id": user_oid}, {"$set": {"avatar_url": avatar_url, "updated_at": utc_now()}})
    updated_doc = find_user_by_id(db, user_oid)

    record_audit_log(
        db,
        action="student.avatar_uploaded",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="user",
        target_id=g.current_user["id"],
        ip_address=request.remote_addr,
    )
    return success_response(
        data={"avatar_url": avatar_url, "profile": serialize_user(updated_doc)},
        message="Profile photo updated.",
        status=201,
    )


@student_bp.get("/courses")
@jwt_required
@roles_required("student")
def get_my_courses():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    enrollments = list(db.enrollments.find({"user_id": user_oid}).sort("updated_at", DESCENDING))
    items = []
    for enr in enrollments:
        course = db.courses.find_one({"_id": enr.get("course_id")})
        if course:
            items.append(
                {
                    "enrollment_id": str(enr["_id"]),
                    "course_id": str(course["_id"]),
                    "title": course.get("title"),
                    "category": course.get("category"),
                    "difficulty": course.get("difficulty"),
                    "progress_percentage": enr.get("progress_percentage", 0),
                    "status": enr.get("status", "in_progress"),
                    "enrolled_at": enr.get("created_at").isoformat() if enr.get("created_at") else None,
                }
            )
    return success_response(data={"courses": items}, message="Enrolled courses loaded.")


@student_bp.get("/referrals")
@jwt_required
@roles_required("student")
def get_referrals():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    user_doc = find_user_by_id(db, user_oid)
    if not user_doc:
        return error_response("Student account not found.", status=404, code="NOT_FOUND")

    code = ensure_user_referral_code(db, user_doc)
    cfg = db.system_settings.find_one({"key": "platform_config"}) or {}
    allow_referrals = bool(cfg.get("allow_referral_program", True))
    bonus_credits = max(10, int(cfg.get("referral_bonus_credits", 50) or 50))

    peers_cursor = db.users.find({"referred_by": str(user_oid)}).sort("created_at", DESCENDING).limit(25)
    referred_peers = [
        {
            "id": str(p["_id"]),
            "full_name": p.get("full_name", "Scholar"),
            "masked_email": mask_email(p.get("email")),
            "department": p.get("department", ""),
            "joined_at": p.get("created_at").isoformat() if p.get("created_at") else None,
        }
        for p in peers_cursor
    ]

    return success_response(
        data={
            "referral_code": code,
            "referral_credits": int(user_doc.get("referral_credits", 0) or 0),
            "referral_count": int(user_doc.get("referral_count", len(referred_peers)) or len(referred_peers)),
            "referred_by": user_doc.get("referred_by"),
            "allow_referral_program": allow_referrals,
            "bonus_per_referral": bonus_credits,
            "referred_peers": referred_peers,
        },
        message="Referral telemetry loaded.",
    )


@student_bp.post("/referrals/apply")
@jwt_required
@roles_required("student")
def apply_referral_code():
    body = request.get_json(silent=True) or {}
    code = str(body.get("referral_code", "")).strip().upper()
    if len(code) < 5:
        return error_response("Please enter a valid referral code (e.g. COG-XXXXXX).", status=400, code="VALIDATION_ERROR")

    db = get_db()
    cfg = db.system_settings.find_one({"key": "platform_config"}) or {}
    if not bool(cfg.get("allow_referral_program", True)):
        return error_response("Referral rewards program is currently paused by institution admin.", status=403, code="PROGRAM_DISABLED")

    user_oid = ObjectId(g.current_user["id"])
    user_doc = find_user_by_id(db, user_oid)
    if not user_doc:
        return error_response("Student account not found.", status=404, code="NOT_FOUND")

    own_code = ensure_user_referral_code(db, user_doc)
    if user_doc.get("referred_by"):
        return error_response("A peer referral code has already been redeemed on this account.", status=409, code="ALREADY_REDEEMED")
    if code == own_code:
        return error_response("Self-referral is not allowed.", status=400, code="SELF_REFERRAL_FORBIDDEN")

    referrer = db.users.find_one({"referral_code": code, "is_active": True})
    if not referrer:
        return error_response("Referral code not found or inactive.", status=404, code="NOT_FOUND")

    bonus = max(10, int(cfg.get("referral_bonus_credits", 50) or 50))
    welcome = max(10, bonus // 2)
    now = utc_now()

    db.users.update_one(
        {"_id": user_oid},
        {"$set": {"referred_by": str(referrer["_id"]), "updated_at": now}, "$inc": {"referral_credits": welcome}},
    )
    db.users.update_one(
        {"_id": referrer["_id"]},
        {"$inc": {"referral_credits": bonus, "referral_count": 1}, "$set": {"updated_at": now}},
    )
    db.notifications.insert_one(
        {
            "user_id": referrer["_id"],
            "title": "Peer Referral Bonus Credited",
            "message": f"{user_doc.get('full_name', 'A peer')} redeemed your referral code ({code}). +{bonus} credits added.",
            "category": "referral",
            "is_read": False,
            "is_demo": False,
            "created_at": now,
        }
    )

    record_audit_log(
        db,
        action="student.referral_applied",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="user",
        target_id=str(referrer["_id"]),
        details={"referral_code": code, "welcome_credits": welcome, "referrer_bonus": bonus},
        ip_address=request.remote_addr,
    )

    updated = find_user_by_id(db, user_oid)
    return success_response(
        data={
            "profile": serialize_user(updated),
            "credits_awarded": welcome,
        },
        message=f"Referral code {code} redeemed! +{welcome} learning credits added.",
    )


@student_bp.delete("/account")
@jwt_required
@roles_required("student")
def request_account_erasure():
    """DPDP Act / GDPR Art. 17 Right to Erasure: revoke active sessions and anonymize PII."""
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    now = utc_now()
    anon_email = f"deleted_{g.current_user['id']}@anonymized.local"

    db.user_sessions.update_many(
        {"user_id": user_oid, "revoked": False},
        {"$set": {"revoked": True, "revoked_at": now}},
    )
    db.users.update_one(
        {"_id": user_oid},
        {
            "$set": {
                "full_name": "Deleted Learner",
                "email": anon_email,
                "phone": "",
                "college": "",
                "bio": "",
                "avatar_url": "",
                "is_active": False,
                "erased_at": now,
                "updated_at": now,
            }
        },
    )
    record_audit_log(
        db,
        action="student.gdpr_account_erased",
        actor_id=g.current_user["id"],
        actor_email=anon_email,
        actor_role="student",
        target_type="user",
        target_id=g.current_user["id"],
        ip_address=request.remote_addr,
    )
    return success_response(
        data={"erased": True},
        message="Account deactivated and personal identifiers anonymized per DPDP/GDPR Right to Erasure.",
    )

