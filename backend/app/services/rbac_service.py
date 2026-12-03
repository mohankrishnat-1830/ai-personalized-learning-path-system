"""
Enterprise Role-Based Access Control (RBAC) policy matrix.
Maps institutional roles AND per-user delegated capability overrides to granular permissions
enforced across Flask API endpoints and React portals.
"""

VALID_ROLES = ("student", "instructor", "content_manager", "admin", "super_admin")
ADMIN_PORTAL_ROLES = ("instructor", "content_manager", "admin", "super_admin")

ROLE_LABELS = {
    "student": "Student",
    "instructor": "Faculty Instructor",
    "content_manager": "Curriculum & Lab Manager",
    "admin": "Program Administrator",
    "super_admin": "Super Administrator",
}

PERMISSION_GROUPS = [
    {
        "group": "Curriculum & Topics",
        "permissions": [
            {"key": "courses.manage", "label": "Create & edit courses"},
            {"key": "topics.manage", "label": "Create topics & upload lectures/PDFs"},
            {"key": "curriculum.manage", "label": "Full curriculum administration"},
        ],
    },
    {
        "group": "Assessments & Coding Lab",
        "permissions": [
            {"key": "quizzes.manage", "label": "Create quizzes & question banks"},
            {"key": "coding_lab.manage", "label": "Create multi-lang & SQL coding labs"},
            {"key": "assessments.manage", "label": "Manage mock tests & AI interviews"},
        ],
    },
    {
        "group": "Proctoring, Cohort & Insights",
        "permissions": [
            {"key": "proctoring.view", "label": "Inspect camera/mic proctoring logs"},
            {"key": "proctoring.override", "label": "Unlock flagged assessment sessions"},
            {"key": "analytics.view", "label": "View institutional graphs & telemetry"},
            {"key": "events.manage", "label": "Manage institutional events"},
            {"key": "notifications.broadcast", "label": "Broadcast cohort alerts"},
        ],
    },
    {
        "group": "Enterprise Governance & Compliance",
        "permissions": [
            {"key": "students.manage", "label": "Activate/deactivate student accounts"},
            {"key": "managers.assign", "label": "Assign course, quiz & lab owners"},
            {"key": "compliance.manage", "label": "Audit copyright, licenses & privacy"},
            {"key": "community.moderate", "label": "Moderate community forums"},
            {"key": "reports.export", "label": "Export institutional CSV reports"},
            {"key": "security.audit", "label": "View security audit logs"},
            {"key": "settings.manage", "label": "Update system settings"},
            {"key": "sessions.revoke", "label": "Force revoke user JWT sessions"},
            {"key": "roles.assign", "label": "Assign institutional roles & scopes"},
            {"key": "admins.manage", "label": "Manage staff administrators"},
        ],
    },
]

ALL_ASSIGNABLE_PERMISSIONS = [
    p["key"] for grp in PERMISSION_GROUPS for p in grp["permissions"]
]

ROLE_PERMISSIONS: dict[str, list[str]] = {
    "student": [
        "courses.learn",
        "assessments.attempt",
        "interview.proctored",
        "coding.execute",
        "community.participate",
        "portfolio.manage",
        "workspace.manage",
    ],
    "content_manager": [
        "courses.manage",
        "topics.manage",
        "quizzes.manage",
        "coding_lab.manage",
        "curriculum.manage",
        "assessments.manage",
        "analytics.view",
    ],
    "instructor": [
        "courses.manage",
        "topics.manage",
        "quizzes.manage",
        "coding_lab.manage",
        "curriculum.manage",
        "assessments.manage",
        "students.manage",
        "proctoring.view",
        "proctoring.override",
        "analytics.view",
        "events.manage",
        "notifications.broadcast",
        "reports.export",
    ],
    "admin": [
        "courses.manage",
        "topics.manage",
        "quizzes.manage",
        "coding_lab.manage",
        "curriculum.manage",
        "assessments.manage",
        "managers.assign",
        "compliance.manage",
        "proctoring.view",
        "proctoring.override",
        "analytics.view",
        "events.manage",
        "notifications.broadcast",
        "students.manage",
        "community.moderate",
        "reports.export",
        "security.audit",
        "settings.manage",
        "sessions.revoke",
    ],
    "super_admin": [
        "courses.manage",
        "topics.manage",
        "quizzes.manage",
        "coding_lab.manage",
        "curriculum.manage",
        "assessments.manage",
        "managers.assign",
        "compliance.manage",
        "proctoring.view",
        "proctoring.override",
        "analytics.view",
        "events.manage",
        "notifications.broadcast",
        "students.manage",
        "community.moderate",
        "reports.export",
        "security.audit",
        "settings.manage",
        "sessions.revoke",
        "roles.assign",
        "admins.manage",
    ],
}


def get_permissions_for_role(role: str | None) -> list[str]:
    return list(ROLE_PERMISSIONS.get(role or "student", []))


def get_effective_permissions(user_doc: dict | None) -> list[str]:
    if not user_doc:
        return []
    role = user_doc.get("role") or "student"
    base = list(ROLE_PERMISSIONS.get(role, []))
    if role == "super_admin":
        return base

    custom_add = user_doc.get("custom_permissions") or []
    custom_rev = set(user_doc.get("revoked_permissions") or [])
    merged: list[str] = [p for p in base if p not in custom_rev]
    for perm in custom_add:
        if perm in ALL_ASSIGNABLE_PERMISSIONS and perm not in merged and perm not in custom_rev:
            merged.append(perm)
    return merged


def role_has_permission(role: str | None, permission: str) -> bool:
    return permission in ROLE_PERMISSIONS.get(role or "", [])


def user_has_permission(user_doc: dict | None, permission: str) -> bool:
    if not user_doc:
        return False
    perms = user_doc.get("permissions")
    if isinstance(perms, list):
        return permission in perms
    return permission in get_effective_permissions(user_doc)
