import base64
import logging
import os
from typing import Any
import cv2
import numpy as np
from sklearn.ensemble import IsolationForest

logger = logging.getLogger(__name__)

# Pre-trained synthetic behavioral baseline for IsolationForest exam integrity scoring.
# Features: [tab_switches, paste_events, multi_face_events, no_face_events, gaze_events, tech_blips, violation_rate]
_NORMAL_BEHAVIOR_BASELINE = np.array(
    [
        [0, 0, 0, 0, 0, 0, 0.0],
        [0, 0, 0, 0, 1, 0, 0.05],
        [0, 0, 0, 1, 0, 1, 0.08],
        [0, 0, 0, 0, 1, 1, 0.06],
        [1, 0, 0, 0, 0, 0, 0.07],
        [0, 0, 0, 0, 0, 1, 0.02],
        [0, 0, 0, 1, 1, 0, 0.10],
        [0, 0, 0, 0, 2, 0, 0.12],
        [1, 0, 0, 0, 1, 0, 0.14],
        [0, 0, 0, 0, 0, 2, 0.04],
        [0, 0, 0, 0, 0, 0, 0.0],
        [0, 0, 0, 0, 1, 0, 0.04],
    ],
    dtype=float,
)

_INTEGRITY_FOREST = IsolationForest(contamination=0.08, random_state=42)
_INTEGRITY_FOREST.fit(_NORMAL_BEHAVIOR_BASELINE)

VIOLATION_SPECS: dict[str, dict[str, Any]] = {
    "multiple_faces": {
        "severity": "critical",
        "penalty": 30,
        "category": "vision",
        "alert": "Multiple faces detected. Only the registered student is permitted during this assessment.",
    },
    "face_not_visible": {
        "severity": "high",
        "penalty": 20,
        "category": "vision",
        "alert": "Your face is not visible. Please position yourself correctly in front of the camera.",
    },
    "left_frame": {
        "severity": "high",
        "penalty": 18,
        "category": "vision",
        "alert": "Your face is not visible. Please position yourself correctly in front of the camera.",
    },
    "looking_away": {
        "severity": "medium",
        "penalty": 14,
        "category": "vision",
        "alert": "Attention! Unusual head movement detected. Please maintain your focus on the assessment screen.",
    },
    "head_movement": {
        "severity": "medium",
        "penalty": 12,
        "category": "vision",
        "alert": "Attention! Unusual head movement detected. Please maintain your focus on the assessment screen.",
    },
    "suspicious_movement": {
        "severity": "medium",
        "penalty": 12,
        "category": "vision",
        "alert": "Attention! Unusual head movement detected. Please maintain your focus on the assessment screen.",
    },
    "phone_detected": {
        "severity": "critical",
        "penalty": 32,
        "category": "vision",
        "alert": "Prohibited mobile device detected in frame. Remove external devices immediately.",
    },
    "tab_switch": {
        "severity": "high",
        "penalty": 20,
        "category": "browser",
        "alert": "Unauthorized tab switching detected. Please remain within the assessment environment.",
    },
    "window_blur": {
        "severity": "medium",
        "penalty": 14,
        "category": "browser",
        "alert": "Unauthorized tab switching detected. Please remain within the assessment environment.",
    },
    "fullscreen_exit": {
        "severity": "high",
        "penalty": 16,
        "category": "browser",
        "alert": "Fullscreen examination lock was exited. Return to fullscreen immediately.",
    },
    "copy_attempt": {
        "severity": "high",
        "penalty": 18,
        "category": "clipboard",
        "alert": "Copy-and-paste activity detected. This activity is restricted during the assessment.",
    },
    "paste_attempt": {
        "severity": "high",
        "penalty": 20,
        "category": "clipboard",
        "alert": "Copy-and-paste activity detected. This activity is restricted during the assessment.",
    },
    "paste_burst": {
        "severity": "high",
        "penalty": 22,
        "category": "clipboard",
        "alert": "Copy-and-paste activity detected. This activity is restricted during the assessment.",
    },
    "cut_attempt": {
        "severity": "medium",
        "penalty": 12,
        "category": "clipboard",
        "alert": "Copy-and-paste activity detected. This activity is restricted during the assessment.",
    },
    "text_selection": {
        "severity": "low",
        "penalty": 6,
        "category": "clipboard",
        "alert": "Unauthorized text selection attempt detected on protected assessment content.",
    },
    "context_menu": {
        "severity": "low",
        "penalty": 8,
        "category": "browser",
        "alert": "Context menu access is restricted during monitored assessments.",
    },
    "shortcut_blocked": {
        "severity": "medium",
        "penalty": 12,
        "category": "browser",
        "alert": "Restricted keyboard shortcut intercepted inside assessment lockdown.",
    },
    "devtools_attempt": {
        "severity": "critical",
        "penalty": 28,
        "category": "security",
        "alert": "Unauthorized browser developer tools interaction detected.",
    },
    "camera_unavailable": {
        "severity": "technical",
        "penalty": 6,
        "category": "technical",
        "alert": "Camera stream became unavailable. Re-enable camera access to keep the assessment active.",
    },
    "mic_unavailable": {
        "severity": "technical",
        "penalty": 4,
        "category": "technical",
        "alert": "Microphone stream was interrupted. Verify microphone permissions.",
    },
    "camera_mic_lost": {
        "severity": "technical",
        "penalty": 10,
        "category": "technical",
        "alert": "Camera or microphone feed disconnected during assessment.",
    },
    "network_disconnect": {
        "severity": "technical",
        "penalty": 4,
        "category": "technical",
        "alert": "Network instability detected. Reconnecting monitoring heartbeat.",
    },
}


def get_violation_spec(event_type: str) -> dict[str, Any]:
    return VIOLATION_SPECS.get(
        event_type,
        {
            "severity": "medium",
            "penalty": 14,
            "category": "browser",
            "alert": "Suspicious activity detected. Remain focused inside the assessment window.",
        },
    )


def get_progressive_warning(violation_count: int, max_violations: int, event_type: str) -> dict[str, Any]:
    spec = get_violation_spec(event_type)
    base_alert = spec["alert"]
    if violation_count >= max_violations:
        level = "terminated"
        tier_label = "Maximum Violations Reached — Assessment Suspended"
        guidance = "This session has been locked and flagged for faculty integrity review. You may submit an appeal if a technical issue caused this trigger."
    elif violation_count == max_violations - 1 or violation_count >= 3:
        level = "admin_review"
        tier_label = "Final Warning — Flagged for Admin Review"
        guidance = "Any further violation will automatically suspend this assessment and notify course administrators."
    elif violation_count == 2:
        level = "strict"
        tier_label = "Strict Security Warning (2nd Violation)"
        guidance = "Sustained violations escalate risk classification to High Risk."
    else:
        level = "initial"
        tier_label = "Initial Proctoring Notice (1st Violation)"
        guidance = "Minor blips do not invalidate your attempt—please follow assessment rules."

    return {
        "warning_level": level,
        "tier_label": tier_label,
        "alert_message": base_alert,
        "guidance": guidance,
        "severity": spec["severity"],
    }


def _decode_image_b64(image_b64: str) -> np.ndarray | None:
    raw_str = (image_b64 or "").strip()
    if not raw_str:
        return None
    if "," in raw_str and raw_str.lower().startswith("data:image/"):
        raw_str = raw_str.split(",", 1)[1]
    if len(raw_str) > 750_000:  # ~550 KB decoded ceiling
        return None
    try:
        decoded = base64.b64decode(raw_str, validate=True)
    except Exception:
        return None
    if len(decoded) < 128 or len(decoded) > 550_000:
        return None
    arr = np.frombuffer(decoded, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    return img


def sanitize_evidence_snapshot(image_b64: str | None) -> str:
    """Validate and cap optional flagged-event evidence thumbnails (max 400KB JPEG/PNG data URI)."""
    raw = (image_b64 or "").strip()
    if not raw:
        return ""
    lower = raw.lower()
    if not (lower.startswith("data:image/jpeg;base64,") or lower.startswith("data:image/png;base64,")):
        return ""
    if len(raw) > 420_000:
        return ""
    img = _decode_image_b64(raw)
    if img is None:
        return ""
    return raw


def _load_face_cascade() -> Any:
    if not hasattr(cv2, "CascadeClassifier") or not hasattr(cv2, "data"):
        return None
    cascade_path = os.path.join(cv2.data.haarcascades, "haarcascade_frontalface_default.xml")
    if not os.path.isfile(cascade_path):
        return None
    clf = cv2.CascadeClassifier(cascade_path)
    return None if clf.empty() else clf


def analyze_camera_snapshot(image_b64: str, profile_avatar_path: str | None = None) -> dict[str, Any]:
    """Run OpenCV face count, lighting, sharpness, and optional reference avatar histogram verification."""
    img = _decode_image_b64(image_b64)
    if img is None:
        return {
            "ok": False,
            "face_count": 0,
            "identity_verified": False,
            "confidence_score": 0.0,
            "lighting_ok": False,
            "sharpness": 0.0,
            "face_box": None,
            "notes": "Camera snapshot was missing, malformed, or exceeded 550 KB limit.",
        }

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    brightness = float(np.mean(gray))
    sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    lighting_ok = 30.0 <= brightness <= 240.0

    cascade = _load_face_cascade()
    faces = []
    if cascade is not None:
        eq = cv2.equalizeHist(gray)
        detected = cascade.detectMultiScale(
            eq,
            scaleFactor=1.12,
            minNeighbors=4,
            minSize=(44, 44),
        )
        faces = [[int(x), int(y), int(w), int(h)] for (x, y, w, h) in detected]

    face_count = len(faces)
    primary_box = max(faces, key=lambda b: b[2] * b[3]) if faces else None

    avatar_similarity: float | None = None
    if primary_box is not None and profile_avatar_path and os.path.isfile(profile_avatar_path):
        try:
            ref_img = cv2.imread(profile_avatar_path, cv2.IMREAD_COLOR)
            if ref_img is not None:
                x, y, w, h = primary_box
                live_crop = cv2.resize(img[y : y + h, x : x + w], (96, 96))
                ref_crop = cv2.resize(ref_img, (96, 96))
                if cascade is not None:
                    ref_gray = cv2.cvtColor(ref_img, cv2.COLOR_BGR2GRAY)
                    ref_faces = cascade.detectMultiScale(ref_gray, scaleFactor=1.12, minNeighbors=3, minSize=(30, 30))
                    if len(ref_faces) > 0:
                        rx, ry, rw, rh = max(ref_faces, key=lambda b: b[2] * b[3])
                        ref_crop = cv2.resize(ref_img[ry : ry + rh, rx : rx + rw], (96, 96))
                live_hsv = cv2.cvtColor(live_crop, cv2.COLOR_BGR2HSV)
                ref_hsv = cv2.cvtColor(ref_crop, cv2.COLOR_BGR2HSV)
                h1 = cv2.calcHist([live_hsv], [0, 1], None, [24, 24], [0, 180, 0, 256])
                h2 = cv2.calcHist([ref_hsv], [0, 1], None, [24, 24], [0, 180, 0, 256])
                cv2.normalize(h1, h1, alpha=0, beta=1, norm_type=cv2.NORM_MINMAX)
                cv2.normalize(h2, h2, alpha=0, beta=1, norm_type=cv2.NORM_MINMAX)
                avatar_similarity = round(max(0.0, float(cv2.compareHist(h1, h2, cv2.HISTCMP_CORREL))), 3)
        except Exception as exc:
            logger.debug("Avatar histogram check skipped: %s", exc)

    if face_count == 1 and lighting_ok:
        base_conf = 0.88 if sharpness >= 25.0 else 0.78
        if avatar_similarity is not None:
            # Blend OpenCV single-face confidence with reference avatar histogram correlation
            confidence = round(min(0.99, 0.65 * base_conf + 0.35 * max(0.35, avatar_similarity)), 2)
        else:
            confidence = round(base_conf, 2)
        identity_verified = True
        notes = "Single registered face verified cleanly with adequate lighting."
    elif face_count > 1:
        confidence = 0.25
        identity_verified = False
        notes = "Multiple faces detected in camera frame. Only one examinee may be present."
    elif face_count == 0:
        confidence = 0.15
        identity_verified = False
        notes = (
            "Face not clearly visible. Improve front lighting and center your face inside the camera frame."
            if lighting_ok
            else "Camera frame is too dark or overexposed to verify face visibility."
        )
    else:
        confidence = 0.48
        identity_verified = False
        notes = "Adjust lighting so your face is clearly illuminated."

    return {
        "ok": True,
        "face_count": face_count,
        "identity_verified": identity_verified,
        "confidence_score": confidence,
        "lighting_ok": lighting_ok,
        "brightness": round(brightness, 1),
        "sharpness": round(sharpness, 1),
        "face_box": primary_box,
        "avatar_similarity": avatar_similarity,
        "notes": notes,
    }


def evaluate_session_integrity(session_doc: dict, events_list: list[dict]) -> dict[str, Any]:
    """Multi-signal behavioral + computer-vision integrity evaluation powered by IsolationForest.

    Prevents unfair auto-flagging on single minor lighting/head movement blips while accurately
    escalating multi-signal clustering (multiple faces, phone, paste bursts, tab switching).
    """
    tab_switches = 0
    paste_events = 0
    multi_face_events = 0
    no_face_events = 0
    gaze_events = 0
    phone_events = 0
    devtools_events = 0
    tech_blips = 0
    confirmed_violations = 0
    suspicious_events = 0
    total_penalty = 0

    for ev in events_list:
        ev_type = str(ev.get("event_type", "")).lower()
        counts = bool(ev.get("counts_as_violation", True))
        spec = get_violation_spec(ev_type)
        sev = spec["severity"]

        if sev == "technical":
            tech_blips += 1
            if counts:
                total_penalty += spec["penalty"]
            continue

        if ev_type in ("tab_switch", "window_blur", "fullscreen_exit"):
            tab_switches += 1
        elif ev_type in ("copy_attempt", "paste_attempt", "paste_burst", "cut_attempt"):
            paste_events += 1
        elif ev_type == "multiple_faces":
            multi_face_events += 1
        elif ev_type in ("face_not_visible", "left_frame"):
            no_face_events += 1
        elif ev_type in ("looking_away", "head_movement", "suspicious_movement"):
            gaze_events += 1
        elif ev_type == "phone_detected":
            phone_events += 1
        elif ev_type == "devtools_attempt":
            devtools_events += 1

        if counts:
            if sev in ("critical", "high"):
                confirmed_violations += 1
            else:
                suspicious_events += 1
            total_penalty += spec["penalty"]

    # Dampen isolated single mild movement/gaze blip so normal test-takers are never penalized harshly
    if confirmed_violations == 0 and suspicious_events <= 1 and tab_switches == 0 and paste_events == 0:
        total_penalty = min(total_penalty, 10)

    violation_count = int(session_doc.get("violation_count", 0))
    violation_rate = min(1.0, (confirmed_violations + 0.5 * suspicious_events) / max(1, int(session_doc.get("max_violations", 3))))

    vec = np.array(
        [[
            float(tab_switches),
            float(paste_events),
            float(multi_face_events + phone_events),
            float(no_face_events),
            float(gaze_events),
            float(tech_blips),
            float(violation_rate),
        ]],
        dtype=float,
    )
    # IsolationForest decision_function: >0 normal, <0 anomalous
    raw_df = float(_INTEGRITY_FOREST.decision_function(vec)[0])
    anomaly_score = round(max(0.0, min(1.0, 0.5 - raw_df)), 3)

    integrity_score = max(0, min(100, 100 - total_penalty))
    if phone_events > 0 or multi_face_events > 0 or devtools_events > 0 or integrity_score < 50 or violation_count >= int(session_doc.get("max_violations", 3)):
        risk_classification = "High Risk"
        recommendation = "Administrator inspection required before validating assessment score or certificate."
    elif integrity_score < 80 or suspicious_events >= 2 or confirmed_violations >= 1 or anomaly_score >= 0.58:
        risk_classification = "Suspicious"
        recommendation = "Moderate anomalies observed; verify timeline context before finalizing."
    else:
        risk_classification = "Normal"
        recommendation = "Session telemetry falls within normal examination behavior bounds."

    return {
        "integrity_score": integrity_score,
        "risk_classification": risk_classification,
        "anomaly_score": anomaly_score,
        "confirmed_violations": confirmed_violations,
        "suspicious_events": suspicious_events,
        "technical_interruptions": tech_blips,
        "signal_breakdown": {
            "tab_focus_events": tab_switches,
            "clipboard_events": paste_events,
            "multiple_faces": multi_face_events,
            "face_absent": no_face_events,
            "gaze_head_movement": gaze_events,
            "mobile_phone_detected": phone_events,
            "devtools_attempts": devtools_events,
        },
        "recommendation": recommendation,
    }
