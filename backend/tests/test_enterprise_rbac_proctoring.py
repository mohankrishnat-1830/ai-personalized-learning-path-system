import os
import uuid
import pytest
from app import create_app
from app.config import Config
from app.extensions import get_db
from app.models.user_model import utc_now
from app.utils.security import hash_password


class EnterpriseTestConfig(Config):
    TESTING = True
    FLASK_ENV = "testing"
    MONGO_DB_NAME = os.getenv("TEST_MONGO_DB_NAME", "ai_based_learning_path_system_test_enterprise")


@pytest.fixture(scope="module")
def client():
    app = create_app(EnterpriseTestConfig)
    db = get_db()
    cols = (
        "users",
        "user_sessions",
        "proctoring_sessions",
        "proctoring_events",
        "interview_questions",
        "interview_sessions",
        "mock_tests",
        "mock_test_attempts",
        "system_settings",
        "audit_logs",
    )
    for col in cols:
        db[col].delete_many({})

    now = utc_now()
    db.users.insert_many(
        [
            {
                "full_name": "Super Admin",
                "email": "super@cognifypath.edu",
                "password_hash": hash_password("SuperPass123"),
                "role": "super_admin",
                "is_active": True,
                "is_verified": True,
                "created_at": now,
                "updated_at": now,
            },
            {
                "full_name": "Program Admin",
                "email": "admin@cognifypath.edu",
                "password_hash": hash_password("AdminPass123"),
                "role": "admin",
                "is_active": True,
                "is_verified": True,
                "created_at": now,
                "updated_at": now,
            },
            {
                "full_name": "Faculty Instructor",
                "email": "instructor@cognifypath.edu",
                "password_hash": hash_password("InstPass123"),
                "role": "instructor",
                "is_active": True,
                "is_verified": True,
                "created_at": now,
                "updated_at": now,
            },
        ]
    )

    db.interview_questions.insert_many(
        [
            {
                "prompt": "Explain Memoization vs Tabulation in Dynamic Programming.",
                "category": "Technical",
                "difficulty": "Intermediate",
                "expected_keywords": ["memoization", "tabulation", "recursion", "cache"],
                "created_at": now,
            },
            {
                "prompt": "How do compound indexes follow the ESR rule in MongoDB?",
                "category": "Technical",
                "difficulty": "Intermediate",
                "expected_keywords": ["equality", "sort", "range"],
                "created_at": now,
            },
        ]
    )

    db.mock_tests.insert_one(
        {
            "title": "Enterprise Proctored Mock",
            "model_type": "Topic-Wise",
            "subject": "Systems",
            "difficulty": "Intermediate",
            "duration_minutes": 15,
            "questions": [
                {
                    "id": "q_1",
                    "prompt": "Which HTTP status code enforces authorization?",
                    "options": ["200 OK", "403 Forbidden"],
                    "correct_option_index": 1,
                }
            ],
            "created_at": now,
            "updated_at": now,
        }
    )

    with app.test_client() as test_client:
        yield test_client

    for col in cols:
        db[col].delete_many({})


def test_enterprise_rbac_permissions_and_role_governance(client):
    super_res = client.post(
        "/api/v1/auth/admin/login",
        json={"email": "super@cognifypath.edu", "password": "SuperPass123"},
    )
    assert super_res.status_code == 200
    super_user = super_res.get_json()["data"]["user"]
    assert "roles.assign" in super_user["permissions"]
    super_headers = {"Authorization": f"Bearer {super_res.get_json()['data']['access_token']}"}

    inst_res = client.post(
        "/api/v1/auth/admin/login",
        json={"email": "instructor@cognifypath.edu", "password": "InstPass123"},
    )
    assert inst_res.status_code == 200
    inst_user = inst_res.get_json()["data"]["user"]
    assert inst_user["role"] == "instructor"
    assert "proctoring.view" in inst_user["permissions"]
    assert "settings.manage" not in inst_user["permissions"]
    inst_headers = {"Authorization": f"Bearer {inst_res.get_json()['data']['access_token']}"}

    # Instructor can access proctoring list and analytics, but is forbidden from system settings and role assignment
    assert client.get("/api/v1/admin/proctoring", headers=inst_headers).status_code == 200
    assert client.get("/api/v1/analytics/admin", headers=inst_headers).status_code == 200
    assert client.put("/api/v1/admin/settings", headers=inst_headers, json={"default_theme": "dark"}).status_code == 403
    assert client.get("/api/v1/admin/audit-logs", headers=inst_headers).status_code == 403

    # Register a new student & test Super Admin role upgrade + automatic session revocation
    student_email = f"rbac_{uuid.uuid4().hex[:6]}@edu.in"
    reg = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Karan Mehta", "email": student_email, "password": "Password123"},
    )
    assert reg.status_code == 201
    student_id = reg.get_json()["data"]["user"]["id"]
    student_headers = {"Authorization": f"Bearer {reg.get_json()['data']['access_token']}"}

    # Non-super-admin cannot assign roles
    admin_res = client.post(
        "/api/v1/auth/admin/login",
        json={"email": "admin@cognifypath.edu", "password": "AdminPass123"},
    )
    admin_headers = {"Authorization": f"Bearer {admin_res.get_json()['data']['access_token']}"}
    assert (
        client.patch(f"/api/v1/admin/users/{student_id}/role", headers=admin_headers, json={"role": "instructor"}).status_code
        == 403
    )

    # Super Admin promotes student to instructor -> old student JWT session is revoked!
    promote = client.patch(
        f"/api/v1/admin/users/{student_id}/role",
        headers=super_headers,
        json={"role": "instructor"},
    )
    assert promote.status_code == 200
    assert promote.get_json()["data"]["user"]["role"] == "instructor"

    # Old JWT must report unauthenticated on /auth/session and return 401 TOKEN_REVOKED on /auth/me
    session_check = client.get("/api/v1/auth/session", headers=student_headers)
    assert session_check.status_code == 200
    assert session_check.get_json()["data"]["authenticated"] is False

    revoked_check = client.get("/api/v1/auth/me", headers=student_headers)
    assert revoked_check.status_code == 401
    assert revoked_check.get_json()["error"]["code"] == "TOKEN_REVOKED"


def test_session_list_logout_revocation_and_proctored_ai_interview(client):
    student_email = f"proc_{uuid.uuid4().hex[:6]}@edu.in"
    reg = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Divya Rao", "email": student_email, "password": "Password123"},
    )
    assert reg.status_code == 201
    token = reg.get_json()["data"]["access_token"]
    s_headers = {"Authorization": f"Bearer {token}"}

    # Inspect active sessions
    sess_res = client.get("/api/v1/auth/sessions", headers=s_headers)
    assert sess_res.status_code == 200
    assert len(sess_res.get_json()["data"]["sessions"]) >= 1

    # Proctoring must block entry without policy consent & camera verification
    blocked_start = client.post(
        "/api/v1/proctoring/sessions/start",
        headers=s_headers,
        json={
            "assessment_type": "ai_interview",
            "assessment_title": "Technical AI Interview",
            "max_violations": 3,
            "fullscreen_verified": True,
        },
    )
    assert blocked_start.status_code == 403

    # Start proctoring session for AI Interview with policy consent & camera verified
    p_start = client.post(
        "/api/v1/proctoring/sessions/start",
        headers=s_headers,
        json={
            "assessment_type": "ai_interview",
            "assessment_title": "Technical AI Interview",
            "max_violations": 3,
            "fullscreen_verified": True,
            "privacy_consent_accepted": True,
            "camera_verified": True,
        },
    )
    assert p_start.status_code == 201
    proc_id = p_start.get_json()["data"]["session"]["_id"]

    # Start AI Interview linked to proctoring session
    iv_start = client.post(
        "/api/v1/interviews/start",
        headers=s_headers,
        json={
            "category": "Technical",
            "role_focus": "Backend Engineer",
            "question_count": 2,
            "proctoring_session_id": proc_id,
        },
    )
    assert iv_start.status_code == 201
    iv_sess = iv_start.get_json()["data"]["session"]
    iv_id = iv_sess["_id"]
    q1_id = iv_sess["questions"][0]["question_id"]
    assert len(iv_sess["conversation"]) >= 2

    # Answer round 1 -> triggers conversational reply + adaptive AI follow-up question for round 2
    ans1 = client.post(
        f"/api/v1/interviews/{iv_id}/answer",
        headers=s_headers,
        json={
            "question_id": q1_id,
            "answer_text": "Memoization uses top-down recursion with a cache while tabulation iteratively fills a bottom-up DP array.",
        },
    )
    assert ans1.status_code == 200
    updated_iv = ans1.get_json()["data"]["session"]
    assert updated_iv["questions"][1]["is_ai_followup"] is True
    assert any(msg["sender"] == "student" for msg in updated_iv["conversation"])

    # Trigger 3 proctoring violations -> auto_terminate & lock interview
    for ev in ("tab_switch", "paste_attempt", "fullscreen_exit"):
        ev_res = client.post(
            f"/api/v1/proctoring/sessions/{proc_id}/event",
            headers=s_headers,
            json={"event_type": ev, "details": f"Simulated {ev}"},
        )
        assert ev_res.status_code == 200

    assert ev_res.get_json()["data"]["auto_terminate"] is True
    assert ev_res.get_json()["data"]["session"]["status"] == "flagged_terminated"

    # Submitting round 2 answer while proctoring locked must return 403 INTERVIEW_TERMINATED_PROCTOR
    q2_id = updated_iv["questions"][1]["question_id"]
    blocked_ans = client.post(
        f"/api/v1/interviews/{iv_id}/answer",
        headers=s_headers,
        json={"question_id": q2_id, "answer_text": "Trying to answer after termination lock."},
    )
    assert blocked_ans.status_code == 403
    assert blocked_ans.get_json()["error"]["code"] == "INTERVIEW_TERMINATED_PROCTOR"

    # Admin inspects proctoring events & unlocks session
    admin_res = client.post(
        "/api/v1/auth/admin/login",
        json={"email": "admin@cognifypath.edu", "password": "AdminPass123"},
    )
    admin_headers = {"Authorization": f"Bearer {admin_res.get_json()['data']['access_token']}"}
    events_res = client.get(f"/api/v1/admin/proctoring/{proc_id}/events", headers=admin_headers)
    assert events_res.status_code == 200
    assert len(events_res.get_json()["data"]["events"]) == 3

    unlock_res = client.post(f"/api/v1/admin/proctoring/{proc_id}/unlock", headers=admin_headers)
    assert unlock_res.status_code == 200
    assert unlock_res.get_json()["data"]["session"]["locked"] is False

    # Now round 2 succeeds and completes the interview
    ans2 = client.post(
        f"/api/v1/interviews/{iv_id}/answer",
        headers=s_headers,
        json={
            "question_id": q2_id,
            "answer_text": "We reduce O(n) space to O(1) using rolling variables and benchmark latency with production traces.",
        },
    )
    assert ans2.status_code == 200
    assert ans2.get_json()["data"]["session"]["status"] == "completed"

    # Logout revokes student's current token
    assert client.post("/api/v1/auth/logout", headers=s_headers).status_code == 200
    assert client.get("/api/v1/auth/sessions", headers=s_headers).status_code == 401
