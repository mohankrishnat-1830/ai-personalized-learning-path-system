import io
import os
import pytest
from bson import ObjectId
from app import create_app
from app.config import Config
from app.extensions import get_db
from app.models.user_model import utc_now
from app.utils.security import hash_password


class CourseMgmtTestConfig(Config):
    TESTING = True
    FLASK_ENV = "testing"
    MONGO_DB_NAME = os.getenv("TEST_MONGO_DB_NAME", "ai_based_learning_path_system_test_cm")


@pytest.fixture(scope="module")
def ctx():
    app = create_app(CourseMgmtTestConfig)
    db = get_db()
    cols = (
        "users",
        "courses",
        "modules",
        "topics",
        "videos",
        "pdfs",
        "quizzes",
        "questions",
        "quiz_results",
        "topic_performance",
        "coding_problems",
        "coding_submissions",
        "mock_tests",
        "mock_test_attempts",
        "interview_questions",
        "interview_sessions",
        "interview_triggers",
        "course_completion_assignments",
        "course_reviews",
        "content_recommendations",
        "enrollments",
        "progress",
        "certificates",
        "notifications",
        "audit_logs",
    )
    for col in cols:
        db[col].delete_many({})

    now = utc_now()
    db.users.insert_many(
        [
            {
                "full_name": "Course Admin",
                "email": "cmadmin@cognifypath.edu",
                "password_hash": hash_password("AdminPass123"),
                "role": "admin",
                "is_active": True,
                "is_verified": True,
                "created_at": now,
                "updated_at": now,
            },
            {
                "full_name": "Course Student",
                "email": "cmstudent@cognifypath.edu",
                "password_hash": hash_password("StudentPass123"),
                "role": "student",
                "is_active": True,
                "is_verified": True,
                "skills": ["Python"],
                "created_at": now,
                "updated_at": now,
            },
        ]
    )

    with app.test_client() as c:
        a_login = c.post("/api/v1/auth/admin/login", json={"email": "cmadmin@cognifypath.edu", "password": "AdminPass123"})
        s_login = c.post("/api/v1/auth/login", json={"email": "cmstudent@cognifypath.edu", "password": "StudentPass123"})
        yield {
            "client": c,
            "db": db,
            "admin": {"Authorization": f"Bearer {a_login.get_json()['data']['access_token']}"},
            "student": {"Authorization": f"Bearer {s_login.get_json()['data']['access_token']}"},
        }

    for col in cols:
        db[col].delete_many({})


def test_banner_upload_difficulty_ordering_checkpoints_staged_finals_and_recommender(ctx):
    c, db = ctx["client"], ctx["db"]

    # 1. Create courses across Easy, Medium, Advanced with explicit display_order
    created_ids = {}
    specs = [
        ("Advanced Distributed Systems", "Advanced", 1),
        ("Easy Python Second", "Easy", 2),
        ("Easy Python First", "Easy", 1),
        ("Medium Data Structures", "Medium", 1),
    ]
    for title, diff, order in specs:
        res = c.post(
            "/api/v1/admin/courses",
            json={
                "title": title,
                "category": "Computer Science",
                "difficulty": diff,
                "display_order": order,
                "short_description": f"Short {title}",
                "description": f"Full description for {title}",
                "learning_objectives": ["Master fundamentals", "Pass assessments"],
                "prerequisites": ["Basic logic"],
                "final_assessment_config": {
                    "mock_quiz": {"enabled": True, "question_count": 2, "passing_score": 50, "time_limit_minutes": 15},
                    "mock_coding": {"enabled": False, "problem_count": 1, "passing_score": 60},
                    "ai_interview": {"enabled": False, "question_count": 2, "passing_score": 60},
                    "certificate_enabled": True,
                },
                "status": "published",
            },
            headers=ctx["admin"],
        )
        assert res.status_code == 201
        created_ids[title] = res.get_json()["data"]["course"]["_id"]

    # 2. Upload valid PNG banner and reject invalid SVG/text file
    valid_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    up_ok = c.post(
        f"/api/v1/admin/courses/{created_ids['Easy Python First']}/banner",
        data={"kind": "banner", "file": (io.BytesIO(valid_png), "python_banner.png")},
        content_type="multipart/form-data",
        headers=ctx["admin"],
    )
    assert up_ok.status_code == 201
    banner_url = up_ok.get_json()["data"]["url"]
    assert banner_url.startswith("/api/v1/uploads/banners/")

    up_bad = c.post(
        f"/api/v1/admin/courses/{created_ids['Easy Python First']}/banner",
        data={"kind": "banner", "file": (io.BytesIO(b"<svg></svg>"), "bad.svg")},
        content_type="multipart/form-data",
        headers=ctx["admin"],
    )
    assert up_bad.status_code == 400

    # Verify uploaded banner is served safely
    served = c.get(banner_url)
    assert served.status_code == 200
    assert served.data.startswith(b"\x89PNG\r\n\x1a\n")

    # 3. Verify student discovery orders Easy (order 1, 2) -> Medium -> Advanced & includes banner_url
    cat = c.get("/api/v1/courses", headers=ctx["student"])
    assert cat.status_code == 200
    data = cat.get_json()["data"]
    titles = [x["title"] for x in data["courses"]]
    assert titles == [
        "Easy Python First",
        "Easy Python Second",
        "Medium Data Structures",
        "Advanced Distributed Systems",
    ]
    assert data["courses"][0]["banner_url"] == banner_url
    assert data["courses"][0]["rating"] is None
    assert len(data["sections"]["easy"]) == 2
    assert len(data["sections"]["medium"]) == 1
    assert len(data["sections"]["advanced"]) == 1

    # 4. Build 2 modules on Easy Python First: M1 (with mandatory quiz checkpoint) & M2
    cid = created_ids["Easy Python First"]
    m1 = c.post("/api/v1/admin/modules", json={"course_id": cid, "title": "Module 1", "order": 1}, headers=ctx["admin"]).get_json()["data"]["module"]
    m2 = c.post("/api/v1/admin/modules", json={"course_id": cid, "title": "Module 2", "order": 2}, headers=ctx["admin"]).get_json()["data"]["module"]

    # Module 1 checkpoint quiz
    mod_qz = c.post(
        "/api/v1/admin/quizzes",
        json={"course_id": cid, "module_id": m1["_id"], "scope": "module", "title": "M1 Checkpoint Quiz", "passing_score": 50},
        headers=ctx["admin"],
    ).get_json()["data"]["quiz"]
    c.post(
        f"/api/v1/admin/quizzes/{mod_qz['_id']}/questions",
        json={"prompt": "2 + 2 equals?", "options": ["3", "4"], "correct_option_index": 1, "explanation": "Basic math"},
        headers=ctx["admin"],
    )
    c.put(
        f"/api/v1/admin/modules/{m1['_id']}",
        json={"checkpoint_config": {"mode": "quiz", "mandatory": True, "passing_score": 50, "quiz_id": mod_qz["_id"]}},
        headers=ctx["admin"],
    )

    # Topic 1 with 1 mandatory reading, 1 video, 1 quiz, 1 optional resource
    t1 = c.post(
        "/api/v1/admin/topics",
        json={
            "course_id": cid,
            "module_id": m1["_id"],
            "title": "Python Functions",
            "study_notes": "Functions accept parameters and return values.",
            "activities": [
                {"id": "act_read_1", "type": "reading", "title": "Function Notes", "order": 1, "mandatory": True, "content": "def f(x): return x"},
                {"id": "act_vid_1", "type": "video", "title": "Functions Video", "order": 2, "mandatory": True, "url": "https://www.youtube.com/watch?v=oBt53YbR9Kk", "concept_tag": "Function Parameters"},
                {"id": "act_opt_1", "type": "resource", "title": "Optional Extra PDF", "order": 3, "mandatory": False, "url": "https://example.org/notes.pdf"},
            ],
        },
        headers=ctx["admin"],
    ).get_json()["data"]["topic"]
    t1_qz = c.post(
        "/api/v1/admin/quizzes",
        json={"course_id": cid, "module_id": m1["_id"], "topic_id": t1["_id"], "scope": "topic", "title": "Functions Quiz", "passing_score": 50},
        headers=ctx["admin"],
    ).get_json()["data"]["quiz"]
    t1_q = c.post(
        f"/api/v1/admin/quizzes/{t1_qz['_id']}/questions",
        json={"prompt": "Which keyword defines a function?", "options": ["func", "def"], "correct_option_index": 1, "explanation": "def"},
        headers=ctx["admin"],
    ).get_json()["data"]["question"]

    t2 = c.post(
        "/api/v1/admin/topics",
        json={"course_id": cid, "module_id": m2["_id"], "title": "Advanced Decorators", "activities": [{"id": "act_read_2", "type": "reading", "title": "Decorators", "order": 1, "mandatory": True, "content": "Wrappers"}]},
        headers=ctx["admin"],
    ).get_json()["data"]["topic"]

    # Enroll student -> M2 must initially be locked
    assert c.post(f"/api/v1/courses/{cid}/enroll", headers=ctx["student"]).status_code == 201
    det_init = c.get(f"/api/v1/courses/{cid}", headers=ctx["student"]).get_json()["data"]
    assert det_init["modules"][0]["is_locked"] is False
    assert det_init["modules"][1]["is_locked"] is True

    # Student watches video 100%, completes mandatory reading, but FAILS Functions Quiz (0%)
    c.post("/api/v1/progress/video-complete", json={"course_id": cid, "topic_id": t1["_id"], "watch_percentage": 100, "playback_rate": 1.0}, headers=ctx["student"])
    c.post("/api/v1/progress/activity-complete", json={"course_id": cid, "topic_id": t1["_id"], "activity_id": "act_read_1", "status": "completed"}, headers=ctx["student"])
    c.post(f"/api/v1/quizzes/{t1_qz['_id']}/submit", json={"answers": {t1_q["_id"]: 0}, "time_spent_seconds": 30}, headers=ctx["student"])

    # 5. Recommender must recognize video watched + low quiz accuracy -> NOT mastered!
    rec_res = c.get("/api/v1/ai/content-recommendations", headers=ctx["student"])
    assert rec_res.status_code == 200
    rec_data = rec_res.get_json()["data"]
    assert len(rec_data["recommended_videos"]) >= 1
    assert rec_data["weak_concepts"][0]["concept"] == "Python Functions"
    assert rec_data["weak_concepts"][0]["mastery_level"] == "Low"
    assert len(rec_data["practice_questions"]) >= 1
    assert "correct_option_index" not in rec_data["practice_questions"][0]

    # Pass M1 checkpoint quiz -> M2 unlocks! (optional act_opt_1 NOT completed, doesn't block!)
    mod_q_doc = db.questions.find_one({"quiz_id": ObjectId(mod_qz["_id"])})
    c.post(f"/api/v1/quizzes/{mod_qz['_id']}/submit", json={"answers": {str(mod_q_doc["_id"]): 1}, "time_spent_seconds": 20}, headers=ctx["student"])
    det_after_m1 = c.get(f"/api/v1/courses/{cid}", headers=ctx["student"]).get_json()["data"]
    assert det_after_m1["modules"][0]["checkpoint_status"]["passed"] is True
    assert det_after_m1["modules"][1]["is_locked"] is False

    # Complete M2 reading -> course reaches 100%, auto-assigns Final Mock Quiz, skips disabled Mock Coding & AI Interview
    c.post("/api/v1/progress/activity-complete", json={"course_id": cid, "topic_id": t2["_id"], "activity_id": "act_read_2", "status": "completed"}, headers=ctx["student"])
    det_done = c.get(f"/api/v1/courses/{cid}", headers=ctx["student"]).get_json()["data"]
    assert det_done["progress"]["completion_percentage"] == 100.0
    stages = {s["key"]: s for s in det_done["final_assessment_stages"]}
    assert stages["final_mock_quiz"]["status"] == "available"
    assert stages["final_mock_coding"]["status"] == "skipped"
    assert stages["ai_interview"]["status"] == "skipped"

    # Complete Final Mock Quiz -> Certificate unlocks and issues!
    mock_id = stages["final_mock_quiz"]["mock_test_id"]
    mock_doc = db.mock_tests.find_one({"_id": ObjectId(mock_id)})
    mock_ans = {q["id"]: q["correct_option_index"] for q in mock_doc["questions"]}
    c.post(f"/api/v1/mock-tests/{mock_id}/submit", json={"answers": mock_ans, "time_spent_seconds": 40}, headers=ctx["student"])

    cert_res = c.post(f"/api/v1/courses/{cid}/certificate", headers=ctx["student"])
    assert cert_res.status_code == 201
    assert cert_res.get_json()["data"]["certificate"]["credential_code"].startswith("COG-CERT-")

    # 6. Admin Analytics reflects real counts
    an_res = c.get("/api/v1/analytics/admin", headers=ctx["admin"])
    assert an_res.status_code == 200
    cs = an_res.get_json()["data"]["course_summary"]
    assert cs["total_courses"] == 4
    assert cs["by_difficulty"] == {"easy": 2, "medium": 1, "advanced": 1}
