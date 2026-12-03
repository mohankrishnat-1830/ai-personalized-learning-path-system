import hashlib
import secrets
from datetime import datetime, timedelta, timezone
import bcrypt
import jwt
from flask import current_app


def hash_password(plain_password: str) -> str:
    salt = bcrypt.gensalt(rounds=12)
    hashed = bcrypt.hashpw(plain_password.encode("utf-8"), salt)
    return hashed.decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    if not plain_password or not password_hash:
        return False
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def issue_jwt_with_metadata(user_id: str, role: str, email: str) -> tuple[str, str, datetime]:
    now = datetime.now(timezone.utc)
    expires_minutes = current_app.config.get("JWT_EXPIRES_MINUTES", 1440)
    expires_at = now + timedelta(minutes=expires_minutes)
    jti = secrets.token_hex(16)
    payload = {
        "sub": user_id,
        "role": role,
        "email": email,
        "jti": jti,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    secret = current_app.config["JWT_SECRET_KEY"]
    token = jwt.encode(payload, secret, algorithm="HS256")
    return token, jti, expires_at


def generate_jwt_token(user_id: str, role: str, email: str) -> str:
    token, _, _ = issue_jwt_with_metadata(user_id=user_id, role=role, email=email)
    return token


def decode_jwt_token(token: str) -> dict:
    secret = current_app.config["JWT_SECRET_KEY"]
    return jwt.decode(token, secret, algorithms=["HS256"])


def generate_reset_token() -> tuple[str, str]:
    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    return raw_token, token_hash


def hash_reset_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
