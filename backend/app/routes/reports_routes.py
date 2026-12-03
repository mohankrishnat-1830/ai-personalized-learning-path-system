import csv
import io
from flask import Blueprint, Response, g, request
from pymongo import DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.user_model import record_audit_log, utc_now
from app.utils.response import error_response, success_response
from app.utils.validators import ALLOWED_THEMES, is_valid_hex_color

reports_bp = Blueprint("reports", __name__)


@reports_bp.get("/admin/reports/export")
@jwt_required
@roles_required("admin", "super_admin")
def export_csv_report():
    report_type = request.args.get("type", "students").strip().lower()
    db = get_db()
    output = io.StringIO()
    writer = csv.writer(output)

    if report_type == "students":
        writer.writerow(["ID", "Full Name", "Email", "Department", "Semester", "Active", "Streak", "Created At"])
        for u in db.users.find({"role": "student"}).sort("created_at", DESCENDING):
            writer.writerow([
                str(u["_id"]),
                u.get("full_name", ""),
                u.get("email", ""),
                u.get("department", ""),
                u.get("semester", ""),
                u.get("is_active", True),
                u.get("learning_streak", 0),
                u.get("created_at").isoformat() if u.get("created_at") else "",
            ])
    elif report_type == "enrollments":
        writer.writerow(["Enrollment ID", "Student ID", "Course ID", "Progress %", "Status", "Updated At"])
        for enr in db.enrollments.find({}).sort("updated_at", DESCENDING):
            writer.writerow([
                str(enr["_id"]),
                str(enr.get("user_id", "")),
                str(enr.get("course_id", "")),
                enr.get("progress_percentage", 0),
                enr.get("status", "in_progress"),
                enr.get("updated_at").isoformat() if enr.get("updated_at") else "",
            ])
    elif report_type == "quizzes":
        writer.writerow(["Result ID", "Quiz Title", "Topic", "Score", "Total Marks", "Accuracy %", "Created At"])
        for qr in db.quiz_results.find({}).sort("created_at", DESCENDING):
            writer.writerow([
                str(qr["_id"]),
                qr.get("quiz_title", ""),
                qr.get("topic_title", ""),
                qr.get("score", 0),
                qr.get("total_marks", 0),
                qr.get("accuracy", 0),
                qr.get("created_at").isoformat() if qr.get("created_at") else "",
            ])
    elif report_type == "mock_tests":
        writer.writerow(["Attempt ID", "Mock Test", "Model Type", "Subject", "Score", "Total", "Accuracy %", "Created At"])
        for mt in db.mock_test_attempts.find({}).sort("created_at", DESCENDING):
            writer.writerow([
                str(mt["_id"]),
                mt.get("mock_test_title", ""),
                mt.get("model_type", ""),
                mt.get("subject", ""),
                mt.get("score", 0),
                mt.get("total_questions", 0),
                mt.get("accuracy", 0),
                mt.get("created_at").isoformat() if mt.get("created_at") else "",
            ])
    elif report_type == "audit_logs":
        writer.writerow(["Log ID", "Action", "Actor Email", "Role", "Status", "Timestamp"])
        for log in db.audit_logs.find({}).sort("created_at", DESCENDING).limit(200):
            writer.writerow([
                str(log["_id"]),
                log.get("action", ""),
                log.get("actor_email", ""),
                log.get("actor_role", ""),
                log.get("status", ""),
                log.get("created_at").isoformat() if log.get("created_at") else "",
            ])
    else:
        return error_response("Unsupported report type.", status=400, code="VALIDATION_ERROR")

    record_audit_log(
        db,
        action="admin.report_exported",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="report",
        details={"type": report_type},
        ip_address=request.remote_addr,
    )

    csv_bytes = output.getvalue()
    return Response(
        csv_bytes,
        status=200,
        mimetype="text/csv",
        headers={"Content-Disposition": f"attachment; filename=cognifypath_{report_type}_report.csv"},
    )


def _get_or_init_settings(db) -> dict:
    doc = db.system_settings.find_one({"key": "platform_config"})
    if not doc:
        doc = {
            "key": "platform_config",
            "institution_name": "CognifyPath MCA Learning Hub",
            "default_theme": "dark",
            "custom_accent": "#3b82f6",
            "custom_secondary": "#10b981",
            "allow_student_registration": True,
            "coding_timeout_seconds": 4,
            "ai_evaluation_mode": "hybrid_gemini_rubric",
            "proctoring_max_violations": 3,
            "enforce_proctoring": True,
            "require_camera_mic_proctoring": True,
            "auto_terminate_on_critical": True,
            "evidence_retention_days": 30,
            "allow_student_appeals": True,
            "max_video_playback_speed": 1.5,
            "copyright_holder": "CognifyPath Academic Systems",
            "default_content_license": "Institutional Proprietary / CC-BY-NC-SA-4.0",
            "privacy_policy_version": "2026.1 (DPDP / GDPR / FERPA Compliant)",
            "legal_compliance_note": "All instructional videos, quizzes, SQL schemas, and coding labs are protected institutional intellectual property. Camera & microphone telemetry complies with DPDP, GDPR, and FERPA consent standards.",
            "allow_referral_program": True,
            "referral_bonus_credits": 50,
            "updated_at": utc_now(),
        }
        db.system_settings.insert_one(doc)
    raw_theme = str(doc.get("default_theme", "dark")).lower()
    safe_theme = raw_theme if raw_theme in ALLOWED_THEMES else "dark"
    return {
        "institution_name": doc.get("institution_name", "CognifyPath MCA Learning Hub"),
        "default_theme": safe_theme,
        "custom_accent": doc.get("custom_accent", "#1d4ed8"),
        "custom_secondary": doc.get("custom_secondary", "#0d9488"),
        "allow_student_registration": bool(doc.get("allow_student_registration", True)),
        "coding_timeout_seconds": int(doc.get("coding_timeout_seconds", 4)),
        "ai_evaluation_mode": doc.get("ai_evaluation_mode", "hybrid_gemini_rubric"),
        "proctoring_max_violations": int(doc.get("proctoring_max_violations", 3)),
        "enforce_proctoring": bool(doc.get("enforce_proctoring", True)),
        "require_camera_mic_proctoring": bool(doc.get("require_camera_mic_proctoring", True)),
        "auto_terminate_on_critical": bool(doc.get("auto_terminate_on_critical", True)),
        "evidence_retention_days": int(doc.get("evidence_retention_days", 30)),
        "allow_student_appeals": bool(doc.get("allow_student_appeals", True)),
        "max_video_playback_speed": float(doc.get("max_video_playback_speed", 1.5)),
        "copyright_holder": doc.get("copyright_holder", "CognifyPath Academic Systems"),
        "default_content_license": doc.get("default_content_license", "Institutional Proprietary / CC-BY-NC-SA-4.0"),
        "privacy_policy_version": doc.get("privacy_policy_version", "2026.1 (DPDP / GDPR / FERPA Compliant)"),
        "legal_compliance_note": doc.get(
            "legal_compliance_note",
            "All instructional videos, quizzes, SQL schemas, and coding labs are protected institutional intellectual property. Camera & microphone telemetry complies with DPDP, GDPR, and FERPA consent standards.",
        ),
        "allow_referral_program": bool(doc.get("allow_referral_program", True)),
        "referral_bonus_credits": int(doc.get("referral_bonus_credits", 50)),
        "updated_at": doc.get("updated_at").isoformat() if doc.get("updated_at") else None,
    }


@reports_bp.get("/settings/public-theme")
def get_public_theme():
    db = get_db()
    cfg = _get_or_init_settings(db)
    return success_response(
        data={
            "default_theme": cfg["default_theme"],
            "custom_accent": cfg["custom_accent"],
            "custom_secondary": cfg["custom_secondary"],
            "institution_name": cfg["institution_name"],
            "copyright_holder": cfg["copyright_holder"],
            "privacy_policy_version": cfg["privacy_policy_version"],
        },
        message="Public platform theme loaded.",
    )


@reports_bp.get("/admin/settings")
@jwt_required
@roles_required("admin", "super_admin")
def admin_get_settings():
    db = get_db()
    cfg = _get_or_init_settings(db)
    return success_response(data={"settings": cfg}, message="System settings loaded.")


@reports_bp.put("/admin/settings")
@jwt_required
@roles_required("admin", "super_admin")
def admin_update_settings():
    body = request.get_json(silent=True) or {}
    db = get_db()
    _get_or_init_settings(db)

    updates: dict = {"updated_at": utc_now()}
    if "institution_name" in body:
        name = str(body["institution_name"]).strip()[:120]
        if len(name) >= 3:
            updates["institution_name"] = name
    if "default_theme" in body:
        theme = str(body["default_theme"]).strip().lower()
        if theme not in ALLOWED_THEMES:
            return error_response("Unsupported theme. Allowed: adaptive, dark, custom.", status=400, code="VALIDATION_ERROR")
        updates["default_theme"] = theme
    if "custom_accent" in body and is_valid_hex_color(str(body["custom_accent"])):
        updates["custom_accent"] = str(body["custom_accent"]).strip()
    if "custom_secondary" in body and is_valid_hex_color(str(body["custom_secondary"])):
        updates["custom_secondary"] = str(body["custom_secondary"]).strip()
    if "allow_student_registration" in body and isinstance(body["allow_student_registration"], bool):
        updates["allow_student_registration"] = body["allow_student_registration"]
    if "coding_timeout_seconds" in body:
        updates["coding_timeout_seconds"] = max(1, min(10, int(body["coding_timeout_seconds"] or 4)))
    if "proctoring_max_violations" in body:
        updates["proctoring_max_violations"] = max(1, min(10, int(body["proctoring_max_violations"] or 3)))
    if "enforce_proctoring" in body and isinstance(body["enforce_proctoring"], bool):
        updates["enforce_proctoring"] = body["enforce_proctoring"]
    if "require_camera_mic_proctoring" in body and isinstance(body["require_camera_mic_proctoring"], bool):
        updates["require_camera_mic_proctoring"] = body["require_camera_mic_proctoring"]
    if "auto_terminate_on_critical" in body and isinstance(body["auto_terminate_on_critical"], bool):
        updates["auto_terminate_on_critical"] = body["auto_terminate_on_critical"]
    if "evidence_retention_days" in body:
        updates["evidence_retention_days"] = max(7, min(180, int(body["evidence_retention_days"] or 30)))
    if "allow_student_appeals" in body and isinstance(body["allow_student_appeals"], bool):
        updates["allow_student_appeals"] = body["allow_student_appeals"]
    if "copyright_holder" in body:
        updates["copyright_holder"] = str(body["copyright_holder"]).strip()[:120]
    if "default_content_license" in body:
        updates["default_content_license"] = str(body["default_content_license"]).strip()[:140]
    if "privacy_policy_version" in body:
        updates["privacy_policy_version"] = str(body["privacy_policy_version"]).strip()[:120]
    if "legal_compliance_note" in body:
        updates["legal_compliance_note"] = str(body["legal_compliance_note"]).strip()[:500]
    if "allow_referral_program" in body and isinstance(body["allow_referral_program"], bool):
        updates["allow_referral_program"] = body["allow_referral_program"]
    if "referral_bonus_credits" in body:
        updates["referral_bonus_credits"] = max(5, min(500, int(body["referral_bonus_credits"] or 50)))

    db.system_settings.update_one({"key": "platform_config"}, {"$set": updates})

    record_audit_log(
        db,
        action="admin.system_settings_updated",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="system_settings",
        details={k: v for k, v in updates.items() if k != "updated_at"},
        ip_address=request.remote_addr,
    )
    return success_response(data={"settings": _get_or_init_settings(db)}, message="System settings persisted in MongoDB.")
