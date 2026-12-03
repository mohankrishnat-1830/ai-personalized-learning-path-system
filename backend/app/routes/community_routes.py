import os
from uuid import uuid4
from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import ASCENDING, DESCENDING
from werkzeug.utils import secure_filename
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.user_model import record_audit_log, serialize_doc, utc_now
from app.services.notification_service import create_notification
from app.utils.response import error_response, success_response
from app.utils.validators import parse_object_id
from app.ws import broadcast_to_users, get_online_user_ids

community_bp = Blueprint("community", __name__)

ALLOWED_REACTIONS = {"👍", "❤️", "🔥", "💡", "✅", "😂"}


def _detect_chat_file_type(ext: str, header: bytes) -> tuple[str, str] | None:
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image", "image/png"
    if header.startswith(b"\xff\xd8\xff"):
        return "image", "image/jpeg"
    if header.startswith(b"RIFF") and len(header) >= 12 and header[8:12] == b"WEBP":
        return "image", "image/webp"
    if header.startswith((b"GIF87a", b"GIF89a")):
        return "image", "image/gif"
    if ext == ".pdf" and header.startswith(b"%PDF"):
        return "file", "application/pdf"
    if ext in {".txt", ".md", ".py", ".js", ".ts", ".sql", ".json", ".csv"} and b"\x00" not in header:
        return "file", "text/plain"
    return None


def _sanitize_attachment(raw: dict | None) -> dict | None:
    if not isinstance(raw, dict):
        return None
    url = str(raw.get("url", "")).strip()
    if not url.startswith("/api/v1/uploads/chat/"):
        return None
    return {
        "url": url[:300],
        "filename": str(raw.get("filename", "attachment")).strip()[:120],
        "kind": "image" if raw.get("kind") == "image" else "file",
        "mime_type": str(raw.get("mime_type", "application/octet-stream")).strip()[:80],
        "size_bytes": max(0, int(raw.get("size_bytes", 0) or 0)),
    }


def _serialize_chat_msg(doc: dict) -> dict:
    s = serialize_doc(doc)
    if "_id" in s and "id" not in s:
        s["id"] = str(s["_id"])
    s.setdefault("reactions", {})
    s.setdefault("message_type", "text")
    s.setdefault("reply_to", None)
    s.setdefault("attachment", None)
    s.setdefault("read_at", None)
    return s


@community_bp.get("/community/posts")
@jwt_required
def list_posts():
    db = get_db()
    user_id = g.current_user["id"]
    tag = request.args.get("tag", "").strip()
    query: dict = {}
    if tag and tag.lower() != "all":
        query["tag"] = tag

    posts = []
    for doc in db.community_posts.find(query).sort("created_at", DESCENDING).limit(40):
        s = serialize_doc(doc)
        likes = [str(uid) for uid in doc.get("liked_by", [])]
        s["like_count"] = len(likes)
        s["liked_by_me"] = user_id in likes
        s["comment_count"] = len(s.get("comments", []))
        posts.append(s)
    return success_response(data={"posts": posts}, message="Community feed loaded.")


@community_bp.post("/community/posts")
@jwt_required
def create_post():
    body = request.get_json(silent=True) or {}
    content = str(body.get("content", "")).strip()
    tag = str(body.get("tag", "Study Note")).strip()[:40]
    if len(content) < 4:
        return error_response("Post content must be at least 4 characters.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    now = utc_now()
    doc = {
        "author_id": ObjectId(g.current_user["id"]),
        "author_name": g.current_user["full_name"],
        "author_role": g.current_user["role"],
        "author_department": g.current_user.get("department", "MCA"),
        "tag": tag,
        "content": content[:1500],
        "liked_by": [],
        "comments": [],
        "is_demo": False,
        "created_at": now,
    }
    res = db.community_posts.insert_one(doc)
    doc["_id"] = res.inserted_id
    s = serialize_doc(doc)
    s["like_count"] = 0
    s["liked_by_me"] = False
    s["comment_count"] = 0
    return success_response(data={"post": s}, message="Post published to community feed.", status=201)


@community_bp.post("/community/posts/<post_id>/like")
@jwt_required
def toggle_post_like(post_id: str):
    poid = parse_object_id(post_id)
    if poid is None:
        return error_response("Invalid post ID.", status=400, code="INVALID_ID")
    db = get_db()
    post = db.community_posts.find_one({"_id": poid})
    if not post:
        return error_response("Post not found.", status=404, code="NOT_FOUND")

    user_oid = ObjectId(g.current_user["id"])
    liked_by = post.get("liked_by", [])
    if user_oid in liked_by:
        db.community_posts.update_one({"_id": poid}, {"$pull": {"liked_by": user_oid}})
        liked = False
    else:
        db.community_posts.update_one({"_id": poid}, {"$addToSet": {"liked_by": user_oid}})
        liked = True
    updated = db.community_posts.find_one({"_id": poid})
    return success_response(
        data={"liked": liked, "like_count": len((updated or {}).get("liked_by", []))},
        message="Post reaction updated.",
    )


@community_bp.post("/community/posts/<post_id>/comment")
@jwt_required
def add_post_comment(post_id: str):
    poid = parse_object_id(post_id)
    if poid is None:
        return error_response("Invalid post ID.", status=400, code="INVALID_ID")
    body = request.get_json(silent=True) or {}
    text = str(body.get("text", "")).strip()
    if len(text) < 2:
        return error_response("Comment text is required.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    post = db.community_posts.find_one({"_id": poid})
    if not post:
        return error_response("Post not found.", status=404, code="NOT_FOUND")

    comment = {
        "id": str(ObjectId()),
        "author_id": g.current_user["id"],
        "author_name": g.current_user["full_name"],
        "text": text[:500],
        "created_at": utc_now().isoformat(),
    }
    db.community_posts.update_one({"_id": poid}, {"$push": {"comments": comment}})
    return success_response(data={"comment": comment}, message="Comment added.", status=201)


@community_bp.get("/community/peers")
@jwt_required
@roles_required("student")
def list_peers():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    following_docs = list(db.connections.find({"follower_id": user_oid}))
    following_set = {str(d["following_id"]) for d in following_docs}
    online_ids = set(get_online_user_ids())

    peers = []
    for st in db.users.find({"role": "student", "is_active": True, "_id": {"$ne": user_oid}}).limit(30):
        pid = str(st["_id"])
        followers_count = db.connections.count_documents({"following_id": st["_id"]})
        peers.append(
            {
                "id": pid,
                "full_name": st.get("full_name"),
                "email": st.get("email"),
                "department": st.get("department", "MCA"),
                "semester": st.get("semester", "Semester 1"),
                "headline": st.get("headline", ""),
                "skills": st.get("skills", []),
                "avatar_url": st.get("avatar_url", ""),
                "qualification": st.get("qualification", ""),
                "college": st.get("college", ""),
                "is_following": pid in following_set,
                "followers_count": followers_count,
                "is_online": pid in online_ids,
            }
        )
    return success_response(data={"peers": peers}, message="Student peers loaded.")


@community_bp.post("/community/upload")
@jwt_required
@roles_required("student")
def upload_chat_attachment():
    file_obj = request.files.get("file")
    if not file_obj or not file_obj.filename:
        return error_response("Please select a file or image to share.", status=400, code="VALIDATION_ERROR")

    raw_bytes = file_obj.read(4 * 1024 * 1024 + 1)
    if len(raw_bytes) > 4 * 1024 * 1024:
        return error_response("Attachment must not exceed 4 MB.", status=400, code="FILE_TOO_LARGE")

    safe_name = secure_filename(file_obj.filename) or "attachment"
    ext = os.path.splitext(safe_name)[1].lower()
    detected = _detect_chat_file_type(ext, raw_bytes[:32])
    if detected is None:
        return error_response(
            "Unsupported attachment format. Allowed: PNG, JPG, WEBP, GIF, PDF, TXT, MD, PY, JS, SQL.",
            status=400,
            code="INVALID_FILE_TYPE",
        )
    kind, mime_type = detected
    chat_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "uploads", "chat"))
    os.makedirs(chat_dir, exist_ok=True)
    stored_name = f"{g.current_user['id']}_{uuid4().hex[:10]}_{safe_name}"
    with open(os.path.join(chat_dir, stored_name), "wb") as fh:
        fh.write(raw_bytes)

    return success_response(
        data={
            "attachment": {
                "url": f"/api/v1/uploads/chat/{stored_name}",
                "filename": safe_name,
                "kind": kind,
                "mime_type": mime_type,
                "size_bytes": len(raw_bytes),
            }
        },
        message="Attachment uploaded securely.",
        status=201,
    )


@community_bp.get("/community/conversations")
@jwt_required
@roles_required("student")
def list_conversations():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    user_id_str = g.current_user["id"]
    online_ids = set(get_online_user_ids())
    following_set = {str(d["following_id"]) for d in db.connections.find({"follower_id": user_oid})}

    dm_threads = []
    for st in db.users.find({"role": "student", "is_active": True, "_id": {"$ne": user_oid}}).limit(40):
        peer_oid = st["_id"]
        pid = str(peer_oid)
        last_msg = db.chat_messages.find_one(
            {
                "$or": [
                    {"sender_id": user_oid, "recipient_id": peer_oid},
                    {"sender_id": peer_oid, "recipient_id": user_oid},
                ]
            },
            sort=[("created_at", DESCENDING)],
        )
        unread_count = db.chat_messages.count_documents(
            {
                "sender_id": peer_oid,
                "recipient_id": user_oid,
                "$or": [{"read_at": None}, {"read_at": {"$exists": False}}],
            }
        )
        followers_count = db.connections.count_documents({"following_id": peer_oid})
        last_at = (
            last_msg.get("created_at").isoformat()
            if last_msg and last_msg.get("created_at")
            else (st.get("updated_at").isoformat() if st.get("updated_at") else "")
        )
        last_preview = (last_msg or {}).get("text", "")
        if not last_preview and last_msg and last_msg.get("attachment"):
            att = last_msg["attachment"]
            last_preview = f"Shared {att.get('kind', 'file')}: {att.get('filename', 'attachment')}"
        dm_threads.append(
            {
                "thread_id": pid,
                "scope": "dm",
                "title": st.get("full_name", "Student"),
                "subtitle": st.get("headline") or f"{st.get('department', 'MCA')} · {st.get('semester', 'Semester 1')}",
                "department": st.get("department", "MCA"),
                "semester": st.get("semester", "Semester 1"),
                "avatar_url": st.get("avatar_url", ""),
                "skills": st.get("skills", []),
                "qualification": st.get("qualification", ""),
                "college": st.get("college", ""),
                "is_online": pid in online_ids,
                "is_following": pid in following_set,
                "followers_count": followers_count,
                "unread_count": unread_count,
                "last_message": last_preview,
                "last_sender_id": str((last_msg or {}).get("sender_id", "")) if last_msg else "",
                "last_message_read": bool((last_msg or {}).get("read_at")) if last_msg else False,
                "last_message_at": last_at,
                "has_history": last_msg is not None,
            }
        )

    dm_threads.sort(key=lambda t: (1 if t["has_history"] else 0, t["last_message_at"]), reverse=True)

    group_threads = []
    for g_doc in db.study_groups.find({}).sort("created_at", DESCENDING).limit(30):
        goid = g_doc["_id"]
        gid = str(goid)
        members = g_doc.get("member_ids", [])
        last_msg = db.group_messages.find_one({"group_id": goid}, sort=[("created_at", DESCENDING)])
        last_at = (
            last_msg.get("created_at").isoformat()
            if last_msg and last_msg.get("created_at")
            else (g_doc.get("created_at").isoformat() if g_doc.get("created_at") else "")
        )
        last_sender = (last_msg or {}).get("sender_name", "")
        last_text = (last_msg or {}).get("text", "")
        preview = f"{last_sender}: {last_text}" if last_msg else ""
        group_threads.append(
            {
                "thread_id": gid,
                "scope": "group",
                "title": g_doc.get("name", "Study Group"),
                "subtitle": g_doc.get("topic", "General CS"),
                "description": g_doc.get("description", ""),
                "member_count": len(members),
                "is_member": user_oid in members,
                "is_online": any(str(mid) in online_ids and str(mid) != user_id_str for mid in members),
                "unread_count": 0,
                "last_message": preview,
                "last_sender_id": str((last_msg or {}).get("sender_id", "")) if last_msg else "",
                "last_message_at": last_at,
                "has_history": last_msg is not None,
            }
        )

    return success_response(
        data={
            "dms": dm_threads,
            "groups": group_threads,
            "online_user_ids": list(online_ids),
        },
        message="Conversations loaded.",
    )


@community_bp.post("/community/peers/<peer_id>/follow")
@jwt_required
@roles_required("student")
def toggle_follow_peer(peer_id: str):
    poid = parse_object_id(peer_id)
    if poid is None:
        return error_response("Invalid peer ID.", status=400, code="INVALID_ID")
    user_oid = ObjectId(g.current_user["id"])
    if poid == user_oid:
        return error_response("You cannot follow your own account.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    peer = db.users.find_one({"_id": poid, "role": "student"})
    if not peer:
        return error_response("Peer student not found.", status=404, code="NOT_FOUND")

    existing = db.connections.find_one({"follower_id": user_oid, "following_id": poid})
    if existing:
        db.connections.delete_one({"_id": existing["_id"]})
        following = False
    else:
        db.connections.insert_one({"follower_id": user_oid, "following_id": poid, "created_at": utc_now()})
        following = True
        create_notification(
            db,
            user_oid=poid,
            title="New Peer Connection",
            message=f"{g.current_user['full_name']} started following your learning profile.",
            category="social",
        )
    return success_response(data={"following": following, "peer_id": peer_id}, message="Connection updated.")


@community_bp.get("/community/chat/<peer_id>")
@jwt_required
@roles_required("student")
def get_peer_chat(peer_id: str):
    poid = parse_object_id(peer_id)
    if poid is None:
        return error_response("Invalid peer ID.", status=400, code="INVALID_ID")
    user_oid = ObjectId(g.current_user["id"])
    db = get_db()

    now = utc_now()
    mark_res = db.chat_messages.update_many(
        {
            "sender_id": poid,
            "recipient_id": user_oid,
            "$or": [{"read_at": None}, {"read_at": {"$exists": False}}],
        },
        {"$set": {"read_at": now}},
    )
    if mark_res.modified_count > 0:
        broadcast_to_users(
            [peer_id, g.current_user["id"]],
            {
                "type": "chat:read",
                "scope": "dm",
                "reader_id": g.current_user["id"],
                "peer_id": peer_id,
                "read_at": now.isoformat(),
            },
        )

    msgs = [
        _serialize_chat_msg(m)
        for m in db.chat_messages.find(
            {
                "$or": [
                    {"sender_id": user_oid, "recipient_id": poid},
                    {"sender_id": poid, "recipient_id": user_oid},
                ]
            }
        )
        .sort("created_at", ASCENDING)
        .limit(120)
    ]
    return success_response(data={"messages": msgs}, message="Direct messages loaded.")


@community_bp.post("/community/chat/<peer_id>/read")
@jwt_required
@roles_required("student")
def mark_peer_chat_read(peer_id: str):
    poid = parse_object_id(peer_id)
    if poid is None:
        return error_response("Invalid peer ID.", status=400, code="INVALID_ID")
    user_oid = ObjectId(g.current_user["id"])
    db = get_db()
    now = utc_now()
    res = db.chat_messages.update_many(
        {
            "sender_id": poid,
            "recipient_id": user_oid,
            "$or": [{"read_at": None}, {"read_at": {"$exists": False}}],
        },
        {"$set": {"read_at": now}},
    )
    if res.modified_count > 0:
        broadcast_to_users(
            [peer_id, g.current_user["id"]],
            {
                "type": "chat:read",
                "scope": "dm",
                "reader_id": g.current_user["id"],
                "peer_id": peer_id,
                "read_at": now.isoformat(),
            },
        )
    return success_response(data={"marked_count": res.modified_count, "read_at": now.isoformat()}, message="Messages marked read.")


@community_bp.post("/community/chat/<peer_id>")
@jwt_required
@roles_required("student")
def send_peer_chat(peer_id: str):
    poid = parse_object_id(peer_id)
    if poid is None:
        return error_response("Invalid peer ID.", status=400, code="INVALID_ID")
    body = request.get_json(silent=True) or {}
    text = str(body.get("text", "")).strip()
    attachment = _sanitize_attachment(body.get("attachment"))
    if not text and not attachment:
        return error_response("Message text or attachment cannot be empty.", status=400, code="VALIDATION_ERROR")

    message_type = str(body.get("message_type", "text")).strip().lower()
    if message_type not in {"text", "code", "note", "image", "file"}:
        message_type = attachment["kind"] if attachment else "text"

    db = get_db()
    if not db.users.find_one({"_id": poid}):
        return error_response("Recipient not found.", status=404, code="NOT_FOUND")

    reply_to = None
    reply_id = str(body.get("reply_to_id", "")).strip()
    if reply_id:
        roid = parse_object_id(reply_id)
        if roid is not None:
            ref = db.chat_messages.find_one({"_id": roid})
            if ref:
                reply_to = {
                    "id": str(ref["_id"]),
                    "sender_name": ref.get("sender_name", "Peer"),
                    "text": str(ref.get("text", ""))[:120],
                }

    user_oid = ObjectId(g.current_user["id"])
    doc = {
        "sender_id": user_oid,
        "sender_name": g.current_user["full_name"],
        "recipient_id": poid,
        "text": text[:2000],
        "message_type": message_type,
        "attachment": attachment,
        "reply_to": reply_to,
        "reactions": {},
        "read_at": None,
        "created_at": utc_now(),
    }
    res = db.chat_messages.insert_one(doc)
    doc["_id"] = res.inserted_id
    serialized = _serialize_chat_msg(doc)

    broadcast_to_users(
        [peer_id, g.current_user["id"]],
        {
            "type": "chat:message",
            "scope": "dm",
            "sender_id": g.current_user["id"],
            "recipient_id": peer_id,
            "message": serialized,
        },
    )
    return success_response(data={"message": serialized}, message="Message sent.", status=201)


@community_bp.get("/community/groups")
@jwt_required
def list_study_groups():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    online_ids = set(get_online_user_ids())
    groups = []
    for g_doc in db.study_groups.find({}).sort("created_at", DESCENDING).limit(30):
        s = serialize_doc(g_doc)
        members = g_doc.get("member_ids", [])
        s["id"] = str(g_doc["_id"])
        s["member_count"] = len(members)
        s["is_member"] = user_oid in members
        s["course_title"] = g_doc.get("course_title") or g_doc.get("topic") or "Core Track"
        s["difficulty"] = g_doc.get("difficulty") or "Intermediate"
        s["schedule_summary"] = g_doc.get("schedule_summary") or "Tue & Thu · 7:00 PM"
        s["goals"] = g_doc.get("goals") or [
            "Complete weekly problem sets & peer review",
            "Host doubt-clearing whiteboard session",
        ]
        s["channels"] = ["general", "doubts", "resources", "sessions"]
        s["resources_count"] = db.group_resources.count_documents({"group_id": g_doc["_id"]})
        s["sessions_count"] = db.group_sessions.count_documents({"group_id": g_doc["_id"]})
        s["online_count"] = sum(1 for m in members if str(m) in online_ids)
        groups.append(s)
    return success_response(data={"groups": groups}, message="Study groups loaded.")


@community_bp.post("/community/groups")
@jwt_required
def create_study_group():
    body = request.get_json(silent=True) or {}
    name = str(body.get("name", "")).strip()
    topic = str(body.get("topic", "General CS")).strip()[:80]
    description = str(body.get("description", "")).strip()[:400]
    if len(name) < 3:
        return error_response("Group name must be at least 3 characters.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    now = utc_now()
    course_id = str(body.get("course_id", "")).strip()
    course_title = str(body.get("course_title", "")).strip()[:120]
    if course_id and not course_title:
        coid = parse_object_id(course_id)
        c_doc = db.courses.find_one({"_id": coid}) if coid else None
        if c_doc:
            course_title = c_doc.get("title", "")

    goals_raw = body.get("goals", [])
    goals = (
        [str(item).strip()[:120] for item in goals_raw if str(item).strip()][:5]
        if isinstance(goals_raw, list)
        else []
    )
    if not goals:
        goals = [f"Master core concepts in {topic}", "Collaborative weekly mock review"]

    doc = {
        "name": name[:100],
        "topic": topic,
        "description": description,
        "course_id": course_id,
        "course_title": course_title or topic,
        "difficulty": str(body.get("difficulty", "Intermediate")).strip()[:30],
        "schedule_summary": str(body.get("schedule_summary", "Wed & Sat · 6:30 PM")).strip()[:80],
        "goals": goals,
        "creator_id": user_oid,
        "creator_name": g.current_user["full_name"],
        "member_ids": [user_oid],
        "is_demo": False,
        "created_at": now,
    }
    res = db.study_groups.insert_one(doc)
    doc["_id"] = res.inserted_id
    s = serialize_doc(doc)
    s["id"] = str(res.inserted_id)
    s["member_count"] = 1
    s["is_member"] = True
    s["channels"] = ["general", "doubts", "resources", "sessions"]
    s["resources_count"] = 0
    s["sessions_count"] = 0
    s["online_count"] = 1
    return success_response(data={"group": s}, message="Study group created.", status=201)


@community_bp.get("/community/groups/<group_id>/members")
@jwt_required
def list_group_members(group_id: str):
    goid = parse_object_id(group_id)
    if goid is None:
        return error_response("Invalid group ID.", status=400, code="INVALID_ID")
    db = get_db()
    group = db.study_groups.find_one({"_id": goid})
    if not group:
        return error_response("Study group not found.", status=404, code="NOT_FOUND")
    online_ids = set(get_online_user_ids())
    members = []
    for mid in group.get("member_ids", []):
        u = db.users.find_one({"_id": mid})
        if u:
            uid_str = str(u["_id"])
            members.append(
                {
                    "id": uid_str,
                    "full_name": u.get("full_name", "Learner"),
                    "email": u.get("email", ""),
                    "role": "Cohort Lead" if mid == group.get("creator_id") else u.get("role", "student").title(),
                    "department": u.get("department", "MCA"),
                    "is_online": uid_str in online_ids,
                }
            )
    return success_response(data={"members": members}, message="Cohort members loaded.")


@community_bp.post("/community/groups/<group_id>/join")
@jwt_required
def toggle_join_group(group_id: str):
    goid = parse_object_id(group_id)
    if goid is None:
        return error_response("Invalid group ID.", status=400, code="INVALID_ID")
    db = get_db()
    group = db.study_groups.find_one({"_id": goid})
    if not group:
        return error_response("Study group not found.", status=404, code="NOT_FOUND")

    user_oid = ObjectId(g.current_user["id"])
    members = group.get("member_ids", [])
    if user_oid in members:
        db.study_groups.update_one({"_id": goid}, {"$pull": {"member_ids": user_oid}})
        joined = False
    else:
        db.study_groups.update_one({"_id": goid}, {"$addToSet": {"member_ids": user_oid}})
        joined = True
    updated = db.study_groups.find_one({"_id": goid})
    return success_response(
        data={"joined": joined, "member_count": len((updated or {}).get("member_ids", []))},
        message="Study group membership updated.",
    )


@community_bp.get("/community/groups/<group_id>/messages")
@jwt_required
def list_group_messages(group_id: str):
    goid = parse_object_id(group_id)
    if goid is None:
        return error_response("Invalid group ID.", status=400, code="INVALID_ID")
    channel = request.args.get("channel", "").strip().lower()
    query: dict = {"group_id": goid}
    if channel in ("general", "doubts", "resources", "sessions"):
        if channel == "general":
            query["$or"] = [{"channel": "general"}, {"channel": {"$exists": False}}]
        else:
            query["channel"] = channel

    db = get_db()
    msgs = [
        {**_serialize_chat_msg(m), "channel": m.get("channel", "general")}
        for m in db.group_messages.find(query).sort("created_at", ASCENDING).limit(120)
    ]
    return success_response(data={"messages": msgs}, message="Group discussion loaded.")


@community_bp.post("/community/groups/<group_id>/messages")
@jwt_required
def post_group_message(group_id: str):
    goid = parse_object_id(group_id)
    if goid is None:
        return error_response("Invalid group ID.", status=400, code="INVALID_ID")
    body = request.get_json(silent=True) or {}
    text = str(body.get("text", "")).strip()
    attachment = _sanitize_attachment(body.get("attachment"))
    if not text and not attachment:
        return error_response("Message text or attachment cannot be empty.", status=400, code="VALIDATION_ERROR")

    channel = str(body.get("channel", "general")).strip().lower()
    if channel not in ("general", "doubts", "resources", "sessions"):
        channel = "general"

    message_type = str(body.get("message_type", "text")).strip().lower()
    if message_type not in {"text", "code", "note", "image", "file"}:
        message_type = attachment["kind"] if attachment else "text"

    db = get_db()
    group = db.study_groups.find_one({"_id": goid})
    if not group:
        return error_response("Study group not found.", status=404, code="NOT_FOUND")

    reply_to = None
    reply_id = str(body.get("reply_to_id", "")).strip()
    if reply_id:
        roid = parse_object_id(reply_id)
        if roid is not None:
            ref = db.group_messages.find_one({"_id": roid})
            if ref:
                reply_to = {
                    "id": str(ref["_id"]),
                    "sender_name": ref.get("sender_name", "Peer"),
                    "text": str(ref.get("text", ""))[:120],
                }

    user_oid = ObjectId(g.current_user["id"])
    doc = {
        "group_id": goid,
        "channel": channel,
        "sender_id": user_oid,
        "sender_name": g.current_user["full_name"],
        "text": text[:2000],
        "message_type": message_type,
        "attachment": attachment,
        "reply_to": reply_to,
        "reactions": {},
        "created_at": utc_now(),
    }
    res = db.group_messages.insert_one(doc)
    doc["_id"] = res.inserted_id
    serialized = _serialize_chat_msg(doc)
    serialized["channel"] = channel

    member_ids = [str(mid) for mid in group.get("member_ids", []) if isinstance(mid, ObjectId)]
    if g.current_user["id"] not in member_ids:
        member_ids.append(g.current_user["id"])
    broadcast_to_users(
        member_ids,
        {
            "type": "chat:message",
            "scope": "group",
            "group_id": group_id,
            "channel": channel,
            "message": serialized,
        },
    )
    return success_response(data={"message": serialized}, message="Group message sent.", status=201)


@community_bp.get("/community/groups/<group_id>/resources")
@jwt_required
def list_group_resources(group_id: str):
    goid = parse_object_id(group_id)
    if goid is None:
        return error_response("Invalid group ID.", status=400, code="INVALID_ID")
    db = get_db()
    resources = [
        serialize_doc(r)
        for r in db.group_resources.find({"group_id": goid}).sort("created_at", DESCENDING).limit(50)
    ]
    return success_response(data={"resources": resources}, message="Pinned cohort resources loaded.")


@community_bp.post("/community/groups/<group_id>/resources")
@jwt_required
def add_group_resource(group_id: str):
    goid = parse_object_id(group_id)
    if goid is None:
        return error_response("Invalid group ID.", status=400, code="INVALID_ID")
    db = get_db()
    group = db.study_groups.find_one({"_id": goid})
    if not group:
        return error_response("Study group not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    title = str(body.get("title", "")).strip()
    kind = str(body.get("kind", "note")).strip().lower()
    if kind not in ("note", "code", "link"):
        kind = "note"
    content = str(body.get("content", "")).strip()
    url = str(body.get("url", "")).strip()
    if len(title) < 2 or (not content and not url):
        return error_response("Resource title and content/URL are required.", status=400, code="VALIDATION_ERROR")
    if url and not (url.startswith("https://") or url.startswith("http://") or url.startswith("/")):
        return error_response("Resource URL must use http(s) or relative path.", status=400, code="VALIDATION_ERROR")

    doc = {
        "group_id": goid,
        "title": title[:120],
        "kind": kind,
        "content": content[:4000],
        "url": url[:400],
        "author_id": g.current_user["id"],
        "author_name": g.current_user["full_name"],
        "created_at": utc_now(),
    }
    res = db.group_resources.insert_one(doc)
    doc["_id"] = res.inserted_id
    return success_response(data={"resource": serialize_doc(doc)}, message="Resource pinned to cohort.", status=201)


@community_bp.delete("/community/groups/<group_id>/resources/<resource_id>")
@jwt_required
def delete_group_resource(group_id: str, resource_id: str):
    goid = parse_object_id(group_id)
    roid = parse_object_id(resource_id)
    if goid is None or roid is None:
        return error_response("Invalid group or resource ID.", status=400, code="INVALID_ID")
    db = get_db()
    doc = db.group_resources.find_one({"_id": roid, "group_id": goid})
    if not doc:
        return error_response("Resource not found.", status=404, code="NOT_FOUND")
    if doc.get("author_id") != g.current_user["id"] and g.current_user.get("role") not in ("admin", "super_admin", "instructor"):
        return error_response("Forbidden to remove this resource.", status=403, code="FORBIDDEN")
    db.group_resources.delete_one({"_id": roid})
    return success_response(data={"deleted": True}, message="Pinned resource removed.")


@community_bp.get("/community/groups/<group_id>/sessions")
@jwt_required
def list_group_sessions(group_id: str):
    goid = parse_object_id(group_id)
    if goid is None:
        return error_response("Invalid group ID.", status=400, code="INVALID_ID")
    db = get_db()
    sessions = [
        serialize_doc(s)
        for s in db.group_sessions.find({"group_id": goid}).sort("scheduled_date", ASCENDING).limit(30)
    ]
    return success_response(data={"sessions": sessions}, message="Cohort study sessions loaded.")


@community_bp.post("/community/groups/<group_id>/sessions")
@jwt_required
def create_group_session(group_id: str):
    goid = parse_object_id(group_id)
    if goid is None:
        return error_response("Invalid group ID.", status=400, code="INVALID_ID")
    db = get_db()
    group = db.study_groups.find_one({"_id": goid})
    if not group:
        return error_response("Study group not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    title = str(body.get("title", "")).strip()
    scheduled_date = str(body.get("scheduled_date", "")).strip()
    if len(title) < 3 or len(scheduled_date) < 10:
        return error_response("Session title and scheduled_date (YYYY-MM-DD) are required.", status=400, code="VALIDATION_ERROR")

    doc = {
        "group_id": goid,
        "group_name": group.get("name", "Study Cohort"),
        "title": title[:140],
        "agenda": str(body.get("agenda", "")).strip()[:500],
        "scheduled_date": scheduled_date[:10],
        "time_label": str(body.get("time_label", "07:00 PM")).strip()[:30],
        "host_id": g.current_user["id"],
        "host_name": g.current_user["full_name"],
        "created_at": utc_now(),
    }
    res = db.group_sessions.insert_one(doc)
    doc["_id"] = res.inserted_id

    for mid in group.get("member_ids", []):
        if isinstance(mid, ObjectId) and str(mid) != g.current_user["id"]:
            create_notification(
                db,
                user_oid=mid,
                title=f"Study Session Scheduled: {group.get('name', 'Cohort')}",
                message=f"{title} on {doc['scheduled_date']} at {doc['time_label']}. Added to your Calendar.",
                category="group_session",
                link="/student/study-groups",
            )

    return success_response(data={"session": serialize_doc(doc)}, message="Study session scheduled and synced to Calendar.", status=201)


@community_bp.post("/community/messages/<scope>/<msg_id>/react")
@jwt_required
def toggle_message_reaction(scope: str, msg_id: str):
    if scope not in {"dm", "group"}:
        return error_response("Scope must be 'dm' or 'group'.", status=400, code="VALIDATION_ERROR")
    moid = parse_object_id(msg_id)
    if moid is None:
        return error_response("Invalid message ID.", status=400, code="INVALID_ID")

    body = request.get_json(silent=True) or {}
    emoji = str(body.get("emoji", "")).strip()
    if emoji not in ALLOWED_REACTIONS:
        return error_response("Unsupported reaction emoji.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    coll = db.chat_messages if scope == "dm" else db.group_messages
    msg = coll.find_one({"_id": moid})
    if not msg:
        return error_response("Message not found.", status=404, code="NOT_FOUND")

    uid = g.current_user["id"]
    reactions = dict(msg.get("reactions") or {})
    reactors = list(reactions.get(emoji, []))
    if uid in reactors:
        reactors = [r for r in reactors if r != uid]
    else:
        reactors.append(uid)

    if reactors:
        reactions[emoji] = reactors
    else:
        reactions.pop(emoji, None)

    coll.update_one({"_id": moid}, {"$set": {"reactions": reactions}})

    if scope == "dm":
        targets = [str(msg["sender_id"]), str(msg["recipient_id"])]
    else:
        grp = db.study_groups.find_one({"_id": msg["group_id"]}, {"member_ids": 1})
        targets = [str(mid) for mid in (grp or {}).get("member_ids", []) if isinstance(mid, ObjectId)]

    broadcast_to_users(
        targets,
        {
            "type": "chat:reaction",
            "scope": scope,
            "message_id": msg_id,
            "reactions": reactions,
        },
    )
    return success_response(data={"message_id": msg_id, "reactions": reactions}, message="Reaction updated.")


@community_bp.delete("/community/messages/<scope>/<msg_id>")
@jwt_required
def delete_chat_message(scope: str, msg_id: str):
    if scope not in {"dm", "group"}:
        return error_response("Scope must be 'dm' or 'group'.", status=400, code="VALIDATION_ERROR")
    moid = parse_object_id(msg_id)
    if moid is None:
        return error_response("Invalid message ID.", status=400, code="INVALID_ID")

    db = get_db()
    coll = db.chat_messages if scope == "dm" else db.group_messages
    msg = coll.find_one({"_id": moid})
    if not msg:
        return error_response("Message not found.", status=404, code="NOT_FOUND")

    uid = g.current_user["id"]
    is_admin = g.current_user["role"] in {"admin", "super_admin"}
    if str(msg.get("sender_id")) != uid and not is_admin:
        return error_response("You can only delete your own messages.", status=403, code="FORBIDDEN")

    if scope == "dm":
        targets = [str(msg["sender_id"]), str(msg["recipient_id"])]
    else:
        grp = db.study_groups.find_one({"_id": msg["group_id"]}, {"member_ids": 1})
        targets = [str(mid) for mid in (grp or {}).get("member_ids", []) if isinstance(mid, ObjectId)]

    coll.delete_one({"_id": moid})
    broadcast_to_users(
        targets,
        {
            "type": "chat:delete",
            "scope": scope,
            "message_id": msg_id,
        },
    )
    return success_response(data={"deleted": True, "id": msg_id}, message="Message deleted.")


@community_bp.delete("/admin/community/posts/<post_id>")
@jwt_required
@roles_required("admin", "super_admin")
def admin_delete_post(post_id: str):
    poid = parse_object_id(post_id)
    if poid is None:
        return error_response("Invalid post ID.", status=400, code="INVALID_ID")
    db = get_db()
    res = db.community_posts.delete_one({"_id": poid})
    if res.deleted_count == 0:
        return error_response("Post not found.", status=404, code="NOT_FOUND")

    record_audit_log(
        db,
        action="admin.community_post_removed",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="community_post",
        target_id=post_id,
        ip_address=request.remote_addr,
    )
    return success_response(data={"deleted": True, "id": post_id}, message="Post removed by moderation.")
