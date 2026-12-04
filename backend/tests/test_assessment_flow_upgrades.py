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
        "modules",
        "course_modules",
        "course_completion_assignments",
        "mock_tests",
        "interview_triggers",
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


def test_course_banner_difficulty_ordering_and_completion_auto_assign(ctx):
    c, db = ctx["client"], ctx["db"]

    # Admin creates Easy, Advanced, and Moderate courses under "Systems" to test Easy -> Moderate -> Advanced sort
    for title, slug, diff, banner in [
        ("Systems Mastery", "sys-adv", "Advanced", "rose-advanced"),
        ("Systems Basics", "sys-easy", "Easy", "emerald-easy"),
        ("Systems Internals", "sys-mod", "Moderate", "indigo-moderate"),
    ]:
        res = c.post(
            "/api/v1/admin/courses",
            json={
                "title": title,
                "slug": slug,
                "category": "Systems",
                "difficulty": diff,
                "banner_theme": banner,
                "description": f"{title} structured course.",
                "instructor": "Prof. Test",
                "is_published": True,
                "originality_attested": True,
            },
            headers=ctx["admin"],
        )
        assert res.status_code == 201
        created = res.get_json()["data"]["course"]
        assert created["banner_theme"] == banner

    cat_res = c.get("/api/v1/courses?category=Systems&limit=20", headers=ctx["student"])
    assert cat_res.status_code == 200
    sys_courses = cat_res.get_json()["data"]["courses"]
    assert [x["difficulty"] for x in sys_courses] == ["Easy", "Moderate", "Advanced"]

    # Create a full course with Module -> Topic -> 2 Coding Questions (A & B) -> Enroll -> Complete both -> Auto-Assign
    mc_res = c.post(
        "/api/v1/admin/courses",
        json={
            "title": "Python Lab Flow",
            "slug": "python-lab-flow",
            "category": "Programming",
            "difficulty": "Easy",
            "banner_theme": "emerald-easy",
            "description": "Tests multi-problem coding gate and auto-assigned completion.",
            "is_published": True,
            "originality_attested": True,
        },
        headers=ctx["admin"],
    )
    assert mc_res.status_code == 201
    c_obj = mc_res.get_json()["data"]["course"]
    cid = c_obj.get("id") or c_obj["_id"]

    mod_res = c.post(
        "/api/v1/admin/modules",
        json={"course_id": cid, "title": "Module 1", "description": "Core", "order": 1},
        headers=ctx["admin"],
    )
    assert mod_res.status_code == 201
    m_obj = mod_res.get_json()["data"]["module"]
    mid = m_obj.get("id") or m_obj["_id"]

    top_res = c.post(
        "/api/v1/admin/topics",
        json={
            "course_id": cid,
            "module_id": mid,
            "title": "Functions A-Z",
            "difficulty": "Easy",
            "order": 1,
            "originality_attested": True,
        },
        headers=ctx["admin"],
    )
    assert top_res.status_code == 201
    t_obj = top_res.get_json()["data"]["topic"]
    tid = t_obj.get("id") or t_obj["_id"]

    p_ids = []
    for label in ("Code A", "Code B"):
        p_res = c.post(
            "/api/v1/admin/coding-problems",
            json={
                "title": f"Double Input ({label})",
                "description": f"Read an integer for {label} from standard input and print twice its value.",
                "topic": "Functions A-Z",
                "course_id": cid,
                "module_id": mid,
                "topic_id": tid,
                "scope": "topic",
                "difficulty": "Easy",
                "problem_mode": "code",
                "supported_languages": ["python"],
                "test_cases": [{"input": "5", "expected_output": "10", "is_hidden": False}],
            },
            headers=ctx["admin"],
        )
        assert p_res.status_code == 201
        p_obj = p_res.get_json()["data"]["problem"]
        p_ids.append(p_obj.get("id") or p_obj["_id"])

    # Enroll student
    enr = c.post(f"/api/v1/courses/{cid}/enroll", headers=ctx["student"])
    assert enr.status_code in (200, 201)

    # Pass Code A only -> coding step NOT complete yet
    s1 = c.post(
        f"/api/v1/coding/problems/{p_ids[0]}/submit",
        json={"language": "python", "code": "print(int(input()) * 2)"},
        headers=ctx["student"],
    )
    assert s1.status_code == 201
    det1 = c.get(f"/api/v1/courses/{cid}", headers=ctx["student"]).get_json()["data"]
    assert tid not in det1["progress"]["coding_completed_topic_ids"]

    # Pass Code B -> coding step & topic & course reach 100% -> triggers Capstone Lab + Mock Test + AI Interview
    s2 = c.post(
        f"/api/v1/coding/problems/{p_ids[1]}/submit",
        json={"language": "python", "code": "print(int(input()) * 2)"},
        headers=ctx["student"],
    )
    assert s2.status_code == 201

    det2 = c.get(f"/api/v1/courses/{cid}", headers=ctx["student"]).get_json()["data"]
    assert det2["progress"]["completion_percentage"] == 100.0
    assert det2["completion_assignment"] is not None
    assert det2["completion_assignment"]["assigned_mock_test_id"] is not None
    assert det2["completion_assignment"]["assigned_coding_problem_id"] is not None
    assert det2["completion_assignment"]["assigned_interview_trigger_id"] is not None
    assert db.interview_triggers.count_documents({"course_id": ObjectId(cid)}) == 1


def test_ml_engine_hybrid_recommender_and_stacking_metrics(ctx):
    from app.ml.engine import train_and_persist_readiness_model, compute_and_persist_learning_intelligence

    bundle = train_and_persist_readiness_model()
    metrics = bundle["metrics"]
    assert metrics["model_version"] == "2.1-stacking-hybrid"
    assert "cluster_silhouette" in metrics
    assert any(c["algorithm"] == "StackingEnsemble(GBR+RF+HGBR)" for c in metrics["candidates"])

    stu = ctx["db"].users.find_one({"role": "student"})
    intel = compute_and_persist_learning_intelligence(ctx["db"], stu["_id"])
    recs = (intel.get("learning_path") or {}).get("recommended_courses", [])
    assert isinstance(recs, list)
    assert len(recs) >= 1
    assert "algorithm_breakdown" in recs[0]
    assert set(("content_tfidf", "collaborative_knn", "skill_gap", "zpd_fit")).issubset(
        recs[0]["algorithm_breakdown"].keys()
    )


def test_coding_lab_normalization_full_admin_edit_and_sql_comments(ctx):
    c, db = ctx["client"], ctx["db"]

    # 1. Legacy/malformed doc without test_cases array (sample_input/sample_output + list constraints)
    legacy_res = db.coding_problems.insert_one(
        {
            "title": "Legacy Sum Pairs",
            "description": "Read two integers and print their sum.",
            "topic": "Arrays",
            "difficulty": "easy",
            "constraints": ["1 <= a, b <= 100", "Time: 1s"],
            "sample_input": "2 3\n\nor\n\n7 8",
            "sample_output": "5\n\nor\n\n15",
            "supported_languages": ["python", "java"],
            "starter_code": {"python": "# write here", "java": "#include <iostream>\nint main(){return 0;}"},
        }
    )
    legacy_id = str(legacy_res.inserted_id)

    list_res = c.get("/api/v1/coding/problems", headers=ctx["student"])
    assert list_res.status_code == 200
    legacy_item = next(p for p in list_res.get_json()["data"]["problems"] if p["id"] == legacy_id)
    assert legacy_item["difficulty"] == "Easy"
    assert isinstance(legacy_item["constraints"], str)
    assert len(legacy_item["test_cases"]) == 2
    assert "class " in legacy_item["starter_code"]["java"]

    run_legacy = c.post(
        f"/api/v1/coding/problems/{legacy_id}/run",
        json={"language": "python", "code": "a, b = map(int, input().split())\nprint(a + b)"},
        headers=ctx["student"],
    )
    assert run_legacy.status_code == 200
    assert run_legacy.get_json()["data"]["run"]["passed_all"] is True

    # 2. Admin edits a problem with multi visible + hidden cases & checks visibility split
    upd = c.put(
        f"/api/v1/admin/coding-problems/{legacy_id}",
        json={
            "title": "Legacy Sum Pairs Updated",
            "difficulty": "Medium",
            "marks": 50,
            "supported_languages": ["python", "javascript"],
            "test_cases": [
                {"input": "2 3", "expected_output": "5", "is_hidden": False},
                {"input": "10 20", "expected_output": "30", "is_hidden": True},
            ],
        },
        headers=ctx["admin"],
    )
    assert upd.status_code == 200
    upd_doc = upd.get_json()["data"]["problem"]
    assert upd_doc["marks"] == 50
    assert len(upd_doc["test_cases"]) == 2
    assert upd_doc["hidden_cases_count"] == 1

    stu_view = c.get("/api/v1/coding/problems", headers=ctx["student"]).get_json()["data"]["problems"]
    stu_item = next(p for p in stu_view if p["id"] == legacy_id)
    assert len(stu_item["test_cases"]) == 1
    assert stu_item["hidden_cases_count"] == 1

    # 3. SQL terminal handles trailing comments and quoted semicolons safely
    sql_res = c.post(
        "/api/v1/coding/sql-terminal",
        json={"query": "SELECT 'a;b' AS col; -- trailing comment"},
        headers=ctx["student"],
    )
    assert sql_res.status_code == 200
    sql_data = sql_res.get_json()["data"]
    assert sql_data["ok"] is True
    assert sql_data["rows"] == [["a;b"]]


def test_admin_interview_legacy_normalization_update_and_triggers(ctx):
    c, db = ctx["client"], ctx["db"]

    legacy_q = db.interview_questions.insert_one(
        {
            "question": "Explain consistency vs availability trade-offs in distributed databases.",
            "category": "System Design",
            "difficulty": "intermediate",
            "reference_answer": "CAP theorem trade-offs under network partitions.",
        }
    )
    qid = str(legacy_q.inserted_id)

    list_res = c.get("/api/v1/admin/interviews", headers=ctx["admin"])
    assert list_res.status_code == 200
    items = list_res.get_json()["data"]["questions"]
    found = next(q for q in items if q["id"] == qid)
    assert found["prompt"].startswith("Explain consistency vs availability")
    assert found["difficulty"] == "Intermediate"
    assert isinstance(found["expected_keywords"], list)

    upd_res = c.put(
        f"/api/v1/admin/interviews/{qid}",
        json={
            "prompt": "Explain CAP theorem consistency vs availability under partitions.",
            "difficulty": "Advanced",
            "expected_keywords": ["CAP", "partition tolerance", "consistency"],
            "course_id": ctx["course_id"],
        },
        headers=ctx["admin"],
    )
    assert upd_res.status_code == 200
    upd_q = upd_res.get_json()["data"]["question"]
    assert upd_q["difficulty"] == "Advanced"
    assert "CAP" in upd_q["expected_keywords"]
    assert upd_q["course_title"] == "Algorithms Track"

    trig_res = c.get("/api/v1/admin/interviews/triggers", headers=ctx["admin"])
    assert trig_res.status_code == 200
    assert isinstance(trig_res.get_json()["data"]["triggers"], list)
