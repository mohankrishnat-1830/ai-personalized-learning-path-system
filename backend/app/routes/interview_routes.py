from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.user_model import record_audit_log, serialize_doc, utc_now
from app.services.gemini_service import (
    evaluate_interview_answer,
    generate_caring_closing_and_report,
    generate_course_tailored_questions,
    generate_interview_followup,
    generate_interview_greeting,
    predict_interview_trajectory,
    synthesize_gemini_tts_audio,
)
from app.utils.response import error_response, success_response
from app.utils.validators import parse_object_id

interview_bp = Blueprint("interviews", __name__)


def _normalize_interview_difficulty(value: object) -> str:
    raw = str(value or "Intermediate").strip()
    low = raw.lower()
    if low in ("beginner", "easy"):
        return "Beginner"
    if low in ("intermediate", "medium", "moderate"):
        return "Intermediate"
    if low in ("advanced", "hard"):
        return "Advanced"
    return raw[:30] or "Intermediate"


def _normalize_interview_question(doc: dict, courses_by_id: dict[str, str] | None = None) -> dict:
    s = serialize_doc(doc)
    if "_id" in s and "id" not in s:
        s["id"] = str(s["_id"])
    elif "id" in s and "_id" not in s:
        s["_id"] = str(s["id"])

    prompt_text = str(s.get("prompt") or s.get("question") or "").strip()
    s["prompt"] = prompt_text or "Technical concept discussion prompt"
    s["category"] = str(s.get("category") or "Technical").strip() or "Technical"
    s["difficulty"] = _normalize_interview_difficulty(s.get("difficulty"))

    raw_kw = s.get("expected_keywords")
    if isinstance(raw_kw, str):
        s["expected_keywords"] = [k.strip() for k in raw_kw.split(",") if k.strip()]
    elif isinstance(raw_kw, list):
        s["expected_keywords"] = [str(k).strip() for k in raw_kw if str(k).strip()]
    else:
        s["expected_keywords"] = []

    cid_str = str(s.get("course_id") or "")
    s["course_id"] = cid_str or None
    if courses_by_id is not None and cid_str:
        s["course_title"] = s.get("course_title") or courses_by_id.get(cid_str, "")
    return s


@interview_bp.get("/interviews/sessions")
@jwt_required
@roles_required("student")
def list_interview_sessions():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    sessions = [
        serialize_doc(doc)
        for doc in db.interview_sessions.find({"user_id": user_oid}).sort("created_at", DESCENDING).limit(20)
    ]
    triggers = [
        serialize_doc(doc)
        for doc in db.interview_triggers.find({"user_id": user_oid, "status": "pending"}).sort("created_at", DESCENDING).limit(5)
    ]
    return success_response(
        data={"sessions": sessions, "pending_triggers": triggers},
        message="Interview sessions loaded.",
    )


@interview_bp.get("/interviews/pending-trigger")
@jwt_required
@roles_required("student")
def get_pending_course_interview_trigger():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    trigger = db.interview_triggers.find_one({"user_id": user_oid, "status": "pending"}, sort=[("created_at", DESCENDING)])
    return success_response(
        data={"pending_trigger": serialize_doc(trigger) if trigger else None},
        message="Course completion interview status loaded.",
    )


@interview_bp.post("/interviews/tts")
@jwt_required
def interview_tts():
    body = request.get_json(silent=True) or {}
    text = str(body.get("text", "")).strip()
    voice_name = str(body.get("voice_name", "Kore")).strip()
    if not text:
        return error_response("text is required.", status=400, code="VALIDATION_ERROR")
    result = synthesize_gemini_tts_audio(text, voice_name=voice_name)
    payload = {
        "ok": bool(result.get("available")),
        "audio_b64": result.get("audio_base64"),
        "mime_type": result.get("mime_type"),
        "source": result.get("model") or result.get("reason") or "browser-speech-synthesis",
    }
    return success_response(data=payload, message="TTS status resolved.")


@interview_bp.post("/interviews/start")
@jwt_required
@roles_required("student")
def start_interview_session():
    body = request.get_json(silent=True) or {}
    category = str(body.get("category", "Technical")).strip()
    difficulty = str(body.get("difficulty", "Intermediate")).strip()[:30]
    role_focus = str(body.get("role_focus", "Software Engineer (MCA)")).strip()[:80]
    course_id = str(body.get("course_id", "")).strip()
    voice_profile = str(body.get("voice_profile", "Kore")).strip()[:40]
    count = max(2, min(5, int(body.get("question_count", 3) or 3)))
    proctoring_session_id = str(body.get("proctoring_session_id", "")).strip()

    db = get_db()
    user_oid = ObjectId(g.current_user["id"])

    course_doc = None
    course_oid = parse_object_id(course_id) if course_id else None
    if course_oid:
        course_doc = db.courses.find_one({"_id": course_oid})

    query: dict = {}
    if category.lower() != "all":
        query["category"] = category

    q_docs = list(db.interview_questions.find(query).limit(count))
    if not q_docs:
        q_docs = list(db.interview_questions.find({}).limit(count))

    student_skills = list(g.current_user.get("skills") or [])
    course_skills = list((course_doc or {}).get("skills") or [])
    merged_skills = list(dict.fromkeys([*course_skills, *student_skills]))

    if course_doc or merged_skills:
        tailored = generate_course_tailored_questions(
            category=category,
            difficulty=difficulty,
            role_focus=role_focus,
            course_title=(course_doc or {}).get("title", ""),
            skills=merged_skills,
            count=count,
        )
    else:
        tailored = []

    questions_payload = []
    if tailored and course_doc:
        questions_payload = tailored
    elif q_docs:
        questions_payload = []
        for q in q_docs:
            nq = _normalize_interview_question(q)
            questions_payload.append(
                {
                    "question_id": str(q["_id"]),
                    "prompt": nq["prompt"],
                    "category": nq["category"] or category,
                    "difficulty": difficulty or nq["difficulty"],
                    "expected_keywords": nq["expected_keywords"],
                    "is_ai_followup": False,
                }
            )
        if tailored and len(questions_payload) > 1:
            questions_payload[-1] = tailored[0]
    elif tailored:
        questions_payload = tailored

    if not questions_payload:
        return error_response("No interview questions configured yet.", status=400, code="NO_QUESTIONS")

    first_q = questions_payload[0]
    now = utc_now()
    greeting = generate_interview_greeting(
        candidate_name=g.current_user.get("full_name", "Candidate"),
        category=category,
        difficulty=difficulty,
        role_focus=role_focus,
        course_title=(course_doc or {}).get("title", ""),
        skills=merged_skills,
    )
    conversation = [
        {
            "id": "msg_intro",
            "sender": "ai",
            "role_tag": "greeting",
            "text": greeting,
            "question_id": None,
            "created_at": now.isoformat(),
        },
        {
            "id": "msg_q1",
            "sender": "ai",
            "role_tag": "question",
            "text": first_q.get("prompt"),
            "question_id": first_q.get("question_id"),
            "created_at": now.isoformat(),
        },
    ]

    initial_trajectory = predict_interview_trajectory([], len(questions_payload))
    session_doc = {
        "user_id": user_oid,
        "category": category,
        "difficulty": difficulty,
        "role_focus": role_focus,
        "voice_profile": voice_profile,
        "course_id": course_oid,
        "course_title": (course_doc or {}).get("title", ""),
        "skills_tested": merged_skills[:8],
        "trigger_type": "course_completion" if course_doc else "manual",
        "target_rounds": len(questions_payload),
        "proctoring_session_id": proctoring_session_id or None,
        "locked": False,
        "greeting": greeting,
        "trajectory_prediction": initial_trajectory,
        "caring_closing": "",
        "final_report": None,
        "questions": questions_payload,
        "responses": [],
        "conversation": conversation,
        "average_score": 0.0,
        "status": "in_progress",
        "created_at": now,
        "updated_at": now,
    }
    res = db.interview_sessions.insert_one(session_doc)
    session_doc["_id"] = res.inserted_id

    if course_oid:
        db.interview_triggers.update_many(
            {"user_id": user_oid, "course_id": course_oid, "status": "pending"},
            {"$set": {"status": "started", "session_id": res.inserted_id, "updated_at": now}},
        )

    if proctoring_session_id:
        poid = parse_object_id(proctoring_session_id)
        if poid:
            db.proctoring_sessions.update_one(
                {"_id": poid, "user_id": user_oid},
                {"$set": {"reference_id": str(res.inserted_id), "updated_at": now}},
            )

    return success_response(
        data={"session": serialize_doc(session_doc)},
        message="Monitored AI interview session initialized.",
        status=201,
    )


@interview_bp.post("/interviews/<session_id>/answer")
@jwt_required
@roles_required("student")
def submit_interview_answer(session_id: str):
    soid = parse_object_id(session_id)
    if soid is None:
        return error_response("Invalid session ID.", status=400, code="INVALID_ID")

    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    session_doc = db.interview_sessions.find_one({"_id": soid, "user_id": user_oid})
    if not session_doc:
        return error_response("Interview session not found.", status=404, code="NOT_FOUND")

    if session_doc.get("locked") or session_doc.get("status") == "terminated_proctor":
        return error_response(
            "This AI interview has been locked due to proctoring policy violations.",
            status=403,
            code="INTERVIEW_TERMINATED_PROCTOR",
        )

    proc_id = session_doc.get("proctoring_session_id")
    if proc_id:
        poid = parse_object_id(proc_id)
        if poid:
            proc_sess = db.proctoring_sessions.find_one({"_id": poid, "user_id": user_oid})
            if proc_sess and proc_sess.get("locked"):
                db.interview_sessions.update_one(
                    {"_id": soid},
                    {"$set": {"locked": True, "status": "terminated_proctor", "updated_at": utc_now()}},
                )
                return error_response(
                    "This AI interview has been locked due to proctoring policy violations.",
                    status=403,
                    code="INTERVIEW_TERMINATED_PROCTOR",
                )

    body = request.get_json(silent=True) or {}
    question_id = str(body.get("question_id", "")).strip()
    answer_text = str(body.get("answer_text", "")).strip()
    if len(answer_text) < 5:
        return error_response("Please provide a substantive answer (min 5 characters).", status=400, code="VALIDATION_ERROR")

    questions = list(session_doc.get("questions", []))
    target_q = next((q for q in questions if q.get("question_id") == question_id), None)
    if not target_q:
        return error_response("Question does not belong to this session.", status=400, code="INVALID_QUESTION")

    evaluation = evaluate_interview_answer(
        question_prompt=target_q.get("prompt", ""),
        category=target_q.get("category", session_doc.get("category", "Technical")),
        expected_keywords=target_q.get("expected_keywords", []),
        answer_text=answer_text,
        role_focus=session_doc.get("role_focus", "Software Engineer"),
    )

    now = utc_now()
    existing_responses = [r for r in session_doc.get("responses", []) if r.get("question_id") != question_id]
    response_entry = {
        "question_id": question_id,
        "prompt": target_q.get("prompt"),
        "answer_text": answer_text,
        **evaluation,
        "answered_at": now.isoformat(),
    }
    existing_responses.append(response_entry)

    conversation = list(session_doc.get("conversation", []))
    conversation.append(
        {
            "id": f"ans_{len(existing_responses)}_{int(now.timestamp())}",
            "sender": "student",
            "text": answer_text,
            "question_id": question_id,
            "created_at": now.isoformat(),
        }
    )
    conversation.append(
        {
            "id": f"eval_{len(existing_responses)}_{int(now.timestamp())}",
            "sender": "ai",
            "role_tag": "evaluation",
            "text": evaluation.get("interviewer_reply") or evaluation.get("feedback"),
            "score": evaluation.get("overall_score"),
            "question_id": question_id,
            "created_at": now.isoformat(),
        }
    )

    answered_ids = {r.get("question_id") for r in existing_responses}
    next_q = next((q for q in questions if q.get("question_id") not in answered_ids), None)
    if next_q and len(existing_responses) == 1:
        ai_q = generate_interview_followup(
            category=session_doc.get("category", "Technical"),
            role_focus=session_doc.get("role_focus", "Software Engineer"),
            previous_prompt=target_q.get("prompt", ""),
            candidate_answer=answer_text,
            expected_keywords=target_q.get("expected_keywords", []),
            turn_number=len(existing_responses) + 1,
        )
        next_q["prompt"] = ai_q["prompt"]
        next_q["difficulty"] = ai_q["difficulty"]
        next_q["expected_keywords"] = ai_q["expected_keywords"]
        next_q["is_ai_followup"] = True

    if next_q:
        conversation.append(
            {
                "id": f"q_{next_q['question_id']}_{int(now.timestamp())}",
                "sender": "ai",
                "role_tag": "question",
                "text": next_q["prompt"],
                "question_id": next_q["question_id"],
                "is_ai_followup": bool(next_q.get("is_ai_followup", False)),
                "created_at": now.isoformat(),
            }
        )

    avg_score = round(
        sum(float(r.get("overall_score", 0)) for r in existing_responses) / len(existing_responses),
        1,
    )
    trajectory = predict_interview_trajectory(existing_responses, len(questions))
    status = "completed" if len(existing_responses) >= len(questions) else "in_progress"

    caring_closing = session_doc.get("caring_closing", "")
    final_report = session_doc.get("final_report")
    if status == "completed":
        latest_pred = db.ml_predictions.find_one({"user_id": user_oid}, sort=[("created_at", DESCENDING)])
        weak_titles = [w.get("topic_title", "") for w in db.weak_topics.find({"user_id": user_oid}).limit(4) if w.get("topic_title")]
        closing_bundle = generate_caring_closing_and_report(
            candidate_name=g.current_user.get("full_name", "Candidate"),
            category=session_doc.get("category", "Technical"),
            difficulty=session_doc.get("difficulty", "Intermediate"),
            role_focus=session_doc.get("role_focus", "Software Engineer"),
            course_title=session_doc.get("course_title", ""),
            responses=existing_responses,
            avg_score=avg_score,
            ml_readiness_score=float((latest_pred or {}).get("predicted_exam_score", 0.0)),
            weak_topics=weak_titles,
        )
        caring_closing = closing_bundle["caring_closing"]
        final_report = closing_bundle["final_report"]
        conversation.append(
            {
                "id": f"closing_{int(now.timestamp())}",
                "sender": "ai",
                "role_tag": "closing",
                "text": caring_closing,
                "question_id": None,
                "created_at": now.isoformat(),
            }
        )

    db.interview_sessions.update_one(
        {"_id": soid},
        {
            "$set": {
                "questions": questions,
                "responses": existing_responses,
                "conversation": conversation,
                "average_score": avg_score,
                "trajectory_prediction": trajectory,
                "caring_closing": caring_closing,
                "final_report": final_report,
                "status": status,
                "updated_at": now,
            }
        },
    )

    if status == "completed":
        if proc_id:
            poid = parse_object_id(proc_id)
            if poid:
                db.proctoring_sessions.update_one(
                    {"_id": poid, "user_id": user_oid},
                    {"$set": {"status": "completed", "ended_at": now, "updated_at": now}},
                )
        record_audit_log(
            db,
            action="interview.completed",
            actor_id=g.current_user["id"],
            actor_email=g.current_user["email"],
            actor_role="student",
            target_type="interview_session",
            target_id=session_id,
            details={"average_score": avg_score, "category": session_doc.get("category")},
            ip_address=request.remote_addr,
        )

    updated = db.interview_sessions.find_one({"_id": soid})
    return success_response(
        data={"evaluation": response_entry, "session": serialize_doc(updated)},
        message="Answer evaluated by AI Interview Evaluator.",
    )


@interview_bp.get("/admin/interviews")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_list_interview_questions():
    db = get_db()
    courses_by_id = {str(c["_id"]): c.get("title", "") for c in db.courses.find({}, {"title": 1})}
    questions = [
        _normalize_interview_question(doc, courses_by_id)
        for doc in db.interview_questions.find({}).sort("created_at", DESCENDING)
    ]
    return success_response(data={"questions": questions}, message="Interview question bank loaded.")


@interview_bp.post("/admin/interviews")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_create_interview_question():
    body = request.get_json(silent=True) or {}
    prompt = str(body.get("prompt") or body.get("question") or "").strip()
    category = str(body.get("category", "Technical")).strip() or "Technical"
    difficulty = _normalize_interview_difficulty(body.get("difficulty", "Intermediate"))
    keywords = body.get("expected_keywords", [])
    if isinstance(keywords, str):
        keywords = [k.strip() for k in keywords.split(",") if k.strip()]

    if len(prompt) < 8:
        return error_response("Interview prompt must be at least 8 characters.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    course_oid = parse_object_id(str(body.get("course_id", ""))) if body.get("course_id") else None
    course_doc = db.courses.find_one({"_id": course_oid}, {"title": 1}) if course_oid else None
    now = utc_now()
    doc = {
        "prompt": prompt[:600],
        "category": category[:50],
        "difficulty": difficulty,
        "course_id": course_oid,
        "course_title": (course_doc or {}).get("title", ""),
        "reference_answer": str(body.get("reference_answer", "")).strip()[:1000],
        "expected_keywords": [str(k).strip()[:50] for k in keywords[:10] if str(k).strip()],
        "is_demo": False,
        "created_by": g.current_user["id"],
        "created_at": now,
        "updated_at": now,
    }
    res = db.interview_questions.insert_one(doc)
    doc["_id"] = res.inserted_id
    return success_response(
        data={"question": _normalize_interview_question(doc)},
        message="Interview question created.",
        status=201,
    )


@interview_bp.put("/admin/interviews/<question_id>")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_update_interview_question(question_id: str):
    qoid = parse_object_id(question_id)
    if qoid is None:
        return error_response("Invalid question ID.", status=400, code="INVALID_ID")

    db = get_db()
    existing = db.interview_questions.find_one({"_id": qoid})
    if not existing:
        return error_response("Interview question not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    updates: dict = {"updated_at": utc_now()}
    if "prompt" in body or "question" in body:
        prompt = str(body.get("prompt") or body.get("question") or "").strip()
        if len(prompt) < 8:
            return error_response("Interview prompt must be at least 8 characters.", status=400, code="VALIDATION_ERROR")
        updates["prompt"] = prompt[:600]
    if "category" in body:
        updates["category"] = (str(body["category"]).strip() or "Technical")[:50]
    if "difficulty" in body:
        updates["difficulty"] = _normalize_interview_difficulty(body["difficulty"])
    if "expected_keywords" in body:
        raw_kw = body["expected_keywords"]
        if isinstance(raw_kw, str):
            raw_kw = [k.strip() for k in raw_kw.split(",") if k.strip()]
        elif not isinstance(raw_kw, list):
            raw_kw = []
        updates["expected_keywords"] = [str(k).strip()[:50] for k in raw_kw[:10] if str(k).strip()]
    if "reference_answer" in body:
        updates["reference_answer"] = str(body["reference_answer"] or "").strip()[:1000]
    if "course_id" in body:
        coid = parse_object_id(str(body.get("course_id") or "")) if body.get("course_id") else None
        cdoc = db.courses.find_one({"_id": coid}, {"title": 1}) if coid else None
        updates["course_id"] = coid
        updates["course_title"] = (cdoc or {}).get("title", "")

    db.interview_questions.update_one({"_id": qoid}, {"$set": updates})
    updated = db.interview_questions.find_one({"_id": qoid})
    return success_response(
        data={"question": _normalize_interview_question(updated)},
        message="Interview question updated.",
    )


@interview_bp.delete("/admin/interviews/<question_id>")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_delete_interview_question(question_id: str):
    qoid = parse_object_id(question_id)
    if qoid is None:
        return error_response("Invalid question ID.", status=400, code="INVALID_ID")
    db = get_db()
    res = db.interview_questions.delete_one({"_id": qoid})
    if res.deleted_count == 0:
        return error_response("Interview question not found.", status=404, code="NOT_FOUND")
    return success_response(data={"deleted": True, "id": question_id}, message="Interview question deleted.")


@interview_bp.get("/admin/interviews/sessions")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_list_interview_sessions():
    """List student AI interview sessions (with transcript + report) for faculty review."""
    db = get_db()
    status_filter = request.args.get("status", "all").strip().lower()
    query: dict = {}
    if status_filter != "all":
        query["status"] = status_filter

    sessions = []
    for doc in db.interview_sessions.find(query).sort("created_at", DESCENDING).limit(100):
        item = serialize_doc(doc)
        if "_id" in item and "id" not in item:
            item["id"] = str(item["_id"])
        student = db.users.find_one({"_id": doc.get("user_id")}, {"full_name": 1, "email": 1})
        item["student_name"] = (student or {}).get("full_name", "Student")
        item["student_email"] = (student or {}).get("email", "")
        if isinstance(item.get("conversation"), list):
            item["conversation"] = [
                {
                    **turn,
                    "text": turn.get("text") or "",
                }
                for turn in item["conversation"]
                if isinstance(turn, dict)
            ]
        sessions.append(item)
    return success_response(data={"sessions": sessions}, message="Interview sessions loaded for review.")


@interview_bp.get("/admin/interviews/triggers")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_list_interview_triggers():
    """List course-completion and manual interview triggers for administrative visibility."""
    db = get_db()
    triggers = []
    for doc in db.interview_triggers.find({}).sort("created_at", DESCENDING).limit(50):
        item = serialize_doc(doc)
        if "_id" in item and "id" not in item:
            item["id"] = str(item["_id"])
        student = db.users.find_one({"_id": doc.get("user_id")}, {"full_name": 1, "email": 1})
        item["student_name"] = (student or {}).get("full_name", "Student")
        item["student_email"] = (student or {}).get("email", "")
        triggers.append(item)
    return success_response(data={"triggers": triggers}, message="Interview triggers loaded.")


@interview_bp.delete("/admin/interviews/triggers/<trigger_id>")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_delete_interview_trigger(trigger_id: str):
    toid = parse_object_id(trigger_id)
    if toid is None:
        return error_response("Invalid trigger ID.", status=400, code="INVALID_ID")
    db = get_db()
    res = db.interview_triggers.delete_one({"_id": toid})
    if res.deleted_count == 0:
        return error_response("Interview trigger not found.", status=404, code="NOT_FOUND")
    return success_response(data={"deleted": True, "id": trigger_id}, message="Interview trigger removed.")


@interview_bp.post("/admin/interviews/sessions/<session_id>/review")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_review_interview_session(session_id: str):
    """Persist faculty review: decision, optional score override and feedback notes."""
    soid = parse_object_id(session_id)
    if soid is None:
        return error_response("Invalid session ID.", status=400, code="INVALID_ID")

    db = get_db()
    session_doc = db.interview_sessions.find_one({"_id": soid})
    if not session_doc:
        return error_response("Interview session not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    decision = str(body.get("decision", "approve")).strip().lower()
    if decision not in ("approve", "invalidate", "request_retake"):
        return error_response(
            "decision must be 'approve', 'invalidate' or 'request_retake'.",
            status=400,
            code="VALIDATION_ERROR",
        )
    notes = str(body.get("review_notes", "")).strip()[:600]

    override_raw = body.get("score_override")
    override_score = None
    if override_raw not in (None, ""):
        try:
            override_score = round(max(0.0, min(100.0, float(override_raw))), 1)
        except (TypeError, ValueError):
            return error_response("score_override must be a number between 0 and 100.", status=400, code="VALIDATION_ERROR")

    now = utc_now()
    review = {
        "decision": decision,
        "review_notes": notes,
        "score_override": override_score,
        "reviewed_by": g.current_user["email"],
        "reviewed_at": now.isoformat(),
    }
    updates: dict = {"faculty_review": review, "updated_at": now}
    if override_score is not None:
        updates["final_score"] = override_score
    if decision == "invalidate":
        updates["invalidated"] = True
    elif decision in ("approve", "request_retake"):
        updates["invalidated"] = False
        updates["retake_permitted"] = decision == "request_retake"

    db.interview_sessions.update_one({"_id": soid}, {"$set": updates})

    student_oid = session_doc.get("user_id")
    if isinstance(student_oid, ObjectId):
        from app.services.notification_service import create_notification  # local import: avoids cycles

        create_notification(
            db,
            user_oid=student_oid,
            title="AI Interview Reviewed by Faculty",
            message=(
                f"Faculty decision: {decision.replace('_', ' ')}."
                + (f" Final score updated to {override_score}%." if override_score is not None else "")
                + (f" Notes: {notes}" if notes else "")
            ),
            category="interview",
            link="/student/ai-interview",
        )

    record_audit_log(
        db,
        action="admin.interview_reviewed",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="interview_session",
        target_id=session_id,
        details={"decision": decision, "score_override": override_score, "review_notes": notes[:160]},
        ip_address=request.remote_addr,
    )
    updated = db.interview_sessions.find_one({"_id": soid})
    return success_response(data={"session": serialize_doc(updated)}, message="Interview review saved.")
