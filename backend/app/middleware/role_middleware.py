from functools import wraps
from flask import g, request
from app.extensions import get_db
from app.models.user_model import record_audit_log
from app.utils.response import error_response


def roles_required(*allowed_roles: str):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = getattr(g, "current_user", None)
            if not user:
                return error_response("Authentication required.", status=401, code="UNAUTHORIZED")

            role = user.get("role")
            if role not in allowed_roles:
                db = get_db()
                record_audit_log(
                    db,
                    action="rbac.access_denied",
                    actor_id=user.get("id"),
                    actor_email=user.get("email"),
                    actor_role=role,
                    target_type="endpoint",
                    target_id=request.path,
                    details={"required_roles": list(allowed_roles), "method": request.method},
                    ip_address=request.remote_addr,
                    status="denied",
                )
                return error_response(
                    "You do not have permission to access this resource.",
                    status=403,
                    code="FORBIDDEN",
                )
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def permissions_required(*required_permissions: str):
    from app.services.rbac_service import user_has_permission

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = getattr(g, "current_user", None)
            if not user:
                return error_response("Authentication required.", status=401, code="UNAUTHORIZED")

            role = user.get("role")
            missing = [p for p in required_permissions if not user_has_permission(user, p)]
            if missing:
                db = get_db()
                record_audit_log(
                    db,
                    action="rbac.permission_denied",
                    actor_id=user.get("id"),
                    actor_email=user.get("email"),
                    actor_role=role,
                    target_type="endpoint",
                    target_id=request.path,
                    details={"missing_permissions": missing, "method": request.method},
                    ip_address=request.remote_addr,
                    status="denied",
                )
                return error_response(
                    f"Missing required permission(s): {', '.join(missing)}.",
                    status=403,
                    code="FORBIDDEN",
                )
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def any_permission_required(*candidate_permissions: str):
    from app.services.rbac_service import user_has_permission

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = getattr(g, "current_user", None)
            if not user:
                return error_response("Authentication required.", status=401, code="UNAUTHORIZED")

            if any(user_has_permission(user, p) for p in candidate_permissions):
                return fn(*args, **kwargs)

            db = get_db()
            record_audit_log(
                db,
                action="rbac.permission_denied",
                actor_id=user.get("id"),
                actor_email=user.get("email"),
                actor_role=user.get("role"),
                target_type="endpoint",
                target_id=request.path,
                details={"required_any_of": list(candidate_permissions), "method": request.method},
                ip_address=request.remote_addr,
                status="denied",
            )
            return error_response(
                f"Requires one of: {', '.join(candidate_permissions)}.",
                status=403,
                code="FORBIDDEN",
            )

        return wrapper

    return decorator
