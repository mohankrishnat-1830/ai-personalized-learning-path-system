import os

import pytest
from bson import ObjectId

from app import create_app
from app.config import Config
from app.extensions import get_db
from app.models.user_model import utc_now
from app.utils.security import generate_jwt_token, hash_password


class FlowTestConfig(Config):
    TESTING = True
    FLASK_ENV = "testing"
    MONGO_DB_NAME = os.getenv("TEST_MONGO_DB_NAME", "ai_based_learning_path_system_test_flow")


@pytest.fixture(scope="module")
def ctx():
    app = create_app(FlowTestConfig)
    db = get_db()
    for col in (
        "users",
        "user_sessions",
        "courses",
        "topics",
        "enrollments",
        "progress",
        "coding_problems",
        "coding_submissions",
        "interview_questions",
        "interview_sessions",
        "proctoring_sessions",
        "proctoring_events",
        "audit_logs",
        "notifications",
    ):
        db[col].delete_many({})

    now = utc_now()
    ids = db.users.insert_many(
        [
            {
                "full_name": "Faculty Admin",
                "email": "flow.admin@cognifypath.edu",
                "password_hash": hash_password("AdminPass123"),
                "role": "admin",
                "is_active": True,
                "is_verified": True,
                "created_at": now,
                "updated_at": now,
            },
            {
                "full_name": "Flow Student",
                "email": "flow.student@cognifypath.edu",
                "password_hash": hash_password("StudentPass123"),
                "role": "student",
                "is_active": True,
                "is_verified": True,
                "created_at": now,
                "updated_at": now,
            },
        ]
    ).inserted_ids

    course_id = db.courses.insert_one(
        {
            "title": "Algorithms Track",
            "slug": "algo-track-flow",
            "category": "Computer Science",
            "difficulty": "Intermediate",
            "description": "Topic-linked coding & lecture track.",
            "is_published": True,
            "created_at": now,
            "updated_at": now,
        }
    ).inserted_id
    topic_id = db.topics.insert_one(
        {
            "course_id": course_id,
            "title": "Prefix & Array Fundamentals",
            "difficulty": "Beginner",
            "order": 1,
            "created_at": now,
            "updated_at": now,
        }
    ).inserted_id
    db.enrollments.insert_one(
        {
            "user_id": ids[1],
            "course_id": course_id,
            "progress_percentage": 0,
            "status": "in_progress",
            "created_at": now,
            "updated_at": now,
        }
    )

    problem_id = db.coding_problems.insert_one(
        {
            "title": "Sum Two Numbers",
            "topic": "Basics",
            "difficulty": "Easy",
            "problem_mode": "code",
            "course_id": course_id,
            "topic_id": topic_id,
            "supported_languages": ["python"],
            "test_cases": [
                {"input": "4 5", "expected_output": "9", "is_hidden": False},
                {"input": "10 20", "expected_output": "30", "is_hidden": True},
            ],
            "created_at": now,
            "updated_at": now,
        }
    ).inserted_id
    db.interview_questions.insert_many(
        [
            {
                "prompt": "Explain database indexing trade-offs.",
                "category": "Technical",
                "difficulty": "Intermediate",
                "expected_keywords": ["index", "latency"],
                "created_at": now,
            },
            {
                "prompt": "Describe how you would scale a read-heavy service.",
                "category": "Technical",
                "difficulty": "Intermediate",
                "expected_keywords": ["cache", "replica"],
                "created_at": now,
            },
        ]
    )

    with app.app_context():
        admin_h = {"Authorization": f"Bearer {generate_jwt_token(str(ids[0]), 'admin', 'flow.admin@cognifypath.edu')}"}
        stu_h = {"Authorization": f"Bearer {generate_jwt_token(str(ids[1]), 'student', 'flow.student@cognifypath.edu')}"}
    with app.test_client() as client:
        yield {
            "client": client,
            "admin": admin_h,
            "student": stu_h,
            "problem_id": str(problem_id),
            "course_id": str(course_id),
            "topic_id": str(topic_id),
            "db": db,
        }


def test_run_code_only_checks_visible_cases_and_persists_nothing(ctx):
    c, db = ctx["client"], ctx["db"]
    before = db.coding_submissions.count_documents({})
    res = c.post(
        f"/api/v1/coding/problems/{ctx['problem_id']}/run",
        json={"language": "python", "code": "a, b = map(int, input().split())\nprint(a + b)"},
        headers=ctx["student"],
    )
    assert res.status_code == 200
    run = res.get_json()["data"]["run"]
    assert run["mode"] == "dry_run"
    assert run["total_cases"] == 1  # hidden case excluded
    assert run["passed_all"] is True
    assert db.coding_submissions.count_documents({}) == before


def test_submit_assessment_grades_all_cases_and_persists(ctx):
    c, db = ctx["client"], ctx["db"]
    res = c.post(
        f"/api/v1/coding/problems/{ctx['problem_id']}/submit",
        json={"language": "python", "code": "a, b = map(int, input().split())\nprint(a + b)"},
        headers=ctx["student"],
    )
    assert res.status_code in (200, 201)
    sub = res.get_json()["data"]["submission"]
    assert sub["total_cases"] == 2
    assert sub["passed_all"] is True
    assert db.coding_submissions.count_documents({}) == 1


def test_interview_tts_response_shape_is_stable(ctx):
    res = ctx["client"].post("/api/v1/interviews/tts", json={"text": "Hello candidate"}, headers=ctx["student"])
    assert res.status_code == 200
    data = res.get_json()["data"]
    assert set(("ok", "audio_b64", "mime_type", "source")).issubset(data.keys())


def test_admin_can_review_completed_interview_and_it_persists(ctx):
    c, db = ctx["client"], ctx["db"]
    start = c.post(
        "/api/v1/interviews/start",
        json={"category": "Technical", "difficulty": "Intermediate", "role_focus": "SWE", "question_count": 2},
        headers=ctx["student"],
    )
    assert start.status_code == 201
    session = start.get_json()["data"]["session"]
    sid = session.get("id") or session["_id"]
    for q in session["questions"]:
        ans = c.post(
            f"/api/v1/interviews/{sid}/answer",
            json={
                "question_id": q["question_id"],
                "answer_text": "I would add an index and a cache to cut latency, using a read replica for scale.",
            },
            headers=ctx["student"],
        )
        assert ans.status_code == 200
        session = ans.get_json()["data"]["session"]
    assert session["status"] == "completed"
    report = session["final_report"]
    assert set(("communication", "technical_knowledge", "confidence", "relevance")).issubset(
        report["pillars"].keys()
    )
    assert isinstance(report["strengths"], list)
    assert isinstance(report["priority_gaps"], list)
    assert isinstance(report["ml_readiness_impact"], str)
    for rec in report.get("recommendations", []):
        assert rec.get("action_path", "").startswith("/student/")
        assert rec.get("action_path") not in ("/student/interview", "/student/learning-path", "/student/recommendations")

    listing = c.get("/api/v1/admin/interviews/sessions", headers=ctx["admin"])
    assert listing.status_code == 200
    assert any((s.get("_id") or s.get("id")) == sid for s in listing.get_json()["data"]["sessions"])

    review = c.post(
        f"/api/v1/admin/interviews/sessions/{sid}/review",
        json={"decision": "approve", "review_notes": "Solid answers.", "score_override": 88},
        headers=ctx["admin"],
    )
    assert review.status_code == 200
    stored = db.interview_sessions.find_one({"_id": ObjectId(sid)})
    assert stored["faculty_review"]["decision"] == "approve"
    assert stored["final_score"] == 88.0

    bad = c.post(
        f"/api/v1/admin/interviews/sessions/{sid}/review",
        json={"decision": "nonsense"},
        headers=ctx["admin"],
    )
    assert bad.status_code == 400
    denied = c.post(
        f"/api/v1/admin/interviews/sessions/{sid}/review",
        json={"decision": "approve"},
        headers=ctx["student"],
    )
    assert denied.status_code == 403


def test_coding_problems_enriched_and_scoped_by_topic(ctx):
    res = ctx["client"].get(
        f"/api/v1/coding/problems?topic_id={ctx['topic_id']}",
        headers=ctx["student"],
    )
    assert res.status_code == 200
    probs = res.get_json()["data"]["problems"]
    assert len(probs) == 1
    assert probs[0]["course_title"] == "Algorithms Track"
    assert probs[0]["topic_title"] == "Prefix & Array Fundamentals"


def test_video_watch_percentage_incremental_and_unlock(ctx):
    res_mid = ctx["client"].post(
        "/api/v1/progress/video-complete",
        json={
            "course_id": ctx["course_id"],
            "topic_id": ctx["topic_id"],
            "watch_percentage": 40,
            "playback_rate": 1.25,
        },
        headers=ctx["student"],
    )
    assert res_mid.status_code == 200
    d_mid = res_mid.get_json()["data"]
    assert d_mid["watch_percentage"] == 40.0
    assert d_mid["video_completed"] is False

    res_done = ctx["client"].post(
        "/api/v1/progress/video-complete",
        json={
            "course_id": ctx["course_id"],
            "topic_id": ctx["topic_id"],
            "watch_percentage": 92,
            "playback_rate": 1.5,
        },
        headers=ctx["student"],
    )
    assert res_done.status_code == 200
    d_done = res_done.get_json()["data"]
    assert d_done["watch_percentage"] == 92.0
    assert d_done["video_completed"] is True
