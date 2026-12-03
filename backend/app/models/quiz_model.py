from bson import ObjectId
from pymongo import ASCENDING, DESCENDING
from pymongo.database import Database
from app.models.user_model import serialize_doc


def serialize_quiz(doc: dict | None) -> dict | None:
    item = serialize_doc(doc)
    if item and "_id" in item:
        item["id"] = item.pop("_id")
    return item


def serialize_question(doc: dict, include_answer: bool = False) -> dict:
    item = serialize_doc(doc)
    if "_id" in item:
        item["id"] = item.pop("_id")
    if not include_answer:
        item.pop("correct_option_index", None)
        item.pop("explanation", None)
    return item


def get_quiz_questions(db: Database, quiz_oid: ObjectId, include_answer: bool = False) -> list[dict]:
    docs = db.questions.find({"quiz_id": quiz_oid}).sort("order", ASCENDING)
    return [serialize_question(doc, include_answer=include_answer) for doc in docs]


def get_student_quiz_results(db: Database, user_oid: ObjectId, limit: int = 30) -> list[dict]:
    items = []
    for doc in db.quiz_results.find({"user_id": user_oid}).sort("created_at", DESCENDING).limit(limit):
        s = serialize_doc(doc)
        s["id"] = s.pop("_id")
        items.append(s)
    return items
