from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import ASCENDING, DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.user_model import serialize_doc, utc_now
from app.utils.response import error_response, success_response
from app.utils.validators import parse_object_id

notes_bp = Blueprint("notes", __name__)


@notes_bp.get("/notes")
@jwt_required
@roles_required("student")
def list_notes():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    items = [serialize_doc(d) for d in db.notes.find({"user_id": user_oid}).sort("updated_at", DESCENDING).limit(50)]
    return success_response(data={"notes": items}, message="Study notes loaded.")


@notes_bp.post("/notes")
@jwt_required
@roles_required("student")
def create_note():
    body = request.get_json(silent=True) or {}
    title = str(body.get("title", "")).strip()
    content = str(body.get("content", "")).strip()
    tag = str(body.get("tag", "General")).strip()[:40]
    if len(title) < 2 or len(content) < 2:
        return error_response("Note title and content are required.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    now = utc_now()
    doc = {
        "user_id": ObjectId(g.current_user["id"]),
        "title": title[:140],
        "content": content[:5000],
        "tag": tag,
        "created_at": now,
        "updated_at": now,
    }
    res = db.notes.insert_one(doc)
    doc["_id"] = res.inserted_id
    return success_response(data={"note": serialize_doc(doc)}, message="Note saved.", status=201)


@notes_bp.delete("/notes/<note_id>")
@jwt_required
@roles_required("student")
def delete_note(note_id: str):
    noid = parse_object_id(note_id)
    if noid is None:
        return error_response("Invalid note ID.", status=400, code="INVALID_ID")
    db = get_db()
    res = db.notes.delete_one({"_id": noid, "user_id": ObjectId(g.current_user["id"])})
    if res.deleted_count == 0:
        return error_response("Note not found.", status=404, code="NOT_FOUND")
    return success_response(data={"deleted": True, "id": note_id}, message="Note deleted.")


@notes_bp.get("/bookmarks")
@jwt_required
@roles_required("student")
def list_bookmarks():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    items = [serialize_doc(d) for d in db.bookmarks.find({"user_id": user_oid}).sort("created_at", DESCENDING).limit(50)]
    return success_response(data={"bookmarks": items}, message="Bookmarks loaded.")


@notes_bp.post("/bookmarks")
@jwt_required
@roles_required("student")
def create_bookmark():
    body = request.get_json(silent=True) or {}
    title = str(body.get("title", "")).strip()
    url = str(body.get("url", "")).strip()
    category = str(body.get("category", "Course Resource")).strip()[:50]
    if len(title) < 2 or not url:
        return error_response("Bookmark title and URL are required.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    doc = {
        "user_id": ObjectId(g.current_user["id"]),
        "title": title[:140],
        "url": url[:500],
        "category": category,
        "created_at": utc_now(),
    }
    res = db.bookmarks.insert_one(doc)
    doc["_id"] = res.inserted_id
    return success_response(data={"bookmark": serialize_doc(doc)}, message="Bookmark saved.", status=201)


@notes_bp.delete("/bookmarks/<bookmark_id>")
@jwt_required
@roles_required("student")
def delete_bookmark(bookmark_id: str):
    boid = parse_object_id(bookmark_id)
    if boid is None:
        return error_response("Invalid bookmark ID.", status=400, code="INVALID_ID")
    db = get_db()
    res = db.bookmarks.delete_one({"_id": boid, "user_id": ObjectId(g.current_user["id"])})
    if res.deleted_count == 0:
        return error_response("Bookmark not found.", status=404, code="NOT_FOUND")
    return success_response(data={"deleted": True, "id": bookmark_id}, message="Bookmark removed.")


@notes_bp.get("/schedules")
@jwt_required
@roles_required("student")
def list_schedules():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    items = [
        serialize_doc(d)
        for d in db.study_schedules.find({"user_id": user_oid}).sort("scheduled_date", ASCENDING).limit(50)
    ]
    return success_response(data={"schedules": items}, message="Study planner loaded.")


@notes_bp.post("/schedules")
@jwt_required
@roles_required("student")
def create_schedule():
    body = request.get_json(silent=True) or {}
    title = str(body.get("title", "")).strip()
    scheduled_date = str(body.get("scheduled_date", "")).strip()
    duration_minutes = max(15, int(body.get("duration_minutes", 45) or 45))
    if len(title) < 2 or not scheduled_date:
        return error_response("Task title and scheduled_date are required.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    doc = {
        "user_id": ObjectId(g.current_user["id"]),
        "title": title[:140],
        "scheduled_date": scheduled_date,
        "duration_minutes": duration_minutes,
        "completed": False,
        "created_at": utc_now(),
    }
    res = db.study_schedules.insert_one(doc)
    doc["_id"] = res.inserted_id
    return success_response(data={"schedule": serialize_doc(doc)}, message="Study session scheduled.", status=201)


@notes_bp.patch("/schedules/<schedule_id>")
@jwt_required
@roles_required("student")
def toggle_schedule(schedule_id: str):
    soid = parse_object_id(schedule_id)
    if soid is None:
        return error_response("Invalid schedule ID.", status=400, code="INVALID_ID")
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    doc = db.study_schedules.find_one({"_id": soid, "user_id": user_oid})
    if not doc:
        return error_response("Scheduled task not found.", status=404, code="NOT_FOUND")
    new_val = not bool(doc.get("completed", False))
    db.study_schedules.update_one({"_id": soid}, {"$set": {"completed": new_val}})
    return success_response(data={"id": schedule_id, "completed": new_val}, message="Schedule updated.")


@notes_bp.delete("/schedules/<schedule_id>")
@jwt_required
@roles_required("student")
def delete_schedule(schedule_id: str):
    soid = parse_object_id(schedule_id)
    if soid is None:
        return error_response("Invalid schedule ID.", status=400, code="INVALID_ID")
    db = get_db()
    res = db.study_schedules.delete_one({"_id": soid, "user_id": ObjectId(g.current_user["id"])})
    if res.deleted_count == 0:
        return error_response("Schedule item not found.", status=404, code="NOT_FOUND")
    return success_response(data={"deleted": True, "id": schedule_id}, message="Schedule deleted.")
