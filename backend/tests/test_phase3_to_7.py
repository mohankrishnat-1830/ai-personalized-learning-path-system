import os
import uuid
import pytest
from app import create_app
from app.config import Config
from app.extensions import get_db
from app.models.user_model import utc_now
from app.utils.security import hash_password


class FullSuiteTestConfig(Config):
    TESTING = True
    FLASK_ENV = "testing"
    MONGO_DB_NAME = os.getenv("TEST_MONGO_DB_NAME", "ai_based_learning_path_system_test_p37")


@pytest.fixture(scope="module")
def client():
    app = create_app(FullSuiteTestConfig)
    db = get_db()
    cols = (
        "users", "courses", "topics", "topic_performance", "learning_paths", "weak_topics",
        "ml_predictions", "revision_recommendations", "coding_problems", "coding_submissions",
        "mock_tests", "mock_test_attempts", "interview_questions", "interview_sessions",
        "community_posts", "connections", "chat_messages", "study_groups", "group_messages",
        "events", "event_registrations", "certificates", "portfolios", "notes", "bookmarks",
        "study_schedules", "system_settings", "notifications", "audit_logs",
    )
    for col in cols:
        db[col].delete_many({})

    now = utc_now()
    db.users.insert_one(
        {
            "full_name": "Admin Suite",
            "email": "suiteadmin@cognifypath.edu",
            "password_hash": hash_password("AdminPass123"),
            "role": "admin",
            "is_active": True,
            "is_verified": True,
            "created_at": now,
            "updated_at": now,
        }
    )

    with app.test_client() as test_client:
        yield test_client

    for col in cols:
        db[col].delete_many({})


def test_phases_3_through_7_end_to_end(client):
    admin_res = client.post(
        "/api/v1/auth/admin/login",
        json={"email": "suiteadmin@cognifypath.edu", "password": "AdminPass123"},
    )
    assert admin_res.status_code == 200
    admin_headers = {"Authorization": f"Bearer {admin_res.get_json()['data']['access_token']}"}

    s1_res = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Rohan Verma", "email": f"s1_{uuid.uuid4().hex[:6]}@edu.in", "password": "Password123"},
    )
    assert s1_res.status_code == 201
    s1_headers = {"Authorization": f"Bearer {s1_res.get_json()['data']['access_token']}"}

    s2_res = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Sneha Iyer", "email": f"s2_{uuid.uuid4().hex[:6]}@edu.in", "password": "Password123"},
    )
    assert s2_res.status_code == 201
    s2_id = s2_res.get_json()["data"]["user"]["id"]

    # Phase 3: ML learning path + predict performance + study assistant + analytics
    lp_res = client.post("/api/v1/ai/learning-path/generate", headers=s1_headers)
    assert lp_res.status_code == 200
    assert "predicted_exam_score" in lp_res.get_json()["data"]["prediction"]

    sa_res = client.post(
        "/api/v1/ai/study-assistant",
        headers=s1_headers,
        json={"question": "How do I master dynamic programming recurrences?"},
    )
    assert sa_res.status_code == 200
    assert len(sa_res.get_json()["data"]["reply"]) > 10

    assert client.get("/api/v1/analytics/student", headers=s1_headers).status_code == 200
    assert client.get("/api/v1/analytics/admin", headers=admin_headers).status_code == 200

    # Phase 4: Admin creates coding problem -> student runs real Python solution -> all test cases pass
    cp_res = client.post(
        "/api/v1/admin/coding-problems",
        headers=admin_headers,
        json={
            "title": "Sum Two Numbers",
            "topic": "Basics",
            "difficulty": "Easy",
            "description": "Read two space separated ints and print their sum.",
            "test_cases": [
                {"input": "4 5", "expected_output": "9", "is_hidden": False},
                {"input": "-3 10", "expected_output": "7", "is_hidden": True},
            ],
        },
    )
    assert cp_res.status_code == 201
    prob_id = cp_res.get_json()["data"]["problem"]["_id"]

    sub_res = client.post(
        f"/api/v1/coding/problems/{prob_id}/submit",
        headers=s1_headers,
        json={"language": "python", "code": "import sys\na,b=map(int,sys.stdin.read().split())\nprint(a+b)"},
    )
    assert sub_res.status_code == 201
    assert sub_res.get_json()["data"]["submission"]["passed_all"] is True

    # Phase 4: Admin creates mock test -> student takes & submits
    mt_res = client.post(
        "/api/v1/admin/mock-tests",
        headers=admin_headers,
        json={
            "title": "DS Unit Mock",
            "model_type": "Unit-Wise",
            "subject": "Data Structures",
            "duration_minutes": 15,
            "questions": [
                {"prompt": "LIFO structure?", "options": ["Queue", "Stack"], "correct_option_index": 1},
            ],
        },
    )
    assert mt_res.status_code == 201
    mt_id = mt_res.get_json()["data"]["mock_test"]["_id"]

    mt_sub = client.post(
        f"/api/v1/mock-tests/{mt_id}/submit",
        headers=s1_headers,
        json={"answers": {"q_1": 1}, "time_spent_seconds": 40},
    )
    assert mt_sub.status_code == 201
    assert mt_sub.get_json()["data"]["attempt"]["accuracy"] == 100.0

    # Phase 5: Admin creates interview question -> student starts & submits answer
    iq_res = client.post(
        "/api/v1/admin/interviews",
        headers=admin_headers,
        json={
            "prompt": "Explain indexing trade-offs in MongoDB.",
            "category": "Technical",
            "expected_keywords": ["btree", "write", "read", "memory"],
        },
    )
    assert iq_res.status_code == 201
    start_iv = client.post("/api/v1/interviews/start", headers=s1_headers, json={"category": "Technical"})
    assert start_iv.status_code == 201
    iv_session = start_iv.get_json()["data"]["session"]
    qid = iv_session["questions"][0]["question_id"]

    ans_iv = client.post(
        f"/api/v1/interviews/{iv_session['_id']}/answer",
        headers=s1_headers,
        json={
            "question_id": qid,
            "answer_text": "Indexes speed up read queries using B-tree lookups in memory, though they add write overhead during inserts.",
        },
    )
    assert ans_iv.status_code == 200
    assert ans_iv.get_json()["data"]["evaluation"]["overall_score"] > 0

    # Phase 6: Social posts, follow, chat, study groups, events & certificates
    post_res = client.post("/api/v1/community/posts", headers=s1_headers, json={"content": "Sharing graph notes!", "tag": "Graphs"})
    assert post_res.status_code == 201
    post_id = post_res.get_json()["data"]["post"]["_id"]
    assert client.post(f"/api/v1/community/posts/{post_id}/like", headers=s1_headers).status_code == 200
    assert client.post(f"/api/v1/community/peers/{s2_id}/follow", headers=s1_headers).status_code == 200
    assert client.post(f"/api/v1/community/chat/{s2_id}", headers=s1_headers, json={"text": "Hi Sneha!"}).status_code == 201

    grp_res = client.post("/api/v1/community/groups", headers=s1_headers, json={"name": "DP Study Hall", "topic": "DP"})
    assert grp_res.status_code == 201
    grp_id = grp_res.get_json()["data"]["group"]["_id"]
    assert client.post(f"/api/v1/community/groups/{grp_id}/messages", headers=s1_headers, json={"text": "Welcome!"}).status_code == 201

    ev_res = client.post(
        "/api/v1/admin/events",
        headers=admin_headers,
        json={"title": "AI Hackathon", "type": "Hackathon", "mode": "Online", "start_date": "2026-12-10T10:00:00Z"},
    )
    assert ev_res.status_code == 201
    ev_id = ev_res.get_json()["data"]["event"]["_id"]
    assert client.post(f"/api/v1/events/{ev_id}/register", headers=s1_headers).status_code == 201
    cert_res = client.post(f"/api/v1/admin/events/{ev_id}/issue-certificates", headers=admin_headers)
    assert cert_res.status_code == 201
    assert cert_res.get_json()["data"]["issued_count"] == 1

    # Phase 7: Portfolio + Notes + Bookmarks + Schedules + CSV Reports + System Settings
    pf_res = client.get("/api/v1/portfolio", headers=s1_headers)
    assert pf_res.status_code == 200
    slug = pf_res.get_json()["data"]["portfolio"]["slug"]
    assert client.get(f"/api/v1/portfolio/public/{slug}").status_code == 200

    assert client.post("/api/v1/notes", headers=s1_headers, json={"title": "BFS Note", "content": "Use a queue."}).status_code == 201
    assert client.post("/api/v1/bookmarks", headers=s1_headers, json={"title": "Docs", "url": "https://mongodb.com"}).status_code == 201
    assert client.post("/api/v1/schedules", headers=s1_headers, json={"title": "Revise SQL", "scheduled_date": "2026-12-01"}).status_code == 201

    csv_res = client.get("/api/v1/admin/reports/export?type=students", headers=admin_headers)
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.content_type

    set_res = client.put("/api/v1/admin/settings", headers=admin_headers, json={"default_theme": "dark"})
    assert set_res.status_code == 200
    assert set_res.get_json()["data"]["settings"]["default_theme"] == "dark"
