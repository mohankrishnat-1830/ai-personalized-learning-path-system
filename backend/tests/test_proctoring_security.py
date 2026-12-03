import base64
import os
import uuid
import cv2
import numpy as np
import pytest
from app import create_app
from app.config import Config
from app.extensions import get_db
from app.models.user_model import utc_now
from app.services.proctoring_engine import evaluate_session_integrity
from app.utils.security import hash_password


class ProctoringSecurityTestConfig(Config):
    TESTING = True
    FLASK_ENV = "testing"
    MONGO_DB_NAME = os.getenv("TEST_MONGO_DB_NAME", "ai_based_learning_path_system_test_proctor")


@pytest.fixture(scope="module")
def client():
    app = create_app(ProctoringSecurityTestConfig)
    db = get_db()
    cols = (
        "users",
        "user_sessions",
        "courses",
        "modules",
        "topics",
        "quizzes",
        "questions",
        "quiz_results",
        "coding_problems",
        "coding_submissions",
        "mock_tests",
        "mock_test_attempts",
        "enrollments",
        "progress",
        "proctoring_sessions",
        "proctoring_events",
        "certificates",
        "notifications",
        "system_settings",
        "audit_logs",
    )
    for col in cols:
        db[col].delete_many({})

    now = utc_now()
    db.users.insert_one(
        {
            "full_name": "Proctor Admin",
            "email": "proctor.admin@cognifypath.edu",
            "password_hash": hash_password("AdminPass123"),
            "role": "super_admin",
            "is_active": True,
            "is_verified": True,
            "profile_completed": True,
            "proctoring_policy_accepted": True,
            "created_at": now,
            "updated_at": now,
        }
    )

    c_res = db.courses.insert_one(
        {
            "title": "Verified Systems Course",
            "slug": "verified-systems-course",
            "category": "Systems",
            "difficulty": "Intermediate",
            "description": "Course used to verify proctoring certificate gating.",
            "instructor": "Proctor Admin",
            "is_published": True,
            "created_at": now,
            "updated_at": now,
        }
    )
    cid = c_res.inserted_id
    t_res = db.topics.insert_one(
        {
            "course_id": cid,
            "title": "Topic 1: Memory Models",
            "summary": "Atomic operations and caches.",
            "difficulty": "Intermediate",
            "estimated_minutes": 20,
            "order": 1,
            "created_at": now,
        }
    )
    tid = t_res.inserted_id
    q_res = db.quizzes.insert_one(
        {
            "course_id": cid,
            "topic_id": tid,
            "title": "Memory Model Quiz",
            "scope": "topic",
            "passing_score": 50,
            "difficulty": "Intermediate",
            "time_limit_minutes": 10,
            "created_at": now,
        }
    )
    qid = q_res.inserted_id
    db.questions.insert_one(
        {
            "quiz_id": qid,
            "prompt": "Which barrier guarantees sequential consistency?",
            "options": ["Full fence", "No-op", "Branch hint"],
            "correct_option_index": 0,
            "explanation": "A full memory fence orders both loads and stores.",
            "marks": 2,
            "order": 1,
        }
    )
    mt_res = db.mock_tests.insert_one(
        {
            "title": "Systems Integrity Mock",
            "model_type": "Topic-Wise",
            "subject": "Systems",
            "difficulty": "Intermediate",
            "duration_minutes": 15,
            "questions": [
                {
                    "id": "m1",
                    "prompt": "CAS stands for?",
                    "options": ["Compare-And-Swap", "Cache-And-Store"],
                    "correct_option_index": 0,
                    "explanation": "Atomic hardware primitive.",
                }
            ],
            "created_at": now,
        }
    )
    mt_id = mt_res.inserted_id

    with app.test_client() as tc:
        yield tc, str(cid), str(tid), str(qid), str(mt_id)

    for col in cols:
        db[col].delete_many({})


def _make_blank_jpeg_b64() -> str:
    img = np.full((180, 240, 3), 120, dtype=np.uint8)
    ok, buf = cv2.imencode(".jpg", img)
    assert ok
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def test_isolation_forest_distinguishes_normal_vs_high_risk():
    normal = evaluate_session_integrity({"max_violations": 3, "violation_count": 0}, [
        {"event_type": "head_movement", "counts_as_violation": True},
    ])
    assert normal["risk_classification"] == "Normal"
    assert normal["integrity_score"] >= 85

    high = evaluate_session_integrity({"max_violations": 3, "violation_count": 3}, [
        {"event_type": "multiple_faces", "counts_as_violation": True},
        {"event_type": "tab_switch", "counts_as_violation": True},
        {"event_type": "paste_attempt", "counts_as_violation": True},
    ])
    assert high["risk_classification"] == "High Risk"
    assert high["integrity_score"] < 40


def test_proctoring_policy_verify_warnings_appeal_admin_review_and_cert_gate(client):
    tc, cid, tid, qid, mt_id = client

    email = f"proc_{uuid.uuid4().hex[:6]}@student.edu"
    reg = tc.post("/api/v1/auth/register", json={"full_name": "Neha Rao", "email": email, "password": "Password123"})
    assert reg.status_code == 201
    assert reg.get_json()["data"]["user"]["proctoring_policy_accepted"] is False
    s_hdr = {"Authorization": f"Bearer {reg.get_json()['data']['access_token']}"}

    # Policy gate rejects unconsented proctoring start
    blocked_start = tc.post(
        "/api/v1/proctoring/sessions/start",
        headers=s_hdr,
        json={"assessment_type": "quiz", "reference_id": qid, "camera_verified": True, "privacy_consent_accepted": False},
    )
    assert blocked_start.status_code == 403

    # Accept policy
    acc = tc.post("/api/v1/proctoring/policy/accept", headers=s_hdr, json={"accepted": True})
    assert acc.status_code == 200
    assert acc.get_json()["data"]["accepted"] is True

    # Camera check rejects blank frame without a face
    blank_b64 = _make_blank_jpeg_b64()
    id_res = tc.post("/api/v1/proctoring/verify-identity", headers=s_hdr, json={"image_b64": blank_b64, "assessment_type": "quiz"})
    assert id_res.status_code == 200
    assert id_res.get_json()["data"]["face_count"] == 0
    assert id_res.get_json()["data"]["identity_verified"] is False

    # Enroll and complete topic video + quiz cleanly
    assert tc.post(f"/api/v1/courses/{cid}/enroll", headers=s_hdr).status_code == 201
    tc.post("/api/v1/progress/video-complete", headers=s_hdr, json={"course_id": cid, "topic_id": tid, "watch_percentage": 100})

    # Start proctored quiz session and escalate to auto-termination
    ps_res = tc.post(
        "/api/v1/proctoring/sessions/start",
        headers=s_hdr,
        json={
            "assessment_type": "quiz",
            "reference_id": qid,
            "course_id": cid,
            "course_title": "Verified Systems Course",
            "assessment_title": "Memory Model Quiz",
            "camera_verified": True,
            "microphone_verified": True,
            "fullscreen_verified": True,
            "demo_verified": True,
            "privacy_consent_accepted": True,
            "max_violations": 2,
        },
    )
    assert ps_res.status_code == 201
    sess_id = ps_res.get_json()["data"]["session"]["id"]

    # Heartbeat works
    hb = tc.post(f"/api/v1/proctoring/sessions/{sess_id}/heartbeat", headers=s_hdr, json={"connection_quality": "good"})
    assert hb.status_code == 200

    # Violation 1 (tab switch) -> strict/initial warning
    ev1 = tc.post(
        f"/api/v1/proctoring/sessions/{sess_id}/event",
        headers=s_hdr,
        json={"event_type": "tab_switch", "evidence_snapshot": blank_b64},
    )
    assert ev1.status_code == 200
    assert ev1.get_json()["data"]["auto_terminate"] is False
    assert "Unauthorized tab switching detected" in ev1.get_json()["data"]["warning"]["alert_message"]

    # Violation 2 (multiple faces) -> terminates & High Risk
    ev2 = tc.post(
        f"/api/v1/proctoring/sessions/{sess_id}/event",
        headers=s_hdr,
        json={"event_type": "multiple_faces", "evidence_snapshot": blank_b64},
    )
    assert ev2.status_code == 200
    assert ev2.get_json()["data"]["auto_terminate"] is True
    assert ev2.get_json()["data"]["session"]["risk_classification"] == "High Risk"

    # Submitting quiz on locked proctoring session fails
    q_data = tc.get(f"/api/v1/quizzes/{qid}", headers=s_hdr).get_json()["data"]
    question_id = q_data["questions"][0]["id"]
    blocked_sub = tc.post(
        f"/api/v1/quizzes/{qid}/submit",
        headers=s_hdr,
        json={"answers": {question_id: 0}, "proctoring_session_id": sess_id},
    )
    assert blocked_sub.status_code == 403

    # Student appeals detection
    appeal = tc.post(
        f"/api/v1/proctoring/sessions/{sess_id}/appeal",
        headers=s_hdr,
        json={"reason": "Poster on wall triggered false second face during lighting change."},
    )
    assert appeal.status_code == 201
    assert appeal.get_json()["data"]["session"]["appeal"]["status"] == "pending"

    # Admin inspects, exports report, and approves appeal
    a_login = tc.post("/api/v1/auth/admin/login", json={"email": "proctor.admin@cognifypath.edu", "password": "AdminPass123"})
    a_hdr = {"Authorization": f"Bearer {a_login.get_json()['data']['access_token']}"}

    a_list = tc.get("/api/v1/admin/proctoring?risk_level=High+Risk", headers=a_hdr)
    assert a_list.status_code == 200
    assert len(a_list.get_json()["data"]["sessions"]) >= 1

    ev_list = tc.get(f"/api/v1/admin/proctoring/{sess_id}/events", headers=a_hdr)
    assert ev_list.status_code == 200
    assert len(ev_list.get_json()["data"]["events"]) == 2
    assert ev_list.get_json()["data"]["events"][0]["evidence_snapshot"].startswith("data:image/jpeg;base64,")

    rep_csv = tc.get("/api/v1/admin/proctoring/report", headers=a_hdr)
    assert rep_csv.status_code == 200
    assert b"Risk Classification" in rep_csv.data

    # Approve and allow retake -> now submit clean quiz & mock test -> certificate unlocks!
    rev = tc.post(
        f"/api/v1/admin/proctoring/{sess_id}/review",
        headers=a_hdr,
        json={"decision": "approve", "allow_retake": True, "review_notes": "Verified background false positive."},
    )
    assert rev.status_code == 200
    assert rev.get_json()["data"]["session"]["appeal"]["status"] == "approved"

    # Submit valid quiz cleanly
    ps2 = tc.post(
        "/api/v1/proctoring/sessions/start",
        headers=s_hdr,
        json={"assessment_type": "quiz", "reference_id": qid, "course_id": cid, "camera_verified": True, "privacy_consent_accepted": True},
    ).get_json()["data"]["session"]["id"]
    ok_sub = tc.post(f"/api/v1/quizzes/{qid}/submit", headers=s_hdr, json={"answers": {question_id: 0}, "proctoring_session_id": ps2})
    assert ok_sub.status_code == 201

    # Certificate blocked before mock test
    cert_blocked = tc.post(f"/api/v1/courses/{cid}/certificate", headers=s_hdr)
    assert cert_blocked.status_code == 403

    # Complete mock test cleanly -> certificate now issues
    assert tc.post(f"/api/v1/mock-tests/{mt_id}/submit", headers=s_hdr, json={"answers": {"m1": 0}}).status_code == 201
    cert_ok = tc.post(f"/api/v1/courses/{cid}/certificate", headers=s_hdr)
    assert cert_ok.status_code == 201
    assert cert_ok.get_json()["data"]["certificate"]["credential_code"].startswith("COG-CERT-")
