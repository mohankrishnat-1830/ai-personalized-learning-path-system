from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.user_model import record_audit_log, serialize_doc, utc_now
from app.services.notification_service import create_notification
from app.utils.response import error_response, success_response
from app.utils.validators import parse_object_id

mock_test_bp = Blueprint("mock_tests", __name__)


@mock_test_bp.get("/mock-tests")
@jwt_required
def list_mock_tests():
    db = get_db()
    model_type = request.args.get("model_type", "").strip()
    subject = request.args.get("subject", "").strip()
    difficulty = request.args.get("difficulty", "").strip()
    skill = request.args.get("skill", "").strip()

    query: dict = {}
    if model_type and model_type.lower() != "all":
        query["model_type"] = model_type
    if subject and subject.lower() != "all":
        query["subject"] = subject
    if difficulty and difficulty.lower() != "all":
        query["difficulty"] = difficulty
    if skill and skill.lower() != "all":
        query["skills"] = skill

    tests = []
    for doc in db.mock_tests.find(query).sort("created_at", DESCENDING):
        s = serialize_doc(doc)
        if g.current_user.get("role") == "student":
            sanitized_qs = []
            for q in s.get("questions", []):
                q_copy = dict(q)
                q_copy.pop("correct_option_index", None)
                q_copy.pop("explanation", None)
                sanitized_qs.append(q_copy)
            s["questions"] = sanitized_qs
        s["question_count"] = len(doc.get("questions", []))
        s.setdefault("skills", [])
        tests.append(s)

    return success_response(data={"mock_tests": tests}, message="Mock tests loaded.")


@mock_test_bp.get("/mock-tests/attempts")
@jwt_required
@roles_required("student")
def list_my_mock_attempts():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    attempts = [
        serialize_doc(doc)
        for doc in db.mock_test_attempts.find({"user_id": user_oid}).sort("created_at", DESCENDING).limit(25)
    ]
    return success_response(data={"attempts": attempts}, message="Mock test attempts loaded.")


@mock_test_bp.get("/mock-tests/attempts/<attempt_id>")
@jwt_required
@roles_required("student")
def get_mock_attempt_detail(attempt_id: str):
    aoid = parse_object_id(attempt_id)
    if aoid is None:
        return error_response("Invalid attempt ID.", status=400, code="INVALID_ID")
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    doc = db.mock_test_attempts.find_one({"_id": aoid, "user_id": user_oid})
    if not doc:
        return error_response("Mock test attempt not found.", status=404, code="NOT_FOUND")
    return success_response(data={"attempt": serialize_doc(doc)}, message="Mock test attempt details loaded.")


@mock_test_bp.post("/mock-tests/<test_id>/submit")
@jwt_required
@roles_required("student")
def submit_mock_test(test_id: str):
    toid = parse_object_id(test_id)
    if toid is None:
        return error_response("Invalid mock test ID.", status=400, code="INVALID_ID")

    db = get_db()
    test_doc = db.mock_tests.find_one({"_id": toid})
    if not test_doc:
        return error_response("Mock test not found.", status=404, code="NOT_FOUND")

    questions = test_doc.get("questions", [])
    if not questions:
        return error_response("Mock test has no questions configured.", status=400, code="EMPTY_TEST")

    body = request.get_json(silent=True) or {}
    answers = body.get("answers", {})
    if not isinstance(answers, dict):
        return error_response("Answers must map question id/index to option index.", status=400, code="VALIDATION_ERROR")
    time_spent = max(0, int(body.get("time_spent_seconds", 0) or 0))
    proctoring_session_id = str(body.get("proctoring_session_id", "")).strip() or None

    user_oid = ObjectId(g.current_user["id"])
    if proctoring_session_id:
        poid = parse_object_id(proctoring_session_id)
        if poid:
            proc_sess = db.proctoring_sessions.find_one({"_id": poid, "user_id": user_oid})
            if proc_sess and (proc_sess.get("locked") or proc_sess.get("status") in ("flagged_terminated", "invalidated_by_admin")):
                return error_response(
                    "Assessment locked due to proctoring policy violations.",
                    status=403,
                    code="ASSESSMENT_TERMINATED_PROCTOR",
                )

    score = 0
    breakdown = []
    for idx, q in enumerate(questions):
        qid = str(q.get("id") or idx)
        correct_idx = int(q.get("correct_option_index", 0))
        sel_raw = answers.get(qid, answers.get(str(idx)))
        sel_idx = int(sel_raw) if sel_raw is not None and str(sel_raw).lstrip("-").isdigit() else -1
        is_correct = sel_idx == correct_idx
        if is_correct:
            score += 1
        breakdown.append(
            {
                "question_id": qid,
                "prompt": q.get("prompt"),
                "options": q.get("options", []),
                "selected_option_index": sel_idx,
                "correct_option_index": correct_idx,
                "is_correct": is_correct,
                "explanation": q.get("explanation", ""),
            }
        )

    total = len(questions)
    accuracy = round((score / total) * 100, 1)
    now = utc_now()

    attempt_doc = {
        "user_id": user_oid,
        "mock_test_id": toid,
        "mock_test_title": test_doc.get("title"),
        "model_type": test_doc.get("model_type", "Topic-Wise"),
        "subject": test_doc.get("subject", "Computer Science"),
        "difficulty": test_doc.get("difficulty", "Intermediate"),
        "proctoring_session_id": proctoring_session_id,
        "invalidated": False,
        "retake_permitted": False,
        "score": score,
        "total_questions": total,
        "accuracy": accuracy,
        "time_spent_seconds": time_spent,
        "breakdown": breakdown,
        "created_at": now,
    }
    res = db.mock_test_attempts.insert_one(attempt_doc)
    attempt_doc["_id"] = res.inserted_id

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

    create_notification(
        db,
        user_oid=user_oid,
        title=f"Mock Test Completed: {test_doc.get('title')}",
        message=f"Scored {score}/{total} ({accuracy}%) on {test_doc.get('model_type', 'Mock')} test.",
        category="mock_test",
    )

    record_audit_log(
        db,
        action="mock_test.submitted",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="mock_test",
        target_id=test_id,
        details={"score": score, "total": total, "accuracy": accuracy},
        ip_address=request.remote_addr,
    )

    return success_response(
        data={"attempt": serialize_doc(attempt_doc)},
        message="Mock test evaluated and saved to MongoDB.",
        status=201,
    )


@mock_test_bp.post("/admin/mock-tests")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_create_mock_test():
    body = request.get_json(silent=True) or {}
    title = str(body.get("title", "")).strip()
    model_type = str(body.get("model_type", "Topic-Wise")).strip()
    subject = str(body.get("subject", "Computer Science")).strip()
    duration_minutes = max(5, int(body.get("duration_minutes", 20) or 20))
    questions = body.get("questions", [])
    skills_raw = body.get("skills", [])
    if isinstance(skills_raw, str):
        skills = [s.strip()[:40] for s in skills_raw.split(",") if s.strip()][:12]
    elif isinstance(skills_raw, list):
        skills = [str(s).strip()[:40] for s in skills_raw if str(s).strip()][:12]
    else:
        skills = []

    if len(title) < 3:
        return error_response("Mock test title is required.", status=400, code="VALIDATION_ERROR")
    if not isinstance(questions, list) or len(questions) < 1:
        return error_response("At least one MCQ is required.", status=400, code="VALIDATION_ERROR")

    clean_qs = []
    for idx, q in enumerate(questions, start=1):
        prompt = str(q.get("prompt", "")).strip()
        options = [str(o).strip() for o in q.get("options", []) if str(o).strip()]
        if len(prompt) < 4 or len(options) < 2:
            return error_response(f"Question {idx} must include a prompt and >= 2 options.", status=400, code="VALIDATION_ERROR")
        correct_idx = max(0, min(len(options) - 1, int(q.get("correct_option_index", 0))))
        clean_qs.append(
            {
                "id": f"q_{idx}",
                "prompt": prompt[:500],
                "options": options[:6],
                "correct_option_index": correct_idx,
                "explanation": str(q.get("explanation", "")).strip()[:400],
            }
        )

    db = get_db()
    now = utc_now()
    doc = {
        "title": title[:140],
        "model_type": model_type[:50],
        "subject": subject[:80],
        "difficulty": str(body.get("difficulty", "Intermediate")).strip()[:30],
        "skills": skills,
        "duration_minutes": duration_minutes,
        "questions": clean_qs,
        "is_demo": False,
        "created_at": now,
        "updated_at": now,
    }
    res = db.mock_tests.insert_one(doc)
    doc["_id"] = res.inserted_id
    return success_response(data={"mock_test": serialize_doc(doc)}, message="Mock test created.", status=201)


@mock_test_bp.put("/admin/mock-tests/<test_id>")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_update_mock_test(test_id: str):
    toid = parse_object_id(test_id)
    if toid is None:
        return error_response("Invalid mock test ID.", status=400, code="INVALID_ID")
    db = get_db()
    existing = db.mock_tests.find_one({"_id": toid})
    if not existing:
        return error_response("Mock test not found.", status=404, code="NOT_FOUND")
    body = request.get_json(silent=True) or {}
    updates: dict = {"updated_at": utc_now()}
    if "title" in body:
        t = str(body["title"]).strip()
        if len(t) >= 3:
            updates["title"] = t[:140]
    if "model_type" in body:
        updates["model_type"] = str(body["model_type"]).strip()[:50]
    if "subject" in body:
        updates["subject"] = str(body["subject"]).strip()[:80]
    if "difficulty" in body:
        updates["difficulty"] = str(body["difficulty"]).strip()[:30]
    if "duration_minutes" in body:
        updates["duration_minutes"] = max(5, int(body["duration_minutes"] or 20))
    if "skills" in body:
        raw_s = body["skills"]
        if isinstance(raw_s, str):
            updates["skills"] = [s.strip()[:40] for s in raw_s.split(",") if s.strip()][:12]
        elif isinstance(raw_s, list):
            updates["skills"] = [str(s).strip()[:40] for s in raw_s if str(s).strip()][:12]
    db.mock_tests.update_one({"_id": toid}, {"$set": updates})
    updated = db.mock_tests.find_one({"_id": toid})
    return success_response(data={"mock_test": serialize_doc(updated)}, message="Mock test updated.")


@mock_test_bp.delete("/admin/mock-tests/<test_id>")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_delete_mock_test(test_id: str):
    toid = parse_object_id(test_id)
    if toid is None:
        return error_response("Invalid mock test ID.", status=400, code="INVALID_ID")
    db = get_db()
    res = db.mock_tests.delete_one({"_id": toid})
    if res.deleted_count == 0:
        return error_response("Mock test not found.", status=404, code="NOT_FOUND")
    db.mock_test_attempts.delete_many({"mock_test_id": toid})
    return success_response(data={"deleted": True, "id": test_id}, message="Mock test deleted.")
