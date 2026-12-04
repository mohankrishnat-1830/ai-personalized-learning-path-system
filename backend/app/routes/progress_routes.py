from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.user_model import serialize_doc
from app.services.auth_service import ServiceError
from app.services.course_service import (
    compute_course_completion_eligibility,
    compute_final_assessment_stages,
    record_activity_completion,
    record_video_watch_progress,
    update_topic_progress,
)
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
        prog = db.progress.find_one({"user_id": user_oid, "course_id": enr.get("course_id")}) or {}
        if course:
            coid = course["_id"]
            completed_set = {str(x) for x in prog.get("completed_topic_ids", [])}
            modules = list(db.modules.find({"course_id": coid}).sort("order", 1))
            topics = list(db.topics.find({"course_id": coid}).sort("order", 1))
            next_topic = next((t for t in topics if str(t["_id"]) not in completed_set), topics[0] if topics else None)
            current_mod = None
            if next_topic and next_topic.get("module_id"):
                current_mod = next((m for m in modules if m["_id"] == next_topic.get("module_id")), None)
            elif modules:
                current_mod = modules[0]

            next_act_title = None
            next_act_type = None
            if next_topic:
                acts = next_topic.get("activities") or []
                done_acts = set(str(x) for x in prog.get("completed_activity_ids", []))
                next_act = next((a for a in acts if str(a.get("id")) not in done_acts), None)
                if next_act:
                    next_act_title = next_act.get("title")
                    next_act_type = next_act.get("type")
                elif str(next_topic["_id"]) not in {str(x) for x in prog.get("video_completed_topic_ids", [])} and db.videos.count_documents({"topic_id": next_topic["_id"]}) > 0:
                    next_act_title = "Watch Lecture Video"
                    next_act_type = "video"
                elif str(next_topic["_id"]) not in {str(x) for x in prog.get("quiz_completed_topic_ids", [])} and db.quizzes.count_documents({"topic_id": next_topic["_id"]}) > 0:
                    next_act_title = "Complete Topic Quiz"
                    next_act_type = "quiz"
                elif db.coding_problems.count_documents({"topic_id": next_topic["_id"]}) > 0:
                    next_act_title = "Solve Coding Lab"
                    next_act_type = "coding_lab"
                else:
                    next_act_title = next_topic.get("title")
                    next_act_type = "reading"

            completion_assignment = db.course_completion_assignments.find_one({"user_id": user_oid, "course_id": coid})
            elig = compute_course_completion_eligibility(db, user_oid, coid)
            stages = compute_final_assessment_stages(
                db,
                user_oid=user_oid,
                course_oid=coid,
                course_doc=course,
                completion_assignment=completion_assignment,
                completion_eligibility=elig,
            )
            banner_ref = course.get("banner_url") or course.get("cover_image_url") or ""
            items.append(
                {
                    "course_id": str(coid),
                    "title": course.get("title"),
                    "category": course.get("category"),
                    "difficulty": course.get("difficulty"),
                    "banner_theme": course.get("banner_theme", ""),
                    "banner_url": banner_ref,
                    "cover_image_url": banner_ref,
                    "thumbnail_url": course.get("thumbnail_url") or banner_ref,
                    "display_order": course.get("display_order", 1),
                    "modules_count": len(modules) if modules else (1 if topics else 0),
                    "topics_count": len(topics),
                    "progress_percentage": enr.get("progress_percentage", 0),
                    "status": enr.get("status", "in_progress"),
                    "completed_topics_count": len(completed_set),
                    "total_topics_count": len(topics),
                    "time_spent_minutes": prog.get("time_spent_minutes", 0),
                    "current_module_title": (current_mod or {}).get("title") or "Core Curriculum",
                    "current_topic_id": str(next_topic["_id"]) if next_topic else None,
                    "current_topic_title": (next_topic or {}).get("title"),
                    "next_activity_title": next_act_title,
                    "next_activity_type": next_act_type,
                    "completion_assignment": serialize_doc(completion_assignment) if completion_assignment else None,
                    "final_assessment_stages": stages,
                    "certificate": elig.get("certificate"),
                    "updated_at": enr.get("updated_at").isoformat() if enr.get("updated_at") else None,
                }
            )
    return success_response(data={"items": items}, message="Learning progress loaded.")


@progress_bp.post("/activity-complete")
@jwt_required
@roles_required("student")
def complete_topic_activity():
    body = request.get_json(silent=True) or {}
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    try:
        result = record_activity_completion(
            db,
            user_oid=user_oid,
            user_email=g.current_user["email"],
            course_id=str(body.get("course_id", "")),
            topic_id=str(body.get("topic_id", "")),
            activity_id=str(body.get("activity_id", "")),
            status=str(body.get("status", "completed")).strip().lower(),
            minutes_spent=int(body.get("minutes_spent", 5) or 5),
            ip_address=request.remote_addr,
        )
    except ServiceError as exc:
        return error_response(exc.message, status=exc.status, code=exc.code)
    return success_response(data=result, message="Activity progress saved.")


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
