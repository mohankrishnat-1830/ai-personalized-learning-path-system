from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import roles_required
from app.models.course_model import serialize_course
from app.models.user_model import record_audit_log, serialize_doc, utc_now
from app.services.auth_service import ServiceError
from app.services.course_service import (
    enroll_student_in_course,
    get_course_detail_for_user,
    issue_course_certificate,
)
from app.utils.response import error_response, success_response
from app.utils.validators import parse_object_id, parse_pagination

course_bp = Blueprint("courses", __name__, url_prefix="/courses")


def _difficulty_rank(raw_diff: str | None) -> int:
    val = (raw_diff or "").strip().lower()
    if val in ("easy", "beginner"):
        return 1
    if val in ("moderate", "intermediate", "medium"):
        return 2
    if val in ("advanced", "hard"):
        return 3
    return 4


def _difficulty_tier(raw_diff: str | None) -> str:
    rank = _difficulty_rank(raw_diff)
    if rank == 1:
        return "easy"
    if rank == 3:
        return "advanced"
    return "medium"


def _default_banner_for_difficulty(raw_diff: str | None) -> str:
    rank = _difficulty_rank(raw_diff)
    if rank == 1:
        return "emerald-easy"
    if rank == 3:
        return "rose-advanced"
    return "indigo-moderate"


@course_bp.get("")
@jwt_required
def list_courses():
    db = get_db()
    page, limit, skip = parse_pagination(request.args, default_limit=60, max_limit=120)
    search = request.args.get("search", "").strip()
    category = request.args.get("category", "").strip()
    difficulty = request.args.get("difficulty", "").strip()

    query: dict = {}
    if g.current_user.get("role") == "student":
        query["is_published"] = True

    if category and category.lower() != "all":
        query["category"] = category
    if difficulty and difficulty.lower() != "all":
        d_low = difficulty.lower()
        if d_low in ("easy", "beginner"):
            query["difficulty"] = {"$in": ["Easy", "Beginner", "easy", "beginner"]}
        elif d_low in ("moderate", "intermediate", "medium"):
            query["difficulty"] = {"$in": ["Moderate", "Intermediate", "Medium", "moderate", "intermediate", "medium"]}
        elif d_low in ("advanced", "hard"):
            query["difficulty"] = {"$in": ["Advanced", "Hard", "advanced", "hard"]}
        else:
            query["difficulty"] = difficulty
    if search:
        query["$or"] = [
            {"title": {"$regex": search, "$options": "i"}},
            {"description": {"$regex": search, "$options": "i"}},
            {"short_description": {"$regex": search, "$options": "i"}},
            {"instructor": {"$regex": search, "$options": "i"}},
            {"skills": {"$regex": search, "$options": "i"}},
        ]

    all_matching = list(db.courses.find(query))
    all_matching.sort(
        key=lambda c: (
            _difficulty_rank(c.get("difficulty")),
            int(c.get("display_order") if c.get("display_order") is not None else 9999),
            (c.get("title") or "").lower(),
        )
    )
    total = len(all_matching)
    docs = all_matching[skip : skip + limit]

    user_oid = ObjectId(g.current_user["id"])
    enrollments_map = {
        str(enr["course_id"]): enr
        for enr in db.enrollments.find({"user_id": user_oid})
    }

    items = []
    for doc in docs:
        course = serialize_course(doc)
        cid = course["id"]
        coid = doc["_id"]
        real_modules = db.modules.count_documents({"course_id": coid})
        real_topics = db.topics.count_documents({"course_id": coid})
        course["modules_count"] = real_modules if real_modules > 0 else (1 if real_topics > 0 else 0)
        course["topics_count"] = real_topics
        course["quizzes_count"] = db.quizzes.count_documents({"course_id": coid})
        course["coding_labs_count"] = db.coding_problems.count_documents({"course_id": coid})
        course["enrolled_count"] = db.enrollments.count_documents({"course_id": coid})

        reviews = list(db.course_reviews.find({"course_id": coid}, {"rating": 1}))
        course["rating_count"] = len(reviews)
        course["rating"] = round(sum(float(r.get("rating", 0)) for r in reviews) / len(reviews), 1) if reviews else None

        course.setdefault("skills", [])
        course.setdefault("learning_objectives", [])
        course.setdefault("prerequisites", [])
        course.setdefault("duration_hours", max(4, course["topics_count"] * 2))
        banner_ref = course.get("banner_url") or course.get("cover_image_url") or ""
        course["banner_url"] = banner_ref
        course["cover_image_url"] = banner_ref
        course.setdefault("thumbnail_url", banner_ref)
        course.setdefault("display_order", 1)
        course["status"] = course.get("status") or ("published" if course.get("is_published", True) else "draft")
        course["difficulty_tier"] = _difficulty_tier(course.get("difficulty"))
        if not course.get("short_description"):
            course["short_description"] = (course.get("description") or "")[:180]
        if not course.get("banner_theme"):
            course["banner_theme"] = _default_banner_for_difficulty(course.get("difficulty"))
        enr = enrollments_map.get(cid)
        course["is_enrolled"] = enr is not None
        course["progress_percentage"] = enr.get("progress_percentage", 0) if enr else 0
        items.append(course)

    return success_response(
        data={
            "courses": items,
            "sections": {
                "easy": [c for c in items if c["difficulty_tier"] == "easy"],
                "medium": [c for c in items if c["difficulty_tier"] == "medium"],
                "advanced": [c for c in items if c["difficulty_tier"] == "advanced"],
            },
        },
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


@course_bp.post("/<course_id>/feedback")
@jwt_required
@roles_required("student")
def submit_course_feedback(course_id: str):
    coid = parse_object_id(course_id)
    if coid is None:
        return error_response("Invalid course ID.", status=400, code="INVALID_ID")
    db = get_db()
    course_doc = db.courses.find_one({"_id": coid})
    if not course_doc:
        return error_response("Course not found.", status=404, code="NOT_FOUND")
    user_oid = ObjectId(g.current_user["id"])
    if not db.enrollments.find_one({"user_id": user_oid, "course_id": coid}):
        return error_response("Enroll in this course before submitting a rating.", status=403, code="NOT_ENROLLED")

    body = request.get_json(silent=True) or {}
    try:
        rating_val = int(body.get("rating", 0))
    except Exception:
        rating_val = 0
    if rating_val < 1 or rating_val > 5:
        return error_response("Rating must be an integer between 1 and 5.", status=400, code="VALIDATION_ERROR")
    comment = str(body.get("comment", "")).strip()[:600]
    now = utc_now()
    db.course_reviews.update_one(
        {"course_id": coid, "user_id": user_oid},
        {
            "$set": {
                "rating": rating_val,
                "comment": comment,
                "student_name": g.current_user.get("full_name", "Student"),
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )
    reviews = list(db.course_reviews.find({"course_id": coid}, {"rating": 1}))
    avg_rating = round(sum(float(r.get("rating", 0)) for r in reviews) / len(reviews), 1) if reviews else None
    record_audit_log(
        db,
        action="course.feedback_submitted",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="course",
        target_id=course_id,
        details={"rating": rating_val},
        ip_address=request.remote_addr,
    )
    return success_response(
        data={"rating": avg_rating, "rating_count": len(reviews), "my_rating": rating_val},
        message="Course feedback saved.",
        status=201,
    )
