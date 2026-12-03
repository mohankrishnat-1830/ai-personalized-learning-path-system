"""Verify connectivity between the Python Flask backend and MongoDB."""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request

from pymongo import MongoClient
from pymongo.errors import PyMongoError

from app import create_app
from app.config import Config


def main() -> int:
    print(f"[1/3] Checking configuration...")
    print(f"      MONGO_URI     = {Config.MONGO_URI}")
    print(f"      MONGO_DB_NAME = {Config.MONGO_DB_NAME}")
    print(f"      FLASK_PORT    = {Config.FLASK_PORT}")

    print("[2/3] Pinging MongoDB directly with PyMongo...")
    try:
        client = MongoClient(Config.MONGO_URI, serverSelectionTimeoutMS=4000)
        client.admin.command("ping")
        db = client[Config.MONGO_DB_NAME]
        collections = sorted(db.list_collection_names())
        print(f"      MongoDB status: Connected ({len(collections)} collection(s))")
        print(
            f"      Document counts: users={db.users.count_documents({})}, "
            f"courses={db.courses.count_documents({})}, "
            f"topics={db.topics.count_documents({})}, "
            f"quizzes={db.quizzes.count_documents({})}"
        )
    except PyMongoError as exc:
        print(f"[FAIL] MongoDB connection failed: {exc}", file=sys.stderr)
        return 1

    print("[3/3] Verifying Flask app factory + /api/v1/health...")
    try:
        app = create_app(Config)
        with app.test_client() as test_client:
            resp = test_client.get("/api/v1/health")
            payload = resp.get_json()
            if resp.status_code != 200 or not payload or not payload.get("success"):
                print(f"[FAIL] Flask health check failed ({resp.status_code}): {payload}", file=sys.stderr)
                return 1
            print(f"      Flask test_client /api/v1/health -> {resp.status_code}: {json.dumps(payload['data'])}")
    except Exception as exc:
        print(f"[FAIL] Flask app verification error: {exc}", file=sys.stderr)
        return 1

    live_url = f"http://127.0.0.1:{Config.FLASK_PORT}/api/v1/health"
    try:
        with urllib.request.urlopen(live_url, timeout=2) as live_resp:
            body = json.loads(live_resp.read().decode("utf-8"))
            print(f"      Live HTTP {live_url} -> {live_resp.status}: {json.dumps(body.get('data', {}))}")
    except urllib.error.URLError:
        print(f"      Live HTTP {live_url} -> Not currently running (start with: python run.py)")

    print("[OK] Flask backend and MongoDB connection verified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
