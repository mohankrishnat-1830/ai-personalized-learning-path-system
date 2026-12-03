from functools import wraps
import jwt
from flask import g, request
from app.extensions import get_db
from app.models.user_model import find_user_by_id, serialize_user
from app.utils.response import error_response
from app.utils.security import decode_jwt_token
from app.utils.validators import parse_object_id


def extract_token_from_request() -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header.split(" ", 1)[1].strip()
        if token:
            return token
    cookie_token = request.cookies.get("access_token")
    if cookie_token:
        return cookie_token
    return None


def jwt_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        token = extract_token_from_request()
        if not token:
            return error_response(
                "Authentication credentials were not provided.",
                status=401,
                code="UNAUTHORIZED",
            )
        try:
            payload = decode_jwt_token(token)
        except jwt.ExpiredSignatureError:
            return error_response(
                "Session has expired. Please sign in again.",
                status=401,
                code="TOKEN_EXPIRED",
            )
        except jwt.InvalidTokenError:
            return error_response(
                "Invalid authentication token.",
                status=401,
                code="INVALID_TOKEN",
            )

        oid = parse_object_id(payload.get("sub", ""))
        if oid is None:
            return error_response("Invalid user reference in token.", status=401, code="INVALID_TOKEN")

        db = get_db()
        jti = payload.get("jti")
        if jti:
            sess = db.user_sessions.find_one({"jti": jti})
            if sess and sess.get("revoked"):
                return error_response(
                    "This session has been signed out or revoked. Please authenticate again.",
                    status=401,
                    code="TOKEN_REVOKED",
                )

        user_doc = find_user_by_id(db, oid)
        if not user_doc:
            return error_response("User account not found.", status=401, code="USER_NOT_FOUND")
        if not user_doc.get("is_active", True):
            return error_response(
                "Account has been deactivated by an administrator.",
                status=403,
                code="ACCOUNT_DISABLED",
            )

        g.current_user = serialize_user(user_doc)
        g.current_user_doc = user_doc
        g.jwt_payload = payload
        return fn(*args, **kwargs)

    return wrapper
