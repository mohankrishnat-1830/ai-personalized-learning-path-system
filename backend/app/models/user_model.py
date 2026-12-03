from datetime import datetime, timezone
import hashlib
from bson import ObjectId
from pymongo.database import Database


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def mask_email(email: str | None) -> str:
    raw = (email or "").strip()
    if "@" not in raw:
        return "***"
    local, domain = raw.split("@", 1)
    prefix = local[:2] if len(local) >= 2 else local[:1]
    return f"{prefix}***@{domain}"


def generate_referral_code(seed_value: str) -> str:
    digest = hashlib.sha256(seed_value.encode("utf-8")).hexdigest().upper()
    return f"COG-{digest[:6]}"


def ensure_user_referral_code(db: Database, user_doc: dict) -> str:
    existing = str(user_doc.get("referral_code") or "").strip().upper()
    if existing:
        return existing
    code = generate_referral_code(f"{user_doc['_id']}:{user_doc.get('email', '')}")
    db.users.update_one(
        {"_id": user_doc["_id"]},
        {
            "$set": {
                "referral_code": code,
                "referral_credits": int(user_doc.get("referral_credits", 0) or 0),
                "referral_count": int(user_doc.get("referral_count", 0) or 0),
            }
        },
    )
    user_doc["referral_code"] = code
    return code


def serialize_doc(doc: dict | None) -> dict | None:
    if doc is None:
        return None
    result = {}
    for key, value in doc.items():
        if isinstance(value, ObjectId):
            result[key] = str(value)
        elif isinstance(value, datetime):
            result[key] = value.isoformat()
        elif isinstance(value, list):
            result[key] = [
                serialize_doc(item) if isinstance(item, dict) else (str(item) if isinstance(item, ObjectId) else item)
                for item in value
            ]
        elif isinstance(value, dict):
            result[key] = serialize_doc(value)
        else:
            result[key] = value
    return result


def serialize_user(doc: dict | None) -> dict | None:
    if doc is None:
        return None
    from app.services.rbac_service import ROLE_LABELS, get_effective_permissions

    cleaned = dict(doc)
    for secret_key in ("password_hash", "reset_token_hash", "internal_notes"):
        cleaned.pop(secret_key, None)
    serialized = serialize_doc(cleaned)
    if serialized and "_id" in serialized:
        serialized["id"] = serialized.pop("_id")
    if serialized:
        role = serialized.get("role", "student")
        serialized["role_label"] = ROLE_LABELS.get(role, role.replace("_", " ").title())
        serialized["permissions"] = get_effective_permissions(serialized)
        if not serialized.get("referral_code") and serialized.get("id"):
            serialized["referral_code"] = generate_referral_code(f"{serialized['id']}:{serialized.get('email', '')}")
        serialized["referral_credits"] = int(serialized.get("referral_credits", 0) or 0)
        serialized["referral_count"] = int(serialized.get("referral_count", 0) or 0)
        serialized.setdefault("avatar_url", "")
        serialized.setdefault("phone", "")
        serialized.setdefault("qualification", "")
        serialized.setdefault("college", "")
        serialized.setdefault("academic_year", "")
        serialized.setdefault("career_interests", [])
        serialized["profile_completed"] = bool(serialized.get("profile_completed", True if role != "student" else False))
        serialized["proctoring_policy_accepted"] = bool(
            serialized.get("proctoring_policy_accepted", True if role != "student" else False)
        )
        serialized.setdefault("proctoring_policy_accepted_at", None)
        serialized.setdefault("proctoring_policy_version", "")
        serialized.setdefault(
            "account_performance",
            {"weekly_study_goal_hours": 10, "preferred_playback_speed": 1.25, "target_difficulty": "Intermediate"},
        )
        serialized.setdefault(
            "visibility_settings",
            {
                "public_portfolio": True,
                "show_in_cohorts": True,
                "show_online_status": True,
                "allow_mentor_discovery": True,
            },
        )
        serialized.setdefault(
            "data_privacy_settings",
            {
                "personalized_ml_recommendations": True,
                "research_telemetry_opt_in": False,
                "search_history_enabled": True,
            },
        )
        serialized.setdefault(
            "notification_preferences",
            {
                "in_app_alerts": True,
                "mail_notifications": True,
                "assessment_reminders": True,
                "cohort_activity": True,
            },
        )
    return serialized


def serialize_public_student(doc: dict | None) -> dict | None:
    """Strictly scrubbed public showcase representation; never exposes emails, RBAC, or private referral info."""
    if doc is None:
        return None
    return {
        "id": str(doc["_id"]),
        "full_name": doc.get("full_name", "Scholar"),
        "department": doc.get("department", ""),
        "semester": doc.get("semester", ""),
        "headline": doc.get("headline", ""),
        "skills": list(doc.get("skills") or []),
        "learning_streak": int(doc.get("learning_streak", 0) or 0),
        "avatar_url": doc.get("avatar_url", ""),
    }


def find_user_by_email(db: Database, email: str) -> dict | None:
    return db.users.find_one({"email": email.strip().lower()})


def find_user_by_id(db: Database, user_id: str | ObjectId) -> dict | None:
    oid = ObjectId(user_id) if isinstance(user_id, str) else user_id
    return db.users.find_one({"_id": oid})


def record_audit_log(
    db: Database,
    action: str,
    actor_id: str | None = None,
    actor_email: str | None = None,
    actor_role: str | None = None,
    target_type: str | None = None,
    target_id: str | None = None,
    details: dict | None = None,
    ip_address: str | None = None,
    status: str = "success",
) -> None:
    db.audit_logs.insert_one(
        {
            "action": action,
            "actor_id": actor_id,
            "actor_email": actor_email,
            "actor_role": actor_role,
            "target_type": target_type,
            "target_id": target_id,
            "details": details or {},
            "ip_address": ip_address,
            "status": status,
            "created_at": utc_now(),
        }
    )
