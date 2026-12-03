from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.quiz_model import get_quiz_questions, get_student_quiz_results, serialize_quiz
from app.models.user_model import record_audit_log, utc_now
from app.services.notification_service import create_notification
from app.utils.response import error_response, success_response
from app.utils.validators import parse_object_id

quiz_bp = Blueprint("quizzes", __name__, url_prefix="/quizzes")


@quiz_bp.get("")
@jwt_required
def list_quizzes():
    db = get_db()
    query: dict = {}
    course_id = request.args.get("course_id", "").strip()
    topic_id = request.args.get("topic_id", "").strip()
    if course_id:
        coid = parse_object_id(course_id)
        if coid is None:
            return error_response("Invalid course_id.", status=400, code="INVALID_ID")
        query["course_id"] = coid
    if topic_id:
        toid = parse_object_id(topic_id)
        if toid is None:
            return error_response("Invalid topic_id.", status=400, code="INVALID_ID")
        query["topic_id"] = toid

    quizzes = []
    for doc in db.quizzes.find(query).sort("created_at", DESCENDING):
        q = serialize_quiz(doc)
        q["question_count"] = db.questions.count_documents({"quiz_id": doc["_id"]})
        quizzes.append(q)
    return success_response(data={"quizzes": quizzes}, message="Quizzes loaded.")


@quiz_bp.get("/results")
@jwt_required
@roles_required("student")
def list_quiz_results():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    results = get_student_quiz_results(db, user_oid)
    return success_response(data={"results": results}, message="Quiz results loaded.")


@quiz_bp.get("/results/<result_id>")
@jwt_required
@roles_required("student")
def get_quiz_result_detail(result_id: str):
    roid = parse_object_id(result_id)
    if roid is None:
        return error_response("Invalid result ID.", status=400, code="INVALID_ID")
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    doc = db.quiz_results.find_one({"_id": roid, "user_id": user_oid})
    if not doc:
        return error_response("Quiz result not found.", status=404, code="NOT_FOUND")
    from app.models.user_model import serialize_doc

    s = serialize_doc(doc)
    s["id"] = s.pop("_id", result_id)
    return success_response(data={"result": s}, message="Quiz result analysis loaded.")


@quiz_bp.get("/<quiz_id>")
@jwt_required
def get_quiz_for_attempt(quiz_id: str):
    qoid = parse_object_id(quiz_id)
    if qoid is None:
        return error_response("Invalid quiz ID.", status=400, code="INVALID_ID")

    db = get_db()
    quiz_doc = db.quizzes.find_one({"_id": qoid})
    if not quiz_doc:
        return error_response("Quiz not found.", status=404, code="NOT_FOUND")

    include_answer = g.current_user.get("role") in ("instructor", "content_manager", "admin", "super_admin")
    questions = get_quiz_questions(db, qoid, include_answer=include_answer)
    quiz = serialize_quiz(quiz_doc)
    quiz["question_count"] = len(questions)
    return success_response(data={"quiz": quiz, "questions": questions}, message="Quiz loaded.")


@quiz_bp.post("/<quiz_id>/submit")
@jwt_required
@roles_required("student")
def submit_quiz(quiz_id: str):
    qoid = parse_object_id(quiz_id)
    if qoid is None:
        return error_response("Invalid quiz ID.", status=400, code="INVALID_ID")

    db = get_db()
    quiz_doc = db.quizzes.find_one({"_id": qoid})
    if not quiz_doc:
        return error_response("Quiz not found.", status=404, code="NOT_FOUND")

    questions = list(db.questions.find({"quiz_id": qoid}).sort("order", 1))
    if not questions:
        return error_response("Quiz has no questions configured.", status=400, code="EMPTY_QUIZ")

    body = request.get_json(silent=True) or {}
    answers = body.get("answers", {})
    if not isinstance(answers, dict):
        return error_response("Answers must be a mapping of question_id to option index.", status=400, code="VALIDATION_ERROR")
    time_spent_seconds = max(0, int(body.get("time_spent_seconds", 0) or 0))
    proctoring_session_id = str(body.get("proctoring_session_id", "")).strip() or None

    user_oid = ObjectId(g.current_user["id"])
    if proctoring_session_id:
        poid = parse_object_id(proctoring_session_id)
        if poid:
            proc_sess = db.proctoring_sessions.find_one({"_id": poid, "user_id": user_oid})
            if proc_sess and (proc_sess.get("locked") or proc_sess.get("status") in ("flagged_terminated", "invalidated_by_admin")):
                return error_response(
                    "Quiz submission blocked due to proctoring policy violations.",
                    status=403,
                    code="ASSESSMENT_TERMINATED_PROCTOR",
                )

    score = 0
    total_marks = 0
    correct_count = 0
    breakdown = []

    for q in questions:
        qid = str(q["_id"])
        marks = int(q.get("marks", 1))
        total_marks += marks
        correct_idx = int(q.get("correct_option_index", 0))
        selected_raw = answers.get(qid)
        selected_idx = int(selected_raw) if selected_raw is not None and str(selected_raw).lstrip("-").isdigit() else -1
        is_correct = selected_idx == correct_idx
        earned = marks if is_correct else 0
        if is_correct:
            score += marks
            correct_count += 1
        breakdown.append(
            {
                "question_id": qid,
                "prompt": q.get("prompt"),
                "options": q.get("options", []),
                "selected_option_index": selected_idx,
                "correct_option_index": correct_idx,
                "is_correct": is_correct,
                "explanation": q.get("explanation", ""),
                "marks": marks,
                "marks_obtained": earned,
            }
        )

    accuracy = round((correct_count / len(questions)) * 100, 1)
    passing_score = int(quiz_doc.get("passing_score", 60) or 60)
    passed = accuracy >= passing_score
    weak_topics_identified = []
    topic_label = quiz_doc.get("topic_title") or quiz_doc.get("module_title") or quiz_doc.get("title", "Core Concepts")
    if accuracy < 75.0:
        weak_topics_identified.append(topic_label)
    now = utc_now()

    result_doc = {
        "user_id": user_oid,
        "quiz_id": qoid,
        "quiz_title": quiz_doc.get("title"),
        "scope": quiz_doc.get("scope", "topic"),
        "course_id": quiz_doc.get("course_id"),
        "module_id": quiz_doc.get("module_id"),
        "topic_id": quiz_doc.get("topic_id"),
        "topic_title": quiz_doc.get("topic_title", ""),
        "proctoring_session_id": proctoring_session_id,
        "invalidated": False,
        "retake_permitted": False,
        "score": score,
        "marks_obtained": score,
        "total_marks": total_marks,
        "correct_count": correct_count,
        "total_questions": len(questions),
        "accuracy": accuracy,
        "passing_score": passing_score,
        "passed": passed,
        "weak_topics_identified": weak_topics_identified,
        "performance_summary": (
            f"Passed ({accuracy}% vs {passing_score}% benchmark). Strong grasp of {topic_label}."
            if passed
            else f"Scored {accuracy}% (below {passing_score}% target). Review {topic_label} notes & explanations."
        ),
        "time_spent_seconds": time_spent_seconds,
        "breakdown": breakdown,
        "created_at": now,
    }
    res = db.quiz_results.insert_one(result_doc)

    if proctoring_session_id:
        poid = parse_object_id(proctoring_session_id)
        if poid:
            from app.services.proctoring_engine import evaluate_session_integrity

            proc_sess = db.proctoring_sessions.find_one({"_id": poid, "user_id": user_oid})
            if proc_sess and not proc_sess.get("locked"):
                all_ev = list(db.proctoring_events.find({"session_id": poid}).sort("created_at", 1))
                integ = evaluate_session_integrity(proc_sess, all_ev)
                db.proctoring_sessions.update_one(
                    {"_id": poid, "user_id": user_oid, "locked": False},
                    {
                        "$set": {
                            "status": "completed",
                            "integrity_score": integ["integrity_score"],
                            "risk_classification": integ["risk_classification"],
                            "anomaly_score": integ["anomaly_score"],
                            "integrity_breakdown": integ,
                            "ended_at": now,
                            "updated_at": now,
                        }
                    },
                )

    # Update topic_performance aggregation in MongoDB for ML weak-topic detection (Phase 3)
    topic_oid = quiz_doc.get("topic_id")
    course_oid = quiz_doc.get("course_id")
    if topic_oid:
        existing_perf = db.topic_performance.find_one({"user_id": user_oid, "topic_id": topic_oid})
        prev_attempts = int((existing_perf or {}).get("attempts", 0))
        prev_correct = int((existing_perf or {}).get("correct_answers", 0))
        prev_total = int((existing_perf or {}).get("total_questions", 0))
        prev_time = int((existing_perf or {}).get("time_spent_seconds", 0))

        new_correct = prev_correct + correct_count
        new_total = prev_total + len(questions)
        new_accuracy = round((new_correct / max(1, new_total)) * 100, 1)
        topic_doc = db.topics.find_one({"_id": topic_oid})

        db.topic_performance.update_one(
            {"user_id": user_oid, "topic_id": topic_oid},
            {
                "$set": {
                    "course_id": course_oid,
                    "topic_title": (topic_doc or {}).get("title", quiz_doc.get("topic_title", "Topic")),
                    "attempts": prev_attempts + 1,
                    "correct_answers": new_correct,
                    "incorrect_answers": max(0, new_total - new_correct),
                    "total_questions": new_total,
                    "accuracy": new_accuracy,
                    "last_score_percentage": accuracy,
                    "time_spent_seconds": prev_time + time_spent_seconds,
                    "last_attempted_at": now,
                    "updated_at": now,
                },
                "$setOnInsert": {"created_at": now},
            },
            upsert=True,
        )

        if course_oid:
            from app.services.course_service import mark_topic_step_completed

            mark_topic_step_completed(db, user_oid=user_oid, course_oid=course_oid, topic_oid=topic_oid, step="quiz")

    linked_lab = db.coding_problems.find_one({"topic_id": topic_oid}) if topic_oid else None

    create_notification(
        db,
        user_oid=user_oid,
        title=f"Quiz Evaluated: {quiz_doc.get('title', 'Quiz')}",
        message=f"Scored {score}/{total_marks} ({accuracy}% accuracy).",
        category="quiz",
    )

    record_audit_log(
        db,
        action="quiz.submitted",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="quiz",
        target_id=quiz_id,
        details={"score": score, "total_marks": total_marks, "accuracy": accuracy, "passed": passed},
        ip_address=request.remote_addr,
    )

    return success_response(
        data={
            "result_id": str(res.inserted_id),
            "quiz_id": quiz_id,
            "quiz_title": quiz_doc.get("title"),
            "scope": result_doc["scope"],
            "course_id": str(course_oid) if course_oid else "",
            "topic_id": str(topic_oid) if topic_oid else None,
            "next_coding_problem_id": str(linked_lab["_id"]) if linked_lab else None,
            "score": score,
            "marks_obtained": score,
            "total_marks": total_marks,
            "correct_count": correct_count,
            "total_questions": len(questions),
            "accuracy": accuracy,
            "passing_score": passing_score,
            "passed": passed,
            "weak_topics_identified": weak_topics_identified,
            "performance_summary": result_doc["performance_summary"],
            "breakdown": breakdown,
            "created_at": now.isoformat(),
        },
        message="Quiz evaluated and saved to MongoDB.",
        status=201,
    )
