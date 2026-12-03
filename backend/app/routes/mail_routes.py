import os
from uuid import uuid4
from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import ASCENDING, DESCENDING
from werkzeug.utils import secure_filename
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.models.user_model import record_audit_log, utc_now
from app.services.notification_service import create_notification
from app.utils.response import error_response, success_response
from app.utils.validators import parse_object_id
from app.ws import broadcast_to_users

mail_bp = Blueprint("mail", __name__, url_prefix="/mail")

VALID_FOLDERS = {"inbox", "starred", "sent", "drafts", "important", "trash", "all"}


def _detect_mail_file(ext: str, header: bytes) -> tuple[str, str] | None:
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
    if ext in {".txt", ".md", ".csv", ".json", ".py", ".js", ".ts", ".sql", ".docx"} and b"\x00" not in header[:64]:
        return "file", "text/plain"
    return None


def _sanitize_mail_attachments(raw_list) -> list[dict]:
    if not isinstance(raw_list, list):
        return []
    clean = []
    for item in raw_list[:6]:
        if not isinstance(item, dict):
            continue
        url = str(item.get("url", "")).strip()
        if not url.startswith("/api/v1/uploads/mail/"):
            continue
        clean.append(
            {
                "url": url[:300],
                "filename": str(item.get("filename", "attachment")).strip()[:120],
                "mime_type": str(item.get("mime_type", "application/octet-stream")).strip()[:80],
                "size_bytes": max(0, int(item.get("size_bytes", 0) or 0)),
            }
        )
    return clean


def _portal_mail_path(role: str) -> str:
    return "/student/mail" if role == "student" else "/admin/mail"


def _allowed_recipient_docs(db, current_user: dict) -> list[dict]:
    role = current_user.get("role", "student")
    uid = ObjectId(current_user["id"])

    if role in ("admin", "super_admin", "instructor", "content_manager"):
        docs = list(db.users.find({"is_active": True, "_id": {"$ne": uid}}).sort("full_name", ASCENDING).limit(200))
        return docs

    # Student scoping: fellow active students + academic staff / admins
    docs = list(
        db.users.find(
            {
                "is_active": True,
                "_id": {"$ne": uid},
                "role": {"$in": ["student", "instructor", "content_manager", "admin", "super_admin"]},
            }
        )
        .sort([("role", ASCENDING), ("full_name", ASCENDING)])
        .limit(150)
    )
    return docs


def _can_mail_recipient(sender_role: str, target_doc: dict) -> bool:
    if not target_doc or not target_doc.get("is_active", True):
        return False
    if sender_role in ("admin", "super_admin", "instructor", "content_manager"):
        return True
    # Student can contact enrolled peers, instructors, content managers, and admins
    return target_doc.get("role") in ("student", "instructor", "content_manager", "admin", "super_admin")


def _resolve_recipients_from_payload(db, current_user: dict, body: dict) -> tuple[list[dict], list[dict], list[dict], str | None]:
    sender_role = current_user.get("role", "student")
    sender_oid = ObjectId(current_user["id"])
    broadcast_group = str(body.get("broadcast_group", "")).strip().lower()

    if broadcast_group:
        if sender_role == "student":
            return [], [], [], "Students cannot send bulk broadcast announcements."
        group_query: dict = {"is_active": True, "_id": {"$ne": sender_oid}}
        if broadcast_group == "all_students":
            group_query["role"] = "student"
        elif broadcast_group == "all_staff":
            if sender_role not in ("admin", "super_admin"):
                return [], [], [], "Only Administrators can broadcast to all staff."
            group_query["role"] = {"$in": ["instructor", "content_manager", "admin", "super_admin"]}
        elif broadcast_group == "all_users":
            if sender_role not in ("admin", "super_admin"):
                return [], [], [], "Only Administrators can send platform-wide broadcasts."
        else:
            return [], [], [], "Invalid broadcast_group specified."
        to_docs = list(db.users.find(group_query).limit(250))
        return to_docs, [], [], None

    def _lookup(ids_or_emails) -> list[dict]:
        if not isinstance(ids_or_emails, list):
            return []
        resolved: list[dict] = []
        seen_ids: set[str] = set()
        for entry in ids_or_emails[:40]:
            raw = str(entry).strip()
            if not raw:
                continue
            doc = None
            oid = parse_object_id(raw)
            if oid is not None:
                doc = db.users.find_one({"_id": oid})
            elif "@" in raw:
                doc = db.users.find_one({"email": raw.lower()})
            if doc and str(doc["_id"]) not in seen_ids:
                seen_ids.add(str(doc["_id"]))
                resolved.append(doc)
        return resolved

    to_inputs = body.get("to") if isinstance(body.get("to"), list) else []
    if not to_inputs:
        to_inputs = []
        for k in ("to_ids", "to_emails"):
            if isinstance(body.get(k), list):
                to_inputs.extend(body[k])
        if body.get("to_email"):
            to_inputs.append(body["to_email"])
        if body.get("to_id"):
            to_inputs.append(body["to_id"])

    cc_inputs = body.get("cc") if isinstance(body.get("cc"), list) else (body.get("cc_emails") or body.get("cc_ids") or [])
    bcc_inputs = body.get("bcc") if isinstance(body.get("bcc"), list) else (body.get("bcc_emails") or body.get("bcc_ids") or [])

    to_docs = _lookup(to_inputs)
    cc_docs = _lookup(cc_inputs)
    bcc_docs = _lookup(bcc_inputs)

    for recipient in [*to_docs, *cc_docs, *bcc_docs]:
        if not _can_mail_recipient(sender_role, recipient):
            return [], [], [], f"Role policy prevents mailing {recipient.get('email')}."

    return to_docs, cc_docs, bcc_docs, None


def _serialize_mail_doc(doc: dict, viewer_id: str) -> dict:
    states = doc.get("user_states") or {}
    my_state = states.get(viewer_id) or {}
    is_sender = doc.get("sender_id") == viewer_id

    to_list = doc.get("to", [])
    cc_list = doc.get("cc", [])
    # Hide BCC recipients from anyone other than sender or that specific BCC user
    raw_bcc = doc.get("bcc", [])
    visible_bcc = raw_bcc if is_sender else [b for b in raw_bcc if b.get("id") == viewer_id]

    snippet_src = " ".join((doc.get("body") or "").split())
    snippet = snippet_src[:140] + ("..." if len(snippet_src) > 140 else "")

    return {
        "id": str(doc["_id"]),
        "thread_id": doc.get("thread_id") or str(doc["_id"]),
        "in_reply_to": doc.get("in_reply_to"),
        "sender": {
            "id": doc.get("sender_id", ""),
            "name": doc.get("sender_name", ""),
            "email": doc.get("sender_email", ""),
            "role": doc.get("sender_role", "student"),
        },
        "to": to_list,
        "cc": cc_list,
        "bcc": visible_bcc,
        "subject": doc.get("subject", "(No Subject)"),
        "body": doc.get("body", ""),
        "snippet": snippet,
        "labels": doc.get("labels", []),
        "attachments": doc.get("attachments", []),
        "is_draft": bool(doc.get("is_draft", False)),
        "folder": my_state.get("folder", "drafts" if doc.get("is_draft") else ("sent" if is_sender else "inbox")),
        "is_read": bool(my_state.get("is_read", is_sender)),
        "is_starred": bool(my_state.get("is_starred", False)),
        "is_important": bool(my_state.get("is_important", False)),
        "broadcast_group": doc.get("broadcast_group", ""),
        "created_at": doc.get("created_at").isoformat() if doc.get("created_at") else None,
        "updated_at": doc.get("updated_at").isoformat() if doc.get("updated_at") else None,
    }


def _compute_mail_counts(db, viewer_id: str) -> dict:
    docs = list(
        db.mail_messages.find(
            {"participant_ids": viewer_id, f"user_states.{viewer_id}.purged": {"$ne": True}},
            {"user_states": 1, "is_draft": 1, "sender_id": 1},
        ).limit(400)
    )
    inbox_unread = 0
    inbox_total = 0
    starred_count = 0
    important_count = 0
    drafts_count = 0
    sent_count = 0
    trash_count = 0

    for d in docs:
        st = (d.get("user_states") or {}).get(viewer_id) or {}
        folder = st.get("folder", "drafts" if d.get("is_draft") else ("sent" if d.get("sender_id") == viewer_id else "inbox"))
        if folder == "trash":
            trash_count += 1
            continue
        if folder == "drafts" or d.get("is_draft"):
            drafts_count += 1
            continue
        if folder == "sent":
            sent_count += 1
        elif folder == "inbox":
            inbox_total += 1
            if not st.get("is_read", False):
                inbox_unread += 1
        if st.get("is_starred"):
            starred_count += 1
        if st.get("is_important"):
            important_count += 1

    return {
        "inbox_unread": inbox_unread,
        "inbox_total": inbox_total,
        "starred": starred_count,
        "important": important_count,
        "drafts": drafts_count,
        "sent": sent_count,
        "trash": trash_count,
    }


@mail_bp.get("/recipients")
@jwt_required
def list_mail_recipients():
    db = get_db()
    q = request.args.get("q", "").strip().lower()
    docs = _allowed_recipient_docs(db, g.current_user)
    recipients = []
    for d in docs:
        name = str(d.get("full_name", ""))
        email = str(d.get("email", ""))
        if q and q not in name.lower() and q not in email.lower() and q not in str(d.get("role", "")).lower():
            continue
        recipients.append(
            {
                "id": str(d["_id"]),
                "full_name": name,
                "email": email,
                "role": d.get("role", "student"),
                "department": d.get("department", ""),
            }
        )

    role = g.current_user.get("role", "student")
    broadcast_options = []
    if role in ("instructor", "content_manager", "admin", "super_admin"):
        broadcast_options.append({"id": "all_students", "label": "All Active Students Cohort", "scope": "students"})
    if role in ("admin", "super_admin"):
        broadcast_options.append({"id": "all_staff", "label": "All Faculty & Staff", "scope": "staff"})
        broadcast_options.append({"id": "all_users", "label": "Entire Institution", "scope": "all"})

    return success_response(
        data={"recipients": recipients[:80], "broadcast_options": broadcast_options},
        message="Role-scoped mail recipients loaded.",
    )


@mail_bp.post("/upload")
@jwt_required
def upload_mail_attachment():
    file_obj = request.files.get("file")
    if not file_obj or not file_obj.filename:
        return error_response("Please select an attachment file.", status=400, code="VALIDATION_ERROR")

    raw_bytes = file_obj.read(5 * 1024 * 1024 + 1)
    if len(raw_bytes) > 5 * 1024 * 1024:
        return error_response("Attachment must not exceed 5 MB.", status=400, code="FILE_TOO_LARGE")

    safe_name = secure_filename(file_obj.filename) or "attachment"
    ext = os.path.splitext(safe_name)[1].lower()
    detected = _detect_mail_file(ext, raw_bytes[:64])
    if detected is None:
        return error_response(
            "Unsupported attachment format. Allowed: PNG, JPG, WEBP, GIF, PDF, TXT, MD, CSV, JSON, PY, JS, TS, SQL.",
            status=400,
            code="INVALID_FILE_TYPE",
        )
    _, mime_type = detected
    mail_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "uploads", "mail"))
    os.makedirs(mail_dir, exist_ok=True)
    stored_name = f"{g.current_user['id']}_{uuid4().hex[:10]}_{safe_name}"
    target_path = os.path.abspath(os.path.join(mail_dir, stored_name))
    if not target_path.startswith(mail_dir + os.sep):
        return error_response("Invalid file path.", status=400, code="INVALID_PATH")
    with open(target_path, "wb") as fh:
        fh.write(raw_bytes)

    return success_response(
        data={
            "attachment": {
                "url": f"/api/v1/uploads/mail/{stored_name}",
                "filename": safe_name,
                "mime_type": mime_type,
                "size_bytes": len(raw_bytes),
            }
        },
        message="Attachment uploaded.",
        status=201,
    )


@mail_bp.get("/messages")
@jwt_required
def list_mail_messages():
    db = get_db()
    viewer_id = g.current_user["id"]
    folder = request.args.get("folder", "inbox").strip().lower()
    if folder not in VALID_FOLDERS:
        folder = "inbox"
    q = request.args.get("q", "").strip()
    label = request.args.get("label", "").strip()

    query: dict = {
        "participant_ids": viewer_id,
        f"user_states.{viewer_id}.purged": {"$ne": True},
    }
    if folder == "inbox":
        query[f"user_states.{viewer_id}.folder"] = "inbox"
        query["is_draft"] = False
    elif folder == "sent":
        query[f"user_states.{viewer_id}.folder"] = "sent"
        query["is_draft"] = False
    elif folder == "drafts":
        query[f"user_states.{viewer_id}.folder"] = "drafts"
        query["is_draft"] = True
    elif folder == "starred":
        query[f"user_states.{viewer_id}.is_starred"] = True
        query[f"user_states.{viewer_id}.folder"] = {"$ne": "trash"}
    elif folder == "important":
        query[f"user_states.{viewer_id}.is_important"] = True
        query[f"user_states.{viewer_id}.folder"] = {"$ne": "trash"}
    elif folder == "trash":
        query[f"user_states.{viewer_id}.folder"] = "trash"
    else:
        query[f"user_states.{viewer_id}.folder"] = {"$ne": "trash"}

    if label:
        query["labels"] = label
    if q:
        query["$or"] = [
            {"subject": {"$regex": q, "$options": "i"}},
            {"body": {"$regex": q, "$options": "i"}},
            {"sender_name": {"$regex": q, "$options": "i"}},
            {"sender_email": {"$regex": q, "$options": "i"}},
            {"to.name": {"$regex": q, "$options": "i"}},
            {"to.email": {"$regex": q, "$options": "i"}},
        ]

    raw_docs = list(db.mail_messages.find(query).sort("created_at", DESCENDING).limit(150))
    messages = [_serialize_mail_doc(d, viewer_id) for d in raw_docs]

    # Build thread summaries (latest visible message per thread_id, plus thread message count)
    threads_map: dict[str, dict] = {}
    for msg in messages:
        tid = msg["thread_id"]
        if tid not in threads_map:
            threads_map[tid] = {
                **msg,
                "message_count": 1,
                "has_unread": not msg["is_read"],
                "any_starred": msg["is_starred"],
                "any_important": msg["is_important"],
            }
        else:
            threads_map[tid]["message_count"] += 1
            threads_map[tid]["has_unread"] = threads_map[tid]["has_unread"] or (not msg["is_read"])
            threads_map[tid]["any_starred"] = threads_map[tid]["any_starred"] or msg["is_starred"]
            threads_map[tid]["any_important"] = threads_map[tid]["any_important"] or msg["is_important"]

    counts = _compute_mail_counts(db, viewer_id)
    return success_response(
        data={
            "messages": messages,
            "threads": list(threads_map.values()),
            "counts": counts,
            "folder": folder,
        },
        message="Mailbox loaded.",
    )


@mail_bp.get("/threads/<thread_id>")
@jwt_required
def get_mail_thread(thread_id: str):
    db = get_db()
    viewer_id = g.current_user["id"]
    mark_read = request.args.get("mark_read", "true").lower() != "false"

    docs = list(
        db.mail_messages.find(
            {
                "thread_id": thread_id,
                "participant_ids": viewer_id,
                f"user_states.{viewer_id}.purged": {"$ne": True},
            }
        ).sort("created_at", ASCENDING)
    )
    if not docs:
        return error_response("Mail thread not found.", status=404, code="NOT_FOUND")

    if mark_read:
        db.mail_messages.update_many(
            {"thread_id": thread_id, "participant_ids": viewer_id, f"user_states.{viewer_id}.is_read": False},
            {"$set": {f"user_states.{viewer_id}.is_read": True, "updated_at": utc_now()}},
        )
        for d in docs:
            st = (d.get("user_states") or {}).get(viewer_id)
            if st:
                st["is_read"] = True

    serialized = [_serialize_mail_doc(d, viewer_id) for d in docs]
    counts = _compute_mail_counts(db, viewer_id)
    return success_response(
        data={"thread_id": thread_id, "messages": serialized, "counts": counts},
        message="Conversation thread loaded.",
    )


@mail_bp.post("/send")
@jwt_required
def send_mail():
    body = request.get_json(silent=True) or {}
    subject = str(body.get("subject", "")).strip()
    mail_body = str(body.get("body", "")).strip()
    if len(subject) < 1:
        return error_response("Subject cannot be empty.", status=400, code="VALIDATION_ERROR")
    if len(mail_body) < 1:
        return error_response("Message body cannot be empty.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    to_docs, cc_docs, bcc_docs, err = _resolve_recipients_from_payload(db, g.current_user, body)
    if err:
        return error_response(err, status=403, code="MAIL_POLICY_FORBIDDEN")
    if not to_docs and not cc_docs and not bcc_docs:
        return error_response("Select at least one valid recipient.", status=400, code="VALIDATION_ERROR")

    sender_id = g.current_user["id"]
    now = utc_now()

    thread_id = str(body.get("thread_id", "")).strip() or f"thr_{uuid4().hex[:14]}"
    in_reply_to = str(body.get("in_reply_to", "")).strip() or None
    labels_raw = body.get("labels", [])
    labels = [str(lb).strip()[:32] for lb in labels_raw if str(lb).strip()][:5] if isinstance(labels_raw, list) else []
    if not labels:
        sender_role = g.current_user.get("role", "student")
        labels = ["Academic" if sender_role in ("instructor", "content_manager", "admin", "super_admin") else "Cohort"]

    attachments = _sanitize_mail_attachments(body.get("attachments"))

    def _entry(u: dict) -> dict:
        return {
            "id": str(u["_id"]),
            "name": u.get("full_name", "User"),
            "email": u.get("email", ""),
            "role": u.get("role", "student"),
        }

    to_entries = [_entry(u) for u in to_docs]
    cc_entries = [_entry(u) for u in cc_docs]
    bcc_entries = [_entry(u) for u in bcc_docs]

    all_recipient_docs = {}
    for u in [*to_docs, *cc_docs, *bcc_docs]:
        all_recipient_docs[str(u["_id"])] = u

    participant_ids = list({sender_id, *all_recipient_docs.keys()})
    user_states = {
        sender_id: {
            "folder": "sent",
            "is_read": True,
            "is_starred": False,
            "is_important": False,
            "purged": False,
        }
    }
    for rid in all_recipient_docs.keys():
        if rid != sender_id:
            user_states[rid] = {
                "folder": "inbox",
                "is_read": False,
                "is_starred": False,
                "is_important": g.current_user.get("role") in ("admin", "super_admin", "instructor"),
                "purged": False,
            }

    draft_id = str(body.get("draft_id", "")).strip()
    if draft_id:
        doid = parse_object_id(draft_id)
        if doid:
            db.mail_messages.delete_one({"_id": doid, "sender_id": sender_id, "is_draft": True})

    msg_doc = {
        "thread_id": thread_id,
        "in_reply_to": in_reply_to,
        "sender_id": sender_id,
        "sender_name": g.current_user.get("full_name", "User"),
        "sender_email": g.current_user.get("email", ""),
        "sender_role": g.current_user.get("role", "student"),
        "to": to_entries,
        "cc": cc_entries,
        "bcc": bcc_entries,
        "participant_ids": participant_ids,
        "user_states": user_states,
        "subject": subject[:200],
        "body": mail_body[:15000],
        "labels": labels,
        "attachments": attachments,
        "broadcast_group": str(body.get("broadcast_group", "")).strip(),
        "is_draft": False,
        "created_at": now,
        "updated_at": now,
    }
    ins = db.mail_messages.insert_one(msg_doc)
    msg_doc["_id"] = ins.inserted_id

    # Trigger DB notifications & live WebSocket events for recipients
    for rid, rdoc in all_recipient_docs.items():
        if rid == sender_id:
            continue
        link = _portal_mail_path(rdoc.get("role", "student"))
        create_notification(
            db,
            user_oid=rdoc["_id"],
            title=f"New Mail: {subject[:80]}",
            message=f"From {g.current_user.get('full_name')} ({g.current_user.get('role', '').replace('_', ' ').title()})",
            category="mail",
            link=link,
        )
        try:
            broadcast_to_users(
                [rid],
                {
                    "type": "mail:new",
                    "thread_id": thread_id,
                    "message": _serialize_mail_doc(msg_doc, rid),
                },
            )
        except Exception:
            pass

    record_audit_log(
        db,
        action="mail.sent",
        actor_id=sender_id,
        actor_email=g.current_user.get("email", ""),
        actor_role=g.current_user.get("role", "student"),
        target_type="mail_message",
        target_id=str(ins.inserted_id),
        details={"recipient_count": len(all_recipient_docs), "subject": subject[:80]},
        ip_address=request.remote_addr,
    )

    counts = _compute_mail_counts(db, sender_id)
    return success_response(
        data={"message": _serialize_mail_doc(msg_doc, sender_id), "counts": counts},
        message=f"Email delivered to {len(all_recipient_docs)} recipient(s).",
        status=201,
    )


@mail_bp.post("/drafts")
@jwt_required
def save_mail_draft():
    body = request.get_json(silent=True) or {}
    db = get_db()
    sender_id = g.current_user["id"]
    now = utc_now()

    to_docs, cc_docs, bcc_docs, _ = _resolve_recipients_from_payload(db, g.current_user, body)
    def _entry(u: dict) -> dict:
        return {"id": str(u["_id"]), "name": u.get("full_name", "User"), "email": u.get("email", ""), "role": u.get("role", "student")}

    draft_id = str(body.get("draft_id", "")).strip()
    doid = parse_object_id(draft_id) if draft_id else None

    payload = {
        "thread_id": str(body.get("thread_id", "")).strip() or f"thr_{uuid4().hex[:14]}",
        "sender_id": sender_id,
        "sender_name": g.current_user.get("full_name", "User"),
        "sender_email": g.current_user.get("email", ""),
        "sender_role": g.current_user.get("role", "student"),
        "to": [_entry(u) for u in to_docs],
        "cc": [_entry(u) for u in cc_docs],
        "bcc": [_entry(u) for u in bcc_docs],
        "participant_ids": [sender_id],
        "user_states": {
            sender_id: {
                "folder": "drafts",
                "is_read": True,
                "is_starred": False,
                "is_important": False,
                "purged": False,
            }
        },
        "subject": str(body.get("subject", "")).strip()[:200] or "(No Subject)",
        "body": str(body.get("body", "")).strip()[:15000],
        "labels": ["Draft"],
        "attachments": _sanitize_mail_attachments(body.get("attachments")),
        "is_draft": True,
        "updated_at": now,
    }

    if doid and db.mail_messages.find_one({"_id": doid, "sender_id": sender_id, "is_draft": True}):
        db.mail_messages.update_one({"_id": doid}, {"$set": payload})
        doc = db.mail_messages.find_one({"_id": doid})
    else:
        payload["created_at"] = now
        ins = db.mail_messages.insert_one(payload)
        payload["_id"] = ins.inserted_id
        doc = payload

    counts = _compute_mail_counts(db, sender_id)
    return success_response(
        data={"draft": _serialize_mail_doc(doc, sender_id), "counts": counts},
        message="Draft saved.",
        status=201,
    )


@mail_bp.patch("/messages/<message_id>")
@jwt_required
def update_mail_state(message_id: str):
    moid = parse_object_id(message_id)
    if moid is None:
        return error_response("Invalid message ID.", status=400, code="INVALID_ID")

    db = get_db()
    viewer_id = g.current_user["id"]
    doc = db.mail_messages.find_one({"_id": moid, "participant_ids": viewer_id})
    if not doc:
        return error_response("Mail message not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    updates: dict = {"updated_at": utc_now()}
    if "is_read" in body and isinstance(body["is_read"], bool):
        updates[f"user_states.{viewer_id}.is_read"] = body["is_read"]
    if "is_starred" in body and isinstance(body["is_starred"], bool):
        updates[f"user_states.{viewer_id}.is_starred"] = body["is_starred"]
    if "is_important" in body and isinstance(body["is_important"], bool):
        updates[f"user_states.{viewer_id}.is_important"] = body["is_important"]
    if "folder" in body:
        target_folder = str(body["folder"]).strip().lower()
        if target_folder in ("inbox", "sent", "trash", "drafts"):
            updates[f"user_states.{viewer_id}.folder"] = target_folder
        elif target_folder == "archive":
            updates[f"user_states.{viewer_id}.folder"] = "archive"
    if "labels" in body and isinstance(body["labels"], list):
        updates["labels"] = [str(lb).strip()[:32] for lb in body["labels"] if str(lb).strip()][:5]

    db.mail_messages.update_one({"_id": moid}, {"$set": updates})
    updated = db.mail_messages.find_one({"_id": moid})
    counts = _compute_mail_counts(db, viewer_id)
    return success_response(
        data={"message": _serialize_mail_doc(updated, viewer_id), "counts": counts},
        message="Mail state updated.",
    )


@mail_bp.delete("/messages/<message_id>")
@jwt_required
def delete_mail_message(message_id: str):
    moid = parse_object_id(message_id)
    if moid is None:
        return error_response("Invalid message ID.", status=400, code="INVALID_ID")

    db = get_db()
    viewer_id = g.current_user["id"]
    doc = db.mail_messages.find_one({"_id": moid, "participant_ids": viewer_id})
    if not doc:
        return error_response("Mail message not found.", status=404, code="NOT_FOUND")

    current_folder = ((doc.get("user_states") or {}).get(viewer_id) or {}).get("folder", "inbox")
    if current_folder == "trash" or doc.get("is_draft"):
        db.mail_messages.update_one(
            {"_id": moid},
            {"$set": {f"user_states.{viewer_id}.purged": True, "updated_at": utc_now()}},
        )
        msg = "Message permanently removed from your mailbox."
    else:
        db.mail_messages.update_one(
            {"_id": moid},
            {"$set": {f"user_states.{viewer_id}.folder": "trash", "updated_at": utc_now()}},
        )
        msg = "Conversation moved to Trash."

    counts = _compute_mail_counts(db, viewer_id)
    return success_response(data={"deleted": True, "counts": counts}, message=msg)
