from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.user_model import serialize_doc
from app.services.auth_service import ServiceError
from app.services.course_service import record_video_watch_progress, update_topic_progress
from app.utils.response import error_response, success_response

progress_bp = Blueprint("progress", __name__, url_prefix="/progress")


@progress_bp.get("")
@jwt_required
@roles_required("student")
def get_progress_history():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    enrollments = list(db.enrollments.find({"user_id": user_oid}).sort("updated_at", DESCENDING))
    items = []
    for enr in enrollments:
        course = db.courses.find_one({"_id": enr.get("course_id")})
        prog = db.progress.find_one({"user_id": user_oid, "course_id": enr.get("course_id")})
        if course:
            items.append(
                {
                    "course_id": str(course["_id"]),
                    "title": course.get("title"),
                    "category": course.get("category"),
                    "difficulty": course.get("difficulty"),
                    "banner_theme": course.get("banner_theme", ""),
                    "progress_percentage": enr.get("progress_percentage", 0),
                    "status": enr.get("status", "in_progress"),
                    "completed_topics_count": len((prog or {}).get("completed_topic_ids", [])),
                    "total_topics_count": db.topics.count_documents({"course_id": course["_id"]}),
                    "time_spent_minutes": (prog or {}).get("time_spent_minutes", 0),
                    "updated_at": enr.get("updated_at").isoformat() if enr.get("updated_at") else None,
                }
            )
    return success_response(data={"items": items}, message="Learning progress loaded.")


@progress_bp.post("/update")
@jwt_required
@roles_required("student")
def update_progress():
    body = request.get_json(silent=True) or {}
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    try:
        result = update_topic_progress(
            db,
            user_oid=user_oid,
            user_email=g.current_user["email"],
            course_id=str(body.get("course_id", "")),
            topic_id=str(body.get("topic_id", "")),
            completed=bool(body.get("completed", True)),
            minutes_spent=int(body.get("minutes_spent", 0) or 0),
            ip_address=request.remote_addr,
        )
    except ServiceError as exc:
        return error_response(exc.message, status=exc.status, code=exc.code)
    return success_response(data=result, message="Learning progress updated in MongoDB.")


@progress_bp.post("/video-complete")
@jwt_required
@roles_required("student")
def record_video_progress():
    body = request.get_json(silent=True) or {}
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    try:
        result = record_video_watch_progress(
            db,
            user_oid=user_oid,
            user_email=g.current_user["email"],
            course_id=str(body.get("course_id", "")),
            topic_id=str(body.get("topic_id", "")),
            watch_percentage=float(
                body.get("watch_percentage")
                if body.get("watch_percentage") is not None
                else body.get("watch_percent", 100)
            ),
            playback_rate=float(
                body.get("playback_rate")
                if body.get("playback_rate") is not None
                else body.get("playback_speed", 1.0)
            ),
            minutes_spent=int(body.get("minutes_spent", 0) or 0),
            ip_address=request.remote_addr,
        )
    except ServiceError as exc:
        return error_response(exc.message, status=exc.status, code=exc.code)
    return success_response(data=result, message="Video lecture watch progress synced.")


@progress_bp.get("/topics")
@jwt_required
@roles_required("student")
def get_topic_performance():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    docs = list(db.topic_performance.find({"user_id": user_oid}).sort("updated_at", DESCENDING))
    items = []
    for doc in docs:
        s = serialize_doc(doc)
        s["id"] = s.pop("_id")
        items.append(s)
    return success_response(data={"topics": items}, message="Topic performance loaded.")
