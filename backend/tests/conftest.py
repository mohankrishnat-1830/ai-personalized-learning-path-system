"""Keep MongoDB tidy: tests use throw-away databases that are dropped when the run ends,
so only the real `ai_based_learning_path_system` database remains."""
import os

TEST_DB_PREFIX = "ai_based_learning_path_system_test"


def pytest_sessionfinish(session, exitstatus):  # noqa: ARG001
    try:
        from pymongo import MongoClient

        uri = os.getenv("MONGO_URI", "mongodb://127.0.0.1:27017")
        client = MongoClient(uri, serverSelectionTimeoutMS=3000)
        for name in client.list_database_names():
            if name.startswith(TEST_DB_PREFIX):
                client.drop_database(name)
        client.close()
    except Exception:
        pass
