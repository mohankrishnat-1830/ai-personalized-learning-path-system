from datetime import timedelta
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError
from app.models.user_model import (
    find_user_by_email,
    find_user_by_id,
    generate_referral_code,
    record_audit_log,
    serialize_user,
    utc_now,
)
from app.utils.security import (
    generate_reset_token,
    hash_password,
    hash_reset_token,
    issue_jwt_with_metadata,
    verify_password,
)
from app.services.rbac_service import ADMIN_PORTAL_ROLES
from app.utils.validators import is_valid_email, validate_full_name, validate_password_strength


def _record_user_session(
    db: Database,
    user_oid,
    role: str,
    email: str,
    jti: str,
    expires_at,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> None:
    now = utc_now()
    db.user_sessions.insert_one(
        {
            "jti": jti,
            "user_id": user_oid,
            "role": role,
            "email": email,
            "ip_address": ip_address or "unknown",
            "user_agent": (user_agent or "web-client")[:220],
            "revoked": False,
            "created_at": now,
            "last_seen_at": now,
            "expires_at": expires_at,
        }
    )


class ServiceError(Exception):
    def __init__(self, message: str, status: int = 400, code: str = "BAD_REQUEST"):
        super().__init__(message)
        self.message = message
        self.status = status
        self.code = code


def register_student(
    db: Database,
    full_name: str,
    email: str,
    password: str,
    department: str = "Computer Applications (MCA)",
    semester: str = "Semester 1",
    referral_code: str = "",
    ip_address: str | None = None,
) -> tuple[dict, str]:
    valid_name, name_err = validate_full_name(full_name)
    if not valid_name:
        raise ServiceError(name_err, status=400, code="VALIDATION_ERROR")

    normalized_email = (email or "").strip().lower()
    if not is_valid_email(normalized_email):
        raise ServiceError("Please enter a valid email address.", status=400, code="VALIDATION_ERROR")

    valid_pw, pw_err = validate_password_strength(password)
    if not valid_pw:
        raise ServiceError(pw_err, status=400, code="VALIDATION_ERROR")

    if find_user_by_email(db, normalized_email):
        raise ServiceError("An account with this email already exists.", status=409, code="DUPLICATE_EMAIL")

    now = utc_now()
    clean_ref = (referral_code or "").strip().upper()
    referrer_doc = None
    bonus_credits = 50
    cfg = db.system_settings.find_one({"key": "platform_config"}) or {}
    allow_referrals = bool(cfg.get("allow_referral_program", True))
    if clean_ref and allow_referrals:
        referrer_doc = db.users.find_one({"referral_code": clean_ref, "is_active": True})
        bonus_credits = max(10, int(cfg.get("referral_bonus_credits", 50) or 50))

    own_referral_code = generate_referral_code(f"{normalized_email}:{now.timestamp()}")
    welcome_credits = max(10, bonus_credits // 2) if referrer_doc else 0

    user_doc = {
        "full_name": full_name.strip(),
        "email": normalized_email,
        "password_hash": hash_password(password),
        "role": "student",
        "department": (department or "Computer Applications (MCA)").strip()[:80],
        "semester": (semester or "Semester 1").strip()[:40],
        "headline": "Graduate Computing Student",
        "bio": "",
        "skills": [],
        "avatar_url": "",
        "phone": "",
        "qualification": "",
        "college": "",
        "academic_year": "",
        "career_interests": [],
        "profile_completed": False,
        "proctoring_policy_accepted": False,
        "is_active": True,
        "is_verified": False,
        "is_demo": False,
        "theme_preference": "dark",
        "learning_streak": 0,
        "referral_code": own_referral_code,
        "referral_credits": welcome_credits,
        "referral_count": 0,
        "referred_by": str(referrer_doc["_id"]) if referrer_doc else None,
        "created_at": now,
        "updated_at": now,
        "last_login_at": now,
    }

    try:
        result = db.users.insert_one(user_doc)
    except DuplicateKeyError as exc:
        raise ServiceError("An account with this email already exists.", status=409, code="DUPLICATE_EMAIL") from exc

    user_id = str(result.inserted_id)
    user_doc["_id"] = result.inserted_id

    if referrer_doc:
        db.users.update_one(
            {"_id": referrer_doc["_id"]},
            {"$inc": {"referral_credits": bonus_credits, "referral_count": 1}, "$set": {"updated_at": now}},
        )
        db.notifications.insert_one(
            {
                "user_id": referrer_doc["_id"],
                "title": "Referral Reward Credited",
                "message": f"{full_name.strip()} joined with your referral code ({clean_ref}). +{bonus_credits} institutional learning credits awarded.",
                "category": "referral",
                "is_read": False,
                "created_at": now,
            }
        )

    # Initialize portfolio and welcome notification in MongoDB
    import re
    base_slug = re.sub(r"[^a-z0-9]+", "-", full_name.strip().lower()).strip("-") or "scholar"
    db.portfolios.insert_one(
        {
            "user_id": result.inserted_id,
            "slug": f"{base_slug}-{user_id[-4:]}",
            "headline": user_doc["headline"],
            "summary": "MCA Scholar building distributed backends and applied ML systems.",
            "about": "",
            "education": [],
            "skills": [],
            "projects": [],
            "certifications": [],
            "is_public": True,
            "created_at": now,
            "updated_at": now,
        }
    )

    db.notifications.insert_one(
        {
            "user_id": result.inserted_id,
            "title": "Welcome to AI Personalized Learning",
            "message": "Your student account is active. Complete your profile and enroll in courses to unlock AI path recommendations.",
            "category": "system",
            "is_read": False,
            "created_at": now,
        }
    )

    record_audit_log(
        db,
        action="auth.student_registered",
        actor_id=user_id,
        actor_email=normalized_email,
        actor_role="student",
        target_type="user",
        target_id=user_id,
        details={"department": user_doc["department"], "semester": user_doc["semester"], "referral_used": bool(referrer_doc)},
        ip_address=ip_address,
    )

    token, jti, expires_at = issue_jwt_with_metadata(user_id=user_id, role="student", email=normalized_email)
    _record_user_session(
        db=db,
        user_oid=result.inserted_id,
        role="student",
        email=normalized_email,
        jti=jti,
        expires_at=expires_at,
        ip_address=ip_address,
    )
    return serialize_user(user_doc), token


def authenticate_user(
    db: Database,
    email: str,
    password: str,
    portal: str = "student",
    ip_address: str | None = None,
) -> tuple[dict, str]:
    normalized_email = (email or "").strip().lower()
    if not is_valid_email(normalized_email) or not password:
        raise ServiceError("Email and password are required.", status=400, code="VALIDATION_ERROR")

    user_doc = find_user_by_email(db, normalized_email)
    if not user_doc or not verify_password(password, user_doc.get("password_hash", "")):
        record_audit_log(
            db,
            action="auth.login_failed",
            actor_email=normalized_email,
            target_type="portal",
            target_id=portal,
            details={"reason": "invalid_credentials"},
            ip_address=ip_address,
            status="failed",
        )
        raise ServiceError("Invalid email or password.", status=401, code="INVALID_CREDENTIALS")

    role = user_doc.get("role", "student")
    if portal == "admin" and role not in ADMIN_PORTAL_ROLES:
        record_audit_log(
            db,
            action="auth.admin_portal_denied",
            actor_id=str(user_doc["_id"]),
            actor_email=normalized_email,
            actor_role=role,
            target_type="portal",
            target_id="admin",
            ip_address=ip_address,
            status="denied",
        )
        raise ServiceError(
            "Administrator privileges are required to sign in to the Admin Portal.",
            status=403,
            code="ADMIN_REQUIRED",
        )

    if portal == "student" and role != "student":
        raise ServiceError(
            "Administrator accounts must sign in through the Admin Portal.",
            status=403,
            code="USE_ADMIN_PORTAL",
        )

    if not user_doc.get("is_active", True):
        raise ServiceError(
            "Your account has been deactivated. Contact an administrator.",
            status=403,
            code="ACCOUNT_DISABLED",
        )

    now = utc_now()
    db.users.update_one(
        {"_id": user_doc["_id"]},
        {"$set": {"last_login_at": now, "updated_at": now}},
    )
    user_doc["last_login_at"] = now
    user_doc["updated_at"] = now

    user_id = str(user_doc["_id"])
    record_audit_log(
        db,
        action=f"auth.{portal}_login",
        actor_id=user_id,
        actor_email=normalized_email,
        actor_role=role,
        target_type="user",
        target_id=user_id,
        ip_address=ip_address,
    )

    token, jti, expires_at = issue_jwt_with_metadata(user_id=user_id, role=role, email=normalized_email)
    _record_user_session(
        db=db,
        user_oid=user_doc["_id"],
        role=role,
        email=normalized_email,
        jti=jti,
        expires_at=expires_at,
        ip_address=ip_address,
    )
    return serialize_user(user_doc), token


def create_password_reset(db: Database, email: str, ip_address: str | None = None) -> dict:
    normalized_email = (email or "").strip().lower()
    if not is_valid_email(normalized_email):
        raise ServiceError("Please enter a valid email address.", status=400, code="VALIDATION_ERROR")

    user_doc = find_user_by_email(db, normalized_email)
    if not user_doc:
        # Return uniform response to prevent user enumeration
        return {"requested": True, "reset_token_preview": None}

    raw_token, token_hash = generate_reset_token()
    now = utc_now()
    expires_at = now + timedelta(minutes=30)

    db.password_resets.delete_many({"user_id": user_doc["_id"]})
    db.password_resets.insert_one(
        {
            "user_id": user_doc["_id"],
            "email": normalized_email,
            "token_hash": token_hash,
            "used": False,
            "expires_at": expires_at,
            "created_at": now,
        }
    )

    record_audit_log(
        db,
        action="auth.password_reset_requested",
        actor_id=str(user_doc["_id"]),
        actor_email=normalized_email,
        actor_role=user_doc.get("role"),
        ip_address=ip_address,
    )
    return {"requested": True, "reset_token": raw_token, "expires_at": expires_at.isoformat()}


def execute_password_reset(db: Database, raw_token: str, new_password: str, ip_address: str | None = None) -> None:
    if not raw_token or not isinstance(raw_token, str):
        raise ServiceError("Reset token is required.", status=400, code="VALIDATION_ERROR")

    valid_pw, pw_err = validate_password_strength(new_password)
    if not valid_pw:
        raise ServiceError(pw_err, status=400, code="VALIDATION_ERROR")

    token_hash = hash_reset_token(raw_token.strip())
    reset_doc = db.password_resets.find_one({"token_hash": token_hash, "used": False})
    if not reset_doc:
        raise ServiceError("Invalid or expired password reset token.", status=400, code="INVALID_RESET_TOKEN")

    now = utc_now()
    expires_at = reset_doc.get("expires_at")
    if expires_at and expires_at.tzinfo is None:
        from datetime import timezone
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at and expires_at < now:
        raise ServiceError("Password reset token has expired.", status=400, code="EXPIRED_RESET_TOKEN")

    user_doc = find_user_by_id(db, reset_doc["user_id"])
    if not user_doc:
        raise ServiceError("Associated account no longer exists.", status=404, code="USER_NOT_FOUND")

    db.users.update_one(
        {"_id": user_doc["_id"]},
        {"$set": {"password_hash": hash_password(new_password), "updated_at": now}},
    )
    db.password_resets.update_one({"_id": reset_doc["_id"]}, {"$set": {"used": True, "used_at": now}})

    record_audit_log(
        db,
        action="auth.password_reset_completed",
        actor_id=str(user_doc["_id"]),
        actor_email=user_doc["email"],
        actor_role=user_doc.get("role"),
        ip_address=ip_address,
    )
