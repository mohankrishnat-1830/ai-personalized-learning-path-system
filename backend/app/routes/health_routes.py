from flask import Blueprint
from app.extensions import test_mongo_connection
from app.utils.response import error_response, success_response

health_bp = Blueprint("health", __name__)


@health_bp.get("/health")
def health_check():
    connected, detail = test_mongo_connection()
    if not connected:
        return error_response(
            "MongoDB connection check failed.",
            status=503,
            code="MONGO_UNAVAILABLE",
            details={"mongodb": detail},
        )
    return success_response(
        data={
            "status": "healthy",
            "service": "flask-api",
            "database": "mongodb",
            "mongodb_status": detail,
        },
        message="Backend and MongoDB are operational.",
    )
