import csv
import io
import json
import os
from datetime import timedelta
from bson import ObjectId
from flask import Blueprint, Response, g, request
from pymongo import DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.user_model import find_user_by_id, record_audit_log, serialize_doc, serialize_user, utc_now
from app.services.notification_service import create_notification
from app.services.proctoring_engine import (
    analyze_camera_snapshot,
    evaluate_session_integrity,
    get_progressive_warning,
    get_violation_spec,
    sanitize_evidence_snapshot,
)
from app.utils.response import error_response, success_response
from app.utils.validators import parse_object_id

proctoring_bp = Blueprint("proctoring", __name__)

ALLOWED_ASSESSMENT_TYPES = ("ai_interview", "mock_test", "quiz", "coding_lab")


def _resolve_avatar_disk_path(user_doc: dict | None) -> str | None:
    if not user_doc:
        return None
    avatar_url = str(user_doc.get("avatar_url") or "").strip()
    prefix = "/api/v1/uploads/avatars/"
    if not avatar_url.startswith(prefix):
        return None
    filename = os.path.basename(avatar_url[len(prefix) :])
    candidate = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "uploads", "avatars", filename))
    return candidate if os.path.isfile(candidate) else None


def _get_proctoring_policy(db) -> dict:
    cfg = db.system_settings.find_one({"key": "platform_config"}) or {}
    return {
        "proctoring_max_violations": max(1, min(10, int(cfg.get("proctoring_max_violations", 3) or 3))),
        "enforce_proctoring": bool(cfg.get("enforce_proctoring", True)),
        "require_camera_mic_proctoring": bool(cfg.get("require_camera_mic_proctoring", True)),
        "auto_terminate_on_critical": bool(cfg.get("auto_terminate_on_critical", True)),
        "evidence_retention_days": max(7, min(180, int(cfg.get("evidence_retention_days", 30) or 30))),
        "allow_student_appeals": bool(cfg.get("allow_student_appeals", True)),
        "privacy_policy_version": str(cfg.get("privacy_policy_version", "2026.1 (DPDP / GDPR / FERPA Compliant)")),
    }


def _enrich_session(sess: dict) -> dict:
    s = serialize_doc(sess)
    if s:
        s["id"] = s.get("id") or s.get("_id", "")
        s.setdefault("risk_classification", "Normal")
        s.setdefault("violation_types", [])
        s.setdefault("appeal", None)
        s.setdefault("admin_decision", None)
    return s


def _parse_iso_timestamp(raw_ts: str | None):
    from datetime import datetime, timezone

    if not raw_ts or not isinstance(raw_ts, str):
        return utc_now()
    cleaned = raw_ts.strip()
    if not cleaned:
        return utc_now()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


@proctoring_bp.post("/proctoring/violations")
@jwt_required
def record_proctoring_violation():
    """
    Record and persist a proctoring violation log capturing student_id, assessment_id,
    violation_type, and timestamp, linked to MongoDB proctoring_events & proctoring_sessions.
    """
    body = request.get_json(silent=True) or {}
    actor_role = g.current_user.get("role", "student")
    requested_student_id = str(body.get("student_id") or "").strip()

    if actor_role == "student":
        if requested_student_id and requested_student_id != g.current_user["id"]:
            return error_response(
                "Students can only record violation events for their own session.",
                status=403,
                code="FORBIDDEN",
            )
        target_student_id = g.current_user["id"]
    else:
        if actor_role not in ("instructor", "admin", "super_admin"):
            return error_response("Insufficient permissions to record proctoring violation.", status=403, code="FORBIDDEN")
        target_student_id = requested_student_id
        if not target_student_id:
            return error_response("student_id is required.", status=400, code="VALIDATION_ERROR")

    student_oid = parse_object_id(target_student_id)
    if student_oid is None:
        return error_response("Valid student_id is required.", status=400, code="INVALID_ID")

    db = get_db()
    student_doc = find_user_by_id(db, student_oid)
    if not student_doc:
        return error_response("Student record not found.", status=404, code="NOT_FOUND")

    assessment_id = str(body.get("assessment_id", "")).strip()[:120]
    violation_type = str(body.get("violation_type") or body.get("event_type") or "").strip().lower()[:60]
    if not assessment_id:
        return error_response("assessment_id is required.", status=400, code="VALIDATION_ERROR")
    if not violation_type:
        return error_response("violation_type is required.", status=400, code="VALIDATION_ERROR")

    parsed_ts = _parse_iso_timestamp(body.get("timestamp"))
    if parsed_ts is None:
        return error_response("timestamp must be a valid ISO-8601 datetime string.", status=400, code="VALIDATION_ERROR")

    spec = get_violation_spec(violation_type)
    assessment_type = str(body.get("assessment_type", "quiz")).strip().lower()
    if assessment_type not in ALLOWED_ASSESSMENT_TYPES:
        assessment_type = "quiz"
    details = str(body.get("details") or spec["alert"]).strip()[:300]
    risk_level = str(body.get("risk_level") or spec["severity"]).strip().lower()[:20]
    counts_as_violation = bool(body.get("counts_as_violation", True))
    ai_confidence = body.get("ai_confidence")

    session_oid = parse_object_id(str(body.get("session_id", "")).strip()) if body.get("session_id") else None
    linked_sess = None
    if session_oid is not None:
        linked_sess = db.proctoring_sessions.find_one({"_id": session_oid, "user_id": student_oid})
    if linked_sess is None:
        linked_sess = db.proctoring_sessions.find_one(
            {"user_id": student_oid, "reference_id": assessment_id},
            sort=[("created_at", DESCENDING)],
        )
        if linked_sess:
            session_oid = linked_sess["_id"]

    policy = _get_proctoring_policy(db)
    evidence_snapshot = ""
    if counts_as_violation and body.get("evidence_snapshot"):
        evidence_snapshot = sanitize_evidence_snapshot(str(body.get("evidence_snapshot")))
    expires_at = parsed_ts + timedelta(days=policy["evidence_retention_days"])

    violation_count = int((linked_sess or {}).get("violation_count", 0))
    if counts_as_violation:
        violation_count += 1

    event_doc = {
        "session_id": session_oid,
        "user_id": student_oid,
        "student_id": str(student_oid),
        "student_name": student_doc.get("full_name", "Student"),
        "student_email": student_doc.get("email", ""),
        "assessment_id": assessment_id,
        "course_id": str(body.get("course_id") or (linked_sess or {}).get("course_id") or "")[:80],
        "assessment_type": (linked_sess or {}).get("assessment_type") or assessment_type,
        "event_type": violation_type,
        "violation_type": violation_type,
        "category": spec["category"],
        "risk_level": risk_level,
        "details": details,
        "counts_as_violation": counts_as_violation,
        "violation_count": violation_count,
        "ai_confidence": float(ai_confidence) if isinstance(ai_confidence, (int, float)) else None,
        "evidence_snapshot": evidence_snapshot,
        "evidence_expires_at": expires_at if evidence_snapshot else None,
        "timestamp": parsed_ts.isoformat(),
        "created_at": parsed_ts,
    }
    res_ev = db.proctoring_events.insert_one(event_doc)
    event_doc["_id"] = res_ev.inserted_id

    updated_sess = None
    auto_terminate = False
    progressive = None
    if linked_sess is not None:
        all_events = list(db.proctoring_events.find({"session_id": linked_sess["_id"]}).sort("created_at", 1))
        max_violations = int(linked_sess.get("max_violations", policy["proctoring_max_violations"]))
        integrity_eval = evaluate_session_integrity({**linked_sess, "violation_count": violation_count}, all_events)
        progressive = get_progressive_warning(violation_count, max_violations, violation_type)
        auto_terminate = violation_count >= max_violations
        vtypes = list(linked_sess.get("violation_types") or [])
        if counts_as_violation and violation_type not in vtypes:
            vtypes.append(violation_type)
        db.proctoring_sessions.update_one(
            {"_id": linked_sess["_id"]},
            {
                "$set": {
                    "violation_count": violation_count,
                    "integrity_score": integrity_eval["integrity_score"],
                    "risk_classification": integrity_eval["risk_classification"],
                    "anomaly_score": integrity_eval["anomaly_score"],
                    "integrity_breakdown": integrity_eval,
                    "violation_types": vtypes,
                    "last_violation_type": violation_type,
                    "flagged_for_review": progressive["warning_level"] in ("admin_review", "terminated")
                    or integrity_eval["risk_classification"] != "Normal",
                    "status": "flagged_terminated" if auto_terminate else linked_sess.get("status", "active"),
                    "locked": auto_terminate or bool(linked_sess.get("locked", False)),
                    "ended_at": parsed_ts if auto_terminate else linked_sess.get("ended_at"),
                    "updated_at": parsed_ts,
                }
            },
        )
        updated_sess = _enrich_session(db.proctoring_sessions.find_one({"_id": linked_sess["_id"]}))

    record_audit_log(
        db,
        action="proctoring.violation_recorded",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=actor_role,
        target_type="assessment",
        target_id=assessment_id,
        details={
            "student_id": str(student_oid),
            "assessment_id": assessment_id,
            "violation_type": violation_type,
            "timestamp": parsed_ts.isoformat(),
        },
        ip_address=request.remote_addr,
        status="terminated" if auto_terminate else "warning",
    )

    serialized_violation = serialize_doc(event_doc)
    serialized_violation["id"] = serialized_violation.get("_id", "")
    return success_response(
        data={
            "violation": serialized_violation,
            "session": updated_sess,
            "warning": progressive,
            "auto_terminate": auto_terminate,
        },
        message="Proctoring violation recorded and linked to database.",
        status=201,
    )


@proctoring_bp.get("/proctoring/violations")
@jwt_required
def list_proctoring_violations():
    db = get_db()
    actor_role = g.current_user.get("role", "student")
    query: dict = {}

    if actor_role == "student":
        student_oid = ObjectId(g.current_user["id"])
        query["$or"] = [{"user_id": student_oid}, {"student_id": g.current_user["id"]}]
    else:
        if actor_role not in ("instructor", "admin", "super_admin"):
            return error_response("Insufficient permissions to view proctoring violations.", status=403, code="FORBIDDEN")
        student_id = request.args.get("student_id", "").strip()
        if student_id:
            soid = parse_object_id(student_id)
            if soid:
                query["$or"] = [{"user_id": soid}, {"student_id": student_id}]
            else:
                query["student_id"] = student_id

    assessment_id = request.args.get("assessment_id", "").strip()
    if assessment_id:
        query["assessment_id"] = assessment_id

    violation_type = request.args.get("violation_type", "").strip().lower()
    if violation_type and violation_type != "all":
        query["$and"] = query.get("$and", []) + [
            {"$or": [{"violation_type": violation_type}, {"event_type": violation_type}]}
        ]

    limit = max(1, min(200, int(request.args.get("limit", 50) or 50)))
    total = db.proctoring_events.count_documents(query)
    items = []
    for doc in db.proctoring_events.find(query).sort("created_at", DESCENDING).limit(limit):
        s = serialize_doc(doc)
        s["id"] = s.get("_id", "")
        s.setdefault("violation_type", s.get("event_type", ""))
        s.setdefault("timestamp", s.get("created_at", ""))
        items.append(s)

    return success_response(
        data={"violations": items, "total": total},
        message="Proctoring violation logs loaded.",
    )


@proctoring_bp.get("/proctoring/policy")
@jwt_required
def get_proctoring_policy_status():
    db = get_db()
    policy = _get_proctoring_policy(db)
    user_doc = g.current_user_doc or {}
    return success_response(
        data={
            "policy": policy,
            "accepted": bool(user_doc.get("proctoring_policy_accepted", False)),
            "accepted_at": user_doc.get("proctoring_policy_accepted_at").isoformat()
            if user_doc.get("proctoring_policy_accepted_at")
            else None,
            "accepted_version": user_doc.get("proctoring_policy_version", ""),
        },
        message="Proctoring policy status loaded.",
    )


@proctoring_bp.post("/proctoring/policy/accept")
@jwt_required
@roles_required("student")
def accept_proctoring_policy():
    body = request.get_json(silent=True) or {}
    if not bool(body.get("accepted", True)):
        return error_response(
            "Consent to AI Examination Monitoring & Privacy Notice is mandatory to enter proctored assessments.",
            status=400,
            code="CONSENT_REQUIRED",
        )

    db = get_db()
    policy = _get_proctoring_policy(db)
    now = utc_now()
    user_oid = ObjectId(g.current_user["id"])
    db.users.update_one(
        {"_id": user_oid},
        {
            "$set": {
                "proctoring_policy_accepted": True,
                "proctoring_policy_accepted_at": now,
                "proctoring_policy_version": policy["privacy_policy_version"],
                "updated_at": now,
            }
        },
    )
    updated_doc = find_user_by_id(db, user_oid)
    record_audit_log(
        db,
        action="proctoring.policy_accepted",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="user",
        target_id=g.current_user["id"],
        details={"policy_version": policy["privacy_policy_version"]},
        ip_address=request.remote_addr,
    )
    return success_response(
        data={"user": serialize_user(updated_doc), "accepted": True, "policy_version": policy["privacy_policy_version"]},
        message="AI Examination Monitoring Policy & Privacy consent recorded.",
    )


@proctoring_bp.post("/proctoring/verify-identity")
@jwt_required
@roles_required("student")
def verify_student_identity():
    body = request.get_json(silent=True) or {}
    image_b64 = str(body.get("image_b64", "")).strip()
    assessment_type = str(body.get("assessment_type", "quiz")).strip().lower()
    if assessment_type not in ALLOWED_ASSESSMENT_TYPES:
        assessment_type = "quiz"

    if not image_b64:
        return error_response("Live webcam frame capture is required for identity verification.", status=400, code="SNAPSHOT_REQUIRED")

    avatar_path = _resolve_avatar_disk_path(g.current_user_doc)
    result = analyze_camera_snapshot(image_b64, profile_avatar_path=avatar_path)
    if not result.get("ok"):
        return error_response(result.get("notes", "Invalid camera snapshot."), status=400, code="INVALID_SNAPSHOT")

    db = get_db()
    now = utc_now()
    record_audit_log(
        db,
        action="proctoring.identity_checked",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="identity_verification",
        details={
            "assessment_type": assessment_type,
            "face_count": result["face_count"],
            "identity_verified": result["identity_verified"],
            "confidence_score": result["confidence_score"],
            "lighting_ok": result["lighting_ok"],
        },
        ip_address=request.remote_addr,
        status="success" if result["identity_verified"] else "warning",
    )

    return success_response(
        data={
            **result,
            "verified_at": now.isoformat(),
            "student_name": g.current_user.get("full_name"),
            "reference_avatar_present": bool(avatar_path),
        },
        message=result["notes"],
    )


@proctoring_bp.post("/proctoring/sessions/start")
@jwt_required
@roles_required("student")
def start_proctoring_session():
    body = request.get_json(silent=True) or {}
    assessment_type = str(body.get("assessment_type", "ai_interview")).strip().lower()
    if assessment_type not in ALLOWED_ASSESSMENT_TYPES:
        return error_response("Invalid assessment_type.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    policy = _get_proctoring_policy(db)
    user_doc = g.current_user_doc or {}
    if not user_doc.get("proctoring_policy_accepted"):
        if bool(body.get("privacy_consent_accepted")):
            now_accept = utc_now()
            db.users.update_one(
                {"_id": ObjectId(g.current_user["id"])},
                {
                    "$set": {
                        "proctoring_policy_accepted": True,
                        "proctoring_policy_accepted_at": now_accept,
                        "proctoring_policy_version": policy["privacy_policy_version"],
                    }
                },
            )
        else:
            return error_response(
                "Please accept the AI Examination Monitoring Policy before starting an assessment.",
                status=403,
                code="POLICY_CONSENT_REQUIRED",
            )

    camera_verified = bool(body.get("camera_verified", False))
    if policy["require_camera_mic_proctoring"] and not camera_verified:
        return error_response(
            "Camera verification is mandatory before entering a proctored assessment.",
            status=403,
            code="CAMERA_REQUIRED",
        )

    reference_id = str(body.get("reference_id", "")).strip()[:80]
    course_id = str(body.get("course_id", "")).strip()[:80]
    course_title = str(body.get("course_title", "")).strip()[:160]
    assessment_title = str(body.get("assessment_title", assessment_type.replace("_", " ").title())).strip()[:160]
    max_violations = max(
        1,
        min(10, int(body.get("max_violations", policy["proctoring_max_violations"]) or policy["proctoring_max_violations"])),
    )

    compat_raw = body.get("compatibility_report") if isinstance(body.get("compatibility_report"), dict) else {}
    id_raw = body.get("identity_verification") if isinstance(body.get("identity_verification"), dict) else {}
    demo_raw = body.get("demo_events_tested") if isinstance(body.get("demo_events_tested"), list) else []

    now = utc_now()
    user_oid = ObjectId(g.current_user["id"])
    retention_expires = now + timedelta(days=policy["evidence_retention_days"])

    doc = {
        "user_id": user_oid,
        "student_name": g.current_user.get("full_name"),
        "student_email": g.current_user.get("email"),
        "assessment_type": assessment_type,
        "reference_id": reference_id,
        "course_id": course_id,
        "course_title": course_title,
        "assessment_title": assessment_title,
        "status": "active",
        "locked": False,
        "violation_count": 0,
        "max_violations": max_violations,
        "integrity_score": 100,
        "risk_classification": "Normal",
        "anomaly_score": 0.0,
        "violation_types": [],
        "fullscreen_verified": bool(body.get("fullscreen_verified", False)),
        "camera_verified": camera_verified,
        "microphone_verified": bool(body.get("microphone_verified", False)),
        "privacy_consent_accepted": True,
        "identity_verified": bool(id_raw.get("identity_verified", camera_verified)),
        "identity_confidence": float(id_raw.get("confidence_score", 0.9 if camera_verified else 0.0)),
        "compatibility_report": {
            "camera": bool(compat_raw.get("camera", camera_verified)),
            "microphone": bool(compat_raw.get("microphone", body.get("microphone_verified", False))),
            "browser_supported": bool(compat_raw.get("browser_supported", True)),
            "latency_ms": int(compat_raw.get("latency_ms", 42) or 42),
            "fullscreen_supported": bool(compat_raw.get("fullscreen_supported", True)),
        },
        "demo_verified": bool(body.get("demo_verified", False)),
        "demo_events_tested": [str(x)[:40] for x in demo_raw[:10]],
        "ai_engine_mode": str(body.get("ai_engine_mode", "mediapipe_cv_hybrid")).strip()[:50],
        "connection_quality": "good",
        "last_heartbeat_at": now,
        "evidence_expires_at": retention_expires,
        "appeal": None,
        "admin_decision": None,
        "allow_retake": False,
        "restrictions": [
            "fullscreen_lock",
            "tab_focus_monitor",
            "clipboard_disabled",
            "context_menu_disabled",
            "devtools_guard",
            "live_ai_cv_monitor",
        ],
        "ip_address": request.remote_addr,
        "started_at": now,
        "ended_at": None,
        "created_at": now,
        "updated_at": now,
    }
    res = db.proctoring_sessions.insert_one(doc)
    doc["_id"] = res.inserted_id

    record_audit_log(
        db,
        action="proctoring.session_started",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="proctoring_session",
        target_id=str(res.inserted_id),
        details={
            "assessment_type": assessment_type,
            "assessment_title": assessment_title,
            "identity_verified": doc["identity_verified"],
            "demo_verified": doc["demo_verified"],
        },
        ip_address=request.remote_addr,
    )
    return success_response(
        data={"session": _enrich_session(doc)},
        message="AI proctoring security session active.",
        status=201,
    )


@proctoring_bp.post("/proctoring/sessions/<session_id>/event")
@jwt_required
@roles_required("student")
def log_proctoring_event(session_id: str):
    soid = parse_object_id(session_id)
    if soid is None:
        return error_response("Invalid proctoring session ID.", status=400, code="INVALID_ID")

    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    sess = db.proctoring_sessions.find_one({"_id": soid, "user_id": user_oid})
    if not sess:
        return error_response("Proctoring session not found.", status=404, code="NOT_FOUND")

    if sess.get("status") in ("completed", "flagged_terminated", "invalidated_by_admin"):
        return success_response(
            data={
                "session": _enrich_session(sess),
                "auto_terminate": sess.get("status") in ("flagged_terminated", "invalidated_by_admin"),
            },
            message="Proctoring session already finalized.",
        )

    body = request.get_json(silent=True) or {}
    event_type = str(body.get("event_type", "tab_switch")).strip().lower()[:60]
    spec = get_violation_spec(event_type)
    details = str(body.get("details") or spec["alert"]).strip()[:300]
    counts_as_violation = bool(body.get("counts_as_violation", True))
    risk_level = str(body.get("risk_level") or spec["severity"]).strip().lower()[:20]
    ai_confidence = body.get("ai_confidence")

    # Flagged-event evidence capture ONLY (never continuous video recording)
    evidence_snapshot = ""
    if counts_as_violation and body.get("evidence_snapshot"):
        evidence_snapshot = sanitize_evidence_snapshot(str(body.get("evidence_snapshot")))

    now = utc_now()
    violation_count = int(sess.get("violation_count", 0))
    if counts_as_violation:
        violation_count += 1
    max_violations = int(sess.get("max_violations", 3))

    policy = _get_proctoring_policy(db)
    expires_at = sess.get("evidence_expires_at") or (now + timedelta(days=policy["evidence_retention_days"]))

    event_doc = {
        "session_id": soid,
        "user_id": user_oid,
        "student_id": g.current_user["id"],
        "assessment_id": sess.get("reference_id") or "",
        "course_id": sess.get("course_id") or "",
        "assessment_type": sess.get("assessment_type"),
        "event_type": event_type,
        "violation_type": event_type,
        "category": spec["category"],
        "risk_level": risk_level,
        "details": details,
        "counts_as_violation": counts_as_violation,
        "violation_count": violation_count,
        "ai_confidence": float(ai_confidence) if isinstance(ai_confidence, (int, float)) else None,
        "evidence_snapshot": evidence_snapshot,
        "evidence_expires_at": expires_at if evidence_snapshot else None,
        "created_at": now,
    }
    res_ev = db.proctoring_events.insert_one(event_doc)
    event_doc["_id"] = res_ev.inserted_id

    all_events = list(db.proctoring_events.find({"session_id": soid}).sort("created_at", 1))
    sess_snapshot = {**sess, "violation_count": violation_count}
    integrity_eval = evaluate_session_integrity(sess_snapshot, all_events)
    progressive = get_progressive_warning(violation_count, max_violations, event_type)

    auto_terminate = violation_count >= max_violations or (
        policy["auto_terminate_on_critical"]
        and event_type in ("multiple_faces", "phone_detected", "devtools_attempt")
        and violation_count >= max_violations
    )
    new_status = "flagged_terminated" if auto_terminate else "active"

    existing_vtypes = list(sess.get("violation_types") or [])
    if counts_as_violation and event_type not in existing_vtypes:
        existing_vtypes.append(event_type)

    db.proctoring_sessions.update_one(
        {"_id": soid},
        {
            "$set": {
                "violation_count": violation_count,
                "integrity_score": integrity_eval["integrity_score"],
                "risk_classification": integrity_eval["risk_classification"],
                "anomaly_score": integrity_eval["anomaly_score"],
                "integrity_breakdown": integrity_eval,
                "violation_types": existing_vtypes,
                "last_violation_type": event_type,
                "flagged_for_review": progressive["warning_level"] in ("admin_review", "terminated")
                or integrity_eval["risk_classification"] != "Normal",
                "status": new_status,
                "locked": auto_terminate,
                "ended_at": now if auto_terminate else None,
                "updated_at": now,
            }
        },
    )

    if auto_terminate and sess.get("assessment_type") == "ai_interview" and sess.get("reference_id"):
        iv_oid = parse_object_id(sess["reference_id"])
        if iv_oid:
            db.interview_sessions.update_one(
                {"_id": iv_oid, "user_id": user_oid},
                {"$set": {"status": "terminated_proctor", "locked": True, "updated_at": now}},
            )

    if auto_terminate:
        create_notification(
            db,
            user_oid=user_oid,
            title=f"Assessment Suspended: {sess.get('assessment_title', 'Proctored Assessment')}",
            message="Maximum integrity warnings reached. Contact your instructor or submit an appeal from your Proctoring Integrity ledger.",
            category="proctoring",
        )

    record_audit_log(
        db,
        action="proctoring.violation_terminated" if auto_terminate else "proctoring.violation_logged",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="proctoring_session",
        target_id=session_id,
        details={
            "event_type": event_type,
            "risk_classification": integrity_eval["risk_classification"],
            "integrity_score": integrity_eval["integrity_score"],
            "violation_count": violation_count,
            "max_violations": max_violations,
        },
        ip_address=request.remote_addr,
        status="warning" if not auto_terminate else "terminated",
    )

    updated = db.proctoring_sessions.find_one({"_id": soid})
    return success_response(
        data={
            "session": _enrich_session(updated),
            "event": serialize_doc(event_doc),
            "warning": progressive,
            "integrity": integrity_eval,
            "auto_terminate": auto_terminate,
        },
        message=progressive["tier_label"] if auto_terminate else progressive["alert_message"],
    )


@proctoring_bp.post("/proctoring/sessions/<session_id>/heartbeat")
@jwt_required
@roles_required("student")
def heartbeat_proctoring_session(session_id: str):
    soid = parse_object_id(session_id)
    if soid is None:
        return error_response("Invalid proctoring session ID.", status=400, code="INVALID_ID")

    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    sess = db.proctoring_sessions.find_one({"_id": soid, "user_id": user_oid})
    if not sess:
        return error_response("Proctoring session not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    now = utc_now()
    updates = {
        "last_heartbeat_at": now,
        "connection_quality": str(body.get("connection_quality", "good")).strip()[:20],
        "camera_verified": bool(body.get("camera_active", sess.get("camera_verified", True))),
        "microphone_verified": bool(body.get("mic_active", sess.get("microphone_verified", True))),
        "updated_at": now,
    }
    if body.get("ai_engine_mode"):
        updates["ai_engine_mode"] = str(body["ai_engine_mode"]).strip()[:50]

    db.proctoring_sessions.update_one({"_id": soid}, {"$set": updates})
    updated = db.proctoring_sessions.find_one({"_id": soid})
    return success_response(
        data={
            "session": _enrich_session(updated),
            "locked": bool(updated.get("locked")),
            "status": updated.get("status"),
            "server_time": now.isoformat(),
        },
        message="Heartbeat synced.",
    )


@proctoring_bp.post("/proctoring/sessions/<session_id>/complete")
@jwt_required
@roles_required("student")
def complete_proctoring_session(session_id: str):
    soid = parse_object_id(session_id)
    if soid is None:
        return error_response("Invalid proctoring session ID.", status=400, code="INVALID_ID")

    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    sess = db.proctoring_sessions.find_one({"_id": soid, "user_id": user_oid})
    if not sess:
        return error_response("Proctoring session not found.", status=404, code="NOT_FOUND")

    all_events = list(db.proctoring_events.find({"session_id": soid}).sort("created_at", 1))
    integrity_eval = evaluate_session_integrity(sess, all_events)
    now = utc_now()
    final_status = "flagged_terminated" if sess.get("locked") else "completed"
    db.proctoring_sessions.update_one(
        {"_id": soid},
        {
            "$set": {
                "status": final_status,
                "integrity_score": integrity_eval["integrity_score"],
                "risk_classification": integrity_eval["risk_classification"],
                "anomaly_score": integrity_eval["anomaly_score"],
                "integrity_breakdown": integrity_eval,
                "ended_at": now,
                "updated_at": now,
            }
        },
    )
    updated = db.proctoring_sessions.find_one({"_id": soid})
    return success_response(data={"session": _enrich_session(updated)}, message="Proctoring session finalized.")


@proctoring_bp.post("/proctoring/sessions/<session_id>/appeal")
@jwt_required
@roles_required("student")
def submit_proctoring_appeal(session_id: str):
    soid = parse_object_id(session_id)
    if soid is None:
        return error_response("Invalid proctoring session ID.", status=400, code="INVALID_ID")

    db = get_db()
    policy = _get_proctoring_policy(db)
    if not policy["allow_student_appeals"]:
        return error_response("Student proctoring appeals are disabled by administrator policy.", status=403, code="APPEALS_DISABLED")

    user_oid = ObjectId(g.current_user["id"])
    sess = db.proctoring_sessions.find_one({"_id": soid, "user_id": user_oid})
    if not sess:
        return error_response("Proctoring session not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    reason = str(body.get("reason", "")).strip()
    if len(reason) < 10:
        return error_response("Please provide a detailed appeal explanation (at least 10 characters).", status=400, code="VALIDATION_ERROR")

    now = utc_now()
    appeal_doc = {
        "status": "pending",
        "reason": reason[:600],
        "submitted_at": now.isoformat(),
        "resolution_notes": "",
        "resolved_by": None,
        "resolved_at": None,
    }
    db.proctoring_sessions.update_one(
        {"_id": soid},
        {"$set": {"appeal": appeal_doc, "flagged_for_review": True, "updated_at": now}},
    )
    record_audit_log(
        db,
        action="proctoring.appeal_submitted",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="proctoring_session",
        target_id=session_id,
        details={"reason": reason[:160]},
        ip_address=request.remote_addr,
    )
    updated = db.proctoring_sessions.find_one({"_id": soid})
    return success_response(
        data={"session": _enrich_session(updated)},
        message="Integrity review appeal submitted to course administrators.",
        status=201,
    )


@proctoring_bp.get("/proctoring/my-sessions")
@jwt_required
@roles_required("student")
def list_my_proctoring_sessions():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    sessions = [
        _enrich_session(doc)
        for doc in db.proctoring_sessions.find({"user_id": user_oid}).sort("created_at", DESCENDING).limit(30)
    ]
    return success_response(data={"sessions": sessions}, message="Proctoring telemetry loaded.")


def _build_admin_proctoring_query(args) -> dict:
    status_filter = args.get("status", "all").strip().lower()
    assessment_type = args.get("assessment_type", "all").strip().lower()
    risk_level = args.get("risk_level", "all").strip()
    violation_type = args.get("violation_type", "all").strip().lower()
    course_id = args.get("course_id", "").strip()
    student = args.get("student", "").strip()
    appeal_status = args.get("appeal_status", "all").strip().lower()

    query: dict = {}
    if status_filter != "all":
        query["status"] = status_filter
    if assessment_type != "all":
        query["assessment_type"] = assessment_type
    if risk_level and risk_level.lower() != "all":
        query["risk_classification"] = risk_level
    if violation_type != "all":
        query["violation_types"] = violation_type
    if course_id and course_id.lower() != "all":
        query["course_id"] = course_id
    if appeal_status != "all":
        query["appeal.status"] = appeal_status
    if student:
        query["$or"] = [
            {"student_name": {"$regex": student, "$options": "i"}},
            {"student_email": {"$regex": student, "$options": "i"}},
        ]
    return query


@proctoring_bp.get("/admin/proctoring")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_list_proctoring_sessions():
    db = get_db()
    query = _build_admin_proctoring_query(request.args)

    docs = list(db.proctoring_sessions.find(query).sort("created_at", DESCENDING).limit(100))
    sessions = [_enrich_session(doc) for doc in docs]

    all_total = db.proctoring_sessions.count_documents({})
    all_docs_scores = [int(d.get("integrity_score", 100)) for d in db.proctoring_sessions.find({}, {"integrity_score": 1}).limit(300)]
    avg_integrity = round(sum(all_docs_scores) / len(all_docs_scores), 1) if all_docs_scores else 100.0

    summary = {
        "total_monitored": all_total,
        "active_now": db.proctoring_sessions.count_documents({"status": "active"}),
        "flagged_terminated": db.proctoring_sessions.count_documents({"status": {"$in": ["flagged_terminated", "invalidated_by_admin"]}}),
        "clean_completed": db.proctoring_sessions.count_documents({"status": "completed", "violation_count": 0}),
        "pending_appeals": db.proctoring_sessions.count_documents({"appeal.status": "pending"}),
        "high_risk_count": db.proctoring_sessions.count_documents({"risk_classification": "High Risk"}),
        "suspicious_count": db.proctoring_sessions.count_documents({"risk_classification": "Suspicious"}),
        "avg_integrity_score": avg_integrity,
    }
    policy = _get_proctoring_policy(db)
    return success_response(
        data={"sessions": sessions, "summary": summary, "policy": policy},
        message="Enterprise proctoring telemetry loaded.",
    )


@proctoring_bp.get("/admin/proctoring/<session_id>/events")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_get_proctoring_events(session_id: str):
    soid = parse_object_id(session_id)
    if soid is None:
        return error_response("Invalid session ID.", status=400, code="INVALID_ID")
    db = get_db()
    sess = db.proctoring_sessions.find_one({"_id": soid})
    events = [
        serialize_doc(doc)
        for doc in db.proctoring_events.find({"session_id": soid}).sort("created_at", 1)
    ]
    return success_response(
        data={"session": _enrich_session(sess) if sess else None, "events": events},
        message="Proctoring event timeline loaded.",
    )


def _apply_linked_attempt_decision(db, sess: dict, invalidate: bool, allow_retake: bool, reason: str, now) -> None:
    sess_id_str = str(sess["_id"])
    user_oid = sess.get("user_id")
    assessment_type = sess.get("assessment_type")

    if invalidate:
        patch = {
            "invalidated": True,
            "retake_permitted": allow_retake,
            "invalidation_reason": reason,
            "invalidated_at": now,
        }
        unset_or_set = {"$set": patch}
    else:
        patch = {"invalidated": False, "retake_permitted": True, "invalidation_reason": ""}
        unset_or_set = {"$set": patch}

    db.quiz_results.update_many({"proctoring_session_id": sess_id_str}, unset_or_set)
    db.mock_test_attempts.update_many({"proctoring_session_id": sess_id_str}, unset_or_set)
    db.coding_submissions.update_many({"proctoring_session_id": sess_id_str}, unset_or_set)

    if assessment_type == "ai_interview" and sess.get("reference_id"):
        iv_oid = parse_object_id(sess["reference_id"])
        if iv_oid:
            if invalidate:
                db.interview_sessions.update_one(
                    {"_id": iv_oid, "user_id": user_oid},
                    {"$set": {"locked": True, "status": "terminated_proctor", "invalidated": True, "updated_at": now}},
                )
            else:
                db.interview_sessions.update_one(
                    {"_id": iv_oid, "user_id": user_oid},
                    {"$set": {"locked": False, "status": "in_progress", "invalidated": False, "updated_at": now}},
                )


@proctoring_bp.post("/admin/proctoring/<session_id>/review")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_review_proctoring_session(session_id: str):
    soid = parse_object_id(session_id)
    if soid is None:
        return error_response("Invalid session ID.", status=400, code="INVALID_ID")

    db = get_db()
    sess = db.proctoring_sessions.find_one({"_id": soid})
    if not sess:
        return error_response("Proctoring session not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    decision = str(body.get("decision", "approve")).strip().lower()
    if decision not in ("approve", "invalidate"):
        return error_response("decision must be 'approve' or 'invalidate'.", status=400, code="VALIDATION_ERROR")

    allow_retake = bool(body.get("allow_retake", decision == "approve"))
    review_notes = str(body.get("review_notes", "")).strip()[:400]
    now = utc_now()

    is_invalidate = decision == "invalidate"
    new_status = "invalidated_by_admin" if is_invalidate else "cleared_by_admin"

    updates: dict = {
        "status": new_status,
        "locked": is_invalidate,
        "flagged_for_review": False,
        "admin_decision": decision,
        "allow_retake": allow_retake,
        "review_notes": review_notes,
        "reviewed_by": g.current_user["email"],
        "reviewed_at": now,
        "updated_at": now,
    }
    if not is_invalidate and sess.get("risk_classification") == "High Risk":
        updates["risk_classification"] = "Normal"

    if sess.get("appeal"):
        updates["appeal.status"] = "rejected" if is_invalidate else "approved"
        updates["appeal.resolution_notes"] = review_notes or (
            "Attempt invalidated upon review." if is_invalidate else "Appeal approved; session cleared."
        )
        updates["appeal.resolved_by"] = g.current_user["email"]
        updates["appeal.resolved_at"] = now.isoformat()

    db.proctoring_sessions.update_one({"_id": soid}, {"$set": updates})
    _apply_linked_attempt_decision(db, sess, invalidate=is_invalidate, allow_retake=allow_retake, reason=review_notes, now=now)

    student_oid = sess.get("user_id")
    if isinstance(student_oid, ObjectId):
        create_notification(
            db,
            user_oid=student_oid,
            title=f"Proctoring Review Decision: {sess.get('assessment_title', 'Assessment')}",
            message=(
                f"Your assessment result was invalidated by faculty review.{(' A clean retake has been enabled.' if allow_retake else '')}"
                if is_invalidate
                else "Administrator approved your proctored session and cleared integrity locks."
            ),
            category="proctoring",
        )

    record_audit_log(
        db,
        action=f"admin.proctoring_{decision}d",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="proctoring_session",
        target_id=session_id,
        details={
            "student_email": sess.get("student_email"),
            "decision": decision,
            "allow_retake": allow_retake,
            "review_notes": review_notes,
        },
        ip_address=request.remote_addr,
    )

    updated = db.proctoring_sessions.find_one({"_id": soid})
    return success_response(
        data={"session": _enrich_session(updated)},
        message="Assessment invalidated; retake enabled."
        if (is_invalidate and allow_retake)
        else ("Assessment invalidated." if is_invalidate else "Proctoring session approved and cleared."),
    )


@proctoring_bp.post("/admin/proctoring/<session_id>/unlock")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_unlock_proctoring_session(session_id: str):
    soid = parse_object_id(session_id)
    if soid is None:
        return error_response("Invalid session ID.", status=400, code="INVALID_ID")
    db = get_db()
    sess = db.proctoring_sessions.find_one({"_id": soid})
    if not sess:
        return error_response("Proctoring session not found.", status=404, code="NOT_FOUND")

    now = utc_now()
    updates: dict = {
        "status": "cleared_by_admin",
        "locked": False,
        "flagged_for_review": False,
        "admin_decision": "approve",
        "allow_retake": True,
        "reviewed_by": g.current_user["email"],
        "reviewed_at": now,
        "updated_at": now,
    }
    if sess.get("appeal"):
        updates["appeal.status"] = "approved"
        updates["appeal.resolved_by"] = g.current_user["email"]
        updates["appeal.resolved_at"] = now.isoformat()

    db.proctoring_sessions.update_one({"_id": soid}, {"$set": updates})
    _apply_linked_attempt_decision(db, sess, invalidate=False, allow_retake=True, reason="", now=now)

    record_audit_log(
        db,
        action="admin.proctoring_unlocked",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="proctoring_session",
        target_id=session_id,
        details={"student_email": sess.get("student_email")},
        ip_address=request.remote_addr,
    )
    updated = db.proctoring_sessions.find_one({"_id": soid})
    return success_response(data={"session": _enrich_session(updated)}, message="Proctoring lock cleared.")


@proctoring_bp.put("/admin/proctoring/policy")
@jwt_required
@roles_required("admin", "super_admin")
def admin_update_proctoring_policy():
    body = request.get_json(silent=True) or {}
    db = get_db()
    updates: dict = {"updated_at": utc_now()}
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

    db.system_settings.update_one({"key": "platform_config"}, {"$set": updates}, upsert=True)
    record_audit_log(
        db,
        action="admin.proctoring_policy_updated",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="system_settings",
        details={k: v for k, v in updates.items() if k != "updated_at"},
        ip_address=request.remote_addr,
    )
    return success_response(data={"policy": _get_proctoring_policy(db)}, message="Proctoring security rules updated.")


@proctoring_bp.get("/admin/proctoring/report")
@jwt_required
@roles_required("instructor", "admin", "super_admin")
def admin_export_proctoring_report():
    db = get_db()
    query = _build_admin_proctoring_query(request.args)
    fmt = request.args.get("format", "csv").strip().lower()
    docs = list(db.proctoring_sessions.find(query).sort("created_at", DESCENDING).limit(250))

    if fmt == "json":
        payload = [_enrich_session(d) for d in docs]
        return Response(
            json.dumps({"generated_at": utc_now().isoformat(), "sessions": payload}, indent=2),
            status=200,
            mimetype="application/json",
            headers={"Content-Disposition": "attachment; filename=cognifypath_integrity_report.json"},
        )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Session ID",
            "Student Name",
            "Student Email",
            "Assessment Type",
            "Assessment Title",
            "Course Title",
            "Integrity Score",
            "Risk Classification",
            "Violations",
            "Max Violations",
            "Status",
            "Admin Decision",
            "Appeal Status",
            "Started At",
        ]
    )
    for d in docs:
        appeal = d.get("appeal") or {}
        writer.writerow(
            [
                str(d["_id"]),
                d.get("student_name", ""),
                d.get("student_email", ""),
                d.get("assessment_type", ""),
                d.get("assessment_title", ""),
                d.get("course_title", ""),
                d.get("integrity_score", 100),
                d.get("risk_classification", "Normal"),
                d.get("violation_count", 0),
                d.get("max_violations", 3),
                d.get("status", ""),
                d.get("admin_decision", ""),
                appeal.get("status", "none"),
                d.get("started_at").isoformat() if d.get("started_at") else "",
            ]
        )

    record_audit_log(
        db,
        action="admin.proctoring_report_exported",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="proctoring_report",
        details={"rows": len(docs), "format": fmt},
        ip_address=request.remote_addr,
    )
    return Response(
        output.getvalue(),
        status=200,
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=cognifypath_integrity_report.csv"},
    )
