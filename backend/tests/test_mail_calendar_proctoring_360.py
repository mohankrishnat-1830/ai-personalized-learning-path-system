import os
import pytest
from app import create_app
from app.config import Config
from app.extensions import get_db
from app.models.user_model import utc_now
from app.utils.security import hash_password


class PlatformUpgradeTestConfig(Config):
    TESTING = True
    FLASK_ENV = "testing"
    MONGO_DB_NAME = os.getenv("TEST_MONGO_DB_NAME", "ai_based_learning_path_system_test_upgrade")


@pytest.fixture(scope="module")
def client():
    app = create_app(PlatformUpgradeTestConfig)
    db = get_db()
    cols = (
        "users",
        "user_sessions",
        "courses",
        "modules",
        "topics",
        "enrollments",
        "progress",
        "quiz_results",
        "proctoring_sessions",
        "proctoring_events",
        "mail_messages",
        "calendar_events",
        "study_schedules",
        "study_groups",
        "group_messages",
        "group_resources",
        "group_sessions",
        "interview_questions",
        "interview_sessions",
        "notifications",
        "certificates",
        "ml_predictions",
        "weak_topics",
        "revision_recommendations",
        "learning_paths",
        "audit_logs",
    )
    for col in cols:
        db[col].delete_many({})

    now = utc_now()
    db.users.insert_many(
        [
            {
                "full_name": "Campus Admin",
                "email": "campus.admin@cognifypath.edu",
                "password_hash": hash_password("TestAdmin#1"),
                "role": "admin",
                "is_active": True,
                "is_verified": True,
                "proctoring_policy_accepted": True,
                "created_at": now,
                "updated_at": now,
            },
            {
                "full_name": "Prof. Meera Rao",
                "email": "meera.rao@cognifypath.edu",
                "password_hash": hash_password("TestInst#1"),
                "role": "instructor",
                "is_active": True,
                "is_verified": True,
                "proctoring_policy_accepted": True,
                "created_at": now,
                "updated_at": now,
            },
            {
                "full_name": "Kiran Patel",
                "email": "kiran.patel@student.edu",
                "password_hash": hash_password("TestStu#1"),
                "role": "student",
                "department": "MCA",
                "semester": "Semester 2",
                "skills": ["Python", "SQL"],
                "learning_streak": 4,
                "is_active": True,
                "is_verified": True,
                "proctoring_policy_accepted": True,
                "created_at": now,
                "updated_at": now,
            },
        ]
    )

    c_res = db.courses.insert_one(
        {
            "title": "Database Internals",
            "slug": "db-internals",
            "category": "Database Systems",
            "difficulty": "Intermediate",
            "skills": ["SQL", "Indexing"],
            "is_published": True,
            "created_at": now,
            "updated_at": now,
        }
    )
    db.topics.insert_one(
        {
            "course_id": c_res.inserted_id,
            "title": "B-Tree Indexing & ESR",
            "difficulty": "Intermediate",
            "order": 1,
            "created_at": now,
            "updated_at": now,
        }
    )
    db.interview_questions.insert_many(
        [
            {
                "prompt": "Compare B-Tree vs Hash indexes for range queries.",
                "category": "Technical",
                "difficulty": "Intermediate",
                "expected_keywords": ["range", "btree", "equality", "scan"],
                "created_at": now,
            },
            {
                "prompt": "How would you debug slow SQL JOIN latency in production?",
                "category": "Technical",
                "difficulty": "Intermediate",
                "expected_keywords": ["explain", "index", "cardinality", "join"],
                "created_at": now,
            },
        ]
    )

    yield app.test_client()


def _login(client, url: str, email: str, password: str) -> str:
    res = client.post(url, json={"email": email, "password": password})
    assert res.status_code == 200, res.get_json()
    return res.get_json()["data"]["access_token"]


def test_proctoring_violations_and_student_360(client):
    stu_tok = _login(client, "/api/v1/auth/login", "kiran.patel@student.edu", "TestStu#1")
    inst_tok = _login(client, "/api/v1/auth/admin/login", "meera.rao@cognifypath.edu", "TestInst#1")

    me_res = client.get("/api/v1/auth/session", headers={"Authorization": f"Bearer {stu_tok}"})
    stu_id = me_res.get_json()["data"]["user"]["id"]

    # Student starts proctored session
    sess_res = client.post(
        "/api/v1/proctoring/sessions/start",
        headers={"Authorization": f"Bearer {stu_tok}"},
        json={"assessment_type": "quiz", "assessment_title": "SQL Check", "reference_id": "quiz_sql_101", "camera_verified": True},
    )
    assert sess_res.status_code == 201
    proc_sess_id = sess_res.get_json()["data"]["session"]["id"]

    # Record violation via dedicated endpoint
    v_res = client.post(
        "/api/v1/proctoring/violations",
        headers={"Authorization": f"Bearer {stu_tok}"},
        json={
            "student_id": stu_id,
            "assessment_id": "quiz_sql_101",
            "violation_type": "tab_switch",
            "timestamp": "2026-12-03T10:15:30Z",
            "session_id": proc_sess_id,
        },
    )
    assert v_res.status_code == 201
    v_data = v_res.get_json()["data"]
    assert v_data["violation"]["violation_type"] == "tab_switch"
    assert v_data["violation"]["assessment_id"] == "quiz_sql_101"
    assert v_data["session"]["violation_count"] == 1

    # Instructor accesses violation logs & Student 360 A-to-Z dossier
    logs_res = client.get(
        f"/api/v1/proctoring/violations?student_id={stu_id}",
        headers={"Authorization": f"Bearer {inst_tok}"},
    )
    assert logs_res.status_code == 200
    assert logs_res.get_json()["data"]["total"] >= 1

    dir_res = client.get("/api/v1/admin/students", headers={"Authorization": f"Bearer {inst_tok}"})
    assert dir_res.status_code == 200
    assert dir_res.get_json()["data"]["students"][0]["summary"]["violations_count"] >= 1

    ov_res = client.get(f"/api/v1/admin/students/{stu_id}/overview", headers={"Authorization": f"Bearer {inst_tok}"})
    assert ov_res.status_code == 200
    ov = ov_res.get_json()["data"]
    assert ov["student"]["email"] == "kiran.patel@student.edu"
    assert len(ov["proctoring_violations"]) >= 1
    assert "domain_radar" in ov["analytics_series"]

    # Update profile & trigger action
    upd_res = client.put(
        f"/api/v1/admin/students/{stu_id}",
        headers={"Authorization": f"Bearer {inst_tok}"},
        json={"semester": "Semester 3", "skills": ["Python", "SQL", "MongoDB"]},
    )
    assert upd_res.status_code == 200
    assert upd_res.get_json()["data"]["student"]["semester"] == "Semester 3"

    act_res = client.post(
        f"/api/v1/admin/students/{stu_id}/actions",
        headers={"Authorization": f"Bearer {inst_tok}"},
        json={"action": "recompute_ml"},
    )
    assert act_res.status_code == 200
    assert "prediction" in act_res.get_json()["data"]["ml_intelligence"]


def test_gmail_mail_rbac_calendar_search_and_cohorts(client):
    stu_tok = _login(client, "/api/v1/auth/login", "kiran.patel@student.edu", "TestStu#1")
    inst_tok = _login(client, "/api/v1/auth/admin/login", "meera.rao@cognifypath.edu", "TestInst#1")

    # Student blocked from bulk broadcast
    blocked_broadcast = client.post(
        "/api/v1/mail/send",
        headers={"Authorization": f"Bearer {stu_tok}"},
        json={"broadcast_group": "all_students", "subject": "Spam", "body": "Hi everyone"},
    )
    assert blocked_broadcast.status_code == 403

    # Student mails Instructor
    send_res = client.post(
        "/api/v1/mail/send",
        headers={"Authorization": f"Bearer {stu_tok}"},
        json={"to_emails": ["meera.rao@cognifypath.edu"], "subject": "Question on B-Tree Lab", "body": "Could you review step 2?"},
    )
    assert send_res.status_code == 201
    msg = send_res.get_json()["data"]["message"]
    thread_id = msg["thread_id"]

    # Instructor sees unread mail & replies
    inst_inbox = client.get("/api/v1/mail/messages?folder=inbox", headers={"Authorization": f"Bearer {inst_tok}"})
    assert inst_inbox.status_code == 200
    assert inst_inbox.get_json()["data"]["counts"]["inbox_unread"] >= 1

    thr_res = client.get(f"/api/v1/mail/threads/{thread_id}", headers={"Authorization": f"Bearer {inst_tok}"})
    assert thr_res.status_code == 200
    assert len(thr_res.get_json()["data"]["messages"]) == 1

    # Calendar create & fetch + Quick search
    cal_create = client.post(
        "/api/v1/calendar/events",
        headers={"Authorization": f"Bearer {stu_tok}"},
        json={"title": "B-Tree Revision Sprint", "start_date": "2026-12-10", "time_label": "06:00 PM", "category": "study"},
    )
    assert cal_create.status_code == 201

    cal_list = client.get("/api/v1/calendar/events", headers={"Authorization": f"Bearer {stu_tok}"})
    assert cal_list.status_code == 200
    assert any(ev["title"] == "B-Tree Revision Sprint" for ev in cal_list.get_json()["data"]["events"])

    search_res = client.get("/api/v1/search?q=Database", headers={"Authorization": f"Bearer {stu_tok}"})
    assert search_res.status_code == 200
    assert len(search_res.get_json()["data"]["results"]) >= 1

    # Structured Study Group with channels, pinned resource, and session
    grp_res = client.post(
        "/api/v1/community/groups",
        headers={"Authorization": f"Bearer {stu_tok}"},
        json={"name": "DB Internals Guild", "topic": "Indexing", "course_title": "Database Internals"},
    )
    assert grp_res.status_code == 201
    gid = grp_res.get_json()["data"]["group"]["id"]

    doubt_res = client.post(
        f"/api/v1/community/groups/{gid}/messages",
        headers={"Authorization": f"Bearer {stu_tok}"},
        json={"channel": "doubts", "text": "Why do B+Trees store values only in leaf pages?"},
    )
    assert doubt_res.status_code == 201

    res_pin = client.post(
        f"/api/v1/community/groups/{gid}/resources",
        headers={"Authorization": f"Bearer {stu_tok}"},
        json={"title": "B+Tree Complexity Note", "kind": "note", "content": "Search is O(log_B N) disk reads."},
    )
    assert res_pin.status_code == 201

    sess_pin = client.post(
        f"/api/v1/community/groups/{gid}/sessions",
        headers={"Authorization": f"Bearer {stu_tok}"},
        json={"title": "Leaf Split Walkthrough", "scheduled_date": "2026-12-12", "time_label": "08:00 PM"},
    )
    assert sess_pin.status_code == 201


def test_conversational_interview_greeting_closing_and_report(client):
    stu_tok = _login(client, "/api/v1/auth/login", "kiran.patel@student.edu", "TestStu#1")
    start_res = client.post(
        "/api/v1/interviews/start",
        headers={"Authorization": f"Bearer {stu_tok}"},
        json={"category": "Technical", "difficulty": "Intermediate", "role_focus": "Backend Engineer", "question_count": 2},
    )
    assert start_res.status_code == 201
    session = start_res.get_json()["data"]["session"]
    assert session["greeting"]
    assert len(session["questions"]) == 2

    sid = session.get("id") or session["_id"]
    for idx, q in enumerate(session["questions"]):
        ans_res = client.post(
            f"/api/v1/interviews/{sid}/answer",
            headers={"Authorization": f"Bearer {stu_tok}"},
            json={
                "question_id": q["question_id"],
                "answer_text": f"Round {idx+1}: For range queries a B-Tree maintains sorted keys so sequential scans are fast, and EXPLAIN ANALYZE verifies index cardinality and join cost.",
            },
        )
        assert ans_res.status_code == 200
        session = ans_res.get_json()["data"]["session"]

    assert session["status"] == "completed"
    assert session["caring_closing"]
    assert session["final_report"]["overall_grade"]
    assert len(session["final_report"]["recommendations"]) >= 1
