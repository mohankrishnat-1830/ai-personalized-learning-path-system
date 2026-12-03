import os
import uuid
import pytest
from app import create_app
from app.config import Config
from app.extensions import get_db
from app.models.user_model import utc_now
from app.utils.security import hash_password


class Phase2TestConfig(Config):
    TESTING = True
    FLASK_ENV = "testing"
    MONGO_DB_NAME = os.getenv("TEST_MONGO_DB_NAME", "ai_based_learning_path_system_test_p2")


@pytest.fixture(scope="module")
def client():
    app = create_app(Phase2TestConfig)
    db = get_db()
    collections = (
        "users",
        "courses",
        "topics",
        "videos",
        "pdfs",
        "quizzes",
        "questions",
        "quiz_results",
        "topic_performance",
        "enrollments",
        "progress",
        "notifications",
        "audit_logs",
    )
    for col in collections:
        db[col].delete_many({})

    now = utc_now()
    db.users.insert_one(
        {
            "full_name": "Admin Tester",
            "email": "p2admin@cognifypath.edu",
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

    for col in collections:
        db[col].delete_many({})


def test_full_lms_course_progress_quiz_and_notifications_flow(client):
    # 1. Admin login
    admin_res = client.post(
        "/api/v1/auth/admin/login",
        json={"email": "p2admin@cognifypath.edu", "password": "AdminPass123"},
    )
    assert admin_res.status_code == 200
    admin_token = admin_res.get_json()["data"]["access_token"]
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    # 2. Student registration
    student_email = f"p2_{uuid.uuid4().hex[:8]}@university.edu"
    stu_res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Kiran Patel",
            "email": student_email,
            "password": "Password123",
        },
    )
    assert stu_res.status_code == 201
    stu_token = stu_res.get_json()["data"]["access_token"]
    stu_headers = {"Authorization": f"Bearer {stu_token}"}

    # 3. Student cannot create course (RBAC)
    rbac_res = client.post(
        "/api/v1/admin/courses",
        headers=stu_headers,
        json={"title": "Unauthorized Course"},
    )
    assert rbac_res.status_code == 403

    # 4. Admin creates course, topic, video resource, quiz, and 2 questions
    c_res = client.post(
        "/api/v1/admin/courses",
        headers=admin_headers,
        json={
            "title": "Operating Systems Internals",
            "category": "Core Computer Science",
            "difficulty": "Intermediate",
            "description": "Processes, scheduling, and virtual memory.",
        },
    )
    assert c_res.status_code == 201
    course_id = c_res.get_json()["data"]["course"]["_id"]

    t_res = client.post(
        "/api/v1/admin/topics",
        headers=admin_headers,
        json={
            "course_id": course_id,
            "title": "CPU Scheduling Algorithms",
            "summary": "FCFS, SJF, and Round Robin.",
            "estimated_minutes": 45,
        },
    )
    assert t_res.status_code == 201
    topic_id = t_res.get_json()["data"]["topic"]["_id"]

    r_res = client.post(
        "/api/v1/admin/resources",
        headers=admin_headers,
        json={
            "resource_type": "video",
            "course_id": course_id,
            "topic_id": topic_id,
            "title": "Round Robin Quantum Lecture",
            "url": "https://www.youtube.com/embed/dQw4w9WgXcQ",
            "duration_minutes": 20,
        },
    )
    assert r_res.status_code == 201

    qz_res = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={
            "course_id": course_id,
            "topic_id": topic_id,
            "title": "CPU Scheduling Quiz",
            "time_limit_minutes": 10,
        },
    )
    assert qz_res.status_code == 201
    quiz_id = qz_res.get_json()["data"]["quiz"]["_id"]

    q1 = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "prompt": "Which scheduler gives minimum average waiting time for non-preemptive jobs?",
            "options": ["FCFS", "SJF", "Round Robin"],
            "correct_option_index": 1,
            "explanation": "Shortest Job First minimizes average waiting time.",
        },
    )
    assert q1.status_code == 201
    q1_id = q1.get_json()["data"]["question"]["_id"]

    q2 = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "prompt": "Which scheduling algorithm relies on a fixed time quantum?",
            "options": ["Round Robin", "FIFO", "LIFO"],
            "correct_option_index": 0,
            "explanation": "Round Robin rotates tasks after each time quantum.",
        },
    )
    assert q2.status_code == 201
    q2_id = q2.get_json()["data"]["question"]["_id"]

    # 5. Student browses courses, enrolls, and blocks duplicate enrollment
    browse_res = client.get("/api/v1/courses?search=Operating", headers=stu_headers)
    assert browse_res.status_code == 200
    assert len(browse_res.get_json()["data"]["courses"]) == 1

    enr_res = client.post(f"/api/v1/courses/{course_id}/enroll", headers=stu_headers)
    assert enr_res.status_code == 201

    dup_enr = client.post(f"/api/v1/courses/{course_id}/enroll", headers=stu_headers)
    assert dup_enr.status_code == 409

    # 6. Student marks topic complete -> reaches 100% completion in MongoDB
    prog_res = client.post(
        "/api/v1/progress/update",
        headers=stu_headers,
        json={"course_id": course_id, "topic_id": topic_id, "completed": True, "minutes_spent": 30},
    )
    assert prog_res.status_code == 200
    assert prog_res.get_json()["data"]["completion_percentage"] == 100.0
    assert prog_res.get_json()["data"]["status"] == "completed"

    # 7. Student loads quiz (answers stripped) and submits answers (1 right, 1 wrong = 50%)
    get_qz = client.get(f"/api/v1/quizzes/{quiz_id}", headers=stu_headers)
    assert get_qz.status_code == 200
    for q in get_qz.get_json()["data"]["questions"]:
        assert "correct_option_index" not in q

    sub_res = client.post(
        f"/api/v1/quizzes/{quiz_id}/submit",
        headers=stu_headers,
        json={"answers": {q1_id: 1, q2_id: 2}, "time_spent_seconds": 65},
    )
    assert sub_res.status_code == 201
    sub_data = sub_res.get_json()["data"]
    assert sub_data["score"] == 1
    assert sub_data["total_marks"] == 2
    assert sub_data["accuracy"] == 50.0

    # 8. Topic performance recorded in MongoDB
    tp_res = client.get("/api/v1/progress/topics", headers=stu_headers)
    assert tp_res.status_code == 200
    assert len(tp_res.get_json()["data"]["topics"]) == 1
    assert tp_res.get_json()["data"]["topics"][0]["accuracy"] == 50.0

    # 9. Admin broadcasts notification -> student reads and marks all read
    b_res = client.post(
        "/api/v1/admin/notifications/broadcast",
        headers=admin_headers,
        json={"title": "Midterm Schedule", "message": "Operating Systems quiz opens this Friday."},
    )
    assert b_res.status_code == 201
    assert b_res.get_json()["data"]["recipients"] >= 1

    notif_res = client.get("/api/v1/notifications", headers=stu_headers)
    assert notif_res.status_code == 200
    assert notif_res.get_json()["data"]["unread_count"] >= 1

    read_res = client.put("/api/v1/notifications/read-all", headers=stu_headers)
    assert read_res.status_code == 200
