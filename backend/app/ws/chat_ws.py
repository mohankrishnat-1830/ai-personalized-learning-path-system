import json
import threading
from typing import Any
import jwt
from bson import ObjectId
from flask import Flask, request
from flask_sock import Sock
from app.extensions import get_db
from app.models.user_model import find_user_by_id
from app.utils.security import decode_jwt_token
from app.utils.validators import parse_object_id

sock = Sock()

_LOCK = threading.Lock()
_USER_SOCKETS: dict[str, set[Any]] = {}


def get_online_user_ids() -> list[str]:
    with _LOCK:
        return [uid for uid, sockets in _USER_SOCKETS.items() if sockets]


def _send_json(ws: Any, payload: dict[str, Any]) -> bool:
    try:
        ws.send(json.dumps(payload))
        return True
    except Exception:
        return False


def broadcast_to_users(user_ids: list[str], payload: dict[str, Any]) -> None:
    targets: list[Any] = []
    with _LOCK:
        for uid in set(user_ids):
            targets.extend(list(_USER_SOCKETS.get(uid, set())))
    for ws in targets:
        _send_json(ws, payload)


def broadcast_to_all(payload: dict[str, Any], exclude_user_id: str | None = None) -> None:
    targets: list[Any] = []
    with _LOCK:
        for uid, sockets in _USER_SOCKETS.items():
            if exclude_user_id and uid == exclude_user_id:
                continue
            targets.extend(list(sockets))
    for ws in targets:
        _send_json(ws, payload)


def _authenticate_ws() -> dict[str, str] | None:
    token = request.args.get("token", "").strip()
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header.split(" ", 1)[1].strip()
    if not token:
        token = request.cookies.get("access_token", "").strip()
    if not token:
        return None

    try:
        payload = decode_jwt_token(token)
    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        return None

    oid = parse_object_id(payload.get("sub", ""))
    if oid is None:
        return None

    db = get_db()
    jti = payload.get("jti")
    if jti:
        sess = db.user_sessions.find_one({"jti": jti})
        if sess and sess.get("revoked"):
            return None

    user_doc = find_user_by_id(db, oid)
    if not user_doc or not user_doc.get("is_active", True):
        return None

    return {
        "id": str(user_doc["_id"]),
        "full_name": user_doc.get("full_name", "Student"),
        "role": user_doc.get("role", "student"),
    }


def init_chat_ws(app: Flask) -> None:
    sock.init_app(app)

    @sock.route("/api/v1/ws/chat")
    def chat_socket(ws):
        user = _authenticate_ws()
        if not user:
            _send_json(ws, {"type": "error", "code": "UNAUTHORIZED", "message": "Authentication required."})
            return

        uid = user["id"]
        became_online = False
        with _LOCK:
            existing = _USER_SOCKETS.setdefault(uid, set())
            if len(existing) == 0:
                became_online = True
            existing.add(ws)

        _send_json(
            ws,
            {
                "type": "presence:snapshot",
                "user_id": uid,
                "online_user_ids": get_online_user_ids(),
            },
        )
        if became_online:
            broadcast_to_all({"type": "presence:update", "user_id": uid, "online": True}, exclude_user_id=uid)

        try:
            while True:
                raw = ws.receive()
                if raw is None:
                    break
                try:
                    frame = json.loads(raw) if isinstance(raw, str) else {}
                except json.JSONDecodeError:
                    continue

                ftype = str(frame.get("type", ""))
                if ftype == "ping":
                    _send_json(ws, {"type": "pong"})
                elif ftype == "typing":
                    scope = str(frame.get("scope", "dm"))
                    target_id = str(frame.get("target_id", "")).strip()
                    is_typing = bool(frame.get("is_typing", False))
                    if not target_id:
                        continue
                    event = {
                        "type": "typing",
                        "scope": scope,
                        "target_id": target_id,
                        "user_id": uid,
                        "user_name": user["full_name"],
                        "is_typing": is_typing,
                    }
                    if scope == "dm":
                        broadcast_to_users([target_id], event)
                    elif scope == "group":
                        goid = parse_object_id(target_id)
                        if goid is not None:
                            db = get_db()
                            group = db.study_groups.find_one({"_id": goid}, {"member_ids": 1})
                            if group:
                                member_ids = [
                                    str(mid)
                                    for mid in group.get("member_ids", [])
                                    if isinstance(mid, ObjectId) and str(mid) != uid
                                ]
                                broadcast_to_users(member_ids, event)
        finally:
            went_offline = False
            with _LOCK:
                sockets = _USER_SOCKETS.get(uid)
                if sockets and ws in sockets:
                    sockets.remove(ws)
                if sockets is not None and len(sockets) == 0:
                    _USER_SOCKETS.pop(uid, None)
                    went_offline = True
            if went_offline:
                broadcast_to_all({"type": "presence:update", "user_id": uid, "online": False}, exclude_user_id=uid)
