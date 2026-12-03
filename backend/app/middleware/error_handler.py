from flask import Flask
from pymongo.errors import PyMongoError
from werkzeug.exceptions import HTTPException
from app.utils.response import error_response


def register_error_handlers(app: Flask) -> None:
    @app.errorhandler(400)
    def handle_bad_request(err):
        return error_response(getattr(err, "description", "Bad request"), status=400, code="BAD_REQUEST")

    @app.errorhandler(404)
    def handle_not_found(err):
        return error_response("The requested endpoint was not found.", status=404, code="NOT_FOUND")

    @app.errorhandler(405)
    def handle_method_not_allowed(err):
        return error_response("HTTP method not allowed for this endpoint.", status=405, code="METHOD_NOT_ALLOWED")

    @app.errorhandler(429)
    def handle_rate_limit(err):
        return error_response(
            "Too many requests. Please slow down and try again shortly.",
            status=429,
            code="RATE_LIMIT_EXCEEDED",
        )

    @app.errorhandler(PyMongoError)
    def handle_mongo_error(err):
        app.logger.error(f"MongoDB error: {err}")
        return error_response(
            "Database service encountered an error.",
            status=503,
            code="DATABASE_ERROR",
        )

    @app.errorhandler(Exception)
    def handle_unexpected_error(err):
        if isinstance(err, HTTPException):
            return error_response(err.description or "HTTP Error", status=err.code or 500, code="HTTP_ERROR")
        app.logger.exception("Unhandled server exception")
        return error_response(
            "An internal server error occurred.",
            status=500,
            code="INTERNAL_SERVER_ERROR",
        )
