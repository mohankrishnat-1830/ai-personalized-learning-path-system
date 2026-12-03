import re
from bson import ObjectId
from bson.errors import InvalidId

EMAIL_REGEX = re.compile(r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$")
HEX_COLOR_REGEX = re.compile(r"^#[0-9a-fA-F]{6}$")
ALLOWED_ROLES = {"student", "instructor", "content_manager", "admin", "super_admin"}
ALLOWED_THEMES = {"adaptive", "dark", "custom"}


def is_valid_email(email: str) -> bool:
    if not isinstance(email, str):
        return False
    return bool(EMAIL_REGEX.match(email.strip().lower()))


def is_valid_hex_color(value: str) -> bool:
    if not isinstance(value, str):
        return False
    return bool(HEX_COLOR_REGEX.match(value.strip()))


def validate_password_strength(password: str) -> tuple[bool, str]:
    if not isinstance(password, str) or len(password) < 8:
        return False, "Password must be at least 8 characters long."
    if len(password) > 128:
        return False, "Password must not exceed 128 characters."
    if not re.search(r"[A-Za-z]", password) or not re.search(r"[0-9]", password):
        return False, "Password must contain at least one letter and one number."
    return True, ""


def validate_full_name(name: str) -> tuple[bool, str]:
    if not isinstance(name, str) or len(name.strip()) < 2:
        return False, "Full name must be at least 2 characters."
    if len(name.strip()) > 80:
        return False, "Full name must not exceed 80 characters."
    return True, ""


def parse_object_id(value: str) -> ObjectId | None:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        return None


def parse_pagination(args, default_limit: int = 20, max_limit: int = 100) -> tuple[int, int, int]:
    try:
        page = max(1, int(args.get("page", 1)))
    except (ValueError, TypeError):
        page = 1
    try:
        limit = min(max_limit, max(1, int(args.get("limit", default_limit))))
    except (ValueError, TypeError):
        limit = default_limit
    skip = (page - 1) * limit
    return page, limit, skip
