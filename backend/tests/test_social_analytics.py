import os
import pytest
from app import create_app
from app.config import Config
from app.extensions import get_db
from app.models.user_model import utc_now
from app.utils.security import hash_password


class SocialAnalyticsTestConfig(Config):
    TESTING = True
    FLASK_ENV = "testing"
    MONGO_DB_NAME = os.getenv("TEST_MONGO_DB_NAME", "ai_based_learning_path_system_test_social")


@pytest.fixture(scope="module")
def client():
    app = create_app(SocialAnalyticsTestConfig)
    db = get_db()
    for col in (
        "users",
        "user_sessions",
        "chat_messages",
        "study_groups",
        "group_messages",
        "connections",
        "courses",
        "enrollments",
        "progress",
        "topic_performance",
        "quiz_results",
        "mock_test_attempts",
        "coding_submissions",
        "interview_sessions",
        "proctoring_sessions",
        "ml_predictions",
        "weak_topics",
    ):
        db[col].delete_many({})

    now = utc_now()
    arjun_res = db.users.insert_one(
        {
            "full_name": "Arjun Sharma",
            "email": "arjun@test.edu",
            "password_hash": hash_password("Student@1234"),
            "role": "student",
            "department": "MCA",
            "semester": "Semester 3",
            "is_active": True,
            "is_verified": True,
            "learning_streak": 6,
            "created_at": now,
            "updated_at": now,
        }
    )
    priya_res = db.users.insert_one(
        {
            "full_name": "Priya Nair",
            "email": "priya@test.edu",
            "password_hash": hash_password("Student@1234"),
            "role": "student",
            "department": "MCA",
            "semester": "Semester 2",
            "is_active": True,
            "is_verified": True,
            "learning_streak": 4,
            "created_at": now,
            "updated_at": now,
        }
    )
    db.users.insert_one(
        {
            "full_name": "Super Admin",
            "email": "super@test.edu",
            "password_hash": hash_password("SuperAdmin@1234"),
            "role": "super_admin",
            "is_active": True,
            "is_verified": True,
            "created_at": now,
            "updated_at": now,
        }
    )
    db.study_groups.insert_one(
        {
            "name": "MCA Algorithms Cohort",
            "topic": "Dynamic Programming",
            "description": "Peer problem solving",
            "creator_id": arjun_res.inserted_id,
            "creator_name": "Arjun Sharma",
            "member_ids": [arjun_res.inserted_id, priya_res.inserted_id],
            "created_at": now,
        }
    )
    db.quiz_results.insert_one(
        {
            "user_id": arjun_res.inserted_id,
            "quiz_title": "DP Quiz",
            "score": 4,
            "total_marks": 5,
            "accuracy": 80.0,
            "created_at": now,
        }
    )
    db.coding_submissions.insert_one(
        {
            "user_id": arjun_res.inserted_id,
            "passed_all": True,
            "created_at": now,
        }
    )
    return app.test_client()


def _login(client, email: str, password: str, path: str = "/api/v1/auth/login"):
    res = client.post(path, json={"email": email, "password": password})
    assert res.status_code == 200, res.get_json()
    return res.get_json()["data"]["access_token"]


def test_whatsapp_conversations_read_reactions_and_analytics(client):
    arjun_token = _login(client, "arjun@test.edu", "Student@1234")
    priya_token = _login(client, "priya@test.edu", "Student@1234")
    admin_token = _login(client, "super@test.edu", "SuperAdmin@1234", "/api/v1/auth/admin/login")

    conv_res = client.get(
        "/api/v1/community/conversations",
        headers={"Authorization": f"Bearer {arjun_token}"},
    )
    assert conv_res.status_code == 200
    conv_data = conv_res.get_json()["data"]
    assert len(conv_data["dms"]) == 1
    assert len(conv_data["groups"]) == 1

    priya_id = conv_data["dms"][0]["thread_id"]
    group_id = conv_data["groups"][0]["thread_id"]

    # Send DM
    send_res = client.post(
        f"/api/v1/community/chat/{priya_id}",
        json={"text": "Reviewing Dijkstra priority queue complexity!", "message_type": "text"},
        headers={"Authorization": f"Bearer {arjun_token}"},
    )
    assert send_res.status_code == 201
    msg = send_res.get_json()["data"]["message"]
    msg_id = msg["id"]
    assert msg["read_at"] is None

    # Reaction toggle by Priya
    react_res = client.post(
        f"/api/v1/community/messages/dm/{msg_id}/react",
        json={"emoji": "🔥"},
        headers={"Authorization": f"Bearer {priya_token}"},
    )
    assert react_res.status_code == 200
    assert "🔥" in react_res.get_json()["data"]["reactions"]

    # Reply to DM
    reply_res = client.post(
        f"/api/v1/community/chat/{priya_id}",
        json={"text": "O((V + E) log V) with min-heap.", "reply_to_id": msg_id},
        headers={"Authorization": f"Bearer {arjun_token}"},
    )
    assert reply_res.status_code == 201
    assert reply_res.get_json()["data"]["message"]["reply_to"]["id"] == msg_id

    # Mark read by Priya
    arjun_me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {arjun_token}"})
    arjun_id = arjun_me.get_json()["data"]["user"]["id"]
    read_res = client.post(
        f"/api/v1/community/chat/{arjun_id}/read",
        headers={"Authorization": f"Bearer {priya_token}"},
    )
    assert read_res.status_code == 200
    assert read_res.get_json()["data"]["marked_count"] == 2

    # Group message + reaction
    grp_res = client.post(
        f"/api/v1/community/groups/{group_id}/messages",
        json={"text": "print('DP ready')", "message_type": "code"},
        headers={"Authorization": f"Bearer {arjun_token}"},
    )
    assert grp_res.status_code == 201
    gmsg_id = grp_res.get_json()["data"]["message"]["id"]
    g_react = client.post(
        f"/api/v1/community/messages/group/{gmsg_id}/react",
        json={"emoji": "💡"},
        headers={"Authorization": f"Bearer {priya_token}"},
    )
    assert g_react.status_code == 200
    assert "💡" in g_react.get_json()["data"]["reactions"]

    # Delete own DM
    del_res = client.delete(
        f"/api/v1/community/messages/dm/{msg_id}",
        headers={"Authorization": f"Bearer {arjun_token}"},
    )
    assert del_res.status_code == 200

    # Student analytics multi-chart payloads
    sa_res = client.get("/api/v1/analytics/student", headers={"Authorization": f"Bearer {arjun_token}"})
    assert sa_res.status_code == 200
    sa = sa_res.get_json()["data"]
    assert len(sa["competency_radar"]) == 6
    assert len(sa["coding_verdict_mix"]) == 2
    assert "total_sessions" in sa["proctoring_summary"]

    # Admin analytics multi-chart payloads
    aa_res = client.get("/api/v1/analytics/admin", headers={"Authorization": f"Bearer {admin_token}"})
    assert aa_res.status_code == 200
    aa = aa_res.get_json()["data"]
    assert len(aa["institutional_radar"]) == 5
    assert len(aa["proctoring_breakdown"]) == 4
    assert len(aa["assessment_mix"]) == 4
