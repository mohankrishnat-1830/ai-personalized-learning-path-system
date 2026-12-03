import os
import pytest
from app import create_app
from app.config import Config
from app.extensions import get_db
from app.models.user_model import utc_now
from app.utils.security import hash_password


class SettingsTestConfig(Config):
    TESTING = True
    FLASK_ENV = "testing"
    MONGO_DB_NAME = os.getenv("TEST_MONGO_DB_NAME", "ai_based_learning_path_system_test_settings")


@pytest.fixture(scope="module")
def client():
    app = create_app(SettingsTestConfig)
    db = get_db()
    for col in ("users", "user_sessions", "audit_logs", "study_notes", "enrollments"):
        db[col].delete_many({})

    now = utc_now()
    db.users.insert_one(
        {
            "full_name": "Meera Nair",
            "email": "meera.settings@student.edu",
            "password_hash": hash_password("SecurePass123"),
            "role": "student",
            "is_active": True,
            "is_verified": True,
            "theme_preference": "dark",
            "created_at": now,
            "updated_at": now,
        }
    )

    with app.test_client() as test_client:
        yield test_client


def test_student_settings_preferences_export_and_revoke_other(client):
    # Sign in from device 1
    r1 = client.post(
        "/api/v1/auth/login",
        json={"email": "meera.settings@student.edu", "password": "SecurePass123"},
    )
    assert r1.status_code == 200
    token_1 = r1.get_json()["data"]["access_token"]

    # Sign in from device 2
    r2 = client.post(
        "/api/v1/auth/login",
        json={"email": "meera.settings@student.edu", "password": "SecurePass123"},
    )
    assert r2.status_code == 200
    token_2 = r2.get_json()["data"]["access_token"]

    # Update structured settings + theme
    upd = client.put(
        "/api/v1/students/profile",
        headers={"Authorization": f"Bearer {token_2}"},
        json={
            "theme_preference": "adaptive",
            "account_performance": {
                "weekly_study_goal_hours": 16,
                "preferred_playback_speed": 1.5,
                "target_difficulty": "Advanced",
            },
            "visibility_settings": {
                "public_portfolio": False,
                "show_in_cohorts": True,
                "show_online_status": False,
                "allow_mentor_discovery": True,
            },
            "data_privacy_settings": {
                "personalized_ml_recommendations": False,
                "research_telemetry_opt_in": True,
                "search_history_enabled": True,
            },
            "notification_preferences": {
                "in_app_alerts": True,
                "mail_notifications": False,
                "assessment_reminders": True,
                "cohort_activity": False,
            },
        },
    )
    assert upd.status_code == 200
    body = upd.get_json()["data"]["profile"]
    assert body["theme_preference"] == "adaptive"
    assert body["account_performance"]["weekly_study_goal_hours"] == 16
    assert body["account_performance"]["preferred_playback_speed"] == 1.5
    assert body["account_performance"]["target_difficulty"] == "Advanced"
    assert body["visibility_settings"]["public_portfolio"] is False
    assert body["visibility_settings"]["show_online_status"] is False
    assert body["data_privacy_settings"]["personalized_ml_recommendations"] is False
    assert body["data_privacy_settings"]["research_telemetry_opt_in"] is True
    assert body["notification_preferences"]["mail_notifications"] is False
    assert body["notification_preferences"]["cohort_activity"] is False

    # Export data archive and confirm password_hash is scrubbed
    exp = client.get(
        "/api/v1/students/export-data",
        headers={"Authorization": f"Bearer {token_2}"},
    )
    assert exp.status_code == 200
    exp_json = exp.get_json()
    assert exp_json["success"] is True
    assert "export" in exp_json["data"]
    assert "password_hash" not in exp_json["data"]["export"]["profile"]
    assert exp_json["data"]["export"]["profile"]["email"] == "meera.settings@student.edu"

    # Revoke all other sessions while keeping current token_2 active
    rev = client.post(
        "/api/v1/auth/sessions/revoke-other",
        headers={"Authorization": f"Bearer {token_2}"},
    )
    assert rev.status_code == 200
    assert rev.get_json()["data"]["revoked_count"] >= 1

    # Verify token_1 is rejected and token_2 remains valid
    s1 = client.get("/api/v1/auth/session", headers={"Authorization": f"Bearer {token_1}"})
    assert s1.status_code == 200
    assert s1.get_json()["data"]["authenticated"] is False

    s2 = client.get("/api/v1/auth/session", headers={"Authorization": f"Bearer {token_2}"})
    assert s2.status_code == 200
    assert s2.get_json()["data"]["authenticated"] is True
