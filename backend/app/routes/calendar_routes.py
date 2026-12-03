from datetime import datetime, timezone
from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import ASCENDING, DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.models.user_model import serialize_doc, utc_now
from app.services.notification_service import broadcast_to_active_students, create_notification
from app.utils.response import error_response, success_response
from app.utils.validators import parse_object_id

calendar_bp = Blueprint("calendar", __name__)


def _to_date_str(val) -> str:
    if isinstance(val, datetime):
        return val.date().isoformat()
    s = str(val or "").strip()
    if len(s) >= 10:
        return s[:10]
    return utc_now().date().isoformat()


@calendar_bp.get("/calendar/events")
@jwt_required
def list_unified_calendar():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    user_role = g.current_user.get("role", "student")
    month = request.args.get("month", "").strip()  # YYYY-MM optional filter

    items: list[dict] = []

    # 1. Custom Calendar Events (personal or institution/cohort)
    cal_query: dict = {
        "$or": [
            {"user_id": user_oid},
            {"scope": {"$in": ["cohort", "institution"]}},
        ]
    }
    for doc in db.calendar_events.find(cal_query).sort("start_date", ASCENDING).limit(200):
        date_str = _to_date_str(doc.get("start_date"))
        items.append(
            {
                "id": f"cal_{doc['_id']}",
                "raw_id": str(doc["_id"]),
                "source_type": "calendar",
                "title": doc.get("title", "Calendar Item"),
                "description": doc.get("description", ""),
                "start_date": date_str,
                "end_date": _to_date_str(doc.get("end_date") or date_str),
                "time_label": doc.get("time_label", "09:00 AM"),
                "category": doc.get("category", "milestone"),
                "scope": doc.get("scope", "personal"),
                "completed": bool(doc.get("completed", False)),
                "editable": str(doc.get("user_id", "")) == g.current_user["id"] or user_role in ("admin", "super_admin"),
                "link": doc.get("link") or ("/student/calendar" if user_role == "student" else "/admin/calendar"),
                "created_by_name": doc.get("created_by_name", ""),
            }
        )

    # 2. Study Planner Schedules (student)
    if user_role == "student":
        for sc in db.study_schedules.find({"user_id": user_oid}).sort("scheduled_date", ASCENDING).limit(120):
            d_str = _to_date_str(sc.get("scheduled_date") or sc.get("date"))
            items.append(
                {
                    "id": f"study_{sc['_id']}",
                    "raw_id": str(sc["_id"]),
                    "source_type": "study_schedule",
                    "title": sc.get("title", "Study Session"),
                    "description": f"{sc.get('duration_minutes', 45)} min study block",
                    "start_date": d_str,
                    "end_date": d_str,
                    "time_label": f"{sc.get('duration_minutes', 45)}m block",
                    "category": "study",
                    "scope": "personal",
                    "completed": bool(sc.get("completed", False)),
                    "editable": True,
                    "link": "/student/planner",
                    "created_by_name": g.current_user.get("full_name", "You"),
                }
            )

        # 3. ML Revision Recommendations
        for rev in db.revision_recommendations.find({"user_id": user_oid}).limit(10):
            d_str = _to_date_str(rev.get("recommended_date"))
            items.append(
                {
                    "id": f"rev_{rev['_id']}",
                    "raw_id": str(rev["_id"]),
                    "source_type": "ml_revision",
                    "title": f"ML Revision: {rev.get('topic_title', 'Topic')}",
                    "description": rev.get("rationale", "Recommended by Adaptive ML Engine"),
                    "start_date": d_str,
                    "end_date": d_str,
                    "time_label": f"{rev.get('suggested_minutes', 30)}m priority",
                    "category": "revision",
                    "scope": "personal",
                    "completed": False,
                    "editable": False,
                    "link": "/student/ai-learning-path",
                    "created_by_name": "Adaptive ML Engine",
                }
            )

    # 4. Institutional Campus Events / Hackathons
    for ev in db.events.find({}).sort("start_date", ASCENDING).limit(60):
        d_str = _to_date_str(ev.get("start_date"))
        items.append(
            {
                "id": f"evt_{ev['_id']}",
                "raw_id": str(ev["_id"]),
                "source_type": "campus_event",
                "title": ev.get("title", "Academic Event"),
                "description": f"{ev.get('type', 'Workshop')} · {ev.get('mode', 'Online')}",
                "start_date": d_str,
                "end_date": d_str,
                "time_label": ev.get("mode", "Online"),
                "category": "event",
                "scope": "institution",
                "completed": False,
                "editable": False,
                "link": "/student/events" if user_role == "student" else "/admin/community",
                "created_by_name": ev.get("organizer", "CognifyPath Events"),
            }
        )

    # 5. Study Group Scheduled Sessions
    sess_query: dict = {}
    if user_role == "student":
        member_groups = [g_doc["_id"] for g_doc in db.study_groups.find({"member_ids": user_oid}, {"_id": 1})]
        if member_groups:
            sess_query = {"group_id": {"$in": member_groups}}
        else:
            sess_query = {"group_id": {"$in": []}}
    for gs in db.group_sessions.find(sess_query).sort("scheduled_date", ASCENDING).limit(60):
        d_str = _to_date_str(gs.get("scheduled_date"))
        items.append(
            {
                "id": f"grp_{gs['_id']}",
                "raw_id": str(gs["_id"]),
                "source_type": "group_session",
                "title": f"{gs.get('group_name', 'Study Group')}: {gs.get('title', 'Session')}",
                "description": gs.get("agenda", "Peer collaborative session"),
                "start_date": d_str,
                "end_date": d_str,
                "time_label": gs.get("time_label", "06:00 PM"),
                "category": "group_session",
                "scope": "cohort",
                "completed": False,
                "editable": False,
                "link": "/student/study-groups" if user_role == "student" else "/admin/community",
                "created_by_name": gs.get("host_name", "Study Lead"),
            }
        )

    if month:
        items = [it for it in items if it["start_date"].startswith(month)]

    items.sort(key=lambda x: (x["start_date"], x["time_label"]))
    return success_response(data={"events": items, "total": len(items)}, message="Unified calendar loaded.")


@calendar_bp.post("/calendar/events")
@jwt_required
def create_calendar_event():
    body = request.get_json(silent=True) or {}
    title = str(body.get("title", "")).strip()
    start_date = str(body.get("start_date", "")).strip()
    if len(title) < 2 or len(start_date) < 10:
        return error_response("Event title and start_date (YYYY-MM-DD) are required.", status=400, code="VALIDATION_ERROR")

    role = g.current_user.get("role", "student")
    scope = str(body.get("scope", "personal")).strip().lower()
    if scope not in ("personal", "cohort", "institution"):
        scope = "personal"
    if scope in ("cohort", "institution") and role == "student":
        scope = "personal"

    category = str(body.get("category", "milestone")).strip().lower()
    if category not in ("study", "assessment", "event", "revision", "group_session", "milestone", "deadline"):
        category = "milestone"

    db = get_db()
    now = utc_now()
    doc = {
        "user_id": ObjectId(g.current_user["id"]),
        "created_by_name": g.current_user.get("full_name", "User"),
        "created_by_role": role,
        "title": title[:140],
        "description": str(body.get("description", "")).strip()[:500],
        "start_date": start_date[:10],
        "end_date": str(body.get("end_date") or start_date)[:10],
        "time_label": str(body.get("time_label", "10:00 AM")).strip()[:30],
        "category": category,
        "scope": scope,
        "completed": False,
        "created_at": now,
        "updated_at": now,
    }
    res = db.calendar_events.insert_one(doc)
    doc["_id"] = res.inserted_id

    if scope in ("cohort", "institution") and bool(body.get("notify_students", True)):
        broadcast_to_active_students(
            db,
            title=f"Calendar Update: {title[:70]}",
            message=f"Scheduled for {doc['start_date']} ({doc['time_label']}) by {g.current_user.get('full_name')}.",
            category="calendar",
            link="/student/calendar",
        )

    return success_response(
        data={
            "event": {
                "id": f"cal_{res.inserted_id}",
                "raw_id": str(res.inserted_id),
                "source_type": "calendar",
                "title": doc["title"],
                "description": doc["description"],
                "start_date": doc["start_date"],
                "end_date": doc["end_date"],
                "time_label": doc["time_label"],
                "category": doc["category"],
                "scope": doc["scope"],
                "completed": False,
                "editable": True,
                "link": "/student/calendar" if role == "student" else "/admin/calendar",
                "created_by_name": doc["created_by_name"],
            }
        },
        message="Calendar event saved.",
        status=201,
    )


@calendar_bp.patch("/calendar/events/<raw_id>")
@jwt_required
def update_calendar_event(raw_id: str):
    source_type = request.args.get("source_type", "calendar").strip().lower()
    if source_type not in ("calendar", "study_schedule"):
        return error_response("Only custom calendar and study planner entries can be updated here.", status=400, code="VALIDATION_ERROR")

    eoid = parse_object_id(raw_id)
    if eoid is None:
        return error_response("Invalid event ID.", status=400, code="INVALID_ID")

    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    role = g.current_user.get("role", "student")
    body = request.get_json(silent=True) or {}
    now = utc_now()

    if source_type == "study_schedule":
        sched = db.study_schedules.find_one({"_id": eoid, "user_id": user_oid})
        if not sched:
            return error_response("Study schedule item not found.", status=404, code="NOT_FOUND")
        updates: dict = {"updated_at": now}
        if "completed" in body and isinstance(body["completed"], bool):
            updates["completed"] = body["completed"]
        if "title" in body and str(body["title"]).strip():
            updates["title"] = str(body["title"]).strip()[:140]
        db.study_schedules.update_one({"_id": eoid}, {"$set": updates})
        return success_response(data={"updated": True, "raw_id": raw_id}, message="Study block updated.")

    existing = db.calendar_events.find_one({"_id": eoid})
    if not existing:
        return error_response("Calendar event not found.", status=404, code="NOT_FOUND")
    if str(existing.get("user_id")) != g.current_user["id"] and role not in ("admin", "super_admin"):
        return error_response("Forbidden to edit this calendar event.", status=403, code="FORBIDDEN")

    updates = {"updated_at": now}
    if "title" in body and str(body["title"]).strip():
        updates["title"] = str(body["title"]).strip()[:140]
    if "description" in body:
        updates["description"] = str(body["description"]).strip()[:500]
    if "start_date" in body and len(str(body["start_date"]).strip()) >= 10:
        updates["start_date"] = str(body["start_date"]).strip()[:10]
    if "time_label" in body:
        updates["time_label"] = str(body["time_label"]).strip()[:30]
    if "completed" in body and isinstance(body["completed"], bool):
        updates["completed"] = body["completed"]

    db.calendar_events.update_one({"_id": eoid}, {"$set": updates})
    return success_response(data={"updated": True, "raw_id": raw_id}, message="Calendar event updated.")


@calendar_bp.delete("/calendar/events/<raw_id>")
@jwt_required
def delete_calendar_event(raw_id: str):
    eoid = parse_object_id(raw_id)
    if eoid is None:
        return error_response("Invalid event ID.", status=400, code="INVALID_ID")

    db = get_db()
    existing = db.calendar_events.find_one({"_id": eoid})
    if not existing:
        return error_response("Calendar event not found.", status=404, code="NOT_FOUND")

    role = g.current_user.get("role", "student")
    if str(existing.get("user_id")) != g.current_user["id"] and role not in ("admin", "super_admin"):
        return error_response("You can only remove your own calendar items.", status=403, code="FORBIDDEN")

    db.calendar_events.delete_one({"_id": eoid})
    return success_response(data={"deleted": True, "raw_id": raw_id}, message="Calendar event removed.")


@calendar_bp.get("/search")
@jwt_required
def global_quick_search():
    db = get_db()
    q = request.args.get("q", "").strip()
    role = g.current_user.get("role", "student")
    uid = g.current_user["id"]

    if len(q) < 1:
        return success_response(data={"results": []}, message="Enter a search query.")

    results: list[dict] = []

    # Courses
    for c in db.courses.find({"$or": [{"title": {"$regex": q, "$options": "i"}}, {"category": {"$regex": q, "$options": "i"}}]}).limit(5):
        results.append(
            {
                "id": f"course_{c['_id']}",
                "type": "Course",
                "title": c.get("title", "Course"),
                "subtitle": f"{c.get('category', 'CS')} · {c.get('difficulty', 'Intermediate')}",
                "path": f"/student/courses/{c['_id']}" if role == "student" else "/admin/courses",
            }
        )

    # Topics
    for t in db.topics.find({"title": {"$regex": q, "$options": "i"}}).limit(5):
        results.append(
            {
                "id": f"topic_{t['_id']}",
                "type": "Topic",
                "title": t.get("title", "Topic"),
                "subtitle": t.get("difficulty", "Curriculum Module"),
                "path": f"/student/courses/{t.get('course_id')}" if role == "student" and t.get("course_id") else "/admin/courses",
            }
        )

    # Study Groups
    for sg in db.study_groups.find({"$or": [{"name": {"$regex": q, "$options": "i"}}, {"topic": {"$regex": q, "$options": "i"}}]}).limit(4):
        results.append(
            {
                "id": f"group_{sg['_id']}",
                "type": "Study Cohort",
                "title": sg.get("name", "Study Cohort"),
                "subtitle": sg.get("topic", "Collaborative Learning"),
                "path": "/student/study-groups" if role == "student" else "/admin/community",
            }
        )

    # Mail threads
    for m in (
        db.mail_messages.find(
            {
                "participant_ids": uid,
                f"user_states.{uid}.purged": {"$ne": True},
                "$or": [{"subject": {"$regex": q, "$options": "i"}}, {"sender_name": {"$regex": q, "$options": "i"}}],
            }
        )
        .sort("created_at", DESCENDING)
        .limit(4)
    ):
        results.append(
            {
                "id": f"mail_{m['_id']}",
                "type": "Mail",
                "title": m.get("subject", "Mail Message"),
                "subtitle": f"From {m.get('sender_name', '')}",
                "path": "/student/mail" if role == "student" else "/admin/mail",
            }
        )

    # Calendar Events
    for ce in db.calendar_events.find(
        {"$or": [{"user_id": ObjectId(uid)}, {"scope": {"$in": ["cohort", "institution"]}}], "title": {"$regex": q, "$options": "i"}}
    ).limit(4):
        results.append(
            {
                "id": f"cal_{ce['_id']}",
                "type": "Calendar",
                "title": ce.get("title", "Calendar Item"),
                "subtitle": f"{ce.get('start_date', '')} · {ce.get('time_label', '')}",
                "path": "/student/calendar" if role == "student" else "/admin/calendar",
            }
        )

    # Students (for Instructor / Admin / Super Admin)
    if role in ("instructor", "admin", "super_admin"):
        for st in db.users.find(
            {
                "role": "student",
                "$or": [
                    {"full_name": {"$regex": q, "$options": "i"}},
                    {"email": {"$regex": q, "$options": "i"}},
                    {"department": {"$regex": q, "$options": "i"}},
                ],
            }
        ).limit(6):
            results.append(
                {
                    "id": f"student_{st['_id']}",
                    "type": "Student 360",
                    "title": st.get("full_name", "Student"),
                    "subtitle": f"{st.get('email', '')} · {st.get('department', 'MCA')}",
                    "path": f"/admin/students?studentId={st['_id']}",
                }
            )

    return success_response(data={"results": results[:20]}, message="Quick search results loaded.")
