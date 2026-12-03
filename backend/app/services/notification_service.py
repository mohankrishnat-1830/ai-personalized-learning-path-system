from bson import ObjectId
from pymongo import DESCENDING
from pymongo.database import Database
from app.models.user_model import serialize_doc, utc_now
from app.ws import broadcast_to_users


def _emit_ws_notification(user_id: str, serialized: dict) -> None:
    try:
        broadcast_to_users(
            [user_id],
            {
                "type": "notification:new",
                "notification": serialized,
            },
        )
    except Exception:
        pass


def create_notification(
    db: Database,
    user_oid: ObjectId,
    title: str,
    message: str,
    category: str = "system",
    is_demo: bool = False,
    link: str | None = None,
) -> dict:
    now = utc_now()
    doc = {
        "user_id": user_oid,
        "title": title.strip()[:120],
        "message": message.strip()[:500],
        "category": category.strip()[:40],
        "link": str(link or "").strip()[:200],
        "is_read": False,
        "is_demo": is_demo,
        "created_at": now,
    }
    res = db.notifications.insert_one(doc)
    doc["_id"] = res.inserted_id
    serialized = serialize_doc(doc)
    serialized["id"] = serialized.pop("_id")
    _emit_ws_notification(str(user_oid), serialized)
    return serialized


def broadcast_to_active_students(
    db: Database,
    title: str,
    message: str,
    category: str = "announcement",
    link: str | None = None,
) -> int:
    students = list(db.users.find({"role": "student", "is_active": True}, {"_id": 1}))
    if not students:
        return 0
    now = utc_now()
    clean_title = title.strip()[:120]
    clean_msg = message.strip()[:500]
    clean_cat = category.strip()[:40]
    clean_link = str(link or "").strip()[:200]
    docs = [
        {
            "user_id": st["_id"],
            "title": clean_title,
            "message": clean_msg,
            "category": clean_cat,
            "link": clean_link,
            "is_read": False,
            "is_demo": False,
            "created_at": now,
        }
        for st in students
    ]
    res = db.notifications.insert_many(docs)
    for st, ins_id in zip(students, res.inserted_ids):
        _emit_ws_notification(
            str(st["_id"]),
            {
                "id": str(ins_id),
                "user_id": str(st["_id"]),
                "title": clean_title,
                "message": clean_msg,
                "category": clean_cat,
                "link": clean_link,
                "is_read": False,
                "created_at": now.isoformat(),
            },
        )
    return len(res.inserted_ids)


def list_user_notifications(db: Database, user_oid: ObjectId, limit: int = 30, skip: int = 0):
    query = {"user_id": user_oid}
    total = db.notifications.count_documents(query)
    unread_count = db.notifications.count_documents({"user_id": user_oid, "is_read": False})
    docs = db.notifications.find(query).sort("created_at", DESCENDING).skip(skip).limit(limit)
    items = []
    for doc in docs:
        s = serialize_doc(doc)
        s["id"] = s.pop("_id")
        items.append(s)
    return items, total, unread_count
