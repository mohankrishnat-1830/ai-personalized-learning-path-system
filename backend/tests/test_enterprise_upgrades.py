import os
import uuid
import pytest
from app import create_app
from app.config import Config
from app.extensions import get_db
from app.models.user_model import utc_now
from app.routes.coding_routes import DEFAULT_SQL_SCHEMA, DEFAULT_SQL_SEED
from app.utils.security import hash_password


class UpgradesTestConfig(Config):
    TESTING = True
    FLASK_ENV = "testing"
    MONGO_DB_NAME = os.getenv("TEST_MONGO_DB_NAME", "ai_based_learning_path_system_test_upgrades")


@pytest.fixture(scope="module")
def client():
    app = create_app(UpgradesTestConfig)
    db = get_db()
    cols = (
        "users",
        "user_sessions",
        "courses",
        "topics",
        "videos",
        "quizzes",
        "questions",
        "quiz_results",
        "enrollments",
        "progress",
        "coding_problems",
        "coding_submissions",
        "proctoring_sessions",
        "proctoring_events",
        "system_settings",
        "audit_logs",
    )
    for col in cols:
        db[col].delete_many({})

    now = utc_now()
    res = db.users.insert_many(
        [
            {
                "full_name": "Super Admin",
                "email": "super.up@cognifypath.edu",
                "password_hash": hash_password("SuperPass123"),
                "role": "super_admin",
                "is_active": True,
                "is_verified": True,
                "created_at": now,
                "updated_at": now,
            },
            {
                "full_name": "Curriculum Manager",
                "email": "manager.up@cognifypath.edu",
                "password_hash": hash_password("MgrPass123"),
                "role": "content_manager",
                "is_active": True,
                "is_verified": True,
                "created_at": now,
                "updated_at": now,
            },
            {
                "full_name": "Faculty Instructor",
                "email": "inst.up@cognifypath.edu",
                "password_hash": hash_password("InstPass123"),
                "role": "instructor",
                "is_active": True,
                "is_verified": True,
                "created_at": now,
                "updated_at": now,
            },
        ]
    )
    mgr_oid = res.inserted_ids[1]
    inst_oid = res.inserted_ids[2]

    c_res = db.courses.insert_one(
        {
            "title": "Database Engineering",
            "slug": "test-db-engineering",
            "category": "Database Systems",
            "difficulty": "Intermediate",
            "description": "SQL and Relational design.",
            "instructor": "Curriculum Manager",
            "managed_by": str(mgr_oid),
            "manager_name": "Curriculum Manager",
            "manager_email": "manager.up@cognifypath.edu",
            "copyright_owner": "CognifyPath Press",
            "license_type": "Institutional Educational License",
            "originality_attested": True,
            "is_published": True,
            "created_at": now,
            "updated_at": now,
        }
    )
    cid = c_res.inserted_id
    t_res = db.topics.insert_one(
        {
            "course_id": cid,
            "title": "SQL Joins",
            "summary": "Inner and Left joins.",
            "difficulty": "Beginner",
            "estimated_minutes": 30,
            "order": 1,
            "managed_by": str(mgr_oid),
            "created_at": now,
            "updated_at": now,
        }
    )
    tid = t_res.inserted_id

    q_res = db.quizzes.insert_one(
        {
            "course_id": cid,
            "topic_id": tid,
            "topic_title": "SQL Joins",
            "title": "SQL Joins Quiz",
            "difficulty": "Beginner",
            "time_limit_minutes": 10,
            "managed_by": str(mgr_oid),
            "created_at": now,
            "updated_at": now,
        }
    )
    db.questions.insert_one(
        {
            "quiz_id": q_res.inserted_id,
            "prompt": "Which clause filters aggregated groups?",
            "options": ["WHERE", "HAVING"],
            "correct_option_index": 1,
            "explanation": "HAVING filters groups after GROUP BY.",
            "marks": 2,
            "order": 1,
            "created_at": now,
        }
    )

    db.coding_problems.insert_many(
        [
            {
                "title": "Sum Two Numbers",
                "topic": "Basics",
                "difficulty": "Easy",
                "problem_mode": "code",
                "course_id": cid,
                "topic_id": tid,
                "supported_languages": ["c", "cpp", "java", "javascript", "python", "react"],
                "test_cases": [{"input": "4 5", "expected_output": "9", "is_hidden": False}],
                "managed_by": str(inst_oid),
                "created_at": now,
                "updated_at": now,
            },
            {
                "title": "React Greeting",
                "topic": "Frontend",
                "difficulty": "Easy",
                "problem_mode": "code",
                "course_id": cid,
                "topic_id": tid,
                "supported_languages": ["react"],
                "test_cases": [{"input": "World", "expected_output": "<div>Hello World</div>", "is_hidden": False}],
                "managed_by": str(mgr_oid),
                "created_at": now,
                "updated_at": now,
            },
            {
                "title": "Top MCA Scholars SQL",
                "topic": "SQL",
                "difficulty": "Easy",
                "problem_mode": "sql",
                "course_id": cid,
                "topic_id": tid,
                "supported_languages": ["sql"],
                "sql_schema": DEFAULT_SQL_SCHEMA,
                "sql_seed": DEFAULT_SQL_SEED,
                "test_cases": [
                    {
                        "input": "MCA scholars",
                        "expected_output": "Priya Nair | 9.4\nArjun Sharma | 9.2\nSneha Iyer | 8.9",
                        "is_hidden": False,
                    }
                ],
                "managed_by": str(mgr_oid),
                "created_at": now,
                "updated_at": now,
            },
        ]
    )

    with app.test_client() as test_client:
        yield test_client, str(cid), str(tid), str(q_res.inserted_id), str(mgr_oid), str(inst_oid)

    for col in cols:
        db[col].delete_many({})


def test_themes_restricted_to_three_and_custom_hex_saved(client):
    tc, *_ = client
    super_login = tc.post("/api/v1/auth/admin/login", json={"email": "super.up@cognifypath.edu", "password": "SuperPass123"})
    assert super_login.status_code == 200
    s_hdr = {"Authorization": f"Bearer {super_login.get_json()['data']['access_token']}"}

    # Removed themes must be rejected
    bad_theme = tc.put("/api/v1/admin/settings", headers=s_hdr, json={"default_theme": "aurora"})
    assert bad_theme.status_code == 400

    # Custom theme with valid hex persists
    ok_theme = tc.put(
        "/api/v1/admin/settings",
        headers=s_hdr,
        json={"default_theme": "custom", "custom_accent": "#2563eb", "custom_secondary": "#0d9488"},
    )
    assert ok_theme.status_code == 200
    cfg = ok_theme.get_json()["data"]["settings"]
    assert cfg["default_theme"] == "custom"
    assert cfg["custom_accent"] == "#2563eb"


def test_sequential_flow_and_multi_lang_coding_and_sql_terminal(client):
    tc, cid, tid, qid, *_ = client
    email = f"seq_{uuid.uuid4().hex[:6]}@student.edu"
    reg = tc.post("/api/v1/auth/register", json={"full_name": "Neha Gupta", "email": email, "password": "Password123"})
    assert reg.status_code == 201
    hdr = {"Authorization": f"Bearer {reg.get_json()['data']['access_token']}"}

    assert tc.post(f"/api/v1/courses/{cid}/enroll", headers=hdr).status_code == 201

    # Step 1: Video progress enforces 1.5x cap and marks video complete at >=90%
    v_res = tc.post(
        "/api/v1/progress/video-complete",
        headers=hdr,
        json={"course_id": cid, "topic_id": tid, "watch_percentage": 96, "playback_rate": 2.5},
    )
    assert v_res.status_code == 200
    assert v_res.get_json()["data"]["video_completed"] is True
    assert v_res.get_json()["data"]["max_video_speed"] == 1.5

    # Step 2: Quiz completion marks quiz step and returns next_coding_problem_id
    q_res = tc.post(f"/api/v1/quizzes/{qid}/submit", headers=hdr, json={"answers": {}})
    assert q_res.status_code == 201
    assert q_res.get_json()["data"]["next_coding_problem_id"] is not None

    # Fetch coding problems and test C, C++, Python, JS, Java, React, SQL
    probs = tc.get("/api/v1/coding/problems", headers=hdr).get_json()["data"]["problems"]
    sum_prob = next(p for p in probs if p["title"] == "Sum Two Numbers")
    react_prob = next(p for p in probs if p["title"] == "React Greeting")
    sql_prob = next(p for p in probs if p["title"] == "Top MCA Scholars SQL")

    c_code = '#include <stdio.h>\nint main(){int a,b;scanf("%d %d",&a,&b);printf("%d\\n",a+b);return 0;}'
    cpp_code = '#include <iostream>\nusing namespace std;\nint main(){int a,b;cin>>a>>b;cout<<a+b<<"\\n";return 0;}'
    py_code = 'import sys\na,b=map(int,sys.stdin.read().split())\nprint(a+b)'
    js_code = 'const fs=require("fs");const [a,b]=fs.readFileSync(0,"utf8").trim().split(/\\s+/).map(Number);console.log(a+b);'
    java_code = 'import java.util.*;\npublic class Main { public static void main(String[] args) { Scanner sc = new Scanner(System.in); int a = sc.nextInt(); int b = sc.nextInt(); System.out.println(a + b); } }'

    for lang, code in (("c", c_code), ("cpp", cpp_code), ("python", py_code), ("javascript", js_code), ("java", java_code)):
        sub = tc.post(f"/api/v1/coding/problems/{sum_prob['_id']}/submit", headers=hdr, json={"language": lang, "code": code})
        assert sub.status_code == 201, f"{lang} failed: {sub.get_json()}"
        assert sub.get_json()["data"]["submission"]["passed_all"] is True, f"{lang} results: {sub.get_json()}"

    react_sub = tc.post(
        f"/api/v1/coding/problems/{react_prob['_id']}/submit",
        headers=hdr,
        json={"language": "react", "code": "export default function App({ input }) { return <div>Hello {input}</div>; }"},
    )
    assert react_sub.status_code == 201
    assert react_sub.get_json()["data"]["submission"]["passed_all"] is True

    # SQL problem + terminal
    term_res = tc.post(
        "/api/v1/coding/sql-terminal",
        headers=hdr,
        json={"problem_id": sql_prob["_id"], "query": ".tables"},
    )
    assert term_res.status_code == 200
    assert term_res.get_json()["data"]["ok"] is True
    assert len(term_res.get_json()["data"]["tables"]) >= 3

    sql_sub = tc.post(
        f"/api/v1/coding/problems/{sql_prob['_id']}/submit",
        headers=hdr,
        json={
            "language": "sql",
            "code": "SELECT name, gpa FROM students WHERE department='MCA' ORDER BY gpa DESC;",
        },
    )
    assert sql_sub.status_code == 201
    assert sql_sub.get_json()["data"]["submission"]["passed_all"] is True

    # Course detail reflects sequential progress steps
    detail = tc.get(f"/api/v1/courses/{cid}", headers=hdr).get_json()["data"]
    assert tid in detail["progress"]["video_completed_topic_ids"]
    assert tid in detail["progress"]["quiz_completed_topic_ids"]
    assert tid in detail["progress"]["coding_completed_topic_ids"]


def test_split_rbac_delegation_and_ownership(client):
    tc, cid, _, _, mgr_id, inst_id = client
    inst_login = tc.post("/api/v1/auth/admin/login", json={"email": "inst.up@cognifypath.edu", "password": "InstPass123"})
    inst_hdr = {"Authorization": f"Bearer {inst_login.get_json()['data']['access_token']}"}

    # Instructor does not own Curriculum Manager's course -> updating it is forbidden (403 OWNERSHIP_FORBIDDEN)
    edit_res = tc.put(f"/api/v1/admin/courses/{cid}", headers=inst_hdr, json={"title": "Hijacked Course"})
    assert edit_res.status_code == 403
    assert edit_res.get_json()["error"]["code"] == "OWNERSHIP_FORBIDDEN"

    # Super Admin delegates split permission (`compliance.manage`) and revokes `coding_lab.manage` on instructor
    super_login = tc.post("/api/v1/auth/admin/login", json={"email": "super.up@cognifypath.edu", "password": "SuperPass123"})
    s_hdr = {"Authorization": f"Bearer {super_login.get_json()['data']['access_token']}"}

    del_res = tc.patch(
        f"/api/v1/admin/users/{inst_id}/permissions",
        headers=s_hdr,
        json={"custom_permissions": ["compliance.manage"], "revoked_permissions": ["coding_lab.manage"]},
    )
    assert del_res.status_code == 200
    updated_perms = del_res.get_json()["data"]["user"]["permissions"]
    assert "compliance.manage" in updated_perms
    assert "coding_lab.manage" not in updated_perms

    # Analytics endpoint exposes 7-language distribution & manager workload
    ana = tc.get("/api/v1/analytics/admin", headers=s_hdr).get_json()["data"]
    assert "language_distribution" in ana
    assert "manager_workload" in ana
    assert "activity_timeline" in ana


def test_ml_engine_training_recommendations_referrals_and_privacy(client):
    tc, cid, *_ = client
    super_login = tc.post("/api/v1/auth/admin/login", json={"email": "super.up@cognifypath.edu", "password": "SuperPass123"})
    s_hdr = {"Authorization": f"Bearer {super_login.get_json()['data']['access_token']}"}

    # 1. ML Engine training & model status diagnostics
    train_res = tc.post("/api/v1/ai/train", headers=s_hdr)
    assert train_res.status_code == 200
    metrics = train_res.get_json()["data"]["metrics"]
    assert metrics["cv_r2_mean"] >= 0.85
    assert metrics["training_samples"] >= 540
    assert len(metrics["candidates"]) == 3

    status_res = tc.get("/api/v1/ai/model-status", headers=s_hdr)
    assert status_res.status_code == 200
    assert status_res.get_json()["data"]["metrics"]["algorithm"] == metrics["algorithm"]

    # 2. Student A registers, fetches own referral code, generates ML learning path
    stu_a_email = f"ref_a_{uuid.uuid4().hex[:6]}@student.edu"
    reg_a = tc.post(
        "/api/v1/auth/register",
        json={"full_name": "Rohan Kulkarni", "email": stu_a_email, "password": "Password123"},
    )
    assert reg_a.status_code == 201
    a_hdr = {"Authorization": f"Bearer {reg_a.get_json()['data']['access_token']}"}
    a_ref_res = tc.get("/api/v1/students/referrals", headers=a_hdr)
    assert a_ref_res.status_code == 200
    a_code = a_ref_res.get_json()["data"]["referral_code"]
    assert a_code.startswith("COG-")

    # 3. Student B registers via referral code & verifies masked email privacy
    stu_b_email = f"ref_b_{uuid.uuid4().hex[:6]}@student.edu"
    reg_b = tc.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Kavya Menon",
            "email": stu_b_email,
            "password": "Password123",
            "referral_code": a_code,
        },
    )
    assert reg_b.status_code == 201
    b_user = reg_b.get_json()["data"]["user"]
    assert b_user["referral_credits"] >= 25

    a_ref_after = tc.get("/api/v1/students/referrals", headers=a_hdr).get_json()["data"]
    assert a_ref_after["referral_credits"] >= 50
    assert a_ref_after["referral_count"] == 1
    assert len(a_ref_after["referred_peers"]) == 1
    assert stu_b_email not in a_ref_after["referred_peers"][0]["masked_email"]
    assert "***@" in a_ref_after["referred_peers"][0]["masked_email"]

    # 4. Student C applies referral code post-registration & cannot apply twice
    stu_c_email = f"ref_c_{uuid.uuid4().hex[:6]}@student.edu"
    reg_c = tc.post(
        "/api/v1/auth/register",
        json={"full_name": "Devansh Patel", "email": stu_c_email, "password": "Password123"},
    )
    c_hdr = {"Authorization": f"Bearer {reg_c.get_json()['data']['access_token']}"}
    apply_ok = tc.post("/api/v1/students/referrals/apply", headers=c_hdr, json={"referral_code": a_code})
    assert apply_ok.status_code == 200
    apply_dup = tc.post("/api/v1/students/referrals/apply", headers=c_hdr, json={"referral_code": a_code})
    assert apply_dup.status_code == 409

    # 5. ML Learning path + TF-IDF course recommendation
    lp_res = tc.post("/api/v1/ai/learning-path/generate", headers=a_hdr)
    assert lp_res.status_code == 200
    lp_data = lp_res.get_json()["data"]
    assert lp_data["model_metrics"]["cv_r2_mean"] >= 0.85
    assert len(lp_data["learning_path"]["recommended_courses"]) >= 1
    assert "match_score" in lp_data["learning_path"]["recommended_courses"][0]

    # 6. Public portfolio never leaks private email or RBAC permissions
    tc.put(
        "/api/v1/portfolio",
        headers=a_hdr,
        json={"is_public": True, "github_url": "javascript:alert(1)", "linkedin_url": "https://linkedin.com/in/rohan"},
    )
    my_port_res = tc.get("/api/v1/portfolio", headers=a_hdr)
    assert my_port_res.status_code == 200
    my_port = my_port_res.get_json()["data"]["portfolio"]
    pub_port = tc.get(f"/api/v1/portfolio/public/{my_port['slug']}").get_json()["data"]
    assert "email" not in pub_port["student"]
    assert "permissions" not in pub_port["student"]
    assert pub_port["portfolio"]["github_url"] == ""
    assert pub_port["portfolio"]["linkedin_url"].startswith("https://")

