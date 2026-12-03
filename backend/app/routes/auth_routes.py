from flask import Blueprint, current_app, g, make_response, request
from app.extensions import get_db, limiter
from app.middleware.auth_middleware import jwt_required
from app.models.user_model import record_audit_log
from app.services.auth_service import (
    ServiceError,
    authenticate_user,
    create_password_reset,
    execute_password_reset,
    register_student,
)
from app.utils.response import error_response, success_response

auth_bp = Blueprint("auth", __name__, url_prefix="/auth")


def _attach_auth_cookie(response, token: str):
    max_age = int(current_app.config.get("JWT_EXPIRES_MINUTES", 1440)) * 60
    secure_cookie = bool(current_app.config.get("COOKIE_SECURE", False))
    response.set_cookie(
        "access_token",
        token,
        httponly=True,
        samesite="Lax",
        secure=secure_cookie,
        max_age=max_age,
        path="/",
    )
    return response


@auth_bp.post("/register")
@limiter.limit("20 per hour")
def register():
    body = request.get_json(silent=True) or {}
    db = get_db()
    try:
        user, token = register_student(
            db=db,
            full_name=body.get("full_name", ""),
            email=body.get("email", ""),
            password=body.get("password", ""),
            department=body.get("department", "Computer Applications (MCA)"),
            semester=body.get("semester", "Semester 1"),
            referral_code=body.get("referral_code", ""),
            ip_address=request.remote_addr,
        )
    except ServiceError as exc:
        return error_response(exc.message, status=exc.status, code=exc.code)

    resp_tuple = success_response(
        data={"user": user, "access_token": token, "token_type": "Bearer"},
        message="Student registered successfully.",
        status=201,
    )
    resp = make_response(resp_tuple[0], resp_tuple[1])
    return _attach_auth_cookie(resp, token)


@auth_bp.post("/login")
@limiter.limit("40 per hour")
def login():
    body = request.get_json(silent=True) or {}
    db = get_db()
    try:
        user, token = authenticate_user(
            db=db,
            email=body.get("email", ""),
            password=body.get("password", ""),
            portal="student",
            ip_address=request.remote_addr,
        )
    except ServiceError as exc:
        return error_response(exc.message, status=exc.status, code=exc.code)

    resp_tuple = success_response(
        data={"user": user, "access_token": token, "token_type": "Bearer"},
        message="Signed in successfully.",
        status=200,
    )
    resp = make_response(resp_tuple[0], resp_tuple[1])
    return _attach_auth_cookie(resp, token)


@auth_bp.post("/admin/login")
@limiter.limit("30 per hour")
def admin_login():
    body = request.get_json(silent=True) or {}
    db = get_db()
    try:
        user, token = authenticate_user(
            db=db,
            email=body.get("email", ""),
            password=body.get("password", ""),
            portal="admin",
            ip_address=request.remote_addr,
        )
    except ServiceError as exc:
        return error_response(exc.message, status=exc.status, code=exc.code)

    resp_tuple = success_response(
        data={"user": user, "access_token": token, "token_type": "Bearer"},
        message="Admin portal sign-in successful.",
        status=200,
    )
    resp = make_response(resp_tuple[0], resp_tuple[1])
    return _attach_auth_cookie(resp, token)


@auth_bp.post("/logout")
def logout():
    from app.middleware.auth_middleware import extract_token_from_request
    from app.models.user_model import utc_now
    from app.utils.security import decode_jwt_token

    token = extract_token_from_request()
    if token:
        try:
            payload = decode_jwt_token(token)
            jti = payload.get("jti")
            if jti:
                get_db().user_sessions.update_one(
                    {"jti": jti},
                    {"$set": {"revoked": True, "revoked_at": utc_now()}},
                )
        except Exception:
            pass

    resp_tuple = success_response(data={"logged_out": True}, message="Signed out successfully.")
    resp = make_response(resp_tuple[0], resp_tuple[1])
    resp.delete_cookie("access_token", path="/", samesite="Lax")
    return resp


@auth_bp.get("/me")
@jwt_required
def get_me():
    return success_response(data={"user": g.current_user}, message="Current user session loaded.")


@auth_bp.get("/session")
def get_session():
    from app.middleware.auth_middleware import extract_token_from_request
    from app.models.user_model import find_user_by_id, serialize_user
    from app.utils.security import decode_jwt_token
    from app.utils.validators import parse_object_id

    token = extract_token_from_request()
    if not token:
        return success_response(data={"authenticated": False, "user": None}, message="No active session.")
    try:
        payload = decode_jwt_token(token)
        db = get_db()
        jti = payload.get("jti")
        if jti:
            sess = db.user_sessions.find_one({"jti": jti})
            if sess and sess.get("revoked"):
                return success_response(data={"authenticated": False, "user": None}, message="Session revoked.")
        oid = parse_object_id(payload.get("sub", ""))
        if oid is None:
            return success_response(data={"authenticated": False, "user": None}, message="Invalid session.")
        user_doc = find_user_by_id(db, oid)
        if not user_doc or not user_doc.get("is_active", True):
            return success_response(data={"authenticated": False, "user": None}, message="Inactive session.")
        return success_response(
            data={"authenticated": True, "user": serialize_user(user_doc)},
            message="Active session loaded.",
        )
    except Exception:
        return success_response(data={"authenticated": False, "user": None}, message="Expired session.")


@auth_bp.get("/sessions")
@jwt_required
def list_my_sessions():
    from bson import ObjectId
    from pymongo import DESCENDING
    from app.models.user_model import serialize_doc

    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    current_jti = g.jwt_payload.get("jti")
    sessions = []
    for doc in db.user_sessions.find({"user_id": user_oid, "revoked": False}).sort("created_at", DESCENDING).limit(15):
        s = serialize_doc(doc)
        s["is_current"] = s.get("jti") == current_jti
        sessions.append(s)
    return success_response(data={"sessions": sessions}, message="Active sessions loaded.")


@auth_bp.post("/sessions/<jti>/revoke")
@jwt_required
def revoke_my_session(jti: str):
    from bson import ObjectId
    from app.models.user_model import utc_now

    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    res = db.user_sessions.update_one(
        {"jti": jti, "user_id": user_oid},
        {"$set": {"revoked": True, "revoked_at": utc_now()}},
    )
    if res.matched_count == 0:
        return error_response("Session not found.", status=404, code="NOT_FOUND")
    record_audit_log(
        db,
        action="auth.session_revoked",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="user_session",
        target_id=jti,
        ip_address=request.remote_addr,
    )
    return success_response(data={"revoked": True, "jti": jti}, message="Session revoked successfully.")


@auth_bp.post("/sessions/revoke-other")
@jwt_required
def revoke_other_sessions():
    from bson import ObjectId
    from app.models.user_model import utc_now

    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    current_jti = g.jwt_payload.get("jti")
    now = utc_now()
    res = db.user_sessions.update_many(
        {"user_id": user_oid, "jti": {"$ne": current_jti}, "revoked": False},
        {"$set": {"revoked": True, "revoked_at": now}},
    )
    record_audit_log(
        db,
        action="auth.other_sessions_revoked",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="user_session",
        details={"revoked_count": int(res.modified_count)},
        ip_address=request.remote_addr,
    )
    return success_response(
        data={"revoked_count": int(res.modified_count)},
        message=f"Signed out {int(res.modified_count)} other session(s).",
    )


@auth_bp.post("/change-password")
@jwt_required
def change_password():
    from bson import ObjectId
    from app.models.user_model import utc_now
    from app.utils.security import hash_password, verify_password
    from app.utils.validators import validate_password_strength

    body = request.get_json(silent=True) or {}
    current_pw = str(body.get("current_password", ""))
    new_pw = str(body.get("new_password", ""))
    if not verify_password(current_pw, g.current_user_doc.get("password_hash", "")):
        return error_response("Current password is incorrect.", status=400, code="INVALID_PASSWORD")
    valid, err = validate_password_strength(new_pw)
    if not valid:
        return error_response(err, status=400, code="VALIDATION_ERROR")

    db = get_db()
    now = utc_now()
    user_oid = ObjectId(g.current_user["id"])
    db.users.update_one(
        {"_id": user_oid},
        {"$set": {"password_hash": hash_password(new_pw), "updated_at": now}},
    )
    current_jti = g.jwt_payload.get("jti")
    db.user_sessions.update_many(
        {"user_id": user_oid, "jti": {"$ne": current_jti}},
        {"$set": {"revoked": True, "revoked_at": now}},
    )
    record_audit_log(
        db,
        action="auth.password_changed",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        ip_address=request.remote_addr,
    )
    return success_response(data={"changed": True}, message="Password updated and other active sessions revoked.")


@auth_bp.post("/forgot-password")
@limiter.limit("10 per hour")
def forgot_password():
    body = request.get_json(silent=True) or {}
    db = get_db()
    try:
        result = create_password_reset(db, body.get("email", ""), ip_address=request.remote_addr)
    except ServiceError as exc:
        return error_response(exc.message, status=exc.status, code=exc.code)

    payload = {"requested": True}
    if current_app.config.get("FLASK_ENV") == "development" and result.get("reset_token"):
        payload["dev_reset_token"] = result["reset_token"]
        payload["expires_at"] = result.get("expires_at")

    return success_response(
        data=payload,
        message="If an account matches that email, password reset instructions have been generated.",
    )


@auth_bp.post("/reset-password")
@limiter.limit("15 per hour")
def reset_password():
    body = request.get_json(silent=True) or {}
    db = get_db()
    try:
        execute_password_reset(
            db,
            raw_token=body.get("token", ""),
            new_password=body.get("new_password", ""),
            ip_address=request.remote_addr,
        )
    except ServiceError as exc:
        return error_response(exc.message, status=exc.status, code=exc.code)

    return success_response(data={"reset": True}, message="Password has been updated successfully.")


@auth_bp.post("/verify-email")
@jwt_required
def verify_email():
    db = get_db()
    user = g.current_user
    from bson import ObjectId
    from app.models.user_model import utc_now

    db.users.update_one(
        {"_id": ObjectId(user["id"])},
        {"$set": {"is_verified": True, "updated_at": utc_now()}},
    )
    record_audit_log(
        db,
        action="auth.email_verified",
        actor_id=user["id"],
        actor_email=user["email"],
        actor_role=user["role"],
        ip_address=request.remote_addr,
    )
    return success_response(data={"is_verified": True}, message="Email verification recorded.")
