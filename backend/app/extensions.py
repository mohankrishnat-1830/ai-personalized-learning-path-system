from typing import Optional
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database
from pymongo.errors import PyMongoError

mongo_client: Optional[MongoClient] = None
db: Optional[Database] = None

limiter = Limiter(
    key_func=get_remote_address,
    default_limits=["500 per hour"],
    storage_uri="memory://",
)


def init_mongo(mongo_uri: str, db_name: str) -> Database:
    global mongo_client, db
    mongo_client = MongoClient(
        mongo_uri,
        serverSelectionTimeoutMS=5000,
        connectTimeoutMS=5000,
    )
    # Force an active ping so startup fails loudly if MongoDB is unreachable
    mongo_client.admin.command("ping")
    db = mongo_client[db_name]
    ensure_indexes(db)
    return db


def get_db() -> Database:
    if db is None:
        raise RuntimeError("MongoDB has not been initialized.")
    return db


def test_mongo_connection() -> tuple[bool, str]:
    try:
        if mongo_client is None:
            return False, "MongoClient not initialized"
        mongo_client.admin.command("ping")
        return True, "Connected"
    except PyMongoError as exc:
        return False, str(exc)


def _ensure_index(collection, keys, name: str, **kwargs) -> None:
    existing = collection.index_information().get(name)
    if existing is not None:
        wants_unique = bool(kwargs.get("unique", False))
        has_unique = bool(existing.get("unique", False))
        if wants_unique != has_unique:
            collection.drop_index(name)
    collection.create_index(keys, name=name, **kwargs)


def ensure_indexes(database: Database) -> None:
    _ensure_index(database.users, [("email", ASCENDING)], unique=True, name="idx_users_email")
    _ensure_index(database.users, [("role", ASCENDING), ("is_active", ASCENDING)], name="idx_users_role_active")
    _ensure_index(database.users, [("created_at", DESCENDING)], name="idx_users_created")

    _ensure_index(database.courses, [("slug", ASCENDING)], unique=True, sparse=True, name="idx_courses_slug")
    _ensure_index(database.courses, [("category", ASCENDING)], name="idx_courses_category")
    _ensure_index(database.courses, [("difficulty", ASCENDING), ("display_order", ASCENDING)], name="idx_courses_diff_order")
    _ensure_index(database.course_categories, [("slug", ASCENDING)], unique=True, name="idx_categories_slug")
    _ensure_index(
        database.course_reviews,
        [("course_id", ASCENDING), ("user_id", ASCENDING)],
        unique=True,
        name="idx_course_reviews_course_user",
    )
    _ensure_index(
        database.content_recommendations,
        [("user_id", ASCENDING), ("updated_at", DESCENDING)],
        name="idx_content_recs_user",
    )

    _ensure_index(database.modules, [("course_id", ASCENDING), ("order", ASCENDING)], name="idx_modules_course_order")
    _ensure_index(database.topics, [("course_id", ASCENDING), ("order", ASCENDING)], name="idx_topics_course_order")
    _ensure_index(database.topics, [("module_id", ASCENDING), ("order", ASCENDING)], name="idx_topics_module_order")
    _ensure_index(database.videos, [("course_id", ASCENDING), ("topic_id", ASCENDING)], name="idx_videos_course_topic")
    _ensure_index(database.pdfs, [("course_id", ASCENDING), ("topic_id", ASCENDING)], name="idx_pdfs_course_topic")

    _ensure_index(database.quizzes, [("course_id", ASCENDING), ("topic_id", ASCENDING)], name="idx_quizzes_course_topic")
    _ensure_index(database.quizzes, [("module_id", ASCENDING)], name="idx_quizzes_module")
    _ensure_index(database.questions, [("quiz_id", ASCENDING)], name="idx_questions_quiz")
    _ensure_index(
        database.quiz_results,
        [("user_id", ASCENDING), ("quiz_id", ASCENDING), ("created_at", DESCENDING)],
        name="idx_quiz_results_user_quiz",
    )
    _ensure_index(
        database.topic_performance,
        [("user_id", ASCENDING), ("topic_id", ASCENDING)],
        unique=True,
        name="idx_topic_perf_user_topic",
    )

    _ensure_index(
        database.enrollments,
        [("user_id", ASCENDING), ("course_id", ASCENDING)],
        unique=True,
        name="idx_enrollments_user_course",
    )
    _ensure_index(
        database.progress,
        [("user_id", ASCENDING), ("course_id", ASCENDING)],
        unique=True,
        name="idx_progress_user_course",
    )
    _ensure_index(
        database.notifications,
        [("user_id", ASCENDING), ("is_read", ASCENDING), ("created_at", DESCENDING)],
        name="idx_notifications_user_read",
    )
    _ensure_index(database.audit_logs, [("created_at", DESCENDING)], name="idx_audit_created")
    _ensure_index(database.audit_logs, [("actor_id", ASCENDING)], name="idx_audit_actor")
    _ensure_index(database.password_resets, [("token_hash", ASCENDING)], unique=True, name="idx_reset_token_hash")
    _ensure_index(database.password_resets, [("expires_at", ASCENDING)], expireAfterSeconds=0, name="idx_reset_ttl")
    _ensure_index(database.portfolios, [("user_id", ASCENDING)], unique=True, name="idx_portfolio_user")
    _ensure_index(database.portfolios, [("slug", ASCENDING)], unique=True, sparse=True, name="idx_portfolio_slug")

    # Phase 3: AI & ML
    _ensure_index(database.learning_paths, [("user_id", ASCENDING), ("updated_at", DESCENDING)], name="idx_lp_user")
    _ensure_index(database.weak_topics, [("user_id", ASCENDING), ("accuracy", ASCENDING)], name="idx_weak_user")
    _ensure_index(database.ml_predictions, [("user_id", ASCENDING), ("created_at", DESCENDING)], name="idx_pred_user")
    _ensure_index(database.revision_recommendations, [("user_id", ASCENDING), ("priority_score", DESCENDING)], name="idx_rev_user")

    # Phase 4: Coding Lab & Mock Tests
    _ensure_index(database.coding_problems, [("topic", ASCENDING), ("difficulty", ASCENDING)], name="idx_coding_topic_diff")
    _ensure_index(database.coding_problems, [("course_id", ASCENDING), ("module_id", ASCENDING)], name="idx_coding_course_module")
    _ensure_index(database.coding_submissions, [("user_id", ASCENDING), ("problem_id", ASCENDING), ("created_at", DESCENDING)], name="idx_code_sub_user")
    _ensure_index(database.mock_tests, [("model_type", ASCENDING), ("created_at", DESCENDING)], name="idx_mock_model")
    _ensure_index(database.mock_test_attempts, [("user_id", ASCENDING), ("mock_test_id", ASCENDING), ("created_at", DESCENDING)], name="idx_mock_att_user")
    _ensure_index(
        database.course_completion_assignments,
        [("user_id", ASCENDING), ("course_id", ASCENDING)],
        unique=True,
        name="idx_course_assign_user_course",
    )

    # Phase 5: AI Interview
    _ensure_index(database.interview_questions, [("category", ASCENDING)], name="idx_interview_cat")
    _ensure_index(database.interview_sessions, [("user_id", ASCENDING), ("created_at", DESCENDING)], name="idx_interview_user")

    # Phase 6: Social, Groups & Events
    _ensure_index(database.community_posts, [("created_at", DESCENDING)], name="idx_posts_created")
    _ensure_index(database.connections, [("follower_id", ASCENDING), ("following_id", ASCENDING)], unique=True, name="idx_connections_pair")
    _ensure_index(database.chat_messages, [("sender_id", ASCENDING), ("recipient_id", ASCENDING), ("created_at", DESCENDING)], name="idx_chat_pair")
    _ensure_index(database.study_groups, [("created_at", DESCENDING)], name="idx_groups_created")
    _ensure_index(database.group_messages, [("group_id", ASCENDING), ("created_at", ASCENDING)], name="idx_group_msg")
    _ensure_index(database.event_registrations, [("user_id", ASCENDING), ("event_id", ASCENDING)], unique=True, name="idx_event_reg_pair")
    _ensure_index(database.certificates, [("user_id", ASCENDING), ("issued_at", DESCENDING)], name="idx_cert_user")

    # Phase 7: Notes, Bookmarks, Schedules & Settings
    _ensure_index(database.notes, [("user_id", ASCENDING), ("updated_at", DESCENDING)], name="idx_notes_user")
    _ensure_index(database.bookmarks, [("user_id", ASCENDING), ("created_at", DESCENDING)], name="idx_bookmarks_user")
    _ensure_index(database.study_schedules, [("user_id", ASCENDING), ("scheduled_date", ASCENDING)], name="idx_schedules_user")
    _ensure_index(database.system_settings, [("key", ASCENDING)], unique=True, name="idx_settings_key")

    # Enterprise Sessions & Assessment Proctoring
    _ensure_index(database.user_sessions, [("jti", ASCENDING)], unique=True, name="idx_sessions_jti")
    _ensure_index(database.user_sessions, [("user_id", ASCENDING), ("revoked", ASCENDING)], name="idx_sessions_user")
    _ensure_index(database.user_sessions, [("expires_at", ASCENDING)], expireAfterSeconds=0, name="idx_sessions_ttl")
    _ensure_index(database.proctoring_sessions, [("user_id", ASCENDING), ("created_at", DESCENDING)], name="idx_proc_user")
    _ensure_index(database.proctoring_sessions, [("status", ASCENDING), ("created_at", DESCENDING)], name="idx_proc_status")
    _ensure_index(database.proctoring_sessions, [("risk_classification", ASCENDING), ("created_at", DESCENDING)], name="idx_proc_risk")
    _ensure_index(database.proctoring_sessions, [("course_id", ASCENDING), ("assessment_type", ASCENDING)], name="idx_proc_course")
    _ensure_index(database.proctoring_events, [("session_id", ASCENDING), ("created_at", ASCENDING)], name="idx_proc_events_sess")
    _ensure_index(database.proctoring_events, [("student_id", ASCENDING), ("assessment_id", ASCENDING), ("created_at", DESCENDING)], name="idx_proc_events_student_assess")
    _ensure_index(database.proctoring_events, [("user_id", ASCENDING), ("created_at", DESCENDING)], name="idx_proc_events_user")
    _ensure_index(database.proctoring_events, [("evidence_expires_at", ASCENDING)], expireAfterSeconds=0, name="idx_proc_evidence_ttl")

    # Enterprise Mail, Calendar & Structured Study Cohorts
    _ensure_index(database.mail_messages, [("thread_id", ASCENDING), ("created_at", ASCENDING)], name="idx_mail_thread")
    _ensure_index(database.mail_messages, [("participant_ids", ASCENDING), ("created_at", DESCENDING)], name="idx_mail_participants")
    _ensure_index(database.mail_messages, [("sender_id", ASCENDING), ("created_at", DESCENDING)], name="idx_mail_sender")
    _ensure_index(database.calendar_events, [("user_id", ASCENDING), ("start_date", ASCENDING)], name="idx_calendar_user_date")
    _ensure_index(database.calendar_events, [("scope", ASCENDING), ("start_date", ASCENDING)], name="idx_calendar_scope_date")
    _ensure_index(database.group_resources, [("group_id", ASCENDING), ("created_at", DESCENDING)], name="idx_group_res")
    _ensure_index(database.group_sessions, [("group_id", ASCENDING), ("scheduled_at", ASCENDING)], name="idx_group_sess")
