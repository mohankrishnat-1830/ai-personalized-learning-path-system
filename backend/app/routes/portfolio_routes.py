import re
from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.user_model import serialize_doc, serialize_public_student, serialize_user, utc_now
from app.utils.response import error_response, success_response

portfolio_bp = Blueprint("portfolio", __name__)


def _sanitize_http_url(url: str) -> str:
    clean = (url or "").strip()[:200]
    if not clean:
        return ""
    if clean.lower().startswith(("http://", "https://")):
        return clean
    return ""


def _build_portfolio_payload(db, user_doc: dict, public_view: bool = False) -> dict:
    user_oid = user_doc["_id"]
    p_doc = db.portfolios.find_one({"user_id": user_oid})
    base_slug = re.sub(r"[^a-z0-9]+", "-", (user_doc.get("full_name") or "scholar").lower()).strip("-") or "scholar"
    default_slug = f"{base_slug}-{str(user_oid)[-4:]}"

    if not p_doc:
        now = utc_now()
        p_doc = {
            "user_id": user_oid,
            "slug": default_slug,
            "summary": user_doc.get("bio") or "MCA Scholar building distributed backends and applied ML systems.",
            "github_url": "",
            "linkedin_url": "",
            "projects": [
                {
                    "title": "Adaptive ML Learning Path Engine",
                    "tech_stack": "Python, Flask, Scikit-learn, MongoDB",
                    "description": "Supervised readiness predictor and weak-topic revision scheduler.",
                    "link": "",
                }
            ],
            "achievements": ["Active Scholar on CognifyPath LMS"],
            "is_public": True,
            "created_at": now,
            "updated_at": now,
        }
        db.portfolios.insert_one(p_doc)
        p_doc = db.portfolios.find_one({"user_id": user_oid})
    elif not p_doc.get("slug"):
        backfill = {
            "slug": default_slug,
            "summary": p_doc.get("summary") or user_doc.get("bio") or "MCA Scholar building distributed backends and applied ML systems.",
            "projects": p_doc.get("projects") or [],
            "achievements": p_doc.get("achievements") or ["Active Scholar on CognifyPath LMS"],
            "is_public": True,
            "updated_at": utc_now(),
        }
        db.portfolios.update_one({"_id": p_doc["_id"]}, {"$set": backfill})
        p_doc = db.portfolios.find_one({"_id": p_doc["_id"]})

    completed_courses = db.enrollments.count_documents({"user_id": user_oid, "status": "completed"})
    total_courses = db.enrollments.count_documents({"user_id": user_oid})
    coding_passed = db.coding_submissions.count_documents({"user_id": user_oid, "passed_all": True})
    certs = [
        serialize_doc(c)
        for c in db.certificates.find({"user_id": user_oid}).sort("issued_at", DESCENDING).limit(12)
    ]
    latest_pred = db.ml_predictions.find_one({"user_id": user_oid}, sort=[("created_at", DESCENDING)])
    interview_docs = list(db.interview_sessions.find({"user_id": user_oid, "status": "completed"}).limit(10))
    avg_interview = (
        round(sum(float(i.get("average_score", 0)) for i in interview_docs) / len(interview_docs), 1)
        if interview_docs
        else 0.0
    )

    student_payload = serialize_public_student(user_doc) if public_view else serialize_user(user_doc)
    return {
        "portfolio": serialize_doc(p_doc),
        "student": student_payload,
        "metrics": {
            "enrolled_courses": total_courses,
            "completed_courses": completed_courses,
            "coding_problems_solved": coding_passed,
            "certificates_count": len(certs),
            "predicted_readiness": (latest_pred or {}).get("predicted_exam_score"),
            "avg_interview_score": avg_interview,
        },
        "certificates": certs,
    }


@portfolio_bp.get("/portfolio")
@jwt_required
@roles_required("student")
def get_my_portfolio():
    db = get_db()
    payload = _build_portfolio_payload(db, g.current_user_doc, public_view=False)
    return success_response(data=payload, message="Portfolio loaded from MongoDB.")


@portfolio_bp.put("/portfolio")
@jwt_required
@roles_required("student")
def update_my_portfolio():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    body = request.get_json(silent=True) or {}

    _build_portfolio_payload(db, g.current_user_doc, public_view=False)

    updates: dict = {"updated_at": utc_now()}
    if "summary" in body:
        updates["summary"] = str(body["summary"]).strip()[:800]
    if "github_url" in body:
        updates["github_url"] = _sanitize_http_url(str(body["github_url"]))
    if "linkedin_url" in body:
        updates["linkedin_url"] = _sanitize_http_url(str(body["linkedin_url"]))
    if "is_public" in body and isinstance(body["is_public"], bool):
        updates["is_public"] = body["is_public"]
    if "projects" in body and isinstance(body["projects"], list):
        updates["projects"] = [
            {
                "title": str(p.get("title", "")).strip()[:120],
                "tech_stack": str(p.get("tech_stack", "")).strip()[:120],
                "description": str(p.get("description", "")).strip()[:400],
                "link": _sanitize_http_url(str(p.get("link", ""))),
            }
            for p in body["projects"][:10]
            if str(p.get("title", "")).strip()
        ]
    if "achievements" in body and isinstance(body["achievements"], list):
        updates["achievements"] = [str(a).strip()[:160] for a in body["achievements"][:12] if str(a).strip()]

    db.portfolios.update_one({"user_id": user_oid}, {"$set": updates})
    payload = _build_portfolio_payload(db, g.current_user_doc, public_view=False)
    return success_response(data=payload, message="Portfolio updated in MongoDB.")


@portfolio_bp.get("/portfolio/public/<slug>")
def get_public_portfolio(slug: str):
    db = get_db()
    p_doc = db.portfolios.find_one({"slug": slug.strip().lower(), "is_public": True})
    if not p_doc:
        return error_response("Public portfolio not found or set to private.", status=404, code="NOT_FOUND")
    user_doc = db.users.find_one({"_id": p_doc["user_id"]})
    if not user_doc:
        return error_response("Portfolio owner not found.", status=404, code="NOT_FOUND")
    payload = _build_portfolio_payload(db, user_doc, public_view=True)
    return success_response(data=payload, message="Public portfolio loaded.")
