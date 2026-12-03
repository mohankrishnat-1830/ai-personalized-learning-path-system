from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.course_model import serialize_course
from app.models.user_model import serialize_doc
from app.services.auth_service import ServiceError
from app.services.course_service import (
    enroll_student_in_course,
    get_course_detail_for_user,
    issue_course_certificate,
)
from app.utils.response import error_response, success_response
from app.utils.validators import parse_pagination

course_bp = Blueprint("courses", __name__, url_prefix="/courses")


@course_bp.get("")
@jwt_required
def list_courses():
    db = get_db()
    page, limit, skip = parse_pagination(request.args, default_limit=12, max_limit=60)
    search = request.args.get("search", "").strip()
    category = request.args.get("category", "").strip()
    difficulty = request.args.get("difficulty", "").strip()

    query: dict = {}
    if g.current_user.get("role") == "student":
        query["is_published"] = True

    if category and category.lower() != "all":
        query["category"] = category
    if difficulty and difficulty.lower() != "all":
        query["difficulty"] = difficulty
    if search:
        query["$or"] = [
            {"title": {"$regex": search, "$options": "i"}},
            {"description": {"$regex": search, "$options": "i"}},
            {"instructor": {"$regex": search, "$options": "i"}},
        ]

    total = db.courses.count_documents(query)
    docs = list(db.courses.find(query).sort("created_at", DESCENDING).skip(skip).limit(limit))

    user_oid = ObjectId(g.current_user["id"])
    enrollments_map = {
        str(enr["course_id"]): enr
        for enr in db.enrollments.find({"user_id": user_oid})
    }

    items = []
    for doc in docs:
        course = serialize_course(doc)
        cid = course["id"]
        course["modules_count"] = max(1, db.modules.count_documents({"course_id": doc["_id"]}))
        course["topics_count"] = db.topics.count_documents({"course_id": doc["_id"]})
        course["quizzes_count"] = db.quizzes.count_documents({"course_id": doc["_id"]})
        course.setdefault("skills", [])
        course.setdefault("duration_hours", max(4, course["topics_count"] * 2))
        course.setdefault("cover_image_url", "")
        enr = enrollments_map.get(cid)
        course["is_enrolled"] = enr is not None
        course["progress_percentage"] = enr.get("progress_percentage", 0) if enr else 0
        items.append(course)

    return success_response(
        data={"courses": items},
        meta={
            "page": page,
            "limit": limit,
            "total": total,
            "total_pages": max(1, (total + limit - 1) // limit),
        },
        message="Courses loaded from MongoDB.",
    )


@course_bp.get("/categories")
@jwt_required
def list_categories():
    db = get_db()
    categories = [serialize_doc(doc) for doc in db.course_categories.find({}).sort("name", 1)]
    if not categories:
        distinct_names = sorted(c for c in db.courses.distinct("category") if c)
        categories = [{"name": name, "slug": name.lower().replace(" ", "-")} for name in distinct_names]
    return success_response(data={"categories": categories}, message="Course categories loaded.")


@course_bp.get("/<course_id>")
@jwt_required
def course_detail(course_id: str):
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    try:
        detail = get_course_detail_for_user(db, course_id, user_oid)
    except ServiceError as exc:
        return error_response(exc.message, status=exc.status, code=exc.code)
    return success_response(data=detail, message="Course details loaded.")


@course_bp.post("/<course_id>/enroll")
@jwt_required
@roles_required("student")
def enroll(course_id: str):
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    try:
        enrollment = enroll_student_in_course(
            db,
            user_oid=user_oid,
            user_email=g.current_user["email"],
            course_id=course_id,
            ip_address=request.remote_addr,
        )
    except ServiceError as exc:
        return error_response(exc.message, status=exc.status, code=exc.code)
    return success_response(
        data={"enrollment": enrollment},
        message="Enrolled in course successfully.",
        status=201,
    )


@course_bp.post("/<course_id>/certificate")
@jwt_required
@roles_required("student")
def claim_course_certificate(course_id: str):
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    try:
        cert = issue_course_certificate(db, user_oid=user_oid, user_doc=g.current_user_doc, course_id=course_id)
    except ServiceError as exc:
        return error_response(exc.message, status=exc.status, code=exc.code)
    return success_response(
        data={"certificate": cert},
        message="Verified course completion certificate issued.",
        status=201,
    )
