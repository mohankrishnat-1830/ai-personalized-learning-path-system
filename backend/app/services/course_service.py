from bson import ObjectId
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError
from app.models.course_model import (
    find_course_by_id,
    list_course_modules,
    list_course_pdfs,
    list_course_topics,
    list_course_videos,
    serialize_course,
)
from app.models.quiz_model import serialize_quiz
from app.models.user_model import record_audit_log, serialize_doc, utc_now
from app.services.auth_service import ServiceError
from app.services.notification_service import create_notification

MAX_VIDEO_PLAYBACK_SPEED = 1.5


def get_course_detail_for_user(db: Database, course_id: str, user_oid: ObjectId) -> dict:
    try:
        course_oid = ObjectId(course_id)
    except Exception as exc:
        raise ServiceError("Invalid course ID.", status=400, code="INVALID_ID") from exc

    course_doc = find_course_by_id(db, course_oid)
    if not course_doc:
        raise ServiceError("Course not found.", status=404, code="NOT_FOUND")

    course = serialize_course(course_doc)
    raw_modules = list_course_modules(db, course_oid)
    topics = list_course_topics(db, course_oid)
    videos = list_course_videos(db, course_oid)
    pdfs = list_course_pdfs(db, course_oid)
    quizzes = [serialize_quiz(q) for q in db.quizzes.find({"course_id": course_oid})]

    # Dynamic counts & genuine feedback rating
    course["modules_count"] = len(raw_modules) if raw_modules else (1 if topics else 0)
    course["topics_count"] = len(topics)
    course["quizzes_count"] = len(quizzes)
    course["enrolled_count"] = db.enrollments.count_documents({"course_id": course_oid})
    reviews = list(db.course_reviews.find({"course_id": course_oid}))
    course["rating_count"] = len(reviews)
    course["rating"] = round(sum(float(r.get("rating", 0)) for r in reviews) / len(reviews), 1) if reviews else None
    my_review = next((r for r in reviews if r.get("user_id") == user_oid), None)
    course["my_rating"] = int(my_review.get("rating")) if my_review else None
    banner_ref = course.get("banner_url") or course.get("cover_image_url") or ""
    course["banner_url"] = banner_ref
    course["cover_image_url"] = banner_ref
    course.setdefault("thumbnail_url", banner_ref)
    course.setdefault("learning_objectives", [])
    course.setdefault("prerequisites", [])
    course.setdefault("short_description", (course.get("description") or "")[:180])

    topic_oids = [ObjectId(t["id"]) for t in topics if t.get("id")]
    coding_cursor = db.coding_problems.find(
        {
            "$or": [
                {"course_id": course_oid},
                {"topic_id": {"$in": topic_oids}} if topic_oids else {"course_id": course_oid},
            ]
        }
    )
    coding_problems = []
    for cp in coding_cursor:
        item = serialize_doc(cp)
        item["id"] = item.pop("_id", "")
        item["test_cases"] = [tc for tc in item.get("test_cases", []) if not tc.get("is_hidden")]
        item.setdefault("scope", "module" if (item.get("module_id") and not item.get("topic_id")) else "topic")
        coding_problems.append(item)
    course["coding_labs_count"] = len(coding_problems)

    enrollment = db.enrollments.find_one({"user_id": user_oid, "course_id": course_oid})
    progress_doc = db.progress.find_one({"user_id": user_oid, "course_id": course_oid}) or {}
    completed_topic_ids = [str(tid) for tid in progress_doc.get("completed_topic_ids", [])]
    video_completed_topic_ids = [str(tid) for tid in progress_doc.get("video_completed_topic_ids", [])]
    quiz_completed_topic_ids = [str(tid) for tid in progress_doc.get("quiz_completed_topic_ids", [])]
    coding_completed_topic_ids = [str(tid) for tid in progress_doc.get("coding_completed_topic_ids", [])]
    reading_completed_topic_ids = [str(tid) for tid in progress_doc.get("reading_completed_topic_ids", [])]
    completed_activity_ids = [str(aid) for aid in progress_doc.get("completed_activity_ids", [])]
    activity_status_map = dict(progress_doc.get("activity_status_map", {}))
    passed_coding_problem_ids = [
        str(pid)
        for pid in db.coding_submissions.distinct(
            "problem_id",
            {"user_id": user_oid, "passed_all": True, "invalidated": {"$ne": True}},
        )
        if pid
    ]
    passed_coding_set = set(passed_coding_problem_ids)
    passed_quiz_map: dict[str, dict] = {}
    for qr in db.quiz_results.find({"user_id": user_oid, "course_id": course_oid, "invalidated": {"$ne": True}}).sort("created_at", -1):
        qid_str = str(qr.get("quiz_id") or "")
        if qid_str and qid_str not in passed_quiz_map:
            passed_quiz_map[qid_str] = {
                "passed": bool(qr.get("passed", True)),
                "accuracy": float(qr.get("accuracy", 0) or 0),
            }

    # Build structured modules list with checkpoint status & sequential module unlocking
    completed_set = set(completed_topic_ids)
    modules_out = []
    assigned_topic_ids: set[str] = set()
    prev_mandatory_module_satisfied = True
    for m_idx, mod in enumerate(raw_modules, start=1):
        mid = mod["id"]
        mod_topics = [t for t in topics if str(t.get("module_id") or "") == mid]
        for t in mod_topics:
            assigned_topic_ids.add(t["id"])
        mod_quizzes = [q for q in quizzes if str(q.get("module_id") or "") == mid and q.get("scope") == "module"]
        mod_labs = [
            cp
            for cp in coding_problems
            if str(cp.get("module_id") or "") == mid and (cp.get("scope") == "module" or not cp.get("topic_id"))
        ]
        mandatory_topics = [t for t in mod_topics if t.get("is_mandatory", True)]
        all_topics_done = bool(mandatory_topics) and all(t["id"] in completed_set for t in mandatory_topics)
        if not mandatory_topics and mod_topics:
            all_topics_done = all(t["id"] in completed_set for t in mod_topics)
        elif not mod_topics:
            all_topics_done = True

        # Checkpoint evaluation
        raw_cp_cfg = mod.get("checkpoint_config") if isinstance(mod.get("checkpoint_config"), dict) else {}
        cp_mode = str(raw_cp_cfg.get("mode") or ("both" if (mod_quizzes and mod_labs) else ("quiz" if mod_quizzes else ("coding_lab" if mod_labs else "none")))).lower()
        cp_mandatory = bool(raw_cp_cfg.get("mandatory", True)) if cp_mode != "none" else False
        cp_passing = int(raw_cp_cfg.get("passing_score", 60) or 60)

        target_quiz_id = raw_cp_cfg.get("quiz_id") or (mod_quizzes[0]["id"] if mod_quizzes else None)
        quiz_attempt = passed_quiz_map.get(str(target_quiz_id)) if target_quiz_id else None
        quiz_passed = bool(quiz_attempt and quiz_attempt["accuracy"] >= cp_passing) if cp_mode in ("quiz", "both") and target_quiz_id else True

        target_lab_ids = [str(x) for x in (raw_cp_cfg.get("coding_problem_ids") or []) if x] or [lb["id"] for lb in mod_labs]
        coding_passed = all(lid in passed_coding_set for lid in target_lab_ids) if cp_mode in ("coding_lab", "both") and target_lab_ids else True

        checkpoint_passed = True if cp_mode == "none" else (quiz_passed and coding_passed)
        module_unlocked = prev_mandatory_module_satisfied
        module_satisfied = all_topics_done and (not cp_mandatory or checkpoint_passed)
        if mod.get("is_mandatory", True):
            prev_mandatory_module_satisfied = prev_mandatory_module_satisfied and module_satisfied

        modules_out.append(
            {
                **mod,
                "order": mod.get("order", m_idx),
                "is_mandatory": bool(mod.get("is_mandatory", True)),
                "topic_ids": [t["id"] for t in mod_topics],
                "topic_count": len(mod_topics),
                "completed_topics_count": sum(1 for t in mod_topics if t["id"] in completed_set),
                "module_quiz": mod_quizzes[0] if mod_quizzes else None,
                "module_coding_labs": mod_labs,
                "is_completed": module_satisfied and (bool(mod_topics) or cp_mode != "none"),
                "is_locked": not module_unlocked,
                "checkpoint_config": {
                    "mode": cp_mode,
                    "mandatory": cp_mandatory,
                    "passing_score": cp_passing,
                    "quiz_id": target_quiz_id,
                    "coding_problem_ids": target_lab_ids,
                },
                "checkpoint_status": {
                    "mode": cp_mode,
                    "mandatory": cp_mandatory,
                    "passing_score": cp_passing,
                    "unlocked": module_unlocked and all_topics_done,
                    "quiz_passed": quiz_passed,
                    "coding_passed": coding_passed,
                    "passed": checkpoint_passed,
                },
            }
        )

    unassigned = [t for t in topics if t["id"] not in assigned_topic_ids]
    if unassigned or not modules_out:
        virtual_id = f"core-{course_id}"
        for t in unassigned:
            t["module_id"] = t.get("module_id") or virtual_id
        modules_out.append(
            {
                "id": virtual_id,
                "course_id": course_id,
                "title": "Module 1: Core Curriculum" if not raw_modules else "Additional Curriculum Topics",
                "description": course.get("description", ""),
                "order": len(modules_out) + 1,
                "is_mandatory": True,
                "is_published": True,
                "topic_ids": [t["id"] for t in unassigned],
                "topic_count": len(unassigned),
                "completed_topics_count": sum(1 for t in unassigned if t["id"] in completed_set),
                "module_quiz": None,
                "module_coding_labs": [],
                "is_completed": bool(unassigned) and all(t["id"] in completed_set for t in unassigned),
                "is_locked": not prev_mandatory_module_satisfied,
                "checkpoint_config": {"mode": "none", "mandatory": False, "passing_score": 60, "quiz_id": None, "coding_problem_ids": []},
                "checkpoint_status": {"mode": "none", "mandatory": False, "passing_score": 60, "unlocked": True, "quiz_passed": True, "coding_passed": True, "passed": True},
            }
        )

    completed_module_ids = [m["id"] for m in modules_out if m.get("is_completed")]
    pending_trigger = db.interview_triggers.find_one(
        {"user_id": user_oid, "course_id": course_oid, "status": "pending"}
    )
    completion_assignment = db.course_completion_assignments.find_one(
        {"user_id": user_oid, "course_id": course_oid}
    )
    completion_eligibility = compute_course_completion_eligibility(db, user_oid, course_oid)
    final_assessment_stages = compute_final_assessment_stages(
        db,
        user_oid=user_oid,
        course_oid=course_oid,
        course_doc=course_doc,
        completion_assignment=completion_assignment,
        completion_eligibility=completion_eligibility,
    )

    return {
        "course": course,
        "modules": modules_out,
        "topics": topics,
        "videos": videos,
        "pdfs": pdfs,
        "quizzes": quizzes,
        "coding_problems": coding_problems,
        "enrollment": serialize_doc(enrollment) if enrollment else None,
        "pending_course_interview": serialize_doc(pending_trigger) if pending_trigger else None,
        "completion_assignment": serialize_doc(completion_assignment) if completion_assignment else None,
        "completion_eligibility": completion_eligibility,
        "final_assessment_stages": final_assessment_stages,
        "progress": {
            "completion_percentage": progress_doc.get("completion_percentage", 0),
            "completed_topic_ids": completed_topic_ids,
            "completed_module_ids": completed_module_ids,
            "video_completed_topic_ids": video_completed_topic_ids,
            "quiz_completed_topic_ids": quiz_completed_topic_ids,
            "coding_completed_topic_ids": coding_completed_topic_ids,
            "reading_completed_topic_ids": reading_completed_topic_ids,
            "completed_activity_ids": completed_activity_ids,
            "activity_status_map": activity_status_map,
            "passed_coding_problem_ids": passed_coding_problem_ids,
            "video_watch_progress": progress_doc.get("video_watch_progress", {}),
            "max_video_speed": MAX_VIDEO_PLAYBACK_SPEED,
            "time_spent_minutes": progress_doc.get("time_spent_minutes", 0),
        },
    }


def compute_final_assessment_stages(
    db: Database,
    user_oid: ObjectId,
    course_oid: ObjectId,
    course_doc: dict,
    completion_assignment: dict | None,
    completion_eligibility: dict,
) -> list[dict]:
    """Compute strict staged final assessment workflow:
    1. Final Mock Quiz -> 2. Final Mock Coding -> 3. AI Interview -> 4. Final Completion -> 5. Certificate.
    """
    cfg = course_doc.get("final_assessment_config") if isinstance(course_doc.get("final_assessment_config"), dict) else {}
    mq_cfg = cfg.get("mock_quiz") if isinstance(cfg.get("mock_quiz"), dict) else {}
    mc_cfg = cfg.get("mock_coding") if isinstance(cfg.get("mock_coding"), dict) else {}
    iv_cfg = cfg.get("ai_interview") if isinstance(cfg.get("ai_interview"), dict) else {}

    mq_enabled = bool(mq_cfg.get("enabled", True))
    mc_enabled = bool(mc_cfg.get("enabled", True))
    iv_enabled = bool(iv_cfg.get("enabled", True))
    cert_enabled = bool(cfg.get("certificate_enabled", True))

    curriculum_ready = bool(
        completion_eligibility.get("all_modules_completed")
        and completion_eligibility.get("quizzes_verified")
        and completion_eligibility.get("labs_verified")
        and completion_eligibility.get("integrity_clear")
    )

    # 1. Final Mock Quiz
    course_mock_id = (completion_assignment or {}).get("assigned_mock_test_id")
    if not course_mock_id:
        m_doc = db.mock_tests.find_one({"course_id": course_oid})
        course_mock_id = str(m_doc["_id"]) if m_doc else None
    mock_query: dict = {"user_id": user_oid, "invalidated": {"$ne": True}}
    if course_mock_id and ObjectId.is_valid(str(course_mock_id)):
        mock_query["mock_test_id"] = ObjectId(str(course_mock_id))
    mock_attempts = list(db.mock_test_attempts.find(mock_query).sort("created_at", -1))
    if not mock_attempts and not course_mock_id:
        mock_attempts = list(db.mock_test_attempts.find({"user_id": user_oid, "invalidated": {"$ne": True}}).sort("created_at", -1))
    mq_passing = int(mq_cfg.get("passing_score", 60) or 60)
    best_mock = max((float(a.get("accuracy", 0) or 0) for a in mock_attempts), default=None)
    mq_done = (not mq_enabled) or (best_mock is not None and (best_mock >= mq_passing or not cfg))

    # 2. Final Mock Coding
    assigned_coding_ids = list((completion_assignment or {}).get("assigned_coding_problem_ids") or [])
    if not assigned_coding_ids and mc_cfg.get("problem_ids"):
        assigned_coding_ids = [str(x) for x in mc_cfg["problem_ids"] if x]
    if not assigned_coding_ids:
        assigned_coding_ids = [
            str(cp["_id"])
            for cp in db.coding_problems.find({"course_id": course_oid, "scope": "module"}, {"_id": 1}).limit(3)
        ]
    coding_passed_count = 0
    for pid in assigned_coding_ids:
        if ObjectId.is_valid(str(pid)):
            if db.coding_submissions.find_one({"user_id": user_oid, "problem_id": ObjectId(str(pid)), "passed_all": True, "invalidated": {"$ne": True}}):
                coding_passed_count += 1
    mc_done = (not mc_enabled) or (bool(assigned_coding_ids) and coding_passed_count >= len(assigned_coding_ids))

    # 3. AI Interview
    iv_sessions = list(
        db.interview_sessions.find(
            {"user_id": user_oid, "course_id": course_oid, "status": "completed"}
        ).sort("created_at", -1)
    )
    iv_passing = int(iv_cfg.get("passing_score", 60) or 60)
    best_iv = max((float(s.get("average_score", 0) or 0) for s in iv_sessions), default=None)
    iv_done = (not iv_enabled) or (best_iv is not None and best_iv >= iv_passing)

    # Sequential stage gating
    mq_status = "skipped" if not mq_enabled else ("completed" if mq_done else ("available" if curriculum_ready else "locked"))
    mc_unlocked = curriculum_ready and mq_done
    mc_status = "skipped" if not mc_enabled else ("completed" if mc_done else ("available" if mc_unlocked else "locked"))
    iv_unlocked = mc_unlocked and mc_done
    iv_status = "skipped" if not iv_enabled else ("completed" if iv_done else ("available" if iv_unlocked else "locked"))

    all_stages_done = curriculum_ready and mq_done and mc_done and iv_done
    cert_doc = completion_eligibility.get("certificate")
    completion_status = "completed" if all_stages_done else "locked"
    cert_status = "skipped" if not cert_enabled else ("completed" if cert_doc else ("available" if completion_eligibility.get("eligible_for_certificate") else "locked"))

    return [
        {
            "key": "final_mock_quiz",
            "order": 1,
            "title": "Final Mock Quiz",
            "enabled": mq_enabled,
            "status": mq_status,
            "passing_score": mq_passing,
            "best_score": best_mock,
            "attempts_count": len(mock_attempts),
            "mock_test_id": course_mock_id,
            "config": mq_cfg,
            "action_url": "/student/mock-tests",
        },
        {
            "key": "final_mock_coding",
            "order": 2,
            "title": "Final Mock Coding Assessment",
            "enabled": mc_enabled,
            "status": mc_status,
            "passing_score": int(mc_cfg.get("passing_score", 60) or 60),
            "passed_count": coding_passed_count,
            "total_count": len(assigned_coding_ids),
            "problem_ids": assigned_coding_ids,
            "primary_problem_id": assigned_coding_ids[0] if assigned_coding_ids else None,
            "action_url": (
                f"/student/coding-lab?courseId={course_oid}&problemId={assigned_coding_ids[0]}"
                if assigned_coding_ids
                else f"/student/coding-lab?courseId={course_oid}"
            ),
        },
        {
            "key": "ai_interview",
            "order": 3,
            "title": "AI Interview",
            "enabled": iv_enabled,
            "status": iv_status,
            "passing_score": iv_passing,
            "best_score": best_iv,
            "sessions_count": len(iv_sessions),
            "question_count": int(iv_cfg.get("question_count", 3) or 3),
            "action_url": f"/student/ai-interview?courseId={course_oid}",
        },
        {
            "key": "final_completion",
            "order": 4,
            "title": "Final Completion",
            "enabled": True,
            "status": completion_status,
            "action_url": f"/student/courses/{course_oid}",
        },
        {
            "key": "certificate",
            "order": 5,
            "title": "Certificate Generation",
            "enabled": cert_enabled,
            "status": cert_status,
            "credential_code": (cert_doc or {}).get("credential_code"),
            "action_url": f"/student/courses/{course_oid}",
        },
    ]


def compute_course_completion_eligibility(db: Database, user_oid: ObjectId, course_oid: ObjectId) -> dict:
    """Verify modules, quizzes, coding labs, mock test requirement, and zero unresolved proctoring flags."""
    total_topics = db.topics.count_documents({"course_id": course_oid})
    progress_doc = db.progress.find_one({"user_id": user_oid, "course_id": course_oid}) or {}
    completed_topic_ids = [str(tid) for tid in progress_doc.get("completed_topic_ids", [])]
    completion_pct = float(progress_doc.get("completion_percentage", 0) or 0)
    all_modules_completed = (total_topics == 0 and completion_pct >= 100.0) or (
        total_topics > 0 and len(completed_topic_ids) >= total_topics
    )

    course_quizzes = list(db.quizzes.find({"course_id": course_oid}, {"_id": 1, "title": 1, "topic_id": 1}))
    quiz_ids = [q["_id"] for q in course_quizzes]
    quiz_id_strs = [str(qid) for qid in quiz_ids]

    course_labs = list(
        db.coding_problems.find(
            {
                "$or": [
                    {"course_id": course_oid, "auto_assigned": {"$ne": True}},
                    {
                        "topic_id": {"$in": [ObjectId(t) for t in completed_topic_ids if ObjectId.is_valid(t)]},
                        "auto_assigned": {"$ne": True},
                    },
                ]
            },
            {"_id": 1, "title": 1},
        )
    )
    lab_ids = [lb["_id"] for lb in course_labs]
    lab_id_strs = [str(lid) for lid in lab_ids]

    quizzes_verified = True
    if quiz_ids:
        for qid in quiz_ids:
            valid_pass = db.quiz_results.find_one(
                {"user_id": user_oid, "quiz_id": qid, "invalidated": {"$ne": True}},
                sort=[("created_at", -1)],
            )
            if not valid_pass:
                quizzes_verified = False
                break

    labs_verified = True
    if lab_ids:
        for lid in lab_ids:
            valid_lab = db.coding_submissions.find_one(
                {"user_id": user_oid, "problem_id": lid, "passed_all": True, "invalidated": {"$ne": True}}
            )
            if not valid_lab:
                labs_verified = False
                break

    valid_mocks_count = db.mock_test_attempts.count_documents({"user_id": user_oid, "invalidated": {"$ne": True}})
    mock_tests_verified = valid_mocks_count >= 1

    # Inspect proctoring sessions associated with this course or its assessments
    proc_query = {
        "user_id": user_oid,
        "$or": [
            {"course_id": str(course_oid)},
            {"reference_id": {"$in": quiz_id_strs + lab_id_strs}},
        ],
    }
    proc_sessions = list(db.proctoring_sessions.find(proc_query).sort("created_at", -1))
    # Track latest status per reference_id so a clean retake clears a previous invalidated/terminated run
    latest_by_ref: dict[str, dict] = {}
    unresolved_sessions = []
    for ps in proc_sessions:
        ref_key = f"{ps.get('assessment_type')}:{ps.get('reference_id') or ps['_id']}"
        if ref_key not in latest_by_ref:
            latest_by_ref[ref_key] = ps
            st = ps.get("status")
            risk = ps.get("risk_classification", "Normal")
            if st in ("flagged_terminated", "invalidated_by_admin") or (
                risk == "High Risk" and st not in ("cleared_by_admin",)
            ):
                unresolved_sessions.append(
                    {
                        "session_id": str(ps["_id"]),
                        "assessment_title": ps.get("assessment_title", "Assessment"),
                        "status": st,
                        "risk_classification": risk,
                    }
                )

    invalidated_attempts = (
        db.quiz_results.count_documents({"user_id": user_oid, "course_id": course_oid, "invalidated": True})
        + db.coding_submissions.count_documents({"user_id": user_oid, "problem_id": {"$in": lab_ids}, "invalidated": True})
    )
    integrity_clear = len(unresolved_sessions) == 0

    blocking_reasons: list[str] = []
    if not all_modules_completed:
        blocking_reasons.append("Complete all course modules and topics first.")
    if not quizzes_verified:
        blocking_reasons.append("Submit all required course quizzes with valid (non-invalidated) attempts.")
    if not labs_verified:
        blocking_reasons.append("Complete and pass all linked coding/SQL lab assessments.")
    if not integrity_clear:
        blocking_reasons.append(
            f"Resolve {len(unresolved_sessions)} flagged/terminated proctoring session(s) via instructor review or clean retake."
        )
    if not mock_tests_verified:
        blocking_reasons.append("Complete at least one valid proctored Mock Test for verified certification.")

    cert_doc = db.certificates.find_one({"user_id": user_oid, "course_id": course_oid})
    course_doc = find_course_by_id(db, course_oid) or {}
    final_cfg = course_doc.get("final_assessment_config")
    final_stages_verified = True
    if isinstance(final_cfg, dict):
        mc_cfg = final_cfg.get("mock_coding") if isinstance(final_cfg.get("mock_coding"), dict) else {}
        iv_cfg = final_cfg.get("ai_interview") if isinstance(final_cfg.get("ai_interview"), dict) else {}
        if mc_cfg.get("enabled"):
            # Must pass at least the capstone / module coding lab(s)
            cap_ids = [
                ObjectId(str(x))
                for x in (mc_cfg.get("problem_ids") or [])
                if ObjectId.is_valid(str(x))
            ] or [
                cp["_id"]
                for cp in db.coding_problems.find({"course_id": course_oid, "scope": "module"}, {"_id": 1}).limit(3)
            ]
            for cid_obj in cap_ids:
                if not db.coding_submissions.find_one({"user_id": user_oid, "problem_id": cid_obj, "passed_all": True, "invalidated": {"$ne": True}}):
                    final_stages_verified = False
                    blocking_reasons.append("Complete and pass the Final Mock Coding Assessment.")
                    break
        if iv_cfg.get("enabled"):
            iv_passing = int(iv_cfg.get("passing_score", 60) or 60)
            iv_done = db.interview_sessions.find_one(
                {
                    "user_id": user_oid,
                    "course_id": course_oid,
                    "status": "completed",
                    "average_score": {"$gte": iv_passing},
                }
            )
            if not iv_done:
                final_stages_verified = False
                blocking_reasons.append(f"Complete the course AI Interview with >= {iv_passing}% score.")

    eligible_for_interview = all_modules_completed and quizzes_verified and labs_verified and integrity_clear
    eligible_for_certificate = eligible_for_interview and mock_tests_verified and final_stages_verified

    return {
        "all_modules_completed": all_modules_completed,
        "quizzes_verified": quizzes_verified,
        "labs_verified": labs_verified,
        "mock_tests_verified": mock_tests_verified,
        "valid_mock_tests_count": valid_mocks_count,
        "integrity_clear": integrity_clear,
        "unresolved_proctoring_flags": len(unresolved_sessions),
        "unresolved_sessions": unresolved_sessions,
        "invalidated_attempts": invalidated_attempts,
        "eligible_for_interview": eligible_for_interview,
        "eligible_for_certificate": eligible_for_certificate,
        "blocking_reasons": blocking_reasons,
        "certificate": serialize_doc(cert_doc) if cert_doc else None,
    }


def issue_course_certificate(db: Database, user_oid: ObjectId, user_doc: dict, course_id: str) -> dict:
    from hashlib import sha256

    try:
        course_oid = ObjectId(course_id)
    except Exception as exc:
        raise ServiceError("Invalid course ID.", status=400, code="INVALID_ID") from exc

    course_doc = find_course_by_id(db, course_oid)
    if not course_doc:
        raise ServiceError("Course not found.", status=404, code="NOT_FOUND")

    eligibility = compute_course_completion_eligibility(db, user_oid, course_oid)
    if not eligibility["eligible_for_certificate"]:
        raise ServiceError(
            "Course certificate blocked: " + " ".join(eligibility["blocking_reasons"]),
            status=403,
            code="CERTIFICATE_ELIGIBILITY_BLOCKED",
        )

    existing = db.certificates.find_one({"user_id": user_oid, "course_id": course_oid})
    if existing:
        return serialize_doc(existing)

    now = utc_now()
    digest = sha256(f"{user_oid}:{course_oid}:{now.isoformat()}".encode("utf-8")).hexdigest().upper()[:10]
    cert_doc = {
        "user_id": user_oid,
        "course_id": course_oid,
        "title": f"{course_doc.get('title', 'Course')} — Verified Completion Certificate",
        "issuer": "CognifyPath Academic Systems",
        "recipient_name": user_doc.get("full_name", "Scholar"),
        "credential_code": f"COG-CERT-{digest}",
        "issued_at": now,
        "is_demo": False,
    }
    res = db.certificates.insert_one(cert_doc)
    cert_doc["_id"] = res.inserted_id

    create_notification(
        db,
        user_oid=user_oid,
        title=f"Certificate Issued: {course_doc.get('title', 'Course')}",
        message=f"Verified Credential {cert_doc['credential_code']} has been added to your Academic Portfolio.",
        category="certificate",
    )
    record_audit_log(
        db,
        action="course.certificate_issued",
        actor_id=str(user_oid),
        actor_email=user_doc.get("email", ""),
        actor_role="student",
        target_type="course",
        target_id=course_id,
        details={"credential_code": cert_doc["credential_code"]},
    )
    return serialize_doc(cert_doc)


def enroll_student_in_course(
    db: Database,
    user_oid: ObjectId,
    user_email: str,
    course_id: str,
    ip_address: str | None = None,
) -> dict:
    try:
        course_oid = ObjectId(course_id)
    except Exception as exc:
        raise ServiceError("Invalid course ID.", status=400, code="INVALID_ID") from exc

    course_doc = find_course_by_id(db, course_oid)
    if not course_doc:
        raise ServiceError("Course not found.", status=404, code="NOT_FOUND")

    if db.enrollments.find_one({"user_id": user_oid, "course_id": course_oid}):
        raise ServiceError("You are already enrolled in this course.", status=409, code="ALREADY_ENROLLED")

    now = utc_now()
    enrollment_doc = {
        "user_id": user_oid,
        "course_id": course_oid,
        "progress_percentage": 0,
        "status": "in_progress",
        "is_demo": False,
        "created_at": now,
        "updated_at": now,
    }
    try:
        res = db.enrollments.insert_one(enrollment_doc)
    except DuplicateKeyError as exc:
        raise ServiceError("You are already enrolled in this course.", status=409, code="ALREADY_ENROLLED") from exc

    db.progress.update_one(
        {"user_id": user_oid, "course_id": course_oid},
        {
            "$setOnInsert": {
                "user_id": user_oid,
                "course_id": course_oid,
                "completed_topic_ids": [],
                "video_completed_topic_ids": [],
                "quiz_completed_topic_ids": [],
                "coding_completed_topic_ids": [],
                "video_watch_progress": {},
                "completion_percentage": 0,
                "time_spent_minutes": 0,
                "created_at": now,
            },
            "$set": {"updated_at": now},
        },
        upsert=True,
    )

    create_notification(
        db,
        user_oid=user_oid,
        title=f"Enrolled: {course_doc.get('title', 'Course')}",
        message="Follow the sequential mastery path: Watch lecture (max 1.5x) → Pass Topic Quiz → Complete Coding Lab.",
        category="course",
    )

    record_audit_log(
        db,
        action="course.enrolled",
        actor_id=str(user_oid),
        actor_email=user_email,
        actor_role="student",
        target_type="course",
        target_id=course_id,
        details={"course_title": course_doc.get("title")},
        ip_address=ip_address,
    )

    enrollment_doc["_id"] = res.inserted_id
    serialized = serialize_doc(enrollment_doc)
    serialized["id"] = serialized.pop("_id")
    return serialized


def assign_course_completion_assessments(
    db: Database,
    user_oid: ObjectId,
    course_oid: ObjectId,
    course_doc: dict,
    now,
) -> dict:
    """Auto-assign Coding Lab, Mock Test, and AI Interview upon 100% course completion."""
    course_title = course_doc.get("title", "Course")
    category = course_doc.get("category", "Technical")
    difficulty = course_doc.get("difficulty", "Moderate")
    skills = list(course_doc.get("skills") or [])

    # 1. Assign Capstone Coding Lab(s) (prefer module checkpoints, else course problems, else create 1 capstone)
    coding_docs = list(db.coding_problems.find({"course_id": course_oid, "scope": "module"}, {"_id": 1, "title": 1}).limit(3))
    if not coding_docs:
        coding_docs = list(db.coding_problems.find({"course_id": course_oid}, {"_id": 1, "title": 1}).limit(3))
    if not coding_docs:
        cap_doc = {
            "title": f"{course_title} — Capstone Coding Assessment",
            "description": f"Summarize and process comma-separated numeric scores for {course_title} and print count, max, and average rounded to 1 decimal.",
            "topic": skills[0] if skills else category,
            "difficulty": difficulty,
            "problem_mode": "code",
            "scope": "module",
            "course_id": course_oid,
            "course_title": course_title,
            "topic_id": None,
            "topic_title": "",
            "supported_languages": ["python", "javascript"],
            "constraints": "Input: space/comma separated integers on one line.",
            "marks": 100,
            "starter_code": {
                "python": "import sys\nvals = [int(x) for x in sys.stdin.read().replace(',', ' ').split()]\n# print max\n",
                "javascript": "const fs = require('fs');\nconst vals = fs.readFileSync(0, 'utf8').replace(/,/g, ' ').trim().split(/\\s+/).map(Number);\n",
            },
            "test_cases": [
                {"input": "10 25 18", "expected_output": "25", "is_hidden": False},
                {"input": "4 99 42", "expected_output": "99", "is_hidden": True},
            ],
            "is_demo": False,
            "auto_assigned": True,
            "created_at": now,
            "updated_at": now,
        }
        ins_cp = db.coding_problems.insert_one(cap_doc)
        coding_docs = [{"_id": ins_cp.inserted_id, "title": cap_doc["title"]}]

    assigned_coding_ids = [str(d["_id"]) for d in coding_docs]
    primary_coding_id = assigned_coding_ids[0] if assigned_coding_ids else None
    primary_coding_title = coding_docs[0].get("title", "Course Coding Lab") if coding_docs else "Coding Lab"

    # 2. Assign / Auto-Provision Course Completion Mock Test
    mock_doc = db.mock_tests.find_one({"course_id": course_oid})
    if not mock_doc:
        course_quiz_ids = [q["_id"] for q in db.quizzes.find({"course_id": course_oid}, {"_id": 1})]
        mock_questions = []
        if course_quiz_ids:
            for q_idx, qdoc in enumerate(db.questions.find({"quiz_id": {"$in": course_quiz_ids}}).limit(8), start=1):
                mock_questions.append(
                    {
                        "id": str(qdoc["_id"]),
                        "prompt": qdoc.get("prompt", f"Question {q_idx}"),
                        "options": qdoc.get("options", ["Option A", "Option B"]),
                        "correct_option_index": int(qdoc.get("correct_option_index", 0) or 0),
                        "explanation": qdoc.get("explanation", "Core concept from course curriculum."),
                    }
                )
        if not mock_questions:
            skill_focus = skills[0] if skills else course_title
            mock_questions = [
                {
                    "id": f"cap_{course_oid}_1",
                    "prompt": f"Which engineering practice most directly improves maintainability in {skill_focus}?",
                    "options": [
                        "Modular decomposition with automated verification tests",
                        "Duplicating logic across scripts without contracts",
                        "Skipping boundary validation in production",
                        "Hardcoding secrets in source control",
                    ],
                    "correct_option_index": 0,
                    "explanation": "Modular design with automated tests ensures correctness and safe iteration.",
                },
                {
                    "id": f"cap_{course_oid}_2",
                    "prompt": f"When evaluating solutions built in {course_title}, what should be verified first?",
                    "options": [
                        "Variable naming style only",
                        "Correctness on edge cases alongside time/space complexity",
                        "Ignoring hidden test inputs",
                        "Disabling error handling",
                    ],
                    "correct_option_index": 1,
                    "explanation": "Edge-case correctness and complexity bounds determine production reliability.",
                },
            ]
        mock_insert = {
            "title": f"{course_title} — Completion Mock Test",
            "model_type": "Course Capstone",
            "subject": category,
            "difficulty": difficulty,
            "skills": skills[:6],
            "course_id": course_oid,
            "duration_minutes": 20,
            "questions": mock_questions,
            "is_demo": False,
            "auto_assigned": True,
            "created_at": now,
            "updated_at": now,
        }
        ins_m = db.mock_tests.insert_one(mock_insert)
        mock_doc = {**mock_insert, "_id": ins_m.inserted_id}

    assigned_mock_id = str(mock_doc["_id"])
    assigned_mock_title = mock_doc.get("title", f"{course_title} Mock Test")

    # 3. Assign Course-Completion AI Interview Trigger
    db.interview_triggers.update_one(
        {"user_id": user_oid, "course_id": course_oid},
        {
            "$setOnInsert": {
                "user_id": user_oid,
                "course_id": course_oid,
                "course_title": course_title,
                "category": category or "Technical",
                "skills": skills,
                "trigger_type": "auto_course_completion",
                "status": "pending",
                "session_id": None,
                "created_at": now,
            },
            "$set": {"updated_at": now},
        },
        upsert=True,
    )
    trig_doc = db.interview_triggers.find_one({"user_id": user_oid, "course_id": course_oid})

    # 4. Record unified course_completion_assignments bundle in MongoDB
    assignment_set = {
        "user_id": user_oid,
        "course_id": course_oid,
        "course_title": course_title,
        "assigned_coding_problem_id": primary_coding_id,
        "assigned_coding_problem_title": primary_coding_title,
        "assigned_coding_problem_ids": assigned_coding_ids,
        "assigned_mock_test_id": assigned_mock_id,
        "assigned_mock_test_title": assigned_mock_title,
        "assigned_interview_trigger_id": str(trig_doc["_id"]) if trig_doc else None,
        "status": "assigned",
        "updated_at": now,
    }
    db.course_completion_assignments.update_one(
        {"user_id": user_oid, "course_id": course_oid},
        {"$set": assignment_set, "$setOnInsert": {"created_at": now}},
        upsert=True,
    )
    saved = db.course_completion_assignments.find_one({"user_id": user_oid, "course_id": course_oid})
    return serialize_doc(saved) or assignment_set


def _recompute_completion(db: Database, user_oid: ObjectId, course_oid: ObjectId, completed_ids: list, now):
    total_topics = max(1, db.topics.count_documents({"course_id": course_oid}))
    completion_pct = round((len(completed_ids) / total_topics) * 100, 1)
    new_status = "completed" if completion_pct >= 100.0 else "in_progress"
    enrollment = db.enrollments.find_one({"user_id": user_oid, "course_id": course_oid})
    if enrollment:
        was_completed = enrollment.get("status") == "completed"
        db.enrollments.update_one(
            {"_id": enrollment["_id"]},
            {"$set": {"progress_percentage": completion_pct, "status": new_status, "updated_at": now}},
        )
        if new_status == "completed" and not was_completed:
            course_doc = find_course_by_id(db, course_oid) or {}
            course_title = course_doc.get("title", "Course")
            elig = compute_course_completion_eligibility(db, user_oid, course_oid)
            if elig.get("integrity_clear", True):
                assign_course_completion_assessments(db, user_oid, course_oid, course_doc, now)
                create_notification(
                    db,
                    user_oid=user_oid,
                    title=f"Course Completed: {course_title}",
                    message="All modules completed! Your Capstone Coding Lab, Course Mock Test, and AI Voice Interview have been auto-assigned.",
                    category="interview",
                    link=f"/student/courses/{course_oid}",
                )
            else:
                create_notification(
                    db,
                    user_oid=user_oid,
                    title=f"Verification Hold: {course_title}",
                    message="Modules completed, but unresolved proctoring flags must be cleared before final evaluation or certification.",
                    category="proctoring",
                )
    return completion_pct, new_status


def record_video_watch_progress(
    db: Database,
    user_oid: ObjectId,
    user_email: str,
    course_id: str,
    topic_id: str,
    watch_percentage: float,
    playback_rate: float = 1.0,
    minutes_spent: int = 0,
    ip_address: str | None = None,
) -> dict:
    try:
        course_oid = ObjectId(course_id)
        topic_oid = ObjectId(topic_id)
    except Exception as exc:
        raise ServiceError("Invalid course or topic ID.", status=400, code="INVALID_ID") from exc

    enrollment = db.enrollments.find_one({"user_id": user_oid, "course_id": course_oid})
    if not enrollment:
        raise ServiceError("Enroll in this course before recording lecture progress.", status=403, code="NOT_ENROLLED")

    topic_doc = db.topics.find_one({"_id": topic_oid, "course_id": course_oid})
    if not topic_doc:
        raise ServiceError("Topic does not belong to this course.", status=404, code="TOPIC_NOT_FOUND")

    clamped_speed = min(MAX_VIDEO_PLAYBACK_SPEED, max(0.5, float(playback_rate or 1.0)))
    pct = max(0.0, min(100.0, round(float(watch_percentage or 0), 1)))
    video_done = pct >= 90.0

    now = utc_now()
    progress_doc = db.progress.find_one({"user_id": user_oid, "course_id": course_oid}) or {}
    video_ids = list(progress_doc.get("video_completed_topic_ids", []))
    if video_done and topic_oid not in video_ids:
        video_ids.append(topic_oid)

    watch_map = dict(progress_doc.get("video_watch_progress", {}))
    watch_map[topic_id] = max(float(watch_map.get(topic_id, 0)), pct)

    completed_ids = list(progress_doc.get("completed_topic_ids", []))
    quiz_ids = list(progress_doc.get("quiz_completed_topic_ids", []))
    coding_ids = list(progress_doc.get("coding_completed_topic_ids", []))
    completed_activity_ids = [str(x) for x in progress_doc.get("completed_activity_ids", [])]

    if video_done and _topic_is_satisfied_by_progress(db, topic_oid, video_ids, quiz_ids, coding_ids, completed_activity_ids):
        if topic_oid not in completed_ids:
            completed_ids.append(topic_oid)

    prev_minutes = int(progress_doc.get("time_spent_minutes", 0))
    total_minutes = prev_minutes + max(0, min(120, int(minutes_spent or 0)))

    completion_pct, new_status = _recompute_completion(db, user_oid, course_oid, completed_ids, now)

    db.progress.update_one(
        {"user_id": user_oid, "course_id": course_oid},
        {
            "$set": {
                "video_completed_topic_ids": video_ids,
                "video_watch_progress": watch_map,
                "completed_topic_ids": completed_ids,
                "completion_percentage": completion_pct,
                "time_spent_minutes": total_minutes,
                "last_topic_id": topic_oid,
                "last_video_speed": clamped_speed,
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )

    if video_done:
        record_audit_log(
            db,
            action="progress.video_completed",
            actor_id=str(user_oid),
            actor_email=user_email,
            actor_role="student",
            target_type="topic",
            target_id=topic_id,
            details={"course_id": course_id, "watch_percentage": pct, "playback_rate": clamped_speed},
            ip_address=ip_address,
        )

    return {
        "course_id": course_id,
        "topic_id": topic_id,
        "video_completed": video_done,
        "watch_percentage": watch_map[topic_id],
        "max_video_speed": MAX_VIDEO_PLAYBACK_SPEED,
        "video_completed_topic_ids": [str(tid) for tid in video_ids],
        "completed_topic_ids": [str(tid) for tid in completed_ids],
        "completion_percentage": completion_pct,
        "status": new_status,
        "time_spent_minutes": total_minutes,
    }


def _topic_is_satisfied_by_progress(
    db: Database,
    topic_oid: ObjectId,
    video_ids: list,
    quiz_ids: list,
    coding_ids: list,
    completed_activity_ids: list[str],
) -> bool:
    topic_doc = db.topics.find_one({"_id": topic_oid}) or {}
    activities = topic_doc.get("activities") or []
    if isinstance(activities, list) and len(activities) > 0:
        mandatory_acts = [a for a in activities if isinstance(a, dict) and a.get("mandatory", True)]
        if not mandatory_acts:
            return True
        done_act_set = set(str(x) for x in completed_activity_ids)
        for act in mandatory_acts:
            aid = str(act.get("id") or "")
            atype = str(act.get("type") or "").lower()
            if aid in done_act_set:
                continue
            if atype == "video" and topic_oid in video_ids:
                continue
            if atype == "quiz" and topic_oid in quiz_ids:
                continue
            if atype == "coding_lab" and topic_oid in coding_ids:
                continue
            return False
        return True

    has_quiz = db.quizzes.count_documents({"topic_id": topic_oid}) > 0
    has_lab = db.coding_problems.count_documents({"topic_id": topic_oid}) > 0
    return (not has_quiz or topic_oid in quiz_ids) and (not has_lab or topic_oid in coding_ids)


def record_activity_completion(
    db: Database,
    user_oid: ObjectId,
    user_email: str,
    course_id: str,
    topic_id: str,
    activity_id: str,
    status: str = "completed",
    minutes_spent: int = 5,
    ip_address: str | None = None,
) -> dict:
    try:
        course_oid = ObjectId(course_id)
        topic_oid = ObjectId(topic_id)
    except Exception as exc:
        raise ServiceError("Invalid course or topic ID.", status=400, code="INVALID_ID") from exc

    if not activity_id or not str(activity_id).strip():
        raise ServiceError("activity_id is required.", status=400, code="VALIDATION_ERROR")

    enrollment = db.enrollments.find_one({"user_id": user_oid, "course_id": course_oid})
    if not enrollment:
        raise ServiceError("Enroll in this course before recording progress.", status=403, code="NOT_ENROLLED")

    topic_doc = db.topics.find_one({"_id": topic_oid, "course_id": course_oid})
    if not topic_doc:
        raise ServiceError("Topic does not belong to this course.", status=404, code="TOPIC_NOT_FOUND")

    clean_status = status if status in ("completed", "in_progress", "failed") else "completed"
    now = utc_now()
    progress_doc = db.progress.find_one({"user_id": user_oid, "course_id": course_oid}) or {}
    completed_activity_ids = [str(x) for x in progress_doc.get("completed_activity_ids", [])]
    status_map = dict(progress_doc.get("activity_status_map", {}))
    status_map[activity_id] = clean_status
    if clean_status == "completed" and activity_id not in completed_activity_ids:
        completed_activity_ids.append(activity_id)
    elif clean_status != "completed" and activity_id in completed_activity_ids:
        completed_activity_ids.remove(activity_id)

    reading_ids = list(progress_doc.get("reading_completed_topic_ids", []))
    if clean_status == "completed" and topic_oid not in reading_ids:
        reading_ids.append(topic_oid)

    video_ids = list(progress_doc.get("video_completed_topic_ids", []))
    quiz_ids = list(progress_doc.get("quiz_completed_topic_ids", []))
    coding_ids = list(progress_doc.get("coding_completed_topic_ids", []))
    completed_ids = list(progress_doc.get("completed_topic_ids", []))

    if _topic_is_satisfied_by_progress(db, topic_oid, video_ids, quiz_ids, coding_ids, completed_activity_ids):
        if topic_oid not in completed_ids:
            completed_ids.append(topic_oid)

    prev_minutes = int(progress_doc.get("time_spent_minutes", 0))
    total_minutes = prev_minutes + max(0, min(180, int(minutes_spent or 0)))
    completion_pct, new_status = _recompute_completion(db, user_oid, course_oid, completed_ids, now)

    db.progress.update_one(
        {"user_id": user_oid, "course_id": course_oid},
        {
            "$set": {
                "completed_activity_ids": completed_activity_ids,
                "activity_status_map": status_map,
                "reading_completed_topic_ids": reading_ids,
                "completed_topic_ids": completed_ids,
                "completion_percentage": completion_pct,
                "time_spent_minutes": total_minutes,
                "last_topic_id": topic_oid,
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )

    record_audit_log(
        db,
        action="progress.activity_updated",
        actor_id=str(user_oid),
        actor_email=user_email,
        actor_role="student",
        target_type="activity",
        target_id=activity_id,
        details={"course_id": course_id, "topic_id": topic_id, "status": clean_status},
        ip_address=ip_address,
    )
    return {
        "course_id": course_id,
        "topic_id": topic_id,
        "activity_id": activity_id,
        "activity_status": clean_status,
        "completed_activity_ids": completed_activity_ids,
        "activity_status_map": status_map,
        "completed_topic_ids": [str(tid) for tid in completed_ids],
        "completion_percentage": completion_pct,
        "status": new_status,
        "time_spent_minutes": total_minutes,
    }


def mark_topic_step_completed(
    db: Database,
    user_oid: ObjectId,
    course_oid: ObjectId,
    topic_oid: ObjectId,
    step: str,  # 'quiz' | 'coding'
) -> None:
    if not course_oid or not topic_oid:
        return
    now = utc_now()
    progress_doc = db.progress.find_one({"user_id": user_oid, "course_id": course_oid}) or {}
    video_ids = list(progress_doc.get("video_completed_topic_ids", []))
    quiz_ids = list(progress_doc.get("quiz_completed_topic_ids", []))
    coding_ids = list(progress_doc.get("coding_completed_topic_ids", []))
    completed_ids = list(progress_doc.get("completed_topic_ids", []))
    completed_activity_ids = [str(x) for x in progress_doc.get("completed_activity_ids", [])]

    if step == "quiz" and topic_oid not in quiz_ids:
        quiz_ids.append(topic_oid)
        if topic_oid not in video_ids:
            video_ids.append(topic_oid)
    elif step == "coding" and topic_oid not in coding_ids:
        coding_ids.append(topic_oid)
        if topic_oid not in video_ids:
            video_ids.append(topic_oid)

    if _topic_is_satisfied_by_progress(db, topic_oid, video_ids, quiz_ids, coding_ids, completed_activity_ids):
        if topic_oid not in completed_ids:
            completed_ids.append(topic_oid)

    completion_pct, _ = _recompute_completion(db, user_oid, course_oid, completed_ids, now)
    db.progress.update_one(
        {"user_id": user_oid, "course_id": course_oid},
        {
            "$set": {
                "video_completed_topic_ids": video_ids,
                "quiz_completed_topic_ids": quiz_ids,
                "coding_completed_topic_ids": coding_ids,
                "completed_topic_ids": completed_ids,
                "completion_percentage": completion_pct,
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now, "time_spent_minutes": 10},
        },
        upsert=True,
    )


def update_topic_progress(
    db: Database,
    user_oid: ObjectId,
    user_email: str,
    course_id: str,
    topic_id: str,
    completed: bool,
    minutes_spent: int = 0,
    ip_address: str | None = None,
) -> dict:
    try:
        course_oid = ObjectId(course_id)
        topic_oid = ObjectId(topic_id)
    except Exception as exc:
        raise ServiceError("Invalid course or topic ID.", status=400, code="INVALID_ID") from exc

    enrollment = db.enrollments.find_one({"user_id": user_oid, "course_id": course_oid})
    if not enrollment:
        raise ServiceError("Enroll in this course before recording progress.", status=403, code="NOT_ENROLLED")

    topic_doc = db.topics.find_one({"_id": topic_oid, "course_id": course_oid})
    if not topic_doc:
        raise ServiceError("Topic does not belong to this course.", status=404, code="TOPIC_NOT_FOUND")

    now = utc_now()
    progress_doc = db.progress.find_one({"user_id": user_oid, "course_id": course_oid})
    completed_ids = list((progress_doc or {}).get("completed_topic_ids", []))
    if completed and topic_oid not in completed_ids:
        completed_ids.append(topic_oid)
    elif not completed and topic_oid in completed_ids:
        completed_ids.remove(topic_oid)

    prev_minutes = int((progress_doc or {}).get("time_spent_minutes", 0))
    total_minutes = prev_minutes + max(0, min(300, int(minutes_spent or 0)))

    completion_pct, new_status = _recompute_completion(db, user_oid, course_oid, completed_ids, now)

    db.progress.update_one(
        {"user_id": user_oid, "course_id": course_oid},
        {
            "$set": {
                "completed_topic_ids": completed_ids,
                "completion_percentage": completion_pct,
                "time_spent_minutes": total_minutes,
                "last_topic_id": topic_oid,
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )

    record_audit_log(
        db,
        action="progress.topic_updated",
        actor_id=str(user_oid),
        actor_email=user_email,
        actor_role="student",
        target_type="topic",
        target_id=topic_id,
        details={"course_id": course_id, "completed": completed, "completion_percentage": completion_pct},
        ip_address=ip_address,
    )

    return {
        "course_id": course_id,
        "topic_id": topic_id,
        "completed": completed,
        "completion_percentage": completion_pct,
        "completed_topic_ids": [str(tid) for tid in completed_ids],
        "status": new_status,
        "time_spent_minutes": total_minutes,
    }
