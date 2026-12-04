from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.ml.engine import (
    compute_and_persist_learning_intelligence,
    get_model_diagnostics,
    train_and_persist_readiness_model,
)
from app.ml.content_recommender import build_personalized_content_recommendations
from app.models.user_model import record_audit_log, serialize_doc
from app.services.gemini_service import generate_study_assistant_reply
from app.services.rbac_service import ADMIN_PORTAL_ROLES
from app.utils.response import error_response, success_response

ai_bp = Blueprint("ai", __name__, url_prefix="/ai")


@ai_bp.get("/model-status")
@jwt_required
def get_ml_model_status():
    db = get_db()
    diag = get_model_diagnostics(db=db)
    return success_response(data=diag, message="ML model diagnostics loaded.")


@ai_bp.post("/train")
@jwt_required
@roles_required(*ADMIN_PORTAL_ROLES)
def retrain_ml_model():
    db = get_db()
    bundle = train_and_persist_readiness_model(db=db)
    record_audit_log(
        db,
        action="ai.ml_model_retrained",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="ml_model",
        details=bundle["metrics"],
        ip_address=request.remote_addr,
    )
    return success_response(
        data={
            "metrics": bundle["metrics"],
            "feature_importances": bundle["feature_importances"],
        },
        message="Supervised ML readiness pipeline retrained and persisted.",
    )


@ai_bp.get("/learning-path")
@jwt_required
@roles_required("student")
def get_learning_path():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    lp = db.learning_paths.find_one({"user_id": user_oid})
    if not lp or not lp.get("recommended_courses"):
        bundle = compute_and_persist_learning_intelligence(db, user_oid)
        return success_response(data=bundle, message="Adaptive learning path generated from MongoDB telemetry.")

    pred_cursor = db.ml_predictions.find({"user_id": user_oid}).sort("created_at", DESCENDING).limit(1)
    pred_docs = [serialize_doc(d) for d in pred_cursor]
    latest_pred = pred_docs[0] if pred_docs else None
    sg = (latest_pred or {}).get("skill_gap_analysis") or {}
    if not latest_pred or "strengths" not in sg or "skill_coverage_pct" not in sg or "cluster_recommendation" not in latest_pred:
        bundle = compute_and_persist_learning_intelligence(db, user_oid)
        return success_response(data=bundle, message="Adaptive learning path refreshed from MongoDB telemetry.")

    weak_docs = [serialize_doc(d) for d in db.weak_topics.find({"user_id": user_oid}).sort("accuracy", 1)]
    rev_docs = [
        serialize_doc(d)
        for d in db.revision_recommendations.find({"user_id": user_oid}).sort("priority_score", DESCENDING)
    ]
    diag = get_model_diagnostics(db=db)

    return success_response(
        data={
            "learning_path": serialize_doc(lp),
            "prediction": pred_docs[0] if pred_docs else None,
            "weak_topics": weak_docs,
            "revision_recommendations": rev_docs,
            "model_metrics": (pred_docs[0] or {}).get("model_metrics") or diag["metrics"],
        },
        message="Adaptive learning path loaded.",
    )


@ai_bp.post("/learning-path/generate")
@jwt_required
@roles_required("student")
def regenerate_learning_path():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    bundle = compute_and_persist_learning_intelligence(db, user_oid)

    record_audit_log(
        db,
        action="ai.learning_path_generated",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="learning_path",
        details={
            "predicted_score": (bundle.get("prediction") or {}).get("predicted_exam_score"),
            "recommended_difficulty": (bundle.get("learning_path") or {}).get("recommended_difficulty"),
        },
        ip_address=request.remote_addr,
    )
    return success_response(data=bundle, message="Adaptive ML learning path recomputed and persisted.")


@ai_bp.get("/predict-performance")
@jwt_required
@roles_required("student")
def predict_performance():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    bundle = compute_and_persist_learning_intelligence(db, user_oid)
    history = [
        serialize_doc(doc)
        for doc in db.ml_predictions.find({"user_id": user_oid}).sort("created_at", DESCENDING).limit(8)
    ]
    return success_response(
        data={
            "prediction": bundle["prediction"],
            "history": history,
            "model_metrics": bundle.get("model_metrics"),
        },
        message="Supervised ML readiness prediction computed.",
    )


@ai_bp.get("/revision-recommendations")
@jwt_required
@roles_required("student")
def get_revision_recommendations():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    items = [
        serialize_doc(doc)
        for doc in db.revision_recommendations.find({"user_id": user_oid}).sort("priority_score", DESCENDING)
    ]
    if not items:
        bundle = compute_and_persist_learning_intelligence(db, user_oid)
        items = bundle["revision_recommendations"]
    return success_response(
        data={"recommendations": items},
        message="Revision schedule loaded.",
    )


@ai_bp.post("/study-assistant")
@jwt_required
@roles_required("student")
def ask_study_assistant():
    body = request.get_json(silent=True) or {}
    question = str(body.get("question", "")).strip()
    if len(question) < 3:
        return error_response("Please enter a study question (min 3 characters).", status=400, code="VALIDATION_ERROR")

    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    weak_docs = list(db.weak_topics.find({"user_id": user_oid}).sort("accuracy", 1).limit(3))
    weak_titles = [w.get("topic_title", "") for w in weak_docs if w.get("topic_title")]

    pred = db.ml_predictions.find_one({"user_id": user_oid}, sort=[("created_at", DESCENDING)])
    readiness = float((pred or {}).get("predicted_exam_score", 68.0))

    enrollments = list(db.enrollments.find({"user_id": user_oid}).limit(5))
    course_titles = []
    for enr in enrollments:
        c = db.courses.find_one({"_id": enr.get("course_id")})
        if c and c.get("title"):
            course_titles.append(c["title"])

    result = generate_study_assistant_reply(
        question=question[:1000],
        weak_topics=weak_titles,
        readiness_score=readiness,
        course_titles=course_titles,
    )
    return success_response(data=result, message="Study assistant guidance ready.")


@ai_bp.get("/content-recommendations")
@jwt_required
@roles_required("student")
def get_personalized_content_recommendations():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    payload = build_personalized_content_recommendations(db, user_oid)
    return success_response(
        data=payload,
        message="Personalized multi-modal learning recommendations generated from MongoDB telemetry.",
    )
