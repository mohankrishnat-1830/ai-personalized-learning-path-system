from datetime import timedelta
from bson import ObjectId
from flask import Blueprint, g
from pymongo import ASCENDING, DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.user_model import serialize_doc, utc_now
from app.services.rbac_service import ADMIN_PORTAL_ROLES

analytics_bp = Blueprint("analytics", __name__, url_prefix="/analytics")


@analytics_bp.get("/student")
@jwt_required
@roles_required("student")
def get_student_analytics():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])

    topic_perfs = [
        serialize_doc(d)
        for d in db.topic_performance.find({"user_id": user_oid}).sort("accuracy", ASCENDING)
    ]
    quiz_history = [
        {
            "id": str(d["_id"]),
            "title": d.get("quiz_title", "Quiz"),
            "accuracy": float(d.get("accuracy", 0)),
            "score": int(d.get("score", 0)),
            "total_marks": int(d.get("total_marks", 1)),
            "created_at": d.get("created_at").isoformat() if d.get("created_at") else "",
        }
        for d in db.quiz_results.find({"user_id": user_oid, "invalidated": {"$ne": True}}).sort("created_at", ASCENDING).limit(20)
    ]
    mock_history = [
        {
            "id": str(d["_id"]),
            "title": d.get("mock_test_title", "Mock Test"),
            "model_type": d.get("model_type", "Topic-Wise"),
            "accuracy": float(d.get("accuracy", 0)),
            "created_at": d.get("created_at").isoformat() if d.get("created_at") else "",
        }
        for d in db.mock_test_attempts.find({"user_id": user_oid, "invalidated": {"$ne": True}}).sort("created_at", ASCENDING).limit(20)
    ]

    coding_total = db.coding_submissions.count_documents({"user_id": user_oid, "invalidated": {"$ne": True}})
    coding_passed = db.coding_submissions.count_documents({"user_id": user_oid, "passed_all": True, "invalidated": {"$ne": True}})
    coding_pass_rate = round((coding_passed / coding_total) * 100, 1) if coding_total else 0.0

    interview_docs = list(db.interview_sessions.find({"user_id": user_oid}).sort("created_at", DESCENDING).limit(10))
    avg_interview_score = (
        round(sum(float(i.get("average_score", 0)) for i in interview_docs) / len(interview_docs), 1)
        if interview_docs
        else 0.0
    )

    progress_docs = list(db.progress.find({"user_id": user_oid}))
    total_study_minutes = sum(int(p.get("time_spent_minutes", 0)) for p in progress_docs)
    avg_course_completion = (
        round(sum(float(p.get("completion_percentage", 0)) for p in progress_docs) / len(progress_docs), 1)
        if progress_docs
        else 0.0
    )

    latest_pred = db.ml_predictions.find_one({"user_id": user_oid}, sort=[("created_at", DESCENDING)])

    avg_quiz_acc = (
        round(sum(q["accuracy"] for q in quiz_history) / len(quiz_history), 1)
        if quiz_history
        else (
            round(sum(float(t.get("accuracy", 0)) for t in topic_perfs) / len(topic_perfs), 1)
            if topic_perfs
            else 0.0
        )
    )
    avg_mock_acc = (
        round(sum(m["accuracy"] for m in mock_history) / len(mock_history), 1)
        if mock_history
        else 0.0
    )
    streak_days = int(g.current_user.get("learning_streak", 0) or 0)
    consistency_score = min(100.0, round(streak_days * 10 + min(40.0, total_study_minutes / 3.0), 1))

    competency_radar = [
        {"pillar": "Quiz Mastery", "score": avg_quiz_acc, "benchmark": 75},
        {"pillar": "Mock Readiness", "score": avg_mock_acc, "benchmark": 72},
        {"pillar": "Coding Lab", "score": coding_pass_rate, "benchmark": 75},
        {"pillar": "AI Interview", "score": avg_interview_score, "benchmark": 70},
        {"pillar": "Study Consistency", "score": consistency_score, "benchmark": 70},
        {"pillar": "Course Progress", "score": avg_course_completion, "benchmark": 65},
    ]

    coding_verdict_mix = [
        {"name": "Passed All", "value": coding_passed},
        {"name": "Needs Revision", "value": max(0, coding_total - coding_passed)},
    ]

    proc_total = db.proctoring_sessions.count_documents({"user_id": user_oid})
    proc_clean = db.proctoring_sessions.count_documents({"user_id": user_oid, "violation_count": 0})
    proc_terminated = db.proctoring_sessions.count_documents(
        {"user_id": user_oid, "status": {"$in": ["flagged_terminated", "invalidated_by_admin", "terminated"]}}
    )
    proc_flagged = max(0, proc_total - proc_clean - proc_terminated)

    proctoring_summary = {
        "total_sessions": proc_total,
        "clean_sessions": proc_clean,
        "flagged_sessions": proc_flagged,
        "terminated_sessions": proc_terminated,
    }

    return success_response_payload(
        {
            "summary": {
                "total_study_minutes": total_study_minutes,
                "quizzes_completed": len(quiz_history),
                "mock_tests_completed": len(mock_history),
                "coding_submissions": coding_total,
                "coding_passed": coding_passed,
                "coding_pass_rate": coding_pass_rate,
                "avg_interview_score": avg_interview_score,
                "predicted_readiness": (latest_pred or {}).get("predicted_exam_score"),
            },
            "topic_performance": topic_perfs,
            "quiz_trend": quiz_history,
            "mock_trend": mock_history,
            "competency_radar": competency_radar,
            "coding_verdict_mix": coding_verdict_mix,
            "proctoring_summary": proctoring_summary,
            "ml_insights": serialize_doc(latest_pred) if latest_pred else None,
        },
        "Student analytics loaded from MongoDB.",
    )


def success_response_payload(data: dict, message: str):
    from app.utils.response import success_response

    return success_response(data=data, message=message)


@analytics_bp.get("/admin")
@jwt_required
@roles_required(*ADMIN_PORTAL_ROLES)
def get_admin_analytics():
    db = get_db()

    total_students = db.users.count_documents({"role": "student"})
    active_students = db.users.count_documents({"role": "student", "is_active": True})
    total_enrollments = db.enrollments.count_documents({})
    completed_enrollments = db.enrollments.count_documents({"status": "completed"})

    course_breakdown = []
    easy_courses_cnt = 0
    medium_courses_cnt = 0
    advanced_courses_cnt = 0
    published_courses_cnt = 0
    draft_courses_cnt = 0
    all_courses = list(db.courses.find({}).limit(200))
    for c in all_courses:
        coid = c["_id"]
        diff_low = (c.get("difficulty") or "").strip().lower()
        if diff_low in ("easy", "beginner"):
            easy_courses_cnt += 1
        elif diff_low in ("advanced", "hard"):
            advanced_courses_cnt += 1
        else:
            medium_courses_cnt += 1
        is_pub = bool(c.get("is_published", True))
        if is_pub:
            published_courses_cnt += 1
        else:
            draft_courses_cnt += 1

        enr_count = db.enrollments.count_documents({"course_id": coid})
        comp_count = db.enrollments.count_documents({"course_id": coid, "status": "completed"})
        c_quiz_docs = list(db.quiz_results.find({"course_id": coid, "invalidated": {"$ne": True}}, {"accuracy": 1}))
        c_avg_quiz = round(sum(float(q.get("accuracy", 0)) for q in c_quiz_docs) / len(c_quiz_docs), 1) if c_quiz_docs else 0.0
        c_code_total = db.coding_submissions.count_documents({"course_id": coid, "invalidated": {"$ne": True}})
        c_code_pass = db.coding_submissions.count_documents({"course_id": coid, "passed_all": True, "invalidated": {"$ne": True}})
        c_code_rate = round((c_code_pass / c_code_total) * 100, 1) if c_code_total else 0.0
        course_breakdown.append(
            {
                "course_id": str(coid),
                "title": c.get("title", "Course"),
                "category": c.get("category", "General"),
                "difficulty": c.get("difficulty", "Intermediate"),
                "status": "published" if is_pub else "draft",
                "modules_count": db.modules.count_documents({"course_id": coid}),
                "topics_count": db.topics.count_documents({"course_id": coid}),
                "enrollments": enr_count,
                "completed": comp_count,
                "completion_rate": round((comp_count / enr_count) * 100, 1) if enr_count else 0.0,
                "avg_quiz_accuracy": c_avg_quiz,
                "coding_pass_rate": c_code_rate,
            }
        )

    quiz_docs = list(db.quiz_results.find({"invalidated": {"$ne": True}}).limit(200))
    avg_quiz_accuracy = (
        round(sum(float(q.get("accuracy", 0)) for q in quiz_docs) / len(quiz_docs), 1)
        if quiz_docs
        else 0.0
    )

    mock_docs = list(db.mock_test_attempts.find({"invalidated": {"$ne": True}}).limit(200))
    avg_mock_accuracy = (
        round(sum(float(m.get("accuracy", 0)) for m in mock_docs) / len(mock_docs), 1)
        if mock_docs
        else 0.0
    )

    coding_docs = list(db.coding_submissions.find({"invalidated": {"$ne": True}}).limit(300))
    coding_total = db.coding_submissions.count_documents({"invalidated": {"$ne": True}})
    coding_passed = db.coding_submissions.count_documents({"passed_all": True, "invalidated": {"$ne": True}})
    coding_pass_rate = round((coding_passed / coding_total) * 100, 1) if coding_total else 0.0

    # Language distribution across 7 Coding Lab runtimes
    lang_labels = {
        "c": "C",
        "cpp": "C++",
        "java": "Java",
        "javascript": "JavaScript",
        "python": "Python",
        "react": "React",
        "sql": "SQL",
    }
    lang_buckets: dict[str, dict] = {k: {"language": v, "submissions": 0, "passed": 0} for k, v in lang_labels.items()}
    for sub in coding_docs:
        l_key = str(sub.get("language", "python")).lower()
        if l_key not in lang_buckets:
            lang_buckets[l_key] = {"language": l_key.upper(), "submissions": 0, "passed": 0}
        lang_buckets[l_key]["submissions"] += 1
        if sub.get("passed_all"):
            lang_buckets[l_key]["passed"] += 1
    language_distribution = [
        {
            "language": info["language"],
            "submissions": info["submissions"],
            "passed": info["passed"],
            "pass_rate": round((info["passed"] / info["submissions"]) * 100, 1) if info["submissions"] else 0.0,
        }
        for info in lang_buckets.values()
    ]

    # 7-day engagement velocity timeline
    now = utc_now()
    day_buckets = []
    for offset in range(6, -1, -1):
        day_dt = now - timedelta(days=offset)
        day_label = day_dt.strftime("%b %d")
        day_key = day_dt.strftime("%Y-%m-%d")
        q_cnt = sum(1 for q in quiz_docs if q.get("created_at") and q["created_at"].strftime("%Y-%m-%d") == day_key)
        c_cnt = sum(1 for s in coding_docs if s.get("created_at") and s["created_at"].strftime("%Y-%m-%d") == day_key)
        m_cnt = sum(1 for m in mock_docs if m.get("created_at") and m["created_at"].strftime("%Y-%m-%d") == day_key)
        day_buckets.append(
            {
                "date": day_label,
                "quizzes": q_cnt,
                "coding": c_cnt,
                "mocks": m_cnt,
                "total": q_cnt + c_cnt + m_cnt,
            }
        )

    # Manager ownership workload
    staff_docs = list(db.users.find({"role": {"$in": list(ADMIN_PORTAL_ROLES)}}).limit(30))
    manager_workload = []
    for st in staff_docs:
        sid = str(st["_id"])
        courses_cnt = db.courses.count_documents({"managed_by": sid})
        quizzes_cnt = db.quizzes.count_documents({"managed_by": sid})
        labs_cnt = db.coding_problems.count_documents({"managed_by": sid})
        manager_workload.append(
            {
                "manager_name": st.get("full_name", "Staff"),
                "manager_email": st.get("email", ""),
                "role": st.get("role", "instructor"),
                "courses": courses_cnt,
                "quizzes": quizzes_cnt,
                "coding_labs": labs_cnt,
                "total": courses_cnt + quizzes_cnt + labs_cnt,
            }
        )

    weak_agg = list(
        db.weak_topics.aggregate(
            [
                {"$group": {"_id": "$topic_title", "avg_accuracy": {"$avg": "$accuracy"}, "learners": {"$sum": 1}}},
                {"$sort": {"avg_accuracy": 1}},
                {"$limit": 8},
            ]
        )
    )
    institutional_weak_topics = [
        {
            "topic_title": row["_id"],
            "avg_accuracy": round(float(row["avg_accuracy"]), 1),
            "affected_learners": int(row["learners"]),
        }
        for row in weak_agg
    ]

    proc_total = db.proctoring_sessions.count_documents({})
    proc_active = db.proctoring_sessions.count_documents({"status": "active"})
    proc_terminated = db.proctoring_sessions.count_documents({"status": "flagged_terminated"})
    proc_clean = db.proctoring_sessions.count_documents({"status": "completed", "violation_count": 0})
    proc_flagged = max(0, proc_total - proc_active - proc_terminated - proc_clean)

    proctoring_breakdown = [
        {"status": "Clean Completed", "count": proc_clean},
        {"status": "Flagged Completed", "count": proc_flagged},
        {"status": "Live Active", "count": proc_active},
        {"status": "Terminated", "count": proc_terminated},
    ]

    completion_rate = round((completed_enrollments / total_enrollments) * 100, 1) if total_enrollments else 0.0
    integrity_rate = round(((proc_total - proc_terminated) / proc_total) * 100, 1) if proc_total else 100.0

    institutional_radar = [
        {"pillar": "Quiz Mastery", "score": avg_quiz_accuracy, "target": 78},
        {"pillar": "Mock Accuracy", "score": avg_mock_accuracy, "target": 75},
        {"pillar": "Coding Pass", "score": coding_pass_rate, "target": 75},
        {"pillar": "Completion Rate", "score": completion_rate, "target": 70},
        {"pillar": "Exam Integrity", "score": integrity_rate, "target": 95},
    ]

    assessment_mix = [
        {"channel": "Quizzes", "attempts": len(quiz_docs), "avg_score": avg_quiz_accuracy},
        {"channel": "Mock Tests", "attempts": len(mock_docs), "avg_score": avg_mock_accuracy},
        {"channel": "Coding Lab", "attempts": coding_total, "avg_score": coding_pass_rate},
        {
            "channel": "AI Interviews",
            "attempts": db.interview_sessions.count_documents({}),
            "avg_score": round(
                sum(float(i.get("average_score", 0)) for i in db.interview_sessions.find({}).limit(100))
                / max(1, db.interview_sessions.count_documents({})),
                1,
            ),
        },
    ]

    # Real module & topic performance aggregations
    module_performance = []
    for m in db.modules.find({}).limit(40):
        mid = m["_id"]
        coid = m.get("course_id")
        m_topics = list(db.topics.find({"module_id": mid}, {"_id": 1}))
        m_tids = [t["_id"] for t in m_topics]
        m_quiz_res = list(db.quiz_results.find({"module_id": mid, "invalidated": {"$ne": True}}, {"accuracy": 1}))
        if not m_quiz_res and m_tids:
            m_quiz_res = list(db.quiz_results.find({"topic_id": {"$in": m_tids}, "invalidated": {"$ne": True}}, {"accuracy": 1}))
        m_avg_quiz = round(sum(float(q.get("accuracy", 0)) for q in m_quiz_res) / len(m_quiz_res), 1) if m_quiz_res else 0.0
        enr_in_course = db.enrollments.count_documents({"course_id": coid}) if coid else 0
        completed_all_mod = 0
        if coid and m_tids:
            for p in db.progress.find({"course_id": coid}, {"completed_topic_ids": 1}):
                done_set = set(p.get("completed_topic_ids", []))
                if all(tid in done_set for tid in m_tids):
                    completed_all_mod += 1
        c_doc = db.courses.find_one({"_id": coid}, {"title": 1}) if coid else None
        module_performance.append(
            {
                "module_id": str(mid),
                "title": m.get("title", "Module"),
                "course_title": (c_doc or {}).get("title", "Course"),
                "topics_count": len(m_tids),
                "avg_quiz_accuracy": m_avg_quiz,
                "attempts": len(m_quiz_res),
                "completion_rate": round((completed_all_mod / enr_in_course) * 100, 1) if enr_in_course else 0.0,
            }
        )

    topic_perf_agg = list(
        db.topic_performance.aggregate(
            [
                {
                    "$group": {
                        "_id": "$topic_id",
                        "topic_title": {"$first": "$topic_title"},
                        "avg_accuracy": {"$avg": "$accuracy"},
                        "total_attempts": {"$sum": "$attempts"},
                        "learners": {"$sum": 1},
                    }
                },
                {"$sort": {"total_attempts": -1}},
                {"$limit": 20},
            ]
        )
    )
    topic_performance_breakdown = [
        {
            "topic_id": str(r["_id"]),
            "topic_title": r.get("topic_title") or "Topic",
            "avg_accuracy": round(float(r.get("avg_accuracy", 0) or 0), 1),
            "attempts": int(r.get("total_attempts", 0) or 0),
            "learners": int(r.get("learners", 0) or 0),
        }
        for r in topic_perf_agg
    ]

    interview_total = db.interview_sessions.count_documents({})
    interview_completed = db.interview_sessions.count_documents({"status": "completed"})
    iv_docs = list(db.interview_sessions.find({"average_score": {"$ne": None}}, {"average_score": 1}).limit(200))
    avg_iv_score = round(sum(float(i.get("average_score", 0)) for i in iv_docs) / len(iv_docs), 1) if iv_docs else 0.0
    certs_issued = db.certificates.count_documents({})

    return success_response_payload(
        {
            "kpis": {
                "total_students": total_students,
                "active_students": active_students,
                "total_enrollments": total_enrollments,
                "completed_enrollments": completed_enrollments,
                "avg_quiz_accuracy": avg_quiz_accuracy,
                "avg_mock_accuracy": avg_mock_accuracy,
                "coding_submissions": coding_total,
                "coding_pass_rate": coding_pass_rate,
            },
            "course_summary": {
                "total_courses": len(all_courses),
                "published_courses": published_courses_cnt,
                "draft_courses": draft_courses_cnt,
                "by_difficulty": {
                    "easy": easy_courses_cnt,
                    "medium": medium_courses_cnt,
                    "advanced": advanced_courses_cnt,
                },
                "total_enrollments": total_enrollments,
                "completed_enrollments": completed_enrollments,
                "completion_rate": completion_rate,
            },
            "module_performance": module_performance,
            "topic_performance_breakdown": topic_performance_breakdown,
            "final_assessment_performance": {
                "mock_quiz_attempts": len(mock_docs),
                "mock_quiz_avg_accuracy": avg_mock_accuracy,
                "coding_attempts": coding_total,
                "coding_pass_rate": coding_pass_rate,
                "interview_sessions": interview_total,
                "interview_completed": interview_completed,
                "interview_avg_score": avg_iv_score,
                "certificates_issued": certs_issued,
            },
            "course_breakdown": course_breakdown,
            "institutional_weak_topics": institutional_weak_topics,
            "proctoring_breakdown": proctoring_breakdown,
            "institutional_radar": institutional_radar,
            "assessment_mix": assessment_mix,
            "activity_timeline": day_buckets,
            "language_distribution": language_distribution,
            "manager_workload": manager_workload,
        },
        "Institutional analytics loaded from MongoDB.",
    )
