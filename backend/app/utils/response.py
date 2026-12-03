from flask import jsonify


def success_response(data=None, message: str = "OK", status: int = 200, meta: dict | None = None):
    payload = {
        "success": True,
        "message": message,
        "data": data if data is not None else {},
    }
    if meta is not None:
        payload["meta"] = meta
    return jsonify(payload), status


def error_response(message: str, status: int = 400, code: str = "BAD_REQUEST", details=None):
    payload = {
        "success": False,
        "message": message,
        "error": {
            "code": code,
            "details": details,
        },
    }
    return jsonify(payload), status
