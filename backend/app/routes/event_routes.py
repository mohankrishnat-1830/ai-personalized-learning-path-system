from uuid import uuid4
from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import ASCENDING, DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.user_model import record_audit_log, serialize_doc, utc_now
from app.services.notification_service import create_notification
from app.utils.response import error_response, success_response
from app.utils.validators import parse_object_id

event_bp = Blueprint("events", __name__)


@event_bp.get("/events")
@jwt_required
def list_events():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    reg_docs = list(db.event_registrations.find({"user_id": user_oid}))
    reg_set = {str(r["event_id"]) for r in reg_docs}

    events = []
    for doc in db.events.find({}).sort("start_date", ASCENDING):
        s = serialize_doc(doc)
        eid = str(doc["_id"])
        s["is_registered"] = eid in reg_set
        s["registration_count"] = db.event_registrations.count_documents({"event_id": doc["_id"]})
        events.append(s)

    return success_response(data={"events": events}, message="Events loaded.")


@event_bp.post("/events/<event_id>/register")
@jwt_required
@roles_required("student")
def register_for_event(event_id: str):
    eoid = parse_object_id(event_id)
    if eoid is None:
        return error_response("Invalid event ID.", status=400, code="INVALID_ID")
    db = get_db()
    ev = db.events.find_one({"_id": eoid})
    if not ev:
        return error_response("Event not found.", status=404, code="NOT_FOUND")

    user_oid = ObjectId(g.current_user["id"])
    if db.event_registrations.find_one({"user_id": user_oid, "event_id": eoid}):
        return error_response("Already registered for this event.", status=409, code="ALREADY_REGISTERED")

    now = utc_now()
    reg_doc = {
        "user_id": user_oid,
        "user_name": g.current_user["full_name"],
        "user_email": g.current_user["email"],
        "event_id": eoid,
        "event_title": ev.get("title"),
        "created_at": now,
    }
    db.event_registrations.insert_one(reg_doc)
    create_notification(
        db,
        user_oid=user_oid,
        title=f"Event Registered: {ev.get('title')}",
        message=f"You are registered for {ev.get('title')} ({ev.get('mode', 'Online')}).",
        category="event",
    )
    return success_response(data={"registered": True, "event_id": event_id}, message="Event registration confirmed.", status=201)


@event_bp.get("/events/certificates")
@jwt_required
@roles_required("student")
def list_my_certificates():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    certs = [
        serialize_doc(doc)
        for doc in db.certificates.find({"user_id": user_oid}).sort("issued_at", DESCENDING)
    ]
    return success_response(data={"certificates": certs}, message="Certificates loaded.")


@event_bp.post("/admin/events")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_create_event():
    body = request.get_json(silent=True) or {}
    title = str(body.get("title", "")).strip()
    ev_type = str(body.get("type", "Technical Workshop")).strip()
    mode = str(body.get("mode", "Online")).strip()
    start_date = str(body.get("start_date", "")).strip()
    description = str(body.get("description", "")).strip()[:600]
    if len(title) < 3 or not start_date:
        return error_response("Event title and start_date are required.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    now = utc_now()
    doc = {
        "title": title[:140],
        "type": ev_type[:50],
        "mode": mode[:30],
        "start_date": start_date,
        "description": description,
        "organizer": g.current_user["full_name"],
        "is_demo": False,
        "created_at": now,
    }
    res = db.events.insert_one(doc)
    doc["_id"] = res.inserted_id
    return success_response(data={"event": serialize_doc(doc)}, message="Event created.", status=201)


@event_bp.delete("/admin/events/<event_id>")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_delete_event(event_id: str):
    eoid = parse_object_id(event_id)
    if eoid is None:
        return error_response("Invalid event ID.", status=400, code="INVALID_ID")
    db = get_db()
    res = db.events.delete_one({"_id": eoid})
    if res.deleted_count == 0:
        return error_response("Event not found.", status=404, code="NOT_FOUND")
    db.event_registrations.delete_many({"event_id": eoid})
    return success_response(data={"deleted": True, "id": event_id}, message="Event deleted.")


@event_bp.post("/admin/events/<event_id>/issue-certificates")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_issue_event_certificates(event_id: str):
    eoid = parse_object_id(event_id)
    if eoid is None:
        return error_response("Invalid event ID.", status=400, code="INVALID_ID")
    db = get_db()
    ev = db.events.find_one({"_id": eoid})
    if not ev:
        return error_response("Event not found.", status=404, code="NOT_FOUND")

    regs = list(db.event_registrations.find({"event_id": eoid}))
    issued_count = 0
    now = utc_now()
    for reg in regs:
        uid = reg["user_id"]
        if db.certificates.find_one({"user_id": uid, "event_id": eoid}):
            continue
        code = f"CERT-{uuid4().hex[:8].upper()}"
        db.certificates.insert_one(
            {
                "user_id": uid,
                "student_name": reg.get("user_name"),
                "event_id": eoid,
                "title": f"{ev.get('title')} — Certificate of Participation",
                "issuer": "CognifyPath Academic Board",
                "credential_code": code,
                "issued_at": now,
            }
        )
        create_notification(
            db,
            user_oid=uid,
            title="Certificate Issued",
            message=f"Certificate {code} issued for {ev.get('title')}. View it in Events or Portfolio.",
            category="certificate",
        )
        issued_count += 1

    record_audit_log(
        db,
        action="admin.certificates_issued",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="event",
        target_id=event_id,
        details={"issued_count": issued_count},
        ip_address=request.remote_addr,
    )
    return success_response(
        data={"issued_count": issued_count, "total_registrations": len(regs)},
        message=f"Issued {issued_count} new certificate(s).",
        status=201,
    )
