from bson import ObjectId
from pymongo import ASCENDING
from pymongo.database import Database
from app.models.user_model import serialize_doc


def serialize_course(doc: dict | None) -> dict | None:
    item = serialize_doc(doc)
    if item and "_id" in item:
        item["id"] = item.pop("_id")
    return item


def serialize_module(doc: dict | None) -> dict | None:
    item = serialize_doc(doc)
    if item and "_id" in item:
        item["id"] = item.pop("_id")
    return item


def serialize_topic(doc: dict | None) -> dict | None:
    item = serialize_doc(doc)
    if item and "_id" in item:
        item["id"] = item.pop("_id")
    return item


def find_course_by_id(db: Database, course_id: str | ObjectId) -> dict | None:
    oid = ObjectId(course_id) if isinstance(course_id, str) else course_id
    return db.courses.find_one({"_id": oid})


def list_course_modules(db: Database, course_oid: ObjectId) -> list[dict]:
    return [serialize_module(doc) for doc in db.modules.find({"course_id": course_oid}).sort("order", ASCENDING)]


def list_course_topics(db: Database, course_oid: ObjectId) -> list[dict]:
    return [serialize_topic(doc) for doc in db.topics.find({"course_id": course_oid}).sort("order", ASCENDING)]


def list_course_videos(db: Database, course_oid: ObjectId) -> list[dict]:
    items = []
    for doc in db.videos.find({"course_id": course_oid}).sort("created_at", ASCENDING):
        s = serialize_doc(doc)
        s["id"] = s.pop("_id")
        items.append(s)
    return items


def list_course_pdfs(db: Database, course_oid: ObjectId) -> list[dict]:
    items = []
    for doc in db.pdfs.find({"course_id": course_oid}).sort("created_at", ASCENDING):
        s = serialize_doc(doc)
        s["id"] = s.pop("_id")
        items.append(s)
    return items
