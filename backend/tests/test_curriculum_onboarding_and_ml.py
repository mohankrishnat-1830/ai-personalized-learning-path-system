import io
import os
import uuid
import pytest
from app import create_app
from app.config import Config
from app.extensions import get_db
from app.models.user_model import utc_now
from app.utils.security import hash_password


class OnboardingCurriculumTestConfig(Config):
    TESTING = True
    FLASK_ENV = "testing"
    MONGO_DB_NAME = os.getenv("TEST_MONGO_DB_NAME", "ai_based_learning_path_system_test_onboarding_ml")


@pytest.fixture(scope="module")
def client():
    app = create_app(OnboardingCurriculumTestConfig)
    db = get_db()
    cols = (
        "users",
        "user_sessions",
        "courses",
        "modules",
        "topics",
        "videos",
        "quizzes",
        "questions",
        "quiz_results",
        "enrollments",
        "progress",
        "topic_performance",
        "coding_problems",
        "coding_submissions",
        "learning_paths",
        "interview_sessions",
        "interview_triggers",
        "interview_questions",
        "notifications",
        "peer_messages",
        "system_settings",
        "audit_logs",
    )
    for col in cols:
        db[col].delete_many({})

    now = utc_now()
    res = db.users.insert_many(
        [
            {
                "full_name": "Admin Owner",
                "email": "admin.onb@cognifypath.edu",
                "password_hash": hash_password("AdminPass123"),
                "role": "super_admin",
                "is_active": True,
                "is_verified": True,
                "profile_completed": True,
                "created_at": now,
                "updated_at": now,
            },
            {
                "full_name": "Peer Scholar",
                "email": "peer.onb@student.edu",
                "password_hash": hash_password("PeerPass123"),
                "role": "student",
                "is_active": True,
                "is_verified": True,
                "profile_completed": True,
                "created_at": now,
                "updated_at": now,
            },
        ]
    )
    admin_oid = res.inserted_ids[0]
    peer_oid = res.inserted_ids[1]

    c_res = db.courses.insert_one(
        {
            "title": "Distributed Systems Mastery",
            "slug": "test-distributed-systems",
            "category": "Systems",
            "difficulty": "Intermediate",
            "duration_hours": 15,
            "skills": ["Consensus", "Sharding", "Replication"],
            "description": "Raft, Paxos, partitioning and distributed storage.",
            "instructor": "Admin Owner",
            "managed_by": str(admin_oid),
            "copyright_owner": "CognifyPath Press",
            "license_type": "Institutional Educational License",
            "originality_attested": True,
            "is_published": True,
            "created_at": now,
            "updated_at": now,
        }
    )
    cid = c_res.inserted_id

    with app.test_client() as test_client:
        yield test_client, str(cid), str(admin_oid), str(peer_oid)

    for col in cols:
        db[col].delete_many({})


def test_student_registration_onboarding_and_avatar_upload(client):
    tc, *_ = client
    email = f"onb_{uuid.uuid4().hex[:6]}@student.edu"
    reg = tc.post(
        "/api/v1/auth/register",
        json={"full_name": "Aarav Verma", "email": email, "password": "Password123"},
    )
    assert reg.status_code == 201
    user = reg.get_json()["data"]["user"]
    assert user["profile_completed"] is False
    assert user["theme_preference"] == "dark"
    hdr = {"Authorization": f"Bearer {reg.get_json()['data']['access_token']}"}

    # Invalid magic bytes rejected
    bad_upload = tc.post(
        "/api/v1/students/avatar",
        headers=hdr,
        data={"file": (io.BytesIO(b"not-an-image"), "bad.png")},
        content_type="multipart/form-data",
    )
    assert bad_upload.status_code == 400

    # Valid minimal PNG header accepted
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    ok_upload = tc.post(
        "/api/v1/students/avatar",
        headers=hdr,
        data={"file": (io.BytesIO(png_bytes), "avatar.png")},
        content_type="multipart/form-data",
    )
    assert ok_upload.status_code == 201
    avatar_url = ok_upload.get_json()["data"]["avatar_url"]
    assert avatar_url.startswith("/api/v1/uploads/avatars/")

    # Complete onboarding profile
    prof = tc.put(
        "/api/v1/students/profile",
        headers=hdr,
        json={
            "full_name": "Aarav Verma",
            "phone": "+91-9876543210",
            "qualification": "MCA",
            "college": "NIT Surathkal",
            "academic_year": "2026",
            "department": "Computer Applications",
            "semester": "Semester 3",
            "skills": ["Python", "SQL", "Distributed Systems"],
            "career_interests": ["Backend Systems", "ML Engineering"],
            "avatar_url": avatar_url,
            "profile_completed": True,
        },
    )
    assert prof.status_code == 200
    updated_user = prof.get_json()["data"]["profile"]
    assert updated_user["profile_completed"] is True
    assert updated_user["college"] == "NIT Surathkal"
    assert updated_user["avatar_url"] == avatar_url


def test_modules_topics_quiz_coding_completion_interview_and_ml(client):
    tc, cid, _, peer_id = client
    admin_login = tc.post("/api/v1/auth/admin/login", json={"email": "admin.onb@cognifypath.edu", "password": "AdminPass123"})
    assert admin_login.status_code == 200
    a_hdr = {"Authorization": f"Bearer {admin_login.get_json()['data']['access_token']}"}

    # Admin creates Module 1 & Module 2 and reorders them
    m1 = tc.post(
        "/api/v1/admin/modules",
        headers=a_hdr,
        json={"course_id": cid, "title": "Module 1: Consensus", "description": "Raft basics", "order": 1},
    )
    assert m1.status_code == 201
    m1_id = m1.get_json()["data"]["module"]["_id"]

    m2 = tc.post(
        "/api/v1/admin/modules",
        headers=a_hdr,
        json={"course_id": cid, "title": "Module 2: Partitioning", "description": "Sharding", "order": 2},
    )
    assert m2.status_code == 201
    m2_id = m2.get_json()["data"]["module"]["_id"]

    reord = tc.patch("/api/v1/admin/modules/reorder", headers=a_hdr, json={"course_id": cid, "module_ids": [m2_id, m1_id]})
    assert reord.status_code == 200
    tc.patch("/api/v1/admin/modules/reorder", headers=a_hdr, json={"course_id": cid, "module_ids": [m1_id, m2_id]})

    # Delete unused Module 2 so completing 1 topic completes the course 100%
    assert tc.delete(f"/api/v1/admin/modules/{m2_id}", headers=a_hdr).status_code == 200

    # Create Topic in Module 1 with study_notes and practical_example
    t_res = tc.post(
        "/api/v1/admin/topics",
        headers=a_hdr,
        json={
            "course_id": cid,
            "module_id": m1_id,
            "title": "Leader Election in Raft",
            "summary": "Randomized election timeouts and majority quorums.",
            "study_notes": "Nodes transition from Follower -> Candidate -> Leader upon election timeout.",
            "practical_example": "if votes_received > total_nodes // 2: state = 'Leader'",
            "difficulty": "Intermediate",
            "estimated_minutes": 30,
        },
    )
    assert t_res.status_code == 201
    tid = t_res.get_json()["data"]["topic"]["_id"]
    assert t_res.get_json()["data"]["topic"]["study_notes"].startswith("Nodes transition")

    q_res = tc.post(
        "/api/v1/admin/quizzes",
        headers=a_hdr,
        json={
            "course_id": cid,
            "module_id": m1_id,
            "topic_id": tid,
            "scope": "topic",
            "passing_score": 50,
            "title": "Raft Election Quiz",
        },
    )
    assert q_res.status_code == 201
    qid = q_res.get_json()["data"]["quiz"]["_id"]

    assert tc.post(
        f"/api/v1/admin/quizzes/{qid}/questions",
        headers=a_hdr,
        json={
            "prompt": "What quorum size is required in a 5-node cluster?",
            "options": ["2", "3", "4", "5"],
            "correct_option_index": 1,
            "explanation": "Majority quorum is floor(5/2) + 1 = 3.",
            "marks": 2,
        },
    ).status_code == 201
    assert tc.post(
        f"/api/v1/admin/quizzes/{qid}/questions",
        headers=a_hdr,
        json={
            "prompt": "Why does Raft randomize election timeouts?",
            "options": ["Reduce split votes", "Increase disk IOPS", "Disable heartbeats", "Encrypt RPCs"],
            "correct_option_index": 0,
            "explanation": "Jitter prevents nodes from timing out simultaneously and causing repeated split votes.",
            "marks": 2,
        },
    ).status_code == 201

    # Create Coding problem linked to topic with reference_solution & explanation
    cp_res = tc.post(
        "/api/v1/admin/coding-problems",
        headers=a_hdr,
        json={
            "title": "Quorum Size Calculator",
            "topic": "Consensus",
            "difficulty": "Easy",
            "course_id": cid,
            "topic_id": tid,
            "marks": 10,
            "supported_languages": ["python"],
            "description": "Given N nodes, output floor(N/2)+1.",
            "reference_solution": "import sys\nn=int(sys.stdin.read())\nprint(n//2 + 1)",
            "solution_explanation": "A strict majority requires integer division N // 2 + 1.",
            "test_cases": [{"input": "5", "expected_output": "3", "is_hidden": False}],
        },
    )
    assert cp_res.status_code == 201
    cp_id = cp_res.get_json()["data"]["problem"]["_id"]

    # Student registers, completes profile, enrolls, completes video -> quiz -> coding lab (reaching 100%)
    stu_email = f"full_{uuid.uuid4().hex[:6]}@student.edu"
    reg = tc.post("/api/v1/auth/register", json={"full_name": "Kiran Mehta", "email": stu_email, "password": "Password123"})
    s_hdr = {"Authorization": f"Bearer {reg.get_json()['data']['access_token']}"}

    assert tc.post(f"/api/v1/courses/{cid}/enroll", headers=s_hdr).status_code == 201
    detail = tc.get(f"/api/v1/courses/{cid}", headers=s_hdr).get_json()["data"]
    assert len(detail["modules"]) == 1
    assert tid in detail["modules"][0]["topic_ids"]
    assert detail["topics"][0]["study_notes"].startswith("Nodes transition")

    # Video complete
    tc.post("/api/v1/progress/video-complete", headers=s_hdr, json={"course_id": cid, "topic_id": tid, "watch_percentage": 95, "playback_rate": 1.25})

    # Quiz submit (1 right, 1 wrong -> 50% passed, weak topic identified, full breakdown review works)
    q_detail = tc.get(f"/api/v1/quizzes/{qid}", headers=s_hdr).get_json()["data"]
    q0_id = q_detail["questions"][0]["id"]
    q1_id = q_detail["questions"][1]["id"]
    sub_quiz = tc.post(f"/api/v1/quizzes/{qid}/submit", headers=s_hdr, json={"answers": {q0_id: 1, q1_id: 3}})
    assert sub_quiz.status_code == 201
    qr = sub_quiz.get_json()["data"]
    assert qr["passed"] is True
    assert qr["marks_obtained"] == 2
    assert len(qr["weak_topics_identified"]) >= 1
    result_id = qr["result_id"]

    past_detail = tc.get(f"/api/v1/quizzes/results/{result_id}", headers=s_hdr)
    assert past_detail.status_code == 200
    assert len(past_detail.get_json()["data"]["result"]["breakdown"]) == 2

    # Coding submit reaches 100% course completion -> creates pending interview trigger!
    sub_code = tc.post(
        f"/api/v1/coding/problems/{cp_id}/submit",
        headers=s_hdr,
        json={"language": "python", "code": "import sys\nn=int(sys.stdin.read())\nprint(n//2+1)"},
    )
    assert sub_code.status_code == 201
    c_sub = sub_code.get_json()["data"]["submission"]
    assert c_sub["passed_all"] is True
    assert c_sub["marks_obtained"] == 10
    assert c_sub["solution_explanation"].startswith("A strict majority")
    assert len(c_sub["improvement_suggestions"]) >= 1

    # Verify auto-triggered interview exists
    trig_res = tc.get("/api/v1/interviews/pending-trigger", headers=s_hdr)
    assert trig_res.status_code == 200
    trigger = trig_res.get_json()["data"]["pending_trigger"]
    assert trigger is not None
    assert trigger["course_id"] == cid

    # Start course-tailored interview with difficulty & course_id + submit answer with 4-pillar rubric
    start_iv = tc.post(
        "/api/v1/interviews/start",
        headers=s_hdr,
        json={"category": "Technical", "difficulty": "Intermediate", "course_id": cid},
    )
    assert start_iv.status_code == 201
    iv_session = start_iv.get_json()["data"]["session"]
    assert len(iv_session["questions"]) >= 1
    first_qid = iv_session["questions"][0]["question_id"]

    ans_iv = tc.post(
        f"/api/v1/interviews/{iv_session['_id']}/answer",
        headers=s_hdr,
        json={
            "question_id": first_qid,
            "answer_text": "In Raft consensus, a majority quorum of floor(N/2)+1 prevents split brain and guarantees log safety during network partitions.",
        },
    )
    assert ans_iv.status_code == 200
    ev = ans_iv.get_json()["data"]["session"]["responses"][0]
    for key in ("communication", "technical_knowledge", "confidence", "relevance", "strengths", "weaknesses"):
        assert key in ev

    # Verify upgraded ML engine metrics (completion prob, dropout risk, cluster, skill gaps)
    lp_res = tc.post("/api/v1/ai/learning-path/generate", headers=s_hdr)
    assert lp_res.status_code == 200
    pred = lp_res.get_json()["data"]["prediction"]
    assert "course_completion_probability" in pred
    assert pred["dropout_risk"] in ("Low", "Medium", "High")
    assert "learner_cluster" in pred
    assert isinstance(pred["skill_gap_analysis"], dict)
    assert "missing_skills" in pred["skill_gap_analysis"]

    # Chat file attachment validation & delivery
    up_txt = tc.post(
        "/api/v1/community/upload",
        headers=s_hdr,
        data={"file": (io.BytesIO(b"Raft consensus summary notes."), "notes.txt")},
        content_type="multipart/form-data",
    )
    assert up_txt.status_code == 201
    att = up_txt.get_json()["data"]["attachment"]
    msg_res = tc.post(
        f"/api/v1/community/chat/{peer_id}",
        headers=s_hdr,
        json={"text": "Sharing Raft notes", "attachment": att},
    )
    assert msg_res.status_code == 201
    assert msg_res.get_json()["data"]["message"]["attachment"]["filename"] == "notes.txt"
