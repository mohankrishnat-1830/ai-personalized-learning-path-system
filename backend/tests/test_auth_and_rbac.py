import os
import uuid
import pytest
from app import create_app
from app.config import Config
from app.extensions import get_db


class TestConfig(Config):
    TESTING = True
    FLASK_ENV = "testing"
    MONGO_DB_NAME = os.getenv("TEST_MONGO_DB_NAME", "ai_based_learning_path_system_test")


@pytest.fixture(scope="module")
def client():
    app = create_app(TestConfig)
    db = get_db()
    # Clean test collections before running suite
    for col in ("users", "portfolios", "notifications", "audit_logs", "password_resets", "courses"):
        db[col].delete_many({})
    with app.test_client() as test_client:
        yield test_client
    for col in ("users", "portfolios", "notifications", "audit_logs", "password_resets", "courses"):
        db[col].delete_many({})


def test_health_endpoint_connects_to_mongodb(client):
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.get_json()
    assert body["success"] is True
    assert body["data"]["database"] == "mongodb"


def test_student_registration_login_and_me(client):
    email = f"student_{uuid.uuid4().hex[:8]}@university.edu"
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Rohan Deshpande",
            "email": email,
            "password": "Password123",
            "department": "MCA",
            "semester": "Semester 1",
        },
    )
    assert reg_res.status_code == 201
    reg_body = reg_res.get_json()
    assert reg_body["success"] is True
    token = reg_body["data"]["access_token"]
    assert reg_body["data"]["user"]["role"] == "student"

    # Duplicate email must fail with 409
    dup_res = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Duplicate", "email": email, "password": "Password123"},
    )
    assert dup_res.status_code == 409

    # Login with valid credentials
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Password123"},
    )
    assert login_res.status_code == 200
    login_token = login_res.get_json()["data"]["access_token"]

    # Access /auth/me with Bearer token
    me_res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {login_token}"})
    assert me_res.status_code == 200
    assert me_res.get_json()["data"]["user"]["email"] == email

    # Student dashboard access succeeds
    dash_res = client.get("/api/v1/students/dashboard", headers={"Authorization": f"Bearer {token}"})
    assert dash_res.status_code == 200
    assert dash_res.get_json()["data"]["profile"]["email"] == email

    # Student profile update persists in MongoDB
    upd_res = client.put(
        "/api/v1/students/profile",
        headers={"Authorization": f"Bearer {token}"},
        json={"headline": "AI Systems Researcher", "skills": ["Python", "MongoDB"]},
    )
    assert upd_res.status_code == 200
    assert upd_res.get_json()["data"]["profile"]["headline"] == "AI Systems Researcher"

    # Student cannot log into admin portal or access admin routes (RBAC)
    admin_login_attempt = client.post(
        "/api/v1/auth/admin/login",
        json={"email": email, "password": "Password123"},
    )
    assert admin_login_attempt.status_code == 403

    admin_route_attempt = client.get(
        "/api/v1/admin/dashboard",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert admin_route_attempt.status_code == 403


def test_admin_login_and_student_management(client):
    from app.utils.security import hash_password
    from app.models.user_model import utc_now

    db = get_db()
    admin_email = "testadmin@cognifypath.edu"
    now = utc_now()
    db.users.insert_one(
        {
            "full_name": "Test Admin",
            "email": admin_email,
            "password_hash": hash_password("AdminPass123"),
            "role": "admin",
            "is_active": True,
            "is_verified": True,
            "created_at": now,
            "updated_at": now,
        }
    )

    # Admin blocked from student portal
    student_portal = client.post(
        "/api/v1/auth/login",
        json={"email": admin_email, "password": "AdminPass123"},
    )
    assert student_portal.status_code == 403

    # Admin succeeds on admin portal
    admin_portal = client.post(
        "/api/v1/auth/admin/login",
        json={"email": admin_email, "password": "AdminPass123"},
    )
    assert admin_portal.status_code == 200
    admin_token = admin_portal.get_json()["data"]["access_token"]

    dash_res = client.get("/api/v1/admin/dashboard", headers={"Authorization": f"Bearer {admin_token}"})
    assert dash_res.status_code == 200
    assert dash_res.get_json()["data"]["metrics"]["total_admins"] >= 1
