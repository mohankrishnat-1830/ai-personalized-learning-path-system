import sys
from pymongo.errors import PyMongoError
from app import create_app
from app.config import Config
from app.extensions import test_mongo_connection

try:
    app = create_app(Config)
except PyMongoError as exc:
    print(f"[FATAL] Could not connect to MongoDB at {Config.MONGO_URI}: {exc}", file=sys.stderr)
    sys.exit(1)

if __name__ == "__main__":
    ok, detail = test_mongo_connection()
    print(f"[MongoDB] Connection status: {ok} ({detail}) | DB: {Config.MONGO_DB_NAME}")
    print(f"[Flask] Starting API server on http://0.0.0.0:{Config.FLASK_PORT}/api/v1")
    app.run(
        host="0.0.0.0",
        port=Config.FLASK_PORT,
        debug=Config.FLASK_ENV == "development",
        use_reloader=False,
    )
