import os
from flask import Blueprint, Flask, request, send_from_directory
from flask_cors import CORS
from app.config import Config
from app.extensions import init_mongo, limiter
from app.middleware.error_handler import register_error_handlers
from app.routes.admin_routes import admin_bp
from app.routes.ai_routes import ai_bp
from app.routes.analytics_routes import analytics_bp
from app.routes.auth_routes import auth_bp
from app.routes.calendar_routes import calendar_bp
from app.routes.coding_routes import coding_bp
from app.routes.community_routes import community_bp
from app.routes.course_routes import course_bp
from app.routes.event_routes import event_bp
from app.routes.health_routes import health_bp
from app.routes.interview_routes import interview_bp
from app.routes.mail_routes import mail_bp
from app.routes.mock_test_routes import mock_test_bp
from app.routes.notes_routes import notes_bp
from app.routes.notification_routes import notification_bp
from app.routes.portfolio_routes import portfolio_bp
from app.routes.proctoring_routes import proctoring_bp
from app.routes.progress_routes import progress_bp
from app.routes.quiz_routes import quiz_bp
from app.routes.reports_routes import reports_bp
from app.routes.student_routes import student_bp
from app.ws import init_chat_ws


def create_app(config_object=Config) -> Flask:
    app = Flask(__name__)
    app.config.from_object(config_object)

    # Allow frontend origin(s) with credentials for HttpOnly JWT cookies + Bearer headers
    frontend_origin = app.config.get("FRONTEND_URL", "http://localhost:3000")
    allowed_origins = list(
        {
            frontend_origin,
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        }
    )
    CORS(
        app,
        resources={r"/api/*": {"origins": allowed_origins}},
        supports_credentials=True,
        allow_headers=["Content-Type", "Authorization"],
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    )

    limiter.init_app(app)

    # Initialize MongoDB connection and indexes
    init_mongo(app.config["MONGO_URI"], app.config["MONGO_DB_NAME"])

    # Register versioned API blueprint (/api/v1)
    api_v1 = Blueprint("api_v1", __name__, url_prefix="/api/v1")
    api_v1.register_blueprint(health_bp)
    api_v1.register_blueprint(auth_bp)
    api_v1.register_blueprint(student_bp)
    api_v1.register_blueprint(admin_bp)
    api_v1.register_blueprint(course_bp)
    api_v1.register_blueprint(progress_bp)
    api_v1.register_blueprint(quiz_bp)
    api_v1.register_blueprint(notification_bp)
    api_v1.register_blueprint(ai_bp)
    api_v1.register_blueprint(analytics_bp)
    api_v1.register_blueprint(coding_bp)
    api_v1.register_blueprint(mock_test_bp)
    api_v1.register_blueprint(interview_bp)
    api_v1.register_blueprint(community_bp)
    api_v1.register_blueprint(event_bp)
    api_v1.register_blueprint(portfolio_bp)
    api_v1.register_blueprint(notes_bp)
    api_v1.register_blueprint(reports_bp)
    api_v1.register_blueprint(proctoring_bp)
    api_v1.register_blueprint(mail_bp)
    api_v1.register_blueprint(calendar_bp)

    uploads_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "uploads"))
    os.makedirs(uploads_dir, exist_ok=True)

    @api_v1.get("/uploads/<path:filename>")
    def serve_upload(filename: str):
        resolved = os.path.abspath(os.path.join(uploads_dir, filename))
        if not resolved.startswith(uploads_dir + os.sep):
            return {"success": False, "error": {"code": "FORBIDDEN", "message": "Invalid upload path."}}, 403
        ext = os.path.splitext(resolved)[1].lower()
        inline_safe = ext in {".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp4", ".webm", ".pdf"}
        rel_path = os.path.relpath(resolved, uploads_dir).replace(os.sep, "/")
        return send_from_directory(uploads_dir, rel_path, as_attachment=not inline_safe)

    app.register_blueprint(api_v1)
    init_chat_ws(app)

    # Serve production Vite build (dist/) when deployed standalone via Flask
    dist_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "dist"))
    if os.path.isdir(dist_dir):
        @app.get("/")
        def serve_spa_root():
            return send_from_directory(dist_dir, "index.html")

        @app.get("/<path:path>")
        def serve_spa_assets(path: str):
            if path.startswith("api/"):
                return {"success": False, "error": {"code": "NOT_FOUND", "message": "API endpoint not found."}}, 404
            candidate = os.path.join(dist_dir, path)
            if os.path.isfile(candidate):
                return send_from_directory(dist_dir, path)
            return send_from_directory(dist_dir, "index.html")

    register_error_handlers(app)

    @app.after_request
    def apply_compliance_security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()")
        if request.path.startswith("/api/v1/auth") or request.path.endswith("/export-data"):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
        if app.config.get("COOKIE_SECURE"):
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response

    return app

