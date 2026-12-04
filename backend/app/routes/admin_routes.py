from flask import Blueprint, g, request
from pymongo import DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import any_permission_required, permissions_required, roles_required
from app.models.user_model import find_user_by_id, record_audit_log, serialize_doc, serialize_user, utc_now
from app.services.rbac_service import (
    ADMIN_PORTAL_ROLES,
    ALL_ASSIGNABLE_PERMISSIONS,
    PERMISSION_GROUPS,
    ROLE_LABELS,
    ROLE_PERMISSIONS,
    VALID_ROLES,
)
from app.utils.response import error_response, success_response
from app.utils.validators import parse_object_id, parse_pagination

admin_bp = Blueprint("admin", __name__, url_prefix="/admin")


def _can_manage_entity(doc: dict, user: dict) -> bool:
    if user.get("role") in ("admin", "super_admin"):
        return True
    managed_by = str(doc.get("managed_by") or doc.get("created_by") or "")
    return not managed_by or managed_by == user.get("id")


def _resolve_manager(db, managed_by_id: str | None, fallback_user: dict) -> tuple[str, str, str]:
    if managed_by_id:
        moid = parse_object_id(str(managed_by_id).strip())
        if moid:
            doc = find_user_by_id(db, moid)
            if doc and doc.get("role") != "student":
                return str(doc["_id"]), doc.get("full_name", ""), doc.get("email", "")
    return fallback_user["id"], fallback_user.get("full_name", ""), fallback_user.get("email", "")


@admin_bp.get("/dashboard")
@jwt_required
@roles_required(*ADMIN_PORTAL_ROLES)
def admin_dashboard():
    db = get_db()

    total_students = db.users.count_documents({"role": "student"})
    active_students = db.users.count_documents({"role": "student", "is_active": True})
    total_admins = db.users.count_documents({"role": {"$in": list(ADMIN_PORTAL_ROLES)}})
    total_courses = db.courses.count_documents({})
    total_enrollments = db.enrollments.count_documents({})
    total_quizzes = db.quizzes.count_documents({})
    total_coding_problems = db.coding_problems.count_documents({})
    total_mock_tests = db.mock_tests.count_documents({})
    total_interviews = db.interview_sessions.count_documents({})
    total_events = db.events.count_documents({})

    recent_students = [
        serialize_user(doc)
        for doc in db.users.find({"role": "student"}).sort("created_at", DESCENDING).limit(6)
    ]
    recent_audit_logs = [
        serialize_doc(doc)
        for doc in db.audit_logs.find({}).sort("created_at", DESCENDING).limit(10)
    ]

    return success_response(
        data={
            "admin": g.current_user,
            "metrics": {
                "total_students": total_students,
                "active_students": active_students,
                "inactive_students": max(0, total_students - active_students),
                "total_admins": total_admins,
                "total_courses": total_courses,
                "total_enrollments": total_enrollments,
                "total_quizzes": total_quizzes,
                "total_coding_problems": total_coding_problems,
                "total_mock_tests": total_mock_tests,
                "total_interviews": total_interviews,
                "total_events": total_events,
            },
            "recent_students": recent_students,
            "recent_audit_logs": recent_audit_logs,
        },
        message="Admin dashboard metrics loaded from MongoDB.",
    )


@admin_bp.get("/managers")
@jwt_required
@any_permission_required("courses.manage", "quizzes.manage", "coding_lab.manage", "managers.assign", "analytics.view")
def list_staff_managers():
    db = get_db()
    staff_docs = list(db.users.find({"role": {"$in": list(ADMIN_PORTAL_ROLES)}}).sort("full_name", 1))
    managers = []
    for doc in staff_docs:
        sid = str(doc["_id"])
        u = serialize_user(doc)
        courses_owned = db.courses.count_documents({"managed_by": sid})
        quizzes_owned = db.quizzes.count_documents({"managed_by": sid})
        labs_owned = db.coding_problems.count_documents({"managed_by": sid})
        u["managed_courses"] = courses_owned
        u["managed_quizzes"] = quizzes_owned
        u["managed_labs"] = labs_owned
        u["total_managed"] = courses_owned + quizzes_owned + labs_owned
        managers.append(u)

    return success_response(data={"managers": managers}, message="Staff managers directory loaded.")


@admin_bp.get("/students")
@jwt_required
@permissions_required("students.manage")
def list_students():
    db = get_db()
    page, limit, skip = parse_pagination(request.args, default_limit=24, max_limit=100)
    search = request.args.get("search", "").strip()
    status_filter = request.args.get("status", "all").strip().lower()

    query: dict = {"role": "student"}
    if status_filter == "active":
        query["is_active"] = True
    elif status_filter == "inactive":
        query["is_active"] = False

    if search:
        query["$or"] = [
            {"full_name": {"$regex": search, "$options": "i"}},
            {"email": {"$regex": search, "$options": "i"}},
            {"department": {"$regex": search, "$options": "i"}},
        ]

    total = db.users.count_documents(query)
    cursor = db.users.find(query).sort("created_at", DESCENDING).skip(skip).limit(limit)
    students = []
    for doc in cursor:
        stu = serialize_user(doc)
        soid = doc["_id"]
        sid = str(soid)
        enrs = list(db.enrollments.find({"user_id": soid}, {"progress_percentage": 1}))
        avg_progress = round(
            sum(float(e.get("progress_percentage", 0)) for e in enrs) / len(enrs), 1
        ) if enrs else 0.0
        quizzes = list(db.quiz_results.find({"user_id": soid}, {"accuracy": 1}))
        avg_quiz = round(
            sum(float(q.get("accuracy", 0)) for q in quizzes) / len(quizzes), 1
        ) if quizzes else 0.0
        latest_pred = db.ml_predictions.find_one({"user_id": soid}, sort=[("created_at", DESCENDING)])
        violations_count = db.proctoring_events.count_documents(
            {"$or": [{"user_id": soid}, {"student_id": sid}], "counts_as_violation": True}
        )
        locked_sessions = db.proctoring_sessions.count_documents({"user_id": soid, "locked": True})
        coding_passed = db.coding_submissions.count_documents({"user_id": soid, "passed_all": True})
        stu["summary"] = {
            "enrolled_courses": len(enrs),
            "avg_progress": avg_progress,
            "quizzes_taken": len(quizzes),
            "avg_quiz_accuracy": avg_quiz,
            "coding_solved": coding_passed,
            "violations_count": violations_count,
            "locked_sessions": locked_sessions,
            "predicted_readiness": round(float((latest_pred or {}).get("predicted_exam_score", 0.0)), 1),
            "dropout_risk": (latest_pred or {}).get("dropout_risk", "Low"),
            "learner_cluster": (latest_pred or {}).get("learner_cluster", "Evaluating"),
        }
        students.append(stu)

    return success_response(
        data={"students": students},
        meta={
            "page": page,
            "limit": limit,
            "total": total,
            "total_pages": max(1, (total + limit - 1) // limit),
        },
        message="Student directory loaded.",
    )


@admin_bp.get("/students/<student_id>/overview")
@jwt_required
@permissions_required("students.manage")
def get_student_360_overview(student_id: str):
    soid = parse_object_id(student_id)
    if soid is None:
        return error_response("Invalid student ID.", status=400, code="INVALID_ID")

    db = get_db()
    student_doc = find_user_by_id(db, soid)
    if not student_doc or student_doc.get("role") != "student":
        return error_response("Student account not found.", status=404, code="NOT_FOUND")

    from app.ml.engine import compute_and_persist_learning_intelligence

    enrollments_raw = list(db.enrollments.find({"user_id": soid}).sort("updated_at", DESCENDING))
    all_courses = [serialize_doc(c) for c in db.courses.find({}).sort("title", 1)]
    course_map = {c.get("_id"): c for c in all_courses}

    enrollments = []
    enrolled_course_ids = set()
    for enr in enrollments_raw:
        cid = str(enr.get("course_id", ""))
        enrolled_course_ids.add(cid)
        c_info = course_map.get(cid, {})
        prog = db.progress.find_one({"user_id": soid, "course_id": enr.get("course_id")}) or {}
        enrollments.append(
            {
                "enrollment_id": str(enr["_id"]),
                "course_id": cid,
                "course_title": c_info.get("title", "Course"),
                "category": c_info.get("category", ""),
                "difficulty": c_info.get("difficulty", ""),
                "progress_percentage": round(float(enr.get("progress_percentage", 0)), 1),
                "status": enr.get("status", "in_progress"),
                "completed_topics": len(prog.get("completed_topic_ids", [])),
                "time_spent_minutes": int(prog.get("time_spent_minutes", 0)),
                "enrolled_at": enr.get("created_at").isoformat() if enr.get("created_at") else None,
            }
        )

    available_courses = [
        {"id": c.get("_id"), "title": c.get("title"), "category": c.get("category"), "difficulty": c.get("difficulty")}
        for c in all_courses
        if c.get("_id") not in enrolled_course_ids
    ]

    quiz_results = [
        serialize_doc(q)
        for q in db.quiz_results.find({"user_id": soid}).sort("created_at", DESCENDING).limit(40)
    ]
    mock_attempts = [
        serialize_doc(m)
        for m in db.mock_test_attempts.find({"user_id": soid}).sort("created_at", DESCENDING).limit(30)
    ]
    coding_submissions = [
        serialize_doc(s)
        for s in db.coding_submissions.find({"user_id": soid}).sort("created_at", DESCENDING).limit(40)
    ]
    interviews = [
        serialize_doc(iv)
        for iv in db.interview_sessions.find({"user_id": soid}).sort("created_at", DESCENDING).limit(20)
    ]
    proctoring_sessions = [
        serialize_doc(ps)
        for ps in db.proctoring_sessions.find({"user_id": soid}).sort("created_at", DESCENDING).limit(40)
    ]
    proctoring_violations = []
    for pv in db.proctoring_events.find({"$or": [{"user_id": soid}, {"student_id": student_id}]}).sort("created_at", DESCENDING).limit(80):
        sv = serialize_doc(pv)
        sv["id"] = sv.get("_id", "")
        sv.setdefault("violation_type", sv.get("event_type", ""))
        sv.setdefault("timestamp", sv.get("created_at", ""))
        proctoring_violations.append(sv)

    notes = [serialize_doc(n) for n in db.notes.find({"user_id": soid}).sort("updated_at", DESCENDING).limit(25)]
    schedules = [serialize_doc(sc) for sc in db.study_schedules.find({"user_id": soid}).sort("scheduled_date", 1).limit(30)]
    certificates = [serialize_doc(ct) for ct in db.certificates.find({"user_id": soid}).sort("issued_at", DESCENDING).limit(20)]
    audit_logs = [
        serialize_doc(al)
        for al in db.audit_logs.find({"$or": [{"actor_id": student_id}, {"target_id": student_id}]}).sort("created_at", DESCENDING).limit(30)
    ]

    latest_pred = db.ml_predictions.find_one({"user_id": soid}, sort=[("created_at", DESCENDING)])
    weak_topics = [serialize_doc(w) for w in db.weak_topics.find({"user_id": soid}).sort("accuracy", 1).limit(10)]
    revision_recs = [serialize_doc(r) for r in db.revision_recommendations.find({"user_id": soid}).sort("priority_score", DESCENDING).limit(8)]
    if not latest_pred:
        ml_bundle = compute_and_persist_learning_intelligence(db, soid)
    else:
        ml_bundle = {
            "prediction": serialize_doc(latest_pred),
            "weak_topics": weak_topics,
            "revision_recommendations": revision_recs,
            "learning_path": serialize_doc(db.learning_paths.find_one({"user_id": soid})),
        }

    avg_progress = round(sum(e["progress_percentage"] for e in enrollments) / len(enrollments), 1) if enrollments else 0.0
    avg_quiz = round(sum(float(q.get("accuracy", 0)) for q in quiz_results) / len(quiz_results), 1) if quiz_results else 0.0
    avg_coding = (
        round(sum(100.0 if c.get("passed_all") else float(c.get("pass_percentage", 0)) for c in coding_submissions) / len(coding_submissions), 1)
        if coding_submissions
        else 0.0
    )
    avg_mock = round(sum(float(m.get("accuracy", 0)) for m in mock_attempts) / len(mock_attempts), 1) if mock_attempts else 0.0
    avg_interview = round(sum(float(iv.get("average_score", 0)) for iv in interviews) / len(interviews), 1) if interviews else 0.0
    avg_integrity = (
        round(sum(float(ps.get("integrity_score", 100)) for ps in proctoring_sessions) / len(proctoring_sessions), 1)
        if proctoring_sessions
        else 100.0
    )

    quiz_trend = [
        {
            "label": (q.get("quiz_title") or "Quiz")[:16],
            "accuracy": round(float(q.get("accuracy", 0)), 1),
            "date": str(q.get("created_at", ""))[:10],
        }
        for q in reversed(quiz_results[:12])
    ]
    domain_radar = [
        {"subject": "Quizzes", "score": avg_quiz},
        {"subject": "Coding Lab", "score": avg_coding},
        {"subject": "Mock Tests", "score": avg_mock},
        {"subject": "Interviews", "score": avg_interview},
        {"subject": "Completion", "score": avg_progress},
        {"subject": "Integrity", "score": avg_integrity},
    ]

    active_sessions = db.user_sessions.count_documents({"user_id": soid, "revoked": False})

    return success_response(
        data={
            "student": serialize_user(student_doc),
            "kpis": {
                "enrolled_courses": len(enrollments),
                "avg_progress": avg_progress,
                "avg_quiz_accuracy": avg_quiz,
                "avg_coding_pass": avg_coding,
                "avg_mock_score": avg_mock,
                "avg_interview_score": avg_interview,
                "avg_integrity_score": avg_integrity,
                "violations_count": sum(1 for v in proctoring_violations if v.get("counts_as_violation", True)),
                "locked_sessions": sum(1 for ps in proctoring_sessions if ps.get("locked")),
                "certificates_count": len(certificates),
                "active_login_sessions": active_sessions,
                "total_study_minutes": sum(e["time_spent_minutes"] for e in enrollments),
            },
            "enrollments": enrollments,
            "available_courses": available_courses,
            "quiz_results": quiz_results,
            "mock_attempts": mock_attempts,
            "coding_submissions": coding_submissions,
            "interviews": interviews,
            "proctoring_sessions": proctoring_sessions,
            "proctoring_violations": proctoring_violations,
            "ml_intelligence": ml_bundle,
            "notes": notes,
            "schedules": schedules,
            "certificates": certificates,
            "audit_logs": audit_logs,
            "analytics_series": {
                "quiz_trend": quiz_trend,
                "domain_radar": domain_radar,
            },
        },
        message="Comprehensive Student 360 dossier loaded.",
    )


@admin_bp.put("/students/<student_id>")
@jwt_required
@permissions_required("students.manage")
def update_student_profile_by_staff(student_id: str):
    soid = parse_object_id(student_id)
    if soid is None:
        return error_response("Invalid student ID.", status=400, code="INVALID_ID")

    db = get_db()
    target = find_user_by_id(db, soid)
    if not target or target.get("role") != "student":
        return error_response("Student account not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    updates: dict = {"updated_at": utc_now()}
    if "full_name" in body and str(body["full_name"]).strip():
        updates["full_name"] = str(body["full_name"]).strip()[:120]
    if "department" in body:
        updates["department"] = str(body["department"]).strip()[:80]
    if "semester" in body:
        updates["semester"] = str(body["semester"]).strip()[:40]
    if "college" in body:
        updates["college"] = str(body["college"]).strip()[:140]
    if "headline" in body:
        updates["headline"] = str(body["headline"]).strip()[:180]
    if "bio" in body:
        updates["bio"] = str(body["bio"]).strip()[:800]
    if "learning_streak" in body:
        updates["learning_streak"] = max(0, min(3650, int(body["learning_streak"] or 0)))
    if "is_active" in body and isinstance(body["is_active"], bool):
        updates["is_active"] = body["is_active"]
    if "is_verified" in body and isinstance(body["is_verified"], bool):
        updates["is_verified"] = body["is_verified"]
    if "skills" in body:
        raw_skills = body["skills"]
        if isinstance(raw_skills, str):
            updates["skills"] = [s.strip()[:40] for s in raw_skills.split(",") if s.strip()][:20]
        elif isinstance(raw_skills, list):
            updates["skills"] = [str(s).strip()[:40] for s in raw_skills if str(s).strip()][:20]

    db.users.update_one({"_id": soid}, {"$set": updates})
    updated = find_user_by_id(db, soid)
    record_audit_log(
        db,
        action="admin.student_profile_updated",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="user",
        target_id=student_id,
        details={"fields": [k for k in updates.keys() if k != "updated_at"]},
        ip_address=request.remote_addr,
    )
    return success_response(data={"student": serialize_user(updated)}, message="Student profile updated.")


@admin_bp.post("/students/<student_id>/actions")
@jwt_required
@permissions_required("students.manage")
def perform_student_360_action(student_id: str):
    soid = parse_object_id(student_id)
    if soid is None:
        return error_response("Invalid student ID.", status=400, code="INVALID_ID")

    db = get_db()
    target = find_user_by_id(db, soid)
    if not target or target.get("role") != "student":
        return error_response("Student account not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    action = str(body.get("action", "")).strip().lower()
    now = utc_now()

    if action == "enroll_course":
        course_id = str(body.get("course_id", "")).strip()
        if not course_id:
            return error_response("course_id is required.", status=400, code="VALIDATION_ERROR")
        from app.services.auth_service import ServiceError
        from app.services.course_service import enroll_student_in_course
        from app.services.notification_service import create_notification

        try:
            enr = enroll_student_in_course(db, soid, target.get("email", ""), course_id, ip_address=request.remote_addr)
        except ServiceError as exc:
            return error_response(exc.message, status=exc.status, code=exc.code)
        create_notification(
            db,
            user_oid=soid,
            title="New Course Assigned",
            message=f"{g.current_user['full_name']} enrolled you in a course. Check Learning Path to begin.",
            category="course",
            link="/student/ai-learning-path",
        )
        return success_response(data={"action": action, "enrollment": enr}, message="Student enrolled in course.")

    if action == "unenroll_course":
        coid = parse_object_id(str(body.get("course_id", "")).strip())
        if coid is None:
            return error_response("Valid course_id is required.", status=400, code="INVALID_ID")
        res = db.enrollments.delete_one({"course_id": coid, "user_id": soid})
        if res.deleted_count == 0:
            return error_response("Enrollment not found.", status=404, code="NOT_FOUND")
        db.progress.delete_many({"course_id": coid, "user_id": soid})
        return success_response(data={"action": action, "revoked": True}, message="Course enrollment removed.")

    if action == "clear_proctoring_locks":
        res = db.proctoring_sessions.update_many(
            {"user_id": soid, "locked": True},
            {
                "$set": {
                    "locked": False,
                    "status": "cleared_by_admin",
                    "flagged_for_review": False,
                    "allow_retake": True,
                    "admin_decision": "approve",
                    "reviewed_by": g.current_user["email"],
                    "reviewed_at": now,
                    "updated_at": now,
                }
            },
        )
        db.interview_sessions.update_many(
            {"user_id": soid, "locked": True},
            {"$set": {"locked": False, "status": "in_progress", "updated_at": now}},
        )
        from app.services.notification_service import create_notification

        create_notification(
            db,
            user_oid=soid,
            title="Assessment Locks Cleared",
            message=f"{g.current_user['full_name']} cleared proctoring locks on your assessments.",
            category="proctoring",
            link="/student/assessments",
        )
        return success_response(
            data={"action": action, "unlocked_count": res.modified_count},
            message=f"Cleared {res.modified_count} proctoring lock(s).",
        )

    if action == "issue_certificate":
        from uuid import uuid4
        from app.services.notification_service import create_notification

        title = str(body.get("title") or "Excellence in Applied Computer Science").strip()[:140]
        code = f"CERT-{uuid4().hex[:8].upper()}"
        cert_doc = {
            "user_id": soid,
            "student_name": target.get("full_name", "Student"),
            "title": title,
            "issuer": "CognifyPath Academic Board",
            "issued_by": g.current_user["email"],
            "credential_code": code,
            "issued_at": now,
        }
        ins = db.certificates.insert_one(cert_doc)
        cert_doc["_id"] = ins.inserted_id
        create_notification(
            db,
            user_oid=soid,
            title="Certificate Awarded",
            message=f"Awarded '{title}' ({code}). View it in Portfolio or Events.",
            category="certificate",
            link="/student/events",
        )
        return success_response(data={"action": action, "certificate": serialize_doc(cert_doc)}, message="Certificate issued to student.")

    if action == "recompute_ml":
        from app.ml.engine import compute_and_persist_learning_intelligence

        intel = compute_and_persist_learning_intelligence(db, soid)
        return success_response(data={"action": action, "ml_intelligence": intel}, message="ML readiness predictions recomputed.")

    if action == "revoke_sessions":
        res = db.user_sessions.update_many(
            {"user_id": soid, "revoked": False},
            {"$set": {"revoked": True, "revoked_at": now, "revoked_reason": "faculty_revoked"}},
        )
        return success_response(
            data={"action": action, "revoked_count": res.modified_count},
            message=f"Revoked {res.modified_count} active session(s).",
        )

    if action == "trigger_ai_interview":
        from app.services.notification_service import create_notification

        course_title = str(body.get("course_title") or "Technical Readiness Review").strip()[:120]
        trigger_doc = {
            "user_id": soid,
            "course_title": course_title,
            "assigned_by": g.current_user["email"],
            "status": "pending",
            "created_at": now,
            "updated_at": now,
        }
        ins = db.interview_triggers.insert_one(trigger_doc)
        trigger_doc["_id"] = ins.inserted_id
        create_notification(
            db,
            user_oid=soid,
            title="AI Interview Assigned",
            message=f"{g.current_user['full_name']} scheduled an AI Voice Interview for '{course_title}'.",
            category="interview",
            link="/student/ai-interview",
        )
        return success_response(data={"action": action, "trigger": serialize_doc(trigger_doc)}, message="AI Interview assigned to student.")

    if action == "send_notification":
        from app.services.notification_service import create_notification

        title = str(body.get("title", "")).strip()
        message = str(body.get("message", "")).strip()
        if len(title) < 2 or len(message) < 3:
            return error_response("Notification title and message are required.", status=400, code="VALIDATION_ERROR")
        notif = create_notification(db, user_oid=soid, title=title, message=message, category="advisor")
        return success_response(data={"action": action, "notification": notif}, message="Direct notification sent to student.")

    return error_response("Unsupported student action.", status=400, code="VALIDATION_ERROR")


@admin_bp.patch("/students/<student_id>/status")
@jwt_required
@permissions_required("students.manage")
def toggle_student_status(student_id: str):
    oid = parse_object_id(student_id)
    if oid is None:
        return error_response("Invalid student ID.", status=400, code="INVALID_ID")

    db = get_db()
    target = find_user_by_id(db, oid)
    if not target or target.get("role") != "student":
        return error_response("Student account not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    if "is_active" in body and isinstance(body["is_active"], bool):
        new_status = body["is_active"]
    else:
        new_status = not bool(target.get("is_active", True))

    now = utc_now()
    db.users.update_one({"_id": oid}, {"$set": {"is_active": new_status, "updated_at": now}})
    updated = find_user_by_id(db, oid)

    record_audit_log(
        db,
        action="admin.student_status_updated",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="user",
        target_id=student_id,
        details={"is_active": new_status, "student_email": target.get("email")},
        ip_address=request.remote_addr,
    )

    return success_response(
        data={"student": serialize_user(updated)},
        message=f"Student account {'activated' if new_status else 'deactivated'}.",
    )


@admin_bp.get("/audit-logs")
@jwt_required
@permissions_required("security.audit")
def get_audit_logs():
    db = get_db()
    page, limit, skip = parse_pagination(request.args, default_limit=20, max_limit=100)
    total = db.audit_logs.count_documents({})
    logs = [
        serialize_doc(doc)
        for doc in db.audit_logs.find({}).sort("created_at", DESCENDING).skip(skip).limit(limit)
    ]
    return success_response(
        data={"logs": logs},
        meta={
            "page": page,
            "limit": limit,
            "total": total,
            "total_pages": max(1, (total + limit - 1) // limit),
        },
        message="Audit logs loaded.",
    )


def _difficulty_rank(raw_diff: str | None) -> int:
    val = (raw_diff or "").strip().lower()
    if val in ("easy", "beginner"):
        return 1
    if val in ("moderate", "intermediate", "medium"):
        return 2
    if val in ("advanced", "hard"):
        return 3
    return 4


def _normalize_difficulty_tier(raw_diff: str | None) -> str:
    rank = _difficulty_rank(raw_diff)
    if rank == 1:
        return "easy"
    if rank == 3:
        return "advanced"
    return "medium"


def _clean_string_list(raw_val, max_items: int = 12, max_len: int = 200) -> list[str]:
    if isinstance(raw_val, str):
        lines = [line.strip()[:max_len] for line in raw_val.replace("\r", "").split("\n") if line.strip()]
        if len(lines) == 1 and "," in lines[0]:
            lines = [s.strip()[:max_len] for s in lines[0].split(",") if s.strip()]
        return lines[:max_items]
    if isinstance(raw_val, list):
        return [str(s).strip()[:max_len] for s in raw_val if str(s).strip()][:max_items]
    return []


def _sanitize_final_assessment_config(raw_cfg) -> dict:
    cfg = raw_cfg if isinstance(raw_cfg, dict) else {}
    mq = cfg.get("mock_quiz") if isinstance(cfg.get("mock_quiz"), dict) else {}
    mc = cfg.get("mock_coding") if isinstance(cfg.get("mock_coding"), dict) else {}
    ai_iv = cfg.get("ai_interview") if isinstance(cfg.get("ai_interview"), dict) else {}
    return {
        "mock_quiz": {
            "enabled": bool(mq.get("enabled", True)),
            "question_count": max(3, min(50, int(mq.get("question_count", 10) or 10))),
            "passing_score": max(30, min(100, int(mq.get("passing_score", 60) or 60))),
            "time_limit_minutes": max(5, min(180, int(mq.get("time_limit_minutes", 20) or 20))),
            "difficulty_distribution": mq.get("difficulty_distribution") or {"easy": 30, "medium": 50, "advanced": 20},
            "topic_distribution": str(mq.get("topic_distribution", "balanced")).strip()[:40],
        },
        "mock_coding": {
            "enabled": bool(mc.get("enabled", True)),
            "problem_count": max(1, min(10, int(mc.get("problem_count", 1) or 1))),
            "passing_score": max(30, min(100, int(mc.get("passing_score", 60) or 60))),
            "problem_ids": [str(x).strip() for x in (mc.get("problem_ids") or []) if str(x).strip()][:10],
        },
        "ai_interview": {
            "enabled": bool(ai_iv.get("enabled", True)),
            "question_count": max(2, min(8, int(ai_iv.get("question_count", 3) or 3))),
            "passing_score": max(30, min(100, int(ai_iv.get("passing_score", 60) or 60))),
        },
        "certificate_enabled": bool(cfg.get("certificate_enabled", True)),
    }


def _sanitize_checkpoint_config(raw_cfg) -> dict:
    cfg = raw_cfg if isinstance(raw_cfg, dict) else {}
    mode = str(cfg.get("mode", "none")).strip().lower()
    if mode not in ("none", "quiz", "coding_lab", "both"):
        mode = "none"
    return {
        "mode": mode,
        "mandatory": bool(cfg.get("mandatory", True)) if mode != "none" else False,
        "passing_score": max(30, min(100, int(cfg.get("passing_score", 60) or 60))),
        "quiz_id": str(cfg.get("quiz_id", "")).strip()[:64] or None,
        "coding_problem_ids": [str(x).strip() for x in (cfg.get("coding_problem_ids") or []) if str(x).strip()][:10],
    }


def _sanitize_topic_activities(raw_activities) -> list[dict]:
    from uuid import uuid4

    if not isinstance(raw_activities, list):
        return []
    allowed_types = {"reading", "video", "pdf", "quiz", "coding_lab", "practice", "resource"}
    cleaned = []
    for idx, act in enumerate(raw_activities[:40], start=1):
        if not isinstance(act, dict):
            continue
        a_type = str(act.get("type", "reading")).strip().lower()
        if a_type not in allowed_types:
            a_type = "reading"
        title = str(act.get("title", "")).strip()[:140]
        if not title:
            title = f"Activity {idx}"
        aid = str(act.get("id") or f"act_{uuid4().hex[:10]}").strip()[:64]
        cleaned.append(
            {
                "id": aid,
                "type": a_type,
                "title": title,
                "order": max(1, int(act.get("order") or idx)),
                "mandatory": bool(act.get("mandatory", True)),
                "content": str(act.get("content", "")).strip()[:8000],
                "instructions": str(act.get("instructions", "")).strip()[:1500],
                "url": str(act.get("url", "")).strip()[:500],
                "duration_minutes": max(1, min(300, int(act.get("duration_minutes", 15) or 15))),
                "concept_tag": str(act.get("concept_tag", "")).strip()[:120],
                "recommended_timestamp": str(act.get("recommended_timestamp", "")).strip()[:40],
                "quiz_id": str(act.get("quiz_id", "")).strip()[:64] or None,
                "coding_problem_id": str(act.get("coding_problem_id", "")).strip()[:64] or None,
                "resource_id": str(act.get("resource_id", "")).strip()[:64] or None,
                "passing_score": max(0, min(100, int(act.get("passing_score", 60) or 60))),
                "max_retries": max(0, min(50, int(act.get("max_retries", 3) if act.get("max_retries") is not None else 3))),
            }
        )
    cleaned.sort(key=lambda x: x["order"])
    for idx, item in enumerate(cleaned, start=1):
        item["order"] = idx
    return cleaned


def _save_course_image_upload(file_storage, subdir: str = "banners") -> tuple[str | None, tuple[str, int, str] | None]:
    import os
    from uuid import uuid4
    from werkzeug.utils import secure_filename

    if not file_storage or not getattr(file_storage, "filename", ""):
        return None, ("Image file is required.", 400, "VALIDATION_ERROR")

    safe_name = secure_filename(file_storage.filename)
    ext = os.path.splitext(safe_name)[1].lower()
    if ext not in {".png", ".jpg", ".jpeg", ".webp"}:
        return None, ("Only PNG, JPG, JPEG, and WEBP banner/thumbnail images are allowed.", 400, "INVALID_FILE_TYPE")

    raw_bytes = file_storage.read()
    if not raw_bytes:
        return None, ("Uploaded image file is empty.", 400, "VALIDATION_ERROR")
    if len(raw_bytes) > 5 * 1024 * 1024:
        return None, ("Image size must not exceed 5 MB.", 400, "FILE_TOO_LARGE")

    # Validate magic header bytes to prevent spoofed extensions
    is_png = raw_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    is_jpg = raw_bytes.startswith(b"\xff\xd8\xff")
    is_webp = raw_bytes.startswith(b"RIFF") and raw_bytes[8:12] == b"WEBP"
    if not (is_png or is_jpg or is_webp):
        return None, ("File content does not match a valid PNG/JPEG/WEBP image.", 400, "INVALID_IMAGE_BYTES")

    uploads_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "uploads", subdir))
    os.makedirs(uploads_dir, exist_ok=True)
    unique_name = f"{uuid4().hex[:12]}_{safe_name}"
    target_path = os.path.join(uploads_dir, unique_name)
    with open(target_path, "wb") as fp:
        fp.write(raw_bytes)
    return f"/api/v1/uploads/{subdir}/{unique_name}", None


def _serialize_admin_course(db, doc: dict) -> dict:
    item = serialize_doc(doc)
    coid = doc["_id"]
    item["modules_count"] = db.modules.count_documents({"course_id": coid})
    item["topics_count"] = db.topics.count_documents({"course_id": coid})
    item["quizzes_count"] = db.quizzes.count_documents({"course_id": coid})
    item["coding_labs_count"] = db.coding_problems.count_documents({"course_id": coid})
    item["enrolled_count"] = db.enrollments.count_documents({"course_id": coid})
    reviews = list(db.course_reviews.find({"course_id": coid}, {"rating": 1}))
    item["rating_count"] = len(reviews)
    item["rating"] = round(sum(float(r.get("rating", 0)) for r in reviews) / len(reviews), 1) if reviews else None
    banner_ref = item.get("banner_url") or item.get("cover_image_url") or ""
    item["banner_url"] = banner_ref
    item["cover_image_url"] = banner_ref
    item.setdefault("thumbnail_url", banner_ref)
    item.setdefault("display_order", 1)
    is_pub = bool(item.get("is_published", True))
    item["is_published"] = is_pub
    item["status"] = item.get("status") or ("published" if is_pub else "draft")
    item["difficulty_tier"] = _normalize_difficulty_tier(item.get("difficulty"))
    item.setdefault("short_description", item.get("description", "")[:180])
    item.setdefault("learning_objectives", [])
    item.setdefault("prerequisites", [])
    item.setdefault("final_assessment_config", _sanitize_final_assessment_config(item.get("final_assessment_config")))
    return item


@admin_bp.get("/courses")
@jwt_required
@any_permission_required("courses.manage", "curriculum.manage", "topics.manage", "quizzes.manage", "coding_lab.manage")
def admin_list_courses():
    db = get_db()
    raw_courses = list(db.courses.find({}).limit(200))
    raw_courses.sort(
        key=lambda c: (
            _difficulty_rank(c.get("difficulty")),
            int(c.get("display_order") if c.get("display_order") is not None else 9999),
            (c.get("title") or "").lower(),
        )
    )
    courses = [_serialize_admin_course(db, doc) for doc in raw_courses]
    return success_response(data={"courses": courses}, message="Courses loaded.")


@admin_bp.post("/courses/upload-media")
@jwt_required
@any_permission_required("courses.manage", "curriculum.manage")
def admin_upload_course_media():
    kind = str(request.form.get("kind", "banner")).strip().lower()
    if kind not in ("banner", "thumbnail"):
        kind = "banner"
    uploaded = request.files.get("file")
    url, err = _save_course_image_upload(uploaded, subdir="banners")
    if err:
        return error_response(err[0], status=err[1], code=err[2])
    return success_response(data={"url": url, "kind": kind}, message=f"Course {kind} image uploaded.", status=201)


@admin_bp.post("/courses/<course_id>/banner")
@jwt_required
@any_permission_required("courses.manage", "curriculum.manage")
def admin_upload_course_banner(course_id: str):
    coid = parse_object_id(course_id)
    if coid is None:
        return error_response("Invalid course ID.", status=400, code="INVALID_ID")
    db = get_db()
    existing = db.courses.find_one({"_id": coid})
    if not existing:
        return error_response("Course not found.", status=404, code="NOT_FOUND")
    if not _can_manage_entity(existing, g.current_user):
        return error_response("Only the assigned course manager or Administrator can upload banners.", status=403, code="OWNERSHIP_FORBIDDEN")

    kind = str(request.form.get("kind", "banner")).strip().lower()
    if kind not in ("banner", "thumbnail"):
        kind = "banner"
    uploaded = request.files.get("file")
    url, err = _save_course_image_upload(uploaded, subdir="banners")
    if err:
        return error_response(err[0], status=err[1], code=err[2])

    now = utc_now()
    updates: dict = {"updated_at": now}
    if kind == "thumbnail":
        updates["thumbnail_url"] = url
    else:
        updates["banner_url"] = url
        updates["cover_image_url"] = url
        if not existing.get("thumbnail_url"):
            updates["thumbnail_url"] = url
    db.courses.update_one({"_id": coid}, {"$set": updates})
    updated = db.courses.find_one({"_id": coid})
    record_audit_log(
        db,
        action="admin.course_banner_uploaded",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="course",
        target_id=course_id,
        details={"kind": kind, "url": url},
        ip_address=request.remote_addr,
    )
    return success_response(
        data={"url": url, "kind": kind, "course": _serialize_admin_course(db, updated)},
        message=f"Course {kind} uploaded and saved.",
        status=201,
    )


@admin_bp.patch("/courses/reorder")
@jwt_required
@any_permission_required("courses.manage", "curriculum.manage")
def admin_reorder_courses():
    body = request.get_json(silent=True) or {}
    db = get_db()
    now = utc_now()
    orders = body.get("orders")
    course_ids = body.get("course_ids")
    updated_count = 0
    if isinstance(orders, list) and orders:
        for entry in orders:
            if not isinstance(entry, dict):
                continue
            coid = parse_object_id(str(entry.get("course_id", "")))
            if coid:
                order_val = max(1, int(entry.get("display_order") or 1))
                db.courses.update_one({"_id": coid}, {"$set": {"display_order": order_val, "updated_at": now}})
                updated_count += 1
    elif isinstance(course_ids, list) and course_ids:
        for idx, cid in enumerate(course_ids, start=1):
            coid = parse_object_id(str(cid))
            if coid:
                db.courses.update_one({"_id": coid}, {"$set": {"display_order": idx, "updated_at": now}})
                updated_count += 1
    else:
        return error_response("course_ids or orders list is required.", status=400, code="VALIDATION_ERROR")
    return success_response(data={"reordered": True, "updated_count": updated_count}, message="Course display order updated.")


@admin_bp.post("/courses")
@jwt_required
@any_permission_required("courses.manage", "curriculum.manage")
def admin_create_course():
    body = request.get_json(silent=True) or {}
    title = str(body.get("title", "")).strip()
    if len(title) < 3:
        return error_response("Course title must be at least 3 characters.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    now = utc_now()
    slug = str(body.get("slug") or "").strip() or (title.lower().replace(" ", "-")[:60] + f"-{int(now.timestamp())}")
    mgr_id, mgr_name, mgr_email = _resolve_manager(db, body.get("managed_by"), g.current_user)
    skills = _clean_string_list(body.get("skills", []), max_items=15, max_len=40)
    learning_objectives = _clean_string_list(body.get("learning_objectives", []), max_items=12, max_len=240)
    prerequisites = _clean_string_list(body.get("prerequisites", []), max_items=10, max_len=200)

    difficulty = str(body.get("difficulty", "Moderate")).strip()[:30]
    default_banner = (
        "emerald-easy"
        if difficulty.lower() in ("easy", "beginner")
        else ("rose-advanced" if difficulty.lower() in ("advanced", "hard") else "indigo-moderate")
    )
    banner_theme = str(body.get("banner_theme") or default_banner).strip()[:40]
    banner_ref = str(body.get("banner_url") or body.get("cover_image_url") or "").strip()[:400]
    thumb_ref = str(body.get("thumbnail_url") or banner_ref).strip()[:400]
    raw_status = str(body.get("status", "")).strip().lower()
    if raw_status in ("draft", "published"):
        is_published = raw_status == "published"
        status = raw_status
    else:
        is_published = bool(body.get("is_published", True))
        status = "published" if is_published else "draft"

    diff_tier = _normalize_difficulty_tier(difficulty)
    same_tier_count = sum(1 for c in db.courses.find({}, {"difficulty": 1}) if _normalize_difficulty_tier(c.get("difficulty")) == diff_tier)
    display_order = max(1, int(body.get("display_order") or (same_tier_count + 1)))

    description = str(body.get("description", "")).strip()[:2000]
    short_description = str(body.get("short_description") or description[:180]).strip()[:280]

    course_doc = {
        "title": title,
        "slug": slug,
        "short_description": short_description,
        "description": description,
        "category": str(body.get("category", "Computer Science")).strip()[:60],
        "difficulty": difficulty,
        "banner_theme": banner_theme,
        "instructor": str(body.get("instructor") or mgr_name).strip()[:120],
        "banner_url": banner_ref,
        "cover_image_url": banner_ref,
        "thumbnail_url": thumb_ref,
        "display_order": display_order,
        "status": status,
        "skills": skills,
        "learning_objectives": learning_objectives,
        "prerequisites": prerequisites,
        "final_assessment_config": _sanitize_final_assessment_config(body.get("final_assessment_config")),
        "duration_hours": max(1, min(500, int(body.get("duration_hours", 8) or 8))),
        "modules_count": 0,
        "managed_by": mgr_id,
        "manager_name": mgr_name,
        "manager_email": mgr_email,
        "copyright_owner": str(body.get("copyright_owner", "CognifyPath Academic Press")).strip()[:140],
        "license_type": str(body.get("license_type", "Institutional Educational License")).strip()[:100],
        "originality_attested": bool(body.get("originality_attested", True)),
        "is_published": is_published,
        "is_demo": False,
        "created_by": g.current_user["id"],
        "created_at": now,
        "updated_at": now,
    }
    res = db.courses.insert_one(course_doc)
    course_doc["_id"] = res.inserted_id

    record_audit_log(
        db,
        action="admin.course_created",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="course",
        target_id=str(res.inserted_id),
        details={"title": title, "managed_by": mgr_email, "status": status},
        ip_address=request.remote_addr,
    )
    return success_response(data={"course": _serialize_admin_course(db, course_doc)}, message="Course created.", status=201)


@admin_bp.put("/courses/<course_id>")
@jwt_required
@any_permission_required("courses.manage", "curriculum.manage")
def admin_update_course(course_id: str):
    coid = parse_object_id(course_id)
    if coid is None:
        return error_response("Invalid course ID.", status=400, code="INVALID_ID")

    db = get_db()
    existing = db.courses.find_one({"_id": coid})
    if not existing:
        return error_response("Course not found.", status=404, code="NOT_FOUND")
    if not _can_manage_entity(existing, g.current_user):
        return error_response("Only the assigned course manager or Administrator can edit this course.", status=403, code="OWNERSHIP_FORBIDDEN")

    body = request.get_json(silent=True) or {}
    updates: dict = {"updated_at": utc_now()}
    if "title" in body:
        title = str(body["title"]).strip()
        if len(title) < 3:
            return error_response("Course title must be at least 3 characters.", status=400, code="VALIDATION_ERROR")
        updates["title"] = title
    if "short_description" in body:
        updates["short_description"] = str(body["short_description"]).strip()[:280]
    if "description" in body:
        updates["description"] = str(body["description"]).strip()[:2000]
    if "category" in body:
        updates["category"] = str(body["category"]).strip()[:60]
    if "difficulty" in body:
        updates["difficulty"] = str(body["difficulty"]).strip()[:30]
    if "banner_theme" in body:
        updates["banner_theme"] = str(body["banner_theme"]).strip()[:40]
    if "instructor" in body:
        updates["instructor"] = str(body["instructor"]).strip()[:120]
    if "banner_url" in body or "cover_image_url" in body:
        ref = str(body.get("banner_url") if "banner_url" in body else body.get("cover_image_url", "")).strip()[:400]
        updates["banner_url"] = ref
        updates["cover_image_url"] = ref
    if "thumbnail_url" in body:
        updates["thumbnail_url"] = str(body["thumbnail_url"]).strip()[:400]
    if "display_order" in body:
        updates["display_order"] = max(1, int(body["display_order"] or 1))
    if "duration_hours" in body:
        updates["duration_hours"] = max(1, min(500, int(body["duration_hours"] or 8)))
    if "skills" in body:
        updates["skills"] = _clean_string_list(body["skills"], max_items=15, max_len=40)
    if "learning_objectives" in body:
        updates["learning_objectives"] = _clean_string_list(body["learning_objectives"], max_items=12, max_len=240)
    if "prerequisites" in body:
        updates["prerequisites"] = _clean_string_list(body["prerequisites"], max_items=10, max_len=200)
    if "final_assessment_config" in body:
        updates["final_assessment_config"] = _sanitize_final_assessment_config(body["final_assessment_config"])
    if "copyright_owner" in body:
        updates["copyright_owner"] = str(body["copyright_owner"]).strip()[:140]
    if "license_type" in body:
        updates["license_type"] = str(body["license_type"]).strip()[:100]
    if "originality_attested" in body and isinstance(body["originality_attested"], bool):
        updates["originality_attested"] = body["originality_attested"]
    if "status" in body and str(body["status"]).strip().lower() in ("draft", "published"):
        st = str(body["status"]).strip().lower()
        updates["status"] = st
        updates["is_published"] = st == "published"
    elif "is_published" in body and isinstance(body["is_published"], bool):
        updates["is_published"] = body["is_published"]
        updates["status"] = "published" if body["is_published"] else "draft"
    if "managed_by" in body and body["managed_by"]:
        mgr_id, mgr_name, mgr_email = _resolve_manager(db, body["managed_by"], g.current_user)
        updates["managed_by"] = mgr_id
        updates["manager_name"] = mgr_name
        updates["manager_email"] = mgr_email

    db.courses.update_one({"_id": coid}, {"$set": updates})
    updated = db.courses.find_one({"_id": coid})
    record_audit_log(
        db,
        action="admin.course_updated",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="course",
        target_id=course_id,
        details={"fields": [k for k in updates.keys() if k != "updated_at"]},
        ip_address=request.remote_addr,
    )
    return success_response(data={"course": _serialize_admin_course(db, updated)}, message="Course updated.")


@admin_bp.patch("/courses/<course_id>/manager")
@jwt_required
@any_permission_required("managers.assign", "courses.manage")
def admin_assign_course_manager(course_id: str):
    coid = parse_object_id(course_id)
    if coid is None:
        return error_response("Invalid course ID.", status=400, code="INVALID_ID")
    body = request.get_json(silent=True) or {}
    moid = parse_object_id(str(body.get("managed_by", "")))
    if moid is None:
        return error_response("Valid managed_by user ID is required.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    if not db.courses.find_one({"_id": coid}):
        return error_response("Course not found.", status=404, code="NOT_FOUND")
    manager_doc = find_user_by_id(db, moid)
    if not manager_doc or manager_doc.get("role") == "student":
        return error_response("Staff manager account not found.", status=404, code="MANAGER_NOT_FOUND")

    now = utc_now()
    db.courses.update_one(
        {"_id": coid},
        {
            "$set": {
                "managed_by": str(manager_doc["_id"]),
                "manager_name": manager_doc.get("full_name"),
                "manager_email": manager_doc.get("email"),
                "instructor": manager_doc.get("full_name"),
                "updated_at": now,
            }
        },
    )
    updated = db.courses.find_one({"_id": coid})
    record_audit_log(
        db,
        action="admin.course_manager_assigned",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="course",
        target_id=course_id,
        details={"manager_email": manager_doc.get("email")},
        ip_address=request.remote_addr,
    )
    return success_response(data={"course": serialize_doc(updated)}, message="Course manager updated.")


@admin_bp.delete("/courses/<course_id>")
@jwt_required
@any_permission_required("courses.manage", "curriculum.manage")
def admin_delete_course(course_id: str):
    coid = parse_object_id(course_id)
    if coid is None:
        return error_response("Invalid course ID.", status=400, code="INVALID_ID")

    db = get_db()
    existing = db.courses.find_one({"_id": coid})
    if not existing:
        return error_response("Course not found.", status=404, code="NOT_FOUND")
    if not _can_manage_entity(existing, g.current_user):
        return error_response("Only the assigned course manager or Administrator can delete this course.", status=403, code="OWNERSHIP_FORBIDDEN")

    db.courses.delete_one({"_id": coid})
    db.modules.delete_many({"course_id": coid})
    db.topics.delete_many({"course_id": coid})
    db.videos.delete_many({"course_id": coid})
    db.pdfs.delete_many({"course_id": coid})
    db.enrollments.delete_many({"course_id": coid})
    db.progress.delete_many({"course_id": coid})

    record_audit_log(
        db,
        action="admin.course_deleted",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="course",
        target_id=course_id,
        details={"title": existing.get("title")},
        ip_address=request.remote_addr,
    )
    return success_response(data={"deleted": True, "id": course_id}, message="Course deleted.")


@admin_bp.get("/courses/<course_id>/enrollments")
@jwt_required
@any_permission_required("courses.manage", "students.manage", "curriculum.manage")
def admin_list_course_enrollments(course_id: str):
    coid = parse_object_id(course_id)
    if coid is None:
        return error_response("Invalid course ID.", status=400, code="INVALID_ID")
    db = get_db()
    if not db.courses.find_one({"_id": coid}):
        return error_response("Course not found.", status=404, code="NOT_FOUND")
    enrollments = []
    for enr in db.enrollments.find({"course_id": coid}).sort("updated_at", DESCENDING).limit(100):
        stu = db.users.find_one({"_id": enr.get("user_id")})
        if stu:
            enrollments.append(
                {
                    "enrollment_id": str(enr["_id"]),
                    "student_id": str(stu["_id"]),
                    "full_name": stu.get("full_name", "Student"),
                    "email": stu.get("email", ""),
                    "department": stu.get("department", ""),
                    "progress_percentage": enr.get("progress_percentage", 0),
                    "status": enr.get("status", "in_progress"),
                    "enrolled_at": enr.get("created_at").isoformat() if enr.get("created_at") else None,
                }
            )
    return success_response(data={"enrollments": enrollments}, message="Course enrollments loaded.")


@admin_bp.post("/courses/<course_id>/enrollments")
@jwt_required
@any_permission_required("courses.manage", "students.manage", "curriculum.manage")
def admin_enroll_student_in_course(course_id: str):
    coid = parse_object_id(course_id)
    if coid is None:
        return error_response("Invalid course ID.", status=400, code="INVALID_ID")
    body = request.get_json(silent=True) or {}
    soid = parse_object_id(str(body.get("student_id", "")).strip())
    db = get_db()
    if soid is None and body.get("email"):
        stu = db.users.find_one({"email": str(body["email"]).strip().lower(), "role": "student"})
        soid = stu["_id"] if stu else None
    else:
        stu = db.users.find_one({"_id": soid, "role": "student"}) if soid else None
    if not stu:
        return error_response("Student account not found.", status=404, code="NOT_FOUND")
    from app.services.auth_service import ServiceError
    from app.services.course_service import enroll_student_in_course

    try:
        enr = enroll_student_in_course(db, stu["_id"], stu.get("email", ""), course_id, ip_address=request.remote_addr)
    except ServiceError as exc:
        return error_response(exc.message, status=exc.status, code=exc.code)
    return success_response(data={"enrollment": enr}, message="Student granted course access.", status=201)


@admin_bp.delete("/courses/<course_id>/enrollments/<student_id>")
@jwt_required
@any_permission_required("courses.manage", "students.manage", "curriculum.manage")
def admin_revoke_course_enrollment(course_id: str, student_id: str):
    coid = parse_object_id(course_id)
    soid = parse_object_id(student_id)
    if coid is None or soid is None:
        return error_response("Invalid course or student ID.", status=400, code="INVALID_ID")
    db = get_db()
    res = db.enrollments.delete_one({"course_id": coid, "user_id": soid})
    if res.deleted_count == 0:
        return error_response("Enrollment record not found.", status=404, code="NOT_FOUND")
    db.progress.delete_many({"course_id": coid, "user_id": soid})
    return success_response(data={"revoked": True, "student_id": student_id}, message="Course enrollment revoked.")


@admin_bp.get("/modules")
@jwt_required
@any_permission_required("topics.manage", "curriculum.manage", "courses.manage", "quizzes.manage")
def admin_list_modules():
    db = get_db()
    course_id = request.args.get("course_id", "").strip()
    query: dict = {}
    if course_id:
        coid = parse_object_id(course_id)
        if coid is None:
            return error_response("Invalid course_id.", status=400, code="INVALID_ID")
        query["course_id"] = coid
    modules = [serialize_doc(doc) for doc in db.modules.find(query).sort("order", 1)]
    return success_response(data={"modules": modules}, message="Modules loaded.")


@admin_bp.post("/modules")
@jwt_required
@any_permission_required("topics.manage", "curriculum.manage", "courses.manage")
def admin_create_module():
    body = request.get_json(silent=True) or {}
    coid = parse_object_id(str(body.get("course_id", "")))
    if coid is None:
        return error_response("Valid course_id is required.", status=400, code="INVALID_ID")
    db = get_db()
    course_doc = db.courses.find_one({"_id": coid})
    if not course_doc:
        return error_response("Course not found.", status=404, code="NOT_FOUND")
    if not _can_manage_entity(course_doc, g.current_user):
        return error_response("Only the course manager or Administrator can add modules here.", status=403, code="OWNERSHIP_FORBIDDEN")

    title = str(body.get("title", "")).strip()
    if len(title) < 2:
        return error_response("Module title must be at least 2 characters.", status=400, code="VALIDATION_ERROR")

    now = utc_now()
    order = int(body.get("order") or (db.modules.count_documents({"course_id": coid}) + 1))
    mod_doc = {
        "course_id": coid,
        "title": title[:140],
        "description": str(body.get("description", "")).strip()[:500],
        "order": order,
        "is_mandatory": bool(body.get("is_mandatory", True)),
        "checkpoint_config": _sanitize_checkpoint_config(body.get("checkpoint_config")),
        "is_published": bool(body.get("is_published", True)),
        "managed_by": course_doc.get("managed_by") or g.current_user["id"],
        "is_demo": False,
        "created_at": now,
        "updated_at": now,
    }
    res = db.modules.insert_one(mod_doc)
    mod_doc["_id"] = res.inserted_id
    db.courses.update_one({"_id": coid}, {"$set": {"modules_count": db.modules.count_documents({"course_id": coid}), "updated_at": now}})
    return success_response(data={"module": serialize_doc(mod_doc)}, message="Module created.", status=201)


@admin_bp.put("/modules/<module_id>")
@jwt_required
@any_permission_required("topics.manage", "curriculum.manage", "courses.manage")
def admin_update_module(module_id: str):
    moid = parse_object_id(module_id)
    if moid is None:
        return error_response("Invalid module ID.", status=400, code="INVALID_ID")
    db = get_db()
    existing = db.modules.find_one({"_id": moid})
    if not existing:
        return error_response("Module not found.", status=404, code="NOT_FOUND")
    if not _can_manage_entity(existing, g.current_user):
        return error_response("Only the course manager or Administrator can edit this module.", status=403, code="OWNERSHIP_FORBIDDEN")

    body = request.get_json(silent=True) or {}
    updates: dict = {"updated_at": utc_now()}
    if "title" in body:
        title = str(body["title"]).strip()
        if len(title) < 2:
            return error_response("Module title must be at least 2 characters.", status=400, code="VALIDATION_ERROR")
        updates["title"] = title[:140]
    if "description" in body:
        updates["description"] = str(body["description"]).strip()[:500]
    if "order" in body:
        updates["order"] = max(1, int(body["order"] or 1))
    if "is_mandatory" in body and isinstance(body["is_mandatory"], bool):
        updates["is_mandatory"] = body["is_mandatory"]
    if "checkpoint_config" in body:
        updates["checkpoint_config"] = _sanitize_checkpoint_config(body["checkpoint_config"])
    if "is_published" in body and isinstance(body["is_published"], bool):
        updates["is_published"] = body["is_published"]

    db.modules.update_one({"_id": moid}, {"$set": updates})
    updated = db.modules.find_one({"_id": moid})
    return success_response(data={"module": serialize_doc(updated)}, message="Module updated.")


@admin_bp.patch("/modules/reorder")
@jwt_required
@any_permission_required("topics.manage", "curriculum.manage", "courses.manage")
def admin_reorder_modules():
    body = request.get_json(silent=True) or {}
    ordered_ids = body.get("module_ids", [])
    if not isinstance(ordered_ids, list) or not ordered_ids:
        return error_response("module_ids list is required.", status=400, code="VALIDATION_ERROR")
    db = get_db()
    now = utc_now()
    for idx, mid in enumerate(ordered_ids, start=1):
        moid = parse_object_id(str(mid))
        if moid:
            db.modules.update_one({"_id": moid}, {"$set": {"order": idx, "updated_at": now}})
    return success_response(data={"reordered": True}, message="Module order updated.")


@admin_bp.delete("/modules/<module_id>")
@jwt_required
@any_permission_required("topics.manage", "curriculum.manage", "courses.manage")
def admin_delete_module(module_id: str):
    moid = parse_object_id(module_id)
    if moid is None:
        return error_response("Invalid module ID.", status=400, code="INVALID_ID")
    db = get_db()
    existing = db.modules.find_one({"_id": moid})
    if not existing:
        return error_response("Module not found.", status=404, code="NOT_FOUND")
    if not _can_manage_entity(existing, g.current_user):
        return error_response("Only the course manager or Administrator can delete this module.", status=403, code="OWNERSHIP_FORBIDDEN")
    coid = existing.get("course_id")
    db.modules.delete_one({"_id": moid})
    db.topics.update_many({"module_id": moid}, {"$unset": {"module_id": ""}})
    if coid:
        db.courses.update_one({"_id": coid}, {"$set": {"modules_count": db.modules.count_documents({"course_id": coid}), "updated_at": utc_now()}})
    return success_response(data={"deleted": True, "id": module_id}, message="Module deleted.")


@admin_bp.get("/topics")
@jwt_required
@any_permission_required("topics.manage", "curriculum.manage", "quizzes.manage", "coding_lab.manage")
def admin_list_topics():
    db = get_db()
    course_id = request.args.get("course_id", "").strip()
    query: dict = {}
    if course_id:
        coid = parse_object_id(course_id)
        if coid is None:
            return error_response("Invalid course_id.", status=400, code="INVALID_ID")
        query["course_id"] = coid

    modules = [serialize_doc(doc) for doc in db.modules.find(query).sort("order", 1)]
    topics = [serialize_doc(doc) for doc in db.topics.find(query).sort("order", 1)]
    videos = [serialize_doc(doc) for doc in db.videos.find(query).sort("created_at", DESCENDING)]
    pdfs = [serialize_doc(doc) for doc in db.pdfs.find(query).sort("created_at", DESCENDING)]
    return success_response(
        data={"modules": modules, "topics": topics, "videos": videos, "pdfs": pdfs},
        message="Topics and resources loaded.",
    )


@admin_bp.post("/topics")
@jwt_required
@any_permission_required("topics.manage", "curriculum.manage")
def admin_create_topic():
    body = request.get_json(silent=True) or {}
    coid = parse_object_id(str(body.get("course_id", "")))
    if coid is None:
        return error_response("Valid course_id is required.", status=400, code="INVALID_ID")

    db = get_db()
    course_doc = db.courses.find_one({"_id": coid})
    if not course_doc:
        return error_response("Course not found.", status=404, code="NOT_FOUND")
    if not _can_manage_entity(course_doc, g.current_user):
        return error_response("Only the course manager or Administrator can add topics here.", status=403, code="OWNERSHIP_FORBIDDEN")

    title = str(body.get("title", "")).strip()
    if len(title) < 2:
        return error_response("Topic title must be at least 2 characters.", status=400, code="VALIDATION_ERROR")

    moid = parse_object_id(str(body.get("module_id", ""))) if body.get("module_id") else None
    now = utc_now()
    order = int(body.get("order") or (db.topics.count_documents({"course_id": coid}) + 1))
    topic_doc = {
        "course_id": coid,
        "module_id": moid,
        "title": title[:120],
        "summary": str(body.get("summary", "")).strip()[:800],
        "study_notes": str(body.get("study_notes", "")).strip()[:6000],
        "practical_example": str(body.get("practical_example", "")).strip()[:3000],
        "difficulty": str(body.get("difficulty", "Intermediate")).strip()[:30],
        "estimated_minutes": max(5, int(body.get("estimated_minutes", 30) or 30)),
        "order": order,
        "is_mandatory": bool(body.get("is_mandatory", True)),
        "activities": _sanitize_topic_activities(body.get("activities")),
        "copyright_owner": str(body.get("copyright_owner") or course_doc.get("copyright_owner", "CognifyPath Academic Press")).strip()[:140],
        "license_type": str(body.get("license_type") or course_doc.get("license_type", "Institutional Educational License")).strip()[:100],
        "managed_by": course_doc.get("managed_by") or g.current_user["id"],
        "is_demo": False,
        "created_at": now,
        "updated_at": now,
    }
    res = db.topics.insert_one(topic_doc)
    topic_doc["_id"] = res.inserted_id
    return success_response(data={"topic": serialize_doc(topic_doc)}, message="Topic created.", status=201)


@admin_bp.put("/topics/<topic_id>")
@jwt_required
@any_permission_required("topics.manage", "curriculum.manage")
def admin_update_topic(topic_id: str):
    toid = parse_object_id(topic_id)
    if toid is None:
        return error_response("Invalid topic ID.", status=400, code="INVALID_ID")
    db = get_db()
    existing = db.topics.find_one({"_id": toid})
    if not existing:
        return error_response("Topic not found.", status=404, code="NOT_FOUND")
    if not _can_manage_entity(existing, g.current_user):
        return error_response("Only the assigned manager or Administrator can edit this topic.", status=403, code="OWNERSHIP_FORBIDDEN")

    body = request.get_json(silent=True) or {}
    updates: dict = {"updated_at": utc_now()}
    if "title" in body:
        t = str(body["title"]).strip()
        if len(t) < 2:
            return error_response("Topic title must be at least 2 characters.", status=400, code="VALIDATION_ERROR")
        updates["title"] = t[:120]
    if "summary" in body:
        updates["summary"] = str(body["summary"]).strip()[:800]
    if "study_notes" in body:
        updates["study_notes"] = str(body["study_notes"]).strip()[:6000]
    if "practical_example" in body:
        updates["practical_example"] = str(body["practical_example"]).strip()[:3000]
    if "difficulty" in body:
        updates["difficulty"] = str(body["difficulty"]).strip()[:30]
    if "estimated_minutes" in body:
        updates["estimated_minutes"] = max(5, int(body["estimated_minutes"] or 30))
    if "order" in body:
        updates["order"] = max(1, int(body["order"] or 1))
    if "module_id" in body:
        updates["module_id"] = parse_object_id(str(body["module_id"])) if body["module_id"] else None
    if "is_mandatory" in body and isinstance(body["is_mandatory"], bool):
        updates["is_mandatory"] = body["is_mandatory"]
    if "activities" in body:
        updates["activities"] = _sanitize_topic_activities(body["activities"])

    db.topics.update_one({"_id": toid}, {"$set": updates})
    updated = db.topics.find_one({"_id": toid})
    return success_response(data={"topic": serialize_doc(updated)}, message="Topic updated.")


@admin_bp.patch("/topics/reorder")
@jwt_required
@any_permission_required("topics.manage", "curriculum.manage", "courses.manage")
def admin_reorder_topics():
    body = request.get_json(silent=True) or {}
    ordered_ids = body.get("topic_ids", [])
    if not isinstance(ordered_ids, list) or not ordered_ids:
        return error_response("topic_ids list is required.", status=400, code="VALIDATION_ERROR")
    db = get_db()
    now = utc_now()
    for idx, tid in enumerate(ordered_ids, start=1):
        toid = parse_object_id(str(tid))
        if toid:
            db.topics.update_one({"_id": toid}, {"$set": {"order": idx, "updated_at": now}})
    return success_response(data={"reordered": True}, message="Topic order updated.")


@admin_bp.patch("/topics/<topic_id>/activities/reorder")
@jwt_required
@any_permission_required("topics.manage", "curriculum.manage", "courses.manage")
def admin_reorder_topic_activities(topic_id: str):
    toid = parse_object_id(topic_id)
    if toid is None:
        return error_response("Invalid topic ID.", status=400, code="INVALID_ID")
    body = request.get_json(silent=True) or {}
    activity_ids = body.get("activity_ids", [])
    if not isinstance(activity_ids, list) or not activity_ids:
        return error_response("activity_ids list is required.", status=400, code="VALIDATION_ERROR")
    db = get_db()
    topic_doc = db.topics.find_one({"_id": toid})
    if not topic_doc:
        return error_response("Topic not found.", status=404, code="NOT_FOUND")
    if not _can_manage_entity(topic_doc, g.current_user):
        return error_response("Only the assigned manager or Administrator can reorder activities.", status=403, code="OWNERSHIP_FORBIDDEN")

    activities = list(topic_doc.get("activities") or [])
    by_id = {str(a.get("id")): a for a in activities if a.get("id")}
    reordered = []
    seen = set()
    for aid in activity_ids:
        key = str(aid)
        if key in by_id and key not in seen:
            reordered.append(by_id[key])
            seen.add(key)
    for a in activities:
        key = str(a.get("id"))
        if key not in seen:
            reordered.append(a)
    for idx, item in enumerate(reordered, start=1):
        item["order"] = idx
    db.topics.update_one({"_id": toid}, {"$set": {"activities": reordered, "updated_at": utc_now()}})
    updated = db.topics.find_one({"_id": toid})
    return success_response(data={"topic": serialize_doc(updated)}, message="Topic activities reordered.")


@admin_bp.delete("/topics/<topic_id>")
@jwt_required
@any_permission_required("topics.manage", "curriculum.manage")
def admin_delete_topic(topic_id: str):
    toid = parse_object_id(topic_id)
    if toid is None:
        return error_response("Invalid topic ID.", status=400, code="INVALID_ID")
    db = get_db()
    topic_doc = db.topics.find_one({"_id": toid})
    if not topic_doc:
        return error_response("Topic not found.", status=404, code="NOT_FOUND")
    if not _can_manage_entity(topic_doc, g.current_user):
        return error_response("Only the assigned manager or Administrator can delete this topic.", status=403, code="OWNERSHIP_FORBIDDEN")
    db.topics.delete_one({"_id": toid})
    db.videos.delete_many({"topic_id": toid})
    db.pdfs.delete_many({"topic_id": toid})
    return success_response(data={"deleted": True, "id": topic_id}, message="Topic deleted.")


@admin_bp.post("/resources")
@jwt_required
@any_permission_required("topics.manage", "curriculum.manage")
def admin_create_resource():
    import os
    from uuid import uuid4
    from werkzeug.utils import secure_filename

    db = get_db()
    if request.content_type and "multipart/form-data" in request.content_type:
        form = request.form
        resource_type = str(form.get("resource_type", "pdf")).strip().lower()
        course_id = str(form.get("course_id", ""))
        topic_id = str(form.get("topic_id", ""))
        title = str(form.get("title", "")).strip()
        url = str(form.get("url", "")).strip()
        duration_minutes = int(form.get("duration_minutes", 15) or 15)
        copyright_owner = str(form.get("copyright_owner", "CognifyPath Academic Press")).strip()[:140]
        license_type = str(form.get("license_type", "Institutional Educational License")).strip()[:100]
        uploaded_file = request.files.get("file")
    else:
        body = request.get_json(silent=True) or {}
        resource_type = str(body.get("resource_type", "video")).strip().lower()
        course_id = str(body.get("course_id", ""))
        topic_id = str(body.get("topic_id", ""))
        title = str(body.get("title", "")).strip()
        url = str(body.get("url", "")).strip()
        duration_minutes = int(body.get("duration_minutes", 15) or 15)
        copyright_owner = str(body.get("copyright_owner", "CognifyPath Academic Press")).strip()[:140]
        license_type = str(body.get("license_type", "Institutional Educational License")).strip()[:100]
        uploaded_file = None

    if resource_type not in ("video", "pdf"):
        return error_response("resource_type must be 'video' or 'pdf'.", status=400, code="VALIDATION_ERROR")

    coid = parse_object_id(course_id)
    toid = parse_object_id(topic_id) if topic_id else None
    course_doc = db.courses.find_one({"_id": coid}) if coid else None
    if coid is None or not course_doc:
        return error_response("Valid course_id is required.", status=400, code="INVALID_ID")
    if len(title) < 2:
        return error_response("Resource title is required.", status=400, code="VALIDATION_ERROR")

    if uploaded_file and uploaded_file.filename:
        safe_name = secure_filename(uploaded_file.filename)
        ext = os.path.splitext(safe_name)[1].lower()
        allowed = {".pdf"} if resource_type == "pdf" else {".mp4", ".webm"}
        if ext not in allowed:
            return error_response(f"Unsupported file extension {ext}.", status=400, code="INVALID_FILE_TYPE")
        uploads_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "uploads"))
        os.makedirs(uploads_dir, exist_ok=True)
        unique_name = f"{uuid4().hex[:12]}_{safe_name}"
        uploaded_file.save(os.path.join(uploads_dir, unique_name))
        url = f"/api/v1/uploads/{unique_name}"

    if not url:
        return error_response("Resource URL or uploaded file is required.", status=400, code="VALIDATION_ERROR")

    now = utc_now()
    doc = {
        "course_id": coid,
        "topic_id": toid,
        "title": title[:140],
        "url": url[:500],
        "duration_minutes": max(1, duration_minutes),
        "copyright_owner": copyright_owner,
        "license_type": license_type,
        "is_demo": False,
        "created_at": now,
    }
    collection = db.videos if resource_type == "video" else db.pdfs
    res = collection.insert_one(doc)
    doc["_id"] = res.inserted_id
    return success_response(
        data={"resource": serialize_doc(doc), "resource_type": resource_type},
        message=f"{resource_type.upper()} resource added.",
        status=201,
    )


@admin_bp.delete("/resources/<resource_type>/<resource_id>")
@jwt_required
@any_permission_required("topics.manage", "curriculum.manage")
def admin_delete_resource(resource_type: str, resource_id: str):
    if resource_type not in ("video", "pdf"):
        return error_response("Invalid resource type.", status=400, code="VALIDATION_ERROR")
    roid = parse_object_id(resource_id)
    if roid is None:
        return error_response("Invalid resource ID.", status=400, code="INVALID_ID")
    db = get_db()
    collection = db.videos if resource_type == "video" else db.pdfs
    res = collection.delete_one({"_id": roid})
    if res.deleted_count == 0:
        return error_response("Resource not found.", status=404, code="NOT_FOUND")
    return success_response(data={"deleted": True, "id": resource_id}, message="Resource deleted.")


@admin_bp.get("/quizzes")
@jwt_required
@any_permission_required("quizzes.manage", "assessments.manage")
def admin_list_quizzes():
    db = get_db()
    quizzes = []
    for doc in db.quizzes.find({}).sort("created_at", DESCENDING):
        s = serialize_doc(doc)
        s["question_count"] = db.questions.count_documents({"quiz_id": doc["_id"]})
        quizzes.append(s)
    return success_response(data={"quizzes": quizzes}, message="Quizzes loaded.")


@admin_bp.post("/quizzes")
@jwt_required
@any_permission_required("quizzes.manage", "assessments.manage")
def admin_create_quiz():
    body = request.get_json(silent=True) or {}
    coid = parse_object_id(str(body.get("course_id", "")))
    toid = parse_object_id(str(body.get("topic_id", ""))) if body.get("topic_id") else None
    moid = parse_object_id(str(body.get("module_id", ""))) if body.get("module_id") else None
    scope = str(body.get("scope", "module" if moid and not toid else "topic")).strip().lower()
    if scope not in ("topic", "module"):
        scope = "topic"
    title = str(body.get("title", "")).strip()
    if coid is None:
        return error_response("Valid course_id is required.", status=400, code="INVALID_ID")
    if len(title) < 3:
        return error_response("Quiz title must be at least 3 characters.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    topic_doc = db.topics.find_one({"_id": toid}) if toid else None
    mod_doc = db.modules.find_one({"_id": moid}) if moid else None
    mgr_id, mgr_name, mgr_email = _resolve_manager(db, body.get("managed_by"), g.current_user)
    now = utc_now()
    quiz_doc = {
        "course_id": coid,
        "topic_id": toid,
        "topic_title": (topic_doc or {}).get("title", ""),
        "module_id": moid,
        "module_title": (mod_doc or {}).get("title", ""),
        "scope": scope,
        "passing_score": max(20, min(100, int(body.get("passing_score", 60) or 60))),
        "title": title[:140],
        "description": str(body.get("description", "")).strip()[:400],
        "difficulty": str(body.get("difficulty", "Intermediate")).strip()[:30],
        "time_limit_minutes": max(5, int(body.get("time_limit_minutes", 15) or 15)),
        "managed_by": mgr_id,
        "manager_name": mgr_name,
        "manager_email": mgr_email,
        "copyright_owner": str(body.get("copyright_owner", "CognifyPath Academic Press")).strip()[:140],
        "license_type": str(body.get("license_type", "Institutional Assessment License")).strip()[:100],
        "originality_attested": bool(body.get("originality_attested", True)),
        "is_demo": False,
        "created_by": g.current_user["id"],
        "created_at": now,
        "updated_at": now,
    }
    res = db.quizzes.insert_one(quiz_doc)
    quiz_doc["_id"] = res.inserted_id
    record_audit_log(
        db,
        action="admin.quiz_created",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="quiz",
        target_id=str(res.inserted_id),
        details={"title": title, "scope": scope, "managed_by": mgr_email},
        ip_address=request.remote_addr,
    )
    return success_response(data={"quiz": serialize_doc(quiz_doc)}, message="Quiz created.", status=201)


@admin_bp.put("/quizzes/<quiz_id>")
@jwt_required
@any_permission_required("quizzes.manage", "assessments.manage")
def admin_update_quiz(quiz_id: str):
    qoid = parse_object_id(quiz_id)
    if qoid is None:
        return error_response("Invalid quiz ID.", status=400, code="INVALID_ID")
    db = get_db()
    existing = db.quizzes.find_one({"_id": qoid})
    if not existing:
        return error_response("Quiz not found.", status=404, code="NOT_FOUND")
    if not _can_manage_entity(existing, g.current_user):
        return error_response("Only the assigned quiz manager or Administrator can edit this quiz.", status=403, code="OWNERSHIP_FORBIDDEN")

    body = request.get_json(silent=True) or {}
    updates: dict = {"updated_at": utc_now()}
    if "title" in body:
        t = str(body["title"]).strip()
        if len(t) < 3:
            return error_response("Quiz title must be at least 3 characters.", status=400, code="VALIDATION_ERROR")
        updates["title"] = t[:140]
    if "description" in body:
        updates["description"] = str(body["description"]).strip()[:400]
    if "difficulty" in body:
        updates["difficulty"] = str(body["difficulty"]).strip()[:30]
    if "time_limit_minutes" in body:
        updates["time_limit_minutes"] = max(5, int(body["time_limit_minutes"] or 15))
    if "passing_score" in body:
        updates["passing_score"] = max(20, min(100, int(body["passing_score"] or 60)))
    if "scope" in body and str(body["scope"]).lower() in ("topic", "module"):
        updates["scope"] = str(body["scope"]).lower()
    if "module_id" in body:
        moid = parse_object_id(str(body["module_id"])) if body["module_id"] else None
        mod_doc = db.modules.find_one({"_id": moid}) if moid else None
        updates["module_id"] = moid
        updates["module_title"] = (mod_doc or {}).get("title", "")

    db.quizzes.update_one({"_id": qoid}, {"$set": updates})
    updated = db.quizzes.find_one({"_id": qoid})
    return success_response(data={"quiz": serialize_doc(updated)}, message="Quiz updated.")


@admin_bp.patch("/quizzes/<quiz_id>/manager")
@jwt_required
@any_permission_required("managers.assign", "quizzes.manage")
def admin_assign_quiz_manager(quiz_id: str):
    qoid = parse_object_id(quiz_id)
    if qoid is None:
        return error_response("Invalid quiz ID.", status=400, code="INVALID_ID")
    body = request.get_json(silent=True) or {}
    moid = parse_object_id(str(body.get("managed_by", "")))
    if moid is None:
        return error_response("Valid managed_by user ID is required.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    if not db.quizzes.find_one({"_id": qoid}):
        return error_response("Quiz not found.", status=404, code="NOT_FOUND")
    manager_doc = find_user_by_id(db, moid)
    if not manager_doc or manager_doc.get("role") == "student":
        return error_response("Staff manager account not found.", status=404, code="MANAGER_NOT_FOUND")

    now = utc_now()
    db.quizzes.update_one(
        {"_id": qoid},
        {
            "$set": {
                "managed_by": str(manager_doc["_id"]),
                "manager_name": manager_doc.get("full_name"),
                "manager_email": manager_doc.get("email"),
                "updated_at": now,
            }
        },
    )
    updated = db.quizzes.find_one({"_id": qoid})
    return success_response(data={"quiz": serialize_doc(updated)}, message="Quiz manager updated.")


@admin_bp.post("/quizzes/<quiz_id>/questions")
@jwt_required
@any_permission_required("quizzes.manage", "assessments.manage")
def admin_add_question(quiz_id: str):
    qoid = parse_object_id(quiz_id)
    if qoid is None:
        return error_response("Invalid quiz ID.", status=400, code="INVALID_ID")

    db = get_db()
    quiz_doc = db.quizzes.find_one({"_id": qoid})
    if not quiz_doc:
        return error_response("Quiz not found.", status=404, code="NOT_FOUND")
    if not _can_manage_entity(quiz_doc, g.current_user):
        return error_response("Only the assigned quiz manager or Administrator can add questions.", status=403, code="OWNERSHIP_FORBIDDEN")

    body = request.get_json(silent=True) or {}
    prompt = str(body.get("prompt", "")).strip()
    options = body.get("options", [])
    if len(prompt) < 5:
        return error_response("Question prompt must be at least 5 characters.", status=400, code="VALIDATION_ERROR")
    if not isinstance(options, list) or len(options) < 2:
        return error_response("At least 2 answer options are required.", status=400, code="VALIDATION_ERROR")

    clean_options = [str(opt).strip() for opt in options if str(opt).strip()]
    if len(clean_options) < 2:
        return error_response("Provide non-empty answer options.", status=400, code="VALIDATION_ERROR")

    correct_idx = int(body.get("correct_option_index", 0))
    if correct_idx < 0 or correct_idx >= len(clean_options):
        return error_response("correct_option_index is out of bounds.", status=400, code="VALIDATION_ERROR")

    now = utc_now()
    q_doc = {
        "quiz_id": qoid,
        "prompt": prompt[:500],
        "options": clean_options[:6],
        "correct_option_index": correct_idx,
        "explanation": str(body.get("explanation", "")).strip()[:500],
        "marks": max(1, int(body.get("marks", 1) or 1)),
        "order": db.questions.count_documents({"quiz_id": qoid}) + 1,
        "is_demo": False,
        "created_at": now,
    }
    res = db.questions.insert_one(q_doc)
    q_doc["_id"] = res.inserted_id
    return success_response(data={"question": serialize_doc(q_doc)}, message="Question added.", status=201)


@admin_bp.delete("/quizzes/<quiz_id>")
@jwt_required
@any_permission_required("quizzes.manage", "assessments.manage")
def admin_delete_quiz(quiz_id: str):
    qoid = parse_object_id(quiz_id)
    if qoid is None:
        return error_response("Invalid quiz ID.", status=400, code="INVALID_ID")
    db = get_db()
    existing = db.quizzes.find_one({"_id": qoid})
    if not existing:
        return error_response("Quiz not found.", status=404, code="NOT_FOUND")
    if not _can_manage_entity(existing, g.current_user):
        return error_response("Only the assigned quiz manager or Administrator can delete this quiz.", status=403, code="OWNERSHIP_FORBIDDEN")
    db.quizzes.delete_one({"_id": qoid})
    db.questions.delete_many({"quiz_id": qoid})
    return success_response(data={"deleted": True, "id": quiz_id}, message="Quiz deleted.")


@admin_bp.post("/notifications/broadcast")
@jwt_required
@permissions_required("notifications.broadcast")
def admin_broadcast_notification():
    from app.services.notification_service import broadcast_to_active_students

    body = request.get_json(silent=True) or {}
    title = str(body.get("title", "")).strip()
    message = str(body.get("message", "")).strip()
    category = str(body.get("category", "announcement")).strip()
    if len(title) < 3 or len(message) < 5:
        return error_response("Notification title and message are required.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    sent_count = broadcast_to_active_students(db, title=title, message=message, category=category)
    record_audit_log(
        db,
        action="admin.notification_broadcast",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="notifications",
        details={"title": title, "recipients": sent_count},
        ip_address=request.remote_addr,
    )
    return success_response(
        data={"recipients": sent_count, "title": title},
        message=f"Broadcast sent to {sent_count} active student(s).",
        status=201,
    )


@admin_bp.get("/rbac/overview")
@jwt_required
@roles_required(*ADMIN_PORTAL_ROLES)
def admin_rbac_overview():
    db = get_db()
    role = g.current_user.get("role")
    active_sessions_total = db.user_sessions.count_documents({"revoked": False})

    role_counts = {}
    for r in VALID_ROLES:
        role_counts[r] = db.users.count_documents({"role": r})

    users_payload = []
    if role in ("admin", "super_admin"):
        for doc in db.users.find({}).sort("created_at", DESCENDING).limit(100):
            u = serialize_user(doc)
            u["active_sessions"] = db.user_sessions.count_documents(
                {"user_id": doc["_id"], "revoked": False}
            )
            users_payload.append(u)

    ownership_summary = []
    for c in db.courses.find({}).limit(20):
        ownership_summary.append(
            {
                "entity_type": "Course",
                "id": str(c["_id"]),
                "title": c.get("title"),
                "manager_name": c.get("manager_name") or c.get("instructor") or "Unassigned",
                "manager_email": c.get("manager_email") or "",
                "copyright_owner": c.get("copyright_owner") or "CognifyPath Academic Press",
                "license_type": c.get("license_type") or "Institutional Educational License",
                "originality_attested": bool(c.get("originality_attested", True)),
            }
        )
    for q in db.quizzes.find({}).limit(20):
        ownership_summary.append(
            {
                "entity_type": "Quiz",
                "id": str(q["_id"]),
                "title": q.get("title"),
                "manager_name": q.get("manager_name") or "Curriculum Staff",
                "manager_email": q.get("manager_email") or "",
                "copyright_owner": q.get("copyright_owner") or "CognifyPath Academic Press",
                "license_type": q.get("license_type") or "Institutional Assessment License",
                "originality_attested": bool(q.get("originality_attested", True)),
            }
        )
    for cp in db.coding_problems.find({}).limit(20):
        ownership_summary.append(
            {
                "entity_type": "SQL Lab" if cp.get("problem_mode") == "sql" else "Coding Lab",
                "id": str(cp["_id"]),
                "title": cp.get("title"),
                "manager_name": cp.get("manager_name") or "Lab Faculty",
                "manager_email": cp.get("manager_email") or "",
                "copyright_owner": cp.get("copyright_owner") or "CognifyPath Academic Press",
                "license_type": cp.get("license_type") or "Institutional Educational License",
                "originality_attested": bool(cp.get("originality_attested", True)),
            }
        )

    return success_response(
        data={
            "role_labels": ROLE_LABELS,
            "role_permissions": ROLE_PERMISSIONS,
            "permission_groups": PERMISSION_GROUPS,
            "all_assignable_permissions": ALL_ASSIGNABLE_PERMISSIONS,
            "role_counts": role_counts,
            "active_sessions_total": active_sessions_total,
            "users": users_payload,
            "ownership_summary": ownership_summary,
        },
        message="Enterprise RBAC & Governance overview loaded.",
    )


@admin_bp.patch("/users/<user_id>/role")
@jwt_required
@roles_required("super_admin")
def super_admin_assign_role(user_id: str):
    oid = parse_object_id(user_id)
    if oid is None:
        return error_response("Invalid user ID.", status=400, code="INVALID_ID")

    if user_id == g.current_user["id"]:
        return error_response(
            "Super Administrators cannot modify their own institutional role.",
            status=400,
            code="SELF_ROLE_CHANGE_FORBIDDEN",
        )

    body = request.get_json(silent=True) or {}
    new_role = str(body.get("role", "")).strip().lower()
    if new_role not in VALID_ROLES:
        return error_response(
            f"Invalid role. Allowed roles: {', '.join(VALID_ROLES)}.",
            status=400,
            code="VALIDATION_ERROR",
        )

    db = get_db()
    target = find_user_by_id(db, oid)
    if not target:
        return error_response("User account not found.", status=404, code="NOT_FOUND")

    old_role = target.get("role")
    now = utc_now()
    db.users.update_one({"_id": oid}, {"$set": {"role": new_role, "updated_at": now}})
    db.user_sessions.update_many(
        {"user_id": oid, "revoked": False},
        {"$set": {"revoked": True, "revoked_at": now, "revoked_reason": "role_changed"}},
    )
    updated = find_user_by_id(db, oid)

    record_audit_log(
        db,
        action="rbac.role_assigned",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="user",
        target_id=user_id,
        details={"email": target.get("email"), "old_role": old_role, "new_role": new_role},
        ip_address=request.remote_addr,
    )
    return success_response(
        data={"user": serialize_user(updated)},
        message=f"Role updated from {old_role} to {new_role}. Active sessions revoked.",
    )


@admin_bp.patch("/users/<user_id>/permissions")
@jwt_required
@roles_required("super_admin")
def super_admin_delegate_permissions(user_id: str):
    oid = parse_object_id(user_id)
    if oid is None:
        return error_response("Invalid user ID.", status=400, code="INVALID_ID")

    body = request.get_json(silent=True) or {}
    custom_add = body.get("custom_permissions") if "custom_permissions" in body else body.get("granted_permissions", [])
    custom_rev = body.get("revoked_permissions", [])
    if not isinstance(custom_add, list) or not isinstance(custom_rev, list):
        return error_response("custom_permissions and revoked_permissions must be lists.", status=400, code="VALIDATION_ERROR")

    valid_set = set(ALL_ASSIGNABLE_PERMISSIONS)
    clean_add = [str(p).strip() for p in custom_add if str(p).strip() in valid_set]
    clean_rev = [str(p).strip() for p in custom_rev if str(p).strip() in valid_set and str(p).strip() not in clean_add]

    db = get_db()
    target = find_user_by_id(db, oid)
    if not target:
        return error_response("User account not found.", status=404, code="NOT_FOUND")
    if target.get("role") == "super_admin":
        return error_response("Super Administrator permissions are immutable.", status=400, code="VALIDATION_ERROR")

    now = utc_now()
    db.users.update_one(
        {"_id": oid},
        {
            "$set": {
                "custom_permissions": clean_add,
                "revoked_permissions": clean_rev,
                "updated_at": now,
            }
        },
    )
    db.user_sessions.update_many(
        {"user_id": oid, "revoked": False},
        {"$set": {"revoked": True, "revoked_at": now, "revoked_reason": "permissions_updated"}},
    )
    updated = find_user_by_id(db, oid)

    record_audit_log(
        db,
        action="rbac.permissions_delegated",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="user",
        target_id=user_id,
        details={"email": target.get("email"), "custom_permissions": clean_add, "revoked_permissions": clean_rev},
        ip_address=request.remote_addr,
    )
    return success_response(
        data={"user": serialize_user(updated)},
        message="Split access permissions updated and active sessions revoked.",
    )


@admin_bp.post("/users/<user_id>/revoke-sessions")
@jwt_required
@permissions_required("sessions.revoke")
def admin_revoke_user_sessions(user_id: str):
    oid = parse_object_id(user_id)
    if oid is None:
        return error_response("Invalid user ID.", status=400, code="INVALID_ID")

    db = get_db()
    target = find_user_by_id(db, oid)
    if not target:
        return error_response("User account not found.", status=404, code="NOT_FOUND")

    if target.get("role") == "super_admin" and g.current_user.get("role") != "super_admin":
        return error_response(
            "Only a Super Administrator can revoke Super Administrator sessions.",
            status=403,
            code="FORBIDDEN",
        )

    now = utc_now()
    res = db.user_sessions.update_many(
        {"user_id": oid, "revoked": False},
        {"$set": {"revoked": True, "revoked_at": now, "revoked_reason": "admin_revoked"}},
    )

    record_audit_log(
        db,
        action="rbac.sessions_revoked",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="user",
        target_id=user_id,
        details={"email": target.get("email"), "revoked_count": res.modified_count},
        ip_address=request.remote_addr,
    )
    return success_response(
        data={"revoked_count": res.modified_count, "user_id": user_id},
        message=f"Revoked {res.modified_count} active session(s) for {target.get('email')}.",
    )
