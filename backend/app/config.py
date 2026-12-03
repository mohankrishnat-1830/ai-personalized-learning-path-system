import os
import secrets
from dotenv import load_dotenv

load_dotenv()

_EPHEMERAL_SECRET = secrets.token_urlsafe(48)
_EPHEMERAL_JWT_SECRET = secrets.token_urlsafe(48)


class Config:
    FLASK_ENV = os.getenv("FLASK_ENV", "development")
    FLASK_PORT = int(os.getenv("FLASK_PORT", "5000"))
    SECRET_KEY = os.getenv("SECRET_KEY") or _EPHEMERAL_SECRET
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY") or _EPHEMERAL_JWT_SECRET
    JWT_EXPIRES_MINUTES = int(os.getenv("JWT_EXPIRES_MINUTES", "1440"))
    MONGO_URI = os.getenv("MONGO_URI", "mongodb://127.0.0.1:27017")
    MONGO_DB_NAME = os.getenv("MONGO_DB_NAME", "ai_based_learning_path_system")
    GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
    FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000")
    COOKIE_SECURE = (
        os.getenv("COOKIE_SECURE", "").lower() == "true"
        or FRONTEND_URL.startswith("https://")
    )
    MAX_CONTENT_LENGTH = 16 * 1024 * 1024  # 16 MB upload cap
