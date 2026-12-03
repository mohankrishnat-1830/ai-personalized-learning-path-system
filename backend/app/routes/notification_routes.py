from bson import ObjectId
from flask import Blueprint, g, request
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.services.notification_service import list_user_notifications
from app.utils.response import error_response, success_response
from app.utils.validators import parse_object_id, parse_pagination

notification_bp = Blueprint("notifications", __name__, url_prefix="/notifications")


@notification_bp.get("")
@jwt_required
def get_notifications():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    page, limit, skip = parse_pagination(request.args, default_limit=25, max_limit=100)
    items, total, unread_count = list_user_notifications(db, user_oid, limit=limit, skip=skip)
    return success_response(
        data={"notifications": items, "unread_count": unread_count},
        meta={
            "page": page,
            "limit": limit,
            "total": total,
            "total_pages": max(1, (total + limit - 1) // limit),
        },
        message="Notifications loaded.",
    )


@notification_bp.put("/read-all")
@jwt_required
def mark_all_read():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    res = db.notifications.update_many(
        {"user_id": user_oid, "is_read": False},
        {"$set": {"is_read": True}},
    )
    return success_response(
        data={"updated_count": res.modified_count},
        message="All notifications marked as read.",
    )


@notification_bp.put("/<notification_id>/read")
@jwt_required
def mark_notification_read(notification_id: str):
    noid = parse_object_id(notification_id)
    if noid is None:
        return error_response("Invalid notification ID.", status=400, code="INVALID_ID")

    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    res = db.notifications.update_one(
        {"_id": noid, "user_id": user_oid},
        {"$set": {"is_read": True}},
    )
    if res.matched_count == 0:
        return error_response("Notification not found.", status=404, code="NOT_FOUND")
    return success_response(data={"id": notification_id, "is_read": True}, message="Notification marked read.")
