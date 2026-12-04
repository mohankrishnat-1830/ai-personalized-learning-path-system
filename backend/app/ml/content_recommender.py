from __future__ import annotations

import re
from urllib.parse import parse_qs, urlparse
from bson import ObjectId
from pymongo import DESCENDING
from pymongo.database import Database
from app.models.user_model import serialize_doc, utc_now


_YOUTUBE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{6,20}$")


def _extract_youtube_id(raw_url: str | None) -> str | None:
    if not raw_url:
        return None
    trimmed = raw_url.strip()
    try:
        parsed = urlparse(trimmed)
        host = (parsed.hostname or "").lower()
        parts = [p for p in parsed.path.split("/") if p]
        if "youtube.com" in host:
            if parsed.path.startswith("/embed/") and len(parts) >= 2:
                return parts[1] if _YOUTUBE_ID_RE.match(parts[1]) else None
            if len(parts) >= 2 and parts[0] in ("shorts", "live"):
                return parts[1] if _YOUTUBE_ID_RE.match(parts[1]) else None
            v_param = parse_qs(parsed.query).get("v", [])
            if v_param and _YOUTUBE_ID_RE.match(v_param[0]):
                return v_param[0]
        if host == "youtu.be" and parts:
            return parts[0] if _YOUTUBE_ID_RE.match(parts[0]) else None
    except Exception:
        return None
    return None


def _to_embed_url(raw_url: str | None) -> str:
    if not raw_url:
        return ""
    yt_id = _extract_youtube_id(raw_url)
    if yt_id:
        return f"https://www.youtube.com/embed/{yt_id}"
    return raw_url.strip()


def _video_thumbnail(raw_url: str | None, course_banner: str | None) -> str:
    yt_id = _extract_youtube_id(raw_url)
    if yt_id:
        return f"https://img.youtube.com/vi/{yt_id}/hqdefault.jpg"
    return course_banner or ""


def _mastery_level(quiz_acc: float | None, coding_rate: float | None, has_quiz: bool, has_coding: bool) -> str:
    signals = []
    if has_quiz and quiz_acc is not None:
        signals.append(quiz_acc)
    if has_coding and coding_rate is not None:
        signals.append(coding_rate)
    if not signals:
        return "Unassessed"
    avg = sum(signals) / len(signals)
    if avg < 55:
        return "Low"
    if avg < 75:
        return "Developing"
    if avg < 88:
        return "Proficient"
    return "Mastered"


def build_personalized_content_recommendations(db: Database, user_oid: ObjectId) -> dict:
    """Analyze real student learning telemetry in MongoDB and recommend personalized
    videos, reading notes, weak concepts, topics, practice questions, quizzes,
    coding labs, revision items, and additional resources across 9 dimensions.
    """
    now = utc_now()
    user_doc = db.users.find_one({"_id": user_oid}) or {}

    enrollments = list(db.enrollments.find({"user_id": user_oid}))
    progress_docs = list(db.progress.find({"user_id": user_oid}))
    topic_perfs = list(db.topic_performance.find({"user_id": user_oid}))
    quiz_results = list(
        db.quiz_results.find({"user_id": user_oid, "invalidated": {"$ne": True}})
        .sort("created_at", DESCENDING)
        .limit(80)
    )
    coding_subs = list(
        db.coding_submissions.find({"user_id": user_oid, "invalidated": {"$ne": True}})
        .sort("created_at", DESCENDING)
        .limit(120)
    )
    mock_attempts = list(
        db.mock_test_attempts.find({"user_id": user_oid, "invalidated": {"$ne": True}})
        .sort("created_at", DESCENDING)
        .limit(30)
    )
    interview_sessions = list(
        db.interview_sessions.find({"user_id": user_oid, "status": {"$ne": "terminated_proctor"}})
        .sort("created_at", DESCENDING)
        .limit(15)
    )
    rev_docs = list(
        db.revision_recommendations.find({"user_id": user_oid}).sort("priority_score", DESCENDING).limit(15)
    )

    enrolled_course_ids = [enr["course_id"] for enr in enrollments if enr.get("course_id")]
    if enrolled_course_ids:
        courses = list(db.courses.find({"_id": {"$in": enrolled_course_ids}}))
    else:
        courses = list(db.courses.find({"is_published": True}).sort("display_order", 1).limit(8))
    course_map = {str(c["_id"]): c for c in courses}
    target_course_oids = [c["_id"] for c in courses]

    modules = list(db.modules.find({"course_id": {"$in": target_course_oids}}).sort("order", 1))
    module_map = {str(m["_id"]): m for m in modules}
    topics = list(db.topics.find({"course_id": {"$in": target_course_oids}}).sort("order", 1))
    topic_map = {str(t["_id"]): t for t in topics}

    videos = list(db.videos.find({"course_id": {"$in": target_course_oids}}))
    pdfs = list(db.pdfs.find({"course_id": {"$in": target_course_oids}}))
    quizzes = list(db.quizzes.find({"course_id": {"$in": target_course_oids}}))
    coding_problems = list(db.coding_problems.find({"course_id": {"$in": target_course_oids}}))

    # Build per-course & per-topic telemetry lookup
    prog_by_course = {str(p.get("course_id")): p for p in progress_docs if p.get("course_id")}
    tp_by_topic = {str(tp.get("topic_id")): tp for tp in topic_perfs if tp.get("topic_id")}

    completed_topic_set: set[str] = set()
    video_watch_by_topic: dict[str, float] = {}
    reading_done_topics: set[str] = set()
    total_study_minutes = 0
    for p in progress_docs:
        total_study_minutes += int(p.get("time_spent_minutes", 0) or 0)
        for tid in p.get("completed_topic_ids", []):
            completed_topic_set.add(str(tid))
        for tid in p.get("reading_completed_topic_ids", []):
            reading_done_topics.add(str(tid))
        for tid_str, pct in (p.get("video_watch_progress") or {}).items():
            video_watch_by_topic[str(tid_str)] = max(video_watch_by_topic.get(str(tid_str), 0.0), float(pct or 0))
        for tid in p.get("video_completed_topic_ids", []):
            video_watch_by_topic[str(tid)] = max(video_watch_by_topic.get(str(tid), 0.0), 100.0)

    # Coding stats by problem & topic
    best_coding_by_prob: dict[str, float] = {}
    attempts_by_prob: dict[str, int] = {}
    for sub in coding_subs:
        pid = str(sub.get("problem_id") or "")
        if not pid:
            continue
        score = 100.0 if sub.get("passed_all") else float(sub.get("pass_percentage", 0) or 0)
        best_coding_by_prob[pid] = max(best_coding_by_prob.get(pid, 0.0), score)
        attempts_by_prob[pid] = attempts_by_prob.get(pid, 0) + 1

    coding_rate_by_topic: dict[str, float] = {}
    for cp in coding_problems:
        tid_str = str(cp.get("topic_id") or "")
        pid_str = str(cp["_id"])
        if tid_str and pid_str in best_coding_by_prob:
            prev = coding_rate_by_topic.get(tid_str)
            val = best_coding_by_prob[pid_str]
            coding_rate_by_topic[tid_str] = val if prev is None else round((prev + val) / 2.0, 1)

    # Aggregate missed questions from quiz_results & mock_test_attempts
    missed_prompt_map: dict[str, dict] = {}
    total_quiz_attempts = len(quiz_results)
    total_incorrect = 0
    for qr in quiz_results:
        tid_str = str(qr.get("topic_id") or "")
        cid_str = str(qr.get("course_id") or "")
        qid_str = str(qr.get("quiz_id") or "")
        for b in qr.get("breakdown", []) or []:
            if not b.get("is_correct"):
                total_incorrect += 1
                q_key = str(b.get("question_id") or b.get("prompt") or "")[:80]
                if q_key and q_key not in missed_prompt_map:
                    missed_prompt_map[q_key] = {
                        "question_id": str(b.get("question_id") or ""),
                        "prompt": str(b.get("prompt") or "").strip(),
                        "options": b.get("options") or [],
                        "topic_id": tid_str or None,
                        "topic_title": qr.get("topic_title") or (topic_map.get(tid_str) or {}).get("title") or qr.get("quiz_title", "Topic"),
                        "course_id": cid_str or None,
                        "course_title": (course_map.get(cid_str) or {}).get("title", "Course"),
                        "quiz_id": qid_str or None,
                        "source": "Recent Quiz Mistake",
                        "reason": f"Missed during {qr.get('quiz_title', 'Topic Quiz')} ({qr.get('accuracy', 0)}% score).",
                    }

    # Analyze each topic in scope
    topic_diagnostics: list[dict] = []
    watched_without_mastery_count = 0
    topics_by_course: dict[str, list[dict]] = {}
    for t in topics:
        topics_by_course.setdefault(str(t.get("course_id")), []).append(t)

    for cid_str, c_topics in topics_by_course.items():
        c_topics.sort(key=lambda x: int(x.get("order", 1) or 1))
        course_obj = course_map.get(cid_str) or {}
        for idx, t in enumerate(c_topics):
            tid_str = str(t["_id"])
            mid_str = str(t.get("module_id") or "")
            mod_obj = module_map.get(mid_str) or {}
            tp = tp_by_topic.get(tid_str)
            quiz_acc = float(tp["accuracy"]) if tp and tp.get("accuracy") is not None else None
            incorrect_cnt = int(tp.get("incorrect_answers", 0) or 0) if tp else 0
            attempts_cnt = int(tp.get("attempts", 0) or 0) if tp else 0
            tp_time_mins = round(int(tp.get("time_spent_seconds", 0) or 0) / 60.0, 1) if tp else 0.0
            video_pct = round(video_watch_by_topic.get(tid_str, 0.0), 1)
            reading_done = tid_str in reading_done_topics or tid_str in completed_topic_set
            coding_rate = coding_rate_by_topic.get(tid_str)

            has_quiz_attempt = quiz_acc is not None
            has_coding_attempt = coding_rate is not None
            mastery = _mastery_level(quiz_acc, coding_rate, has_quiz_attempt, has_coding_attempt)

            # Explicit rule: watching a video does NOT mean understanding
            watched_no_mastery = bool(
                video_pct >= 85.0 and ((quiz_acc is not None and quiz_acc < 70.0) or (coding_rate is not None and coding_rate < 70.0) or (not has_quiz_attempt and db.quizzes.count_documents({"topic_id": t["_id"]}) > 0))
            )
            if watched_no_mastery:
                watched_without_mastery_count += 1

            prev_topic = c_topics[idx - 1] if idx > 0 else None
            prereq_done = True if prev_topic is None else (str(prev_topic["_id"]) in completed_topic_set)
            is_completed = tid_str in completed_topic_set

            # Priority score: weak mastery & watched-without-mastery rank highest, followed by prerequisite-ready next topics
            priority = 35.0
            if mastery == "Low":
                priority = 96.0 - (quiz_acc or 0.0) * 0.2 + min(12.0, incorrect_cnt * 2.0)
            elif watched_no_mastery:
                priority = 89.0
            elif mastery == "Developing":
                priority = 78.0 - (quiz_acc or 50.0) * 0.15
            elif not is_completed and prereq_done:
                priority = 68.0
            elif not is_completed:
                priority = 48.0
            else:
                priority = 22.0

            topic_diagnostics.append(
                {
                    "topic_doc": t,
                    "topic_id": tid_str,
                    "topic_title": t.get("title", "Topic"),
                    "course_id": cid_str,
                    "course_title": course_obj.get("title", "Course"),
                    "course_difficulty": course_obj.get("difficulty", t.get("difficulty", "Intermediate")),
                    "course_banner": course_obj.get("banner_url") or course_obj.get("cover_image_url") or "",
                    "module_id": mid_str,
                    "module_title": mod_obj.get("title", "Core Curriculum"),
                    "quiz_accuracy": quiz_acc,
                    "incorrect_answers": incorrect_cnt,
                    "attempts": attempts_cnt,
                    "coding_pass_rate": coding_rate,
                    "time_spent_minutes": tp_time_mins,
                    "video_completion_pct": video_pct,
                    "reading_completed": reading_done,
                    "prerequisite_completed": prereq_done,
                    "prerequisite_topic_title": prev_topic.get("title") if prev_topic else None,
                    "is_completed": is_completed,
                    "mastery_level": mastery,
                    "watched_without_mastery": watched_no_mastery,
                    "priority_score": round(priority, 1),
                }
            )

    topic_diagnostics.sort(key=lambda d: (-d["priority_score"], d["topic_title"]))
    diag_by_topic = {d["topic_id"]: d for d in topic_diagnostics}

    # 1. Recommended Videos (including activity-embedded videos + videos collection)
    recommended_videos: list[dict] = []
    seen_video_keys: set[str] = set()

    def _build_video_reason(diag: dict | None, concept_name: str) -> tuple[str, str, dict]:
        if not diag:
            return (
                f"Aligned with your active learning track to strengthen {concept_name}.",
                f"Build solid conceptual fluency in {concept_name} before attempting graded checks.",
                {"type": "course", "title": "Open Course Lesson", "link": "/student/explore-courses"},
            )
        tid = diag["topic_id"]
        cid = diag["course_id"]
        q_acc = diag["quiz_accuracy"]
        inc = diag["incorrect_answers"]
        att = diag["attempts"]
        c_rate = diag["coding_pass_rate"]
        vid_pct = diag["video_completion_pct"]
        linked_quiz = next((q for q in quizzes if str(q.get("topic_id") or "") == tid), None)
        linked_lab = next((cp for cp in coding_problems if str(cp.get("topic_id") or "") == tid), None)

        if diag["watched_without_mastery"]:
            acc_txt = f"{q_acc}% quiz accuracy" if q_acc is not None else "unattempted quiz verification"
            reason = (
                f"You watched {vid_pct}% of this topic's video, but {acc_txt} shows watching alone did not lock in {concept_name}. "
                f"Revisit the core explanation and immediately test yourself."
            )
        elif q_acc is not None and q_acc < 75:
            reason = (
                f"Your recent quiz attempts in {diag['topic_title']} show {q_acc}% accuracy "
                f"({inc} incorrect answer(s) across {att} attempt(s)). Reviewing this lecture targets {concept_name}."
            )
        elif c_rate is not None and c_rate < 75:
            reason = (
                f"Coding lab pass rate in {diag['topic_title']} is {c_rate}%. "
                f"Watch this walkthrough to clarify {concept_name} before retrying the lab."
            )
        elif diag["prerequisite_completed"] and not diag["is_completed"]:
            reason = f"Next prerequisite-ready topic in {diag['course_title']} to advance your curriculum progress."
        else:
            reason = f"Reinforces {concept_name} in {diag['topic_title']} for long-term retention."

        expected = (
            f"Improve {concept_name} mastery from {diag['mastery_level']} to Proficient (>= 80%) and clear topic checkpoints."
        )
        if linked_quiz and (q_acc is None or q_acc < 75):
            next_act = {
                "type": "quiz",
                "title": f"Attempt Quiz: {linked_quiz.get('title', 'Topic Quiz')}",
                "link": f"/student/quizzes/{linked_quiz['_id']}",
            }
        elif linked_lab and (c_rate is None or c_rate < 100):
            next_act = {
                "type": "coding_lab",
                "title": f"Practice Lab: {linked_lab.get('title', 'Coding Lab')}",
                "link": f"/student/coding-lab?courseId={cid}&topicId={tid}&problemId={linked_lab['_id']}",
            }
        else:
            next_act = {
                "type": "lesson",
                "title": f"Open Lesson: {diag['topic_title']}",
                "link": f"/student/courses/{cid}?topicId={tid}",
            }
        return reason, expected, next_act

    for v in videos:
        tid_str = str(v.get("topic_id") or "")
        cid_str = str(v.get("course_id") or "")
        diag = diag_by_topic.get(tid_str)
        course_obj = course_map.get(cid_str) or {}
        topic_obj = topic_map.get(tid_str) or {}
        concept_name = str(v.get("concept_tag") or topic_obj.get("title") or v.get("title") or "Core Concept")
        url = str(v.get("url") or "")
        if not url:
            continue
        v_key = f"{tid_str}:{url}"
        if v_key in seen_video_keys:
            continue
        seen_video_keys.add(v_key)
        reason, expected, next_act = _build_video_reason(diag, concept_name)
        recommended_videos.append(
            {
                "id": str(v["_id"]),
                "title": v.get("title", "Lecture Video"),
                "thumbnail_url": _video_thumbnail(url, course_obj.get("banner_url") or course_obj.get("cover_image_url")),
                "video_url": url,
                "embed_url": _to_embed_url(url),
                "course_id": cid_str,
                "course_title": course_obj.get("title", "Course"),
                "module_title": (diag or {}).get("module_title", "Core Curriculum"),
                "topic_id": tid_str,
                "topic_title": topic_obj.get("title", "Topic"),
                "concept_explained": concept_name,
                "duration_minutes": int(v.get("duration_minutes", 15) or 15),
                "difficulty": topic_obj.get("difficulty") or course_obj.get("difficulty", "Intermediate"),
                "recommended_timestamp": str(v.get("recommended_timestamp") or "00:00 — Key Concept Walkthrough"),
                "reason": reason,
                "expected_outcome": expected,
                "recommended_next_activity": next_act,
                "priority_score": (diag or {}).get("priority_score", 55.0),
                "mastery_level": (diag or {}).get("mastery_level", "Unassessed"),
            }
        )

    # Also include video activities defined inside topics.activities
    for diag in topic_diagnostics:
        t_doc = diag["topic_doc"]
        for act in t_doc.get("activities") or []:
            if not isinstance(act, dict) or act.get("type") != "video" or not act.get("url"):
                continue
            url = str(act["url"])
            v_key = f"{diag['topic_id']}:{url}"
            if v_key in seen_video_keys:
                continue
            seen_video_keys.add(v_key)
            concept_name = str(act.get("concept_tag") or diag["topic_title"])
            reason, expected, next_act = _build_video_reason(diag, concept_name)
            recommended_videos.append(
                {
                    "id": str(act.get("id") or f"vid_{diag['topic_id']}"),
                    "title": act.get("title") or f"{diag['topic_title']} Lecture",
                    "thumbnail_url": _video_thumbnail(url, diag["course_banner"]),
                    "video_url": url,
                    "embed_url": _to_embed_url(url),
                    "course_id": diag["course_id"],
                    "course_title": diag["course_title"],
                    "module_title": diag["module_title"],
                    "topic_id": diag["topic_id"],
                    "topic_title": diag["topic_title"],
                    "concept_explained": concept_name,
                    "duration_minutes": int(act.get("duration_minutes", 15) or 15),
                    "difficulty": diag["course_difficulty"],
                    "recommended_timestamp": str(act.get("recommended_timestamp") or "00:00 — Core Section"),
                    "reason": reason,
                    "expected_outcome": expected,
                    "recommended_next_activity": next_act,
                    "priority_score": diag["priority_score"],
                    "mastery_level": diag["mastery_level"],
                }
            )
    recommended_videos.sort(key=lambda x: -float(x.get("priority_score", 0)))

    # 2. Reading Materials & Notes
    reading_materials: list[dict] = []
    for diag in topic_diagnostics[:12]:
        t_doc = diag["topic_doc"]
        notes = str(t_doc.get("study_notes") or "").strip()
        summary = str(t_doc.get("summary") or "").strip()
        if notes or summary:
            reading_materials.append(
                {
                    "id": f"notes_{diag['topic_id']}",
                    "title": f"{diag['topic_title']} — Study Notes & Examples",
                    "type": "study_notes",
                    "course_id": diag["course_id"],
                    "course_title": diag["course_title"],
                    "module_title": diag["module_title"],
                    "topic_id": diag["topic_id"],
                    "topic_title": diag["topic_title"],
                    "excerpt": (notes or summary)[:240],
                    "estimated_minutes": int(t_doc.get("estimated_minutes", 20) or 20),
                    "reading_completed": diag["reading_completed"],
                    "reason": (
                        f"Quiz accuracy is {diag['quiz_accuracy']}% — review structured notes before retaking."
                        if diag["quiz_accuracy"] is not None and diag["quiz_accuracy"] < 75
                        else f"Core conceptual reading for {diag['topic_title']}."
                    ),
                    "link": f"/student/courses/{diag['course_id']}?topicId={diag['topic_id']}",
                    "priority_score": diag["priority_score"],
                }
            )

    # 3. Specific Weak Concepts
    weak_concepts: list[dict] = []
    for diag in topic_diagnostics:
        is_weak = (
            diag["mastery_level"] in ("Low", "Developing")
            or diag["watched_without_mastery"]
            or (diag["coding_pass_rate"] is not None and diag["coding_pass_rate"] < 75)
        )
        if is_weak:
            weak_concepts.append(
                {
                    "topic_id": diag["topic_id"],
                    "concept": diag["topic_title"],
                    "course_id": diag["course_id"],
                    "course_title": diag["course_title"],
                    "module_title": diag["module_title"],
                    "quiz_accuracy": diag["quiz_accuracy"],
                    "coding_pass_rate": diag["coding_pass_rate"],
                    "incorrect_answers": diag["incorrect_answers"],
                    "attempts": diag["attempts"],
                    "video_completion_pct": diag["video_completion_pct"],
                    "mastery_level": diag["mastery_level"],
                    "watched_without_mastery": diag["watched_without_mastery"],
                    "reason": (
                        "Video watched without assessment mastery — verify understanding with quiz/lab."
                        if diag["watched_without_mastery"]
                        else f"{diag['incorrect_answers']} incorrect answer(s) across {diag['attempts']} attempt(s)."
                    ),
                    "recommended_action": f"Review {diag['topic_title']} notes/video and score >= 80% on practice check.",
                    "link": f"/student/courses/{diag['course_id']}?topicId={diag['topic_id']}",
                }
            )

    # 4. Learning Topics (remedial + prerequisite-ready next topics)
    recommended_topics = [
        {
            "topic_id": d["topic_id"],
            "title": d["topic_title"],
            "course_id": d["course_id"],
            "course_title": d["course_title"],
            "module_title": d["module_title"],
            "difficulty": d["course_difficulty"],
            "mastery_level": d["mastery_level"],
            "quiz_accuracy": d["quiz_accuracy"],
            "time_spent_minutes": d["time_spent_minutes"],
            "prerequisite_completed": d["prerequisite_completed"],
            "is_completed": d["is_completed"],
            "reason": (
                f"Low mastery ({d['quiz_accuracy']}%) — remedial focus required."
                if d["mastery_level"] == "Low"
                else (
                    "Watched video without mastery verification."
                    if d["watched_without_mastery"]
                    else ("Prerequisite completed — ready to learn next." if d["prerequisite_completed"] and not d["is_completed"] else "Reinforce topic mastery.")
                )
            ),
            "link": f"/student/courses/{d['course_id']}?topicId={d['topic_id']}",
            "priority_score": d["priority_score"],
        }
        for d in topic_diagnostics[:10]
    ]

    # 5. Practice Questions (missed questions first, then questions from weak topics; never expose answers)
    practice_questions: list[dict] = list(missed_prompt_map.values())[:8]
    if len(practice_questions) < 8:
        weak_topic_oids = [
            ObjectId(d["topic_id"])
            for d in topic_diagnostics
            if d["mastery_level"] in ("Low", "Developing", "Unassessed") and ObjectId.is_valid(d["topic_id"])
        ][:8]
        weak_quizzes = list(db.quizzes.find({"topic_id": {"$in": weak_topic_oids}})) if weak_topic_oids else quizzes[:5]
        for wq in weak_quizzes:
            if len(practice_questions) >= 10:
                break
            for qdoc in db.questions.find({"quiz_id": wq["_id"]}).limit(3):
                q_key = str(qdoc["_id"])
                if q_key in missed_prompt_map:
                    continue
                tid_str = str(wq.get("topic_id") or "")
                cid_str = str(wq.get("course_id") or "")
                practice_questions.append(
                    {
                        "question_id": q_key,
                        "prompt": qdoc.get("prompt", ""),
                        "options": qdoc.get("options", []),
                        "topic_id": tid_str or None,
                        "topic_title": wq.get("topic_title") or (topic_map.get(tid_str) or {}).get("title") or wq.get("title", "Topic"),
                        "course_id": cid_str or None,
                        "course_title": (course_map.get(cid_str) or {}).get("title", "Course"),
                        "quiz_id": str(wq["_id"]),
                        "source": "Targeted Practice Bank",
                        "reason": f"Practice question for {wq.get('topic_title') or wq.get('title', 'target concept')}.",
                    }
                )
                if len(practice_questions) >= 10:
                    break

    # 6. Recommended Quizzes
    latest_quiz_by_id: dict[str, dict] = {}
    for qr in quiz_results:
        qid_str = str(qr.get("quiz_id") or "")
        if qid_str and qid_str not in latest_quiz_by_id:
            latest_quiz_by_id[qid_str] = qr

    recommended_quizzes: list[dict] = []
    for qz in quizzes:
        qid_str = str(qz["_id"])
        tid_str = str(qz.get("topic_id") or "")
        cid_str = str(qz.get("course_id") or "")
        course_obj = course_map.get(cid_str) or {}
        last_attempt = latest_quiz_by_id.get(qid_str)
        last_acc = float(last_attempt.get("accuracy", 0)) if last_attempt else None
        passing = int(qz.get("passing_score", 60) or 60)
        if last_acc is not None and last_acc >= 85:
            continue
        q_count = db.questions.count_documents({"quiz_id": qz["_id"]})
        if last_acc is None:
            reason = "Not yet attempted — complete to verify concept understanding."
            prio = 72.0
        else:
            reason = f"Last attempt scored {last_acc}% (target >= {passing}%). Retake after reviewing topic notes."
            prio = 92.0 - last_acc * 0.25
        recommended_quizzes.append(
            {
                "quiz_id": qid_str,
                "title": qz.get("title", "Quiz"),
                "course_id": cid_str,
                "course_title": course_obj.get("title", "Course"),
                "topic_id": tid_str or None,
                "topic_title": qz.get("topic_title") or (topic_map.get(tid_str) or {}).get("title", ""),
                "difficulty": qz.get("difficulty", "Intermediate"),
                "question_count": q_count,
                "passing_score": passing,
                "last_accuracy": last_acc,
                "reason": reason,
                "link": f"/student/quizzes/{qid_str}",
                "priority_score": round(prio, 1),
            }
        )
    recommended_quizzes.sort(key=lambda x: -float(x["priority_score"]))

    # 7. Coding Exercises & Labs
    recommended_coding_labs: list[dict] = []
    for cp in coding_problems:
        pid_str = str(cp["_id"])
        tid_str = str(cp.get("topic_id") or "")
        cid_str = str(cp.get("course_id") or "")
        best_score = best_coding_by_prob.get(pid_str)
        if best_score is not None and best_score >= 100.0:
            continue
        course_obj = course_map.get(cid_str) or {}
        attempts = attempts_by_prob.get(pid_str, 0)
        if best_score is None:
            reason = "Hands-on coding lab unattempted — practice applying concepts in code."
            prio = 74.0
        else:
            reason = f"Highest pass rate is {best_score}% across {attempts} run(s). Resolve remaining edge cases."
            prio = 93.0 - best_score * 0.2
        recommended_coding_labs.append(
            {
                "problem_id": pid_str,
                "title": cp.get("title", "Coding Lab"),
                "topic": cp.get("topic", ""),
                "topic_id": tid_str or None,
                "course_id": cid_str,
                "course_title": course_obj.get("title", cp.get("course_title", "Course")),
                "difficulty": cp.get("difficulty", "Medium"),
                "problem_mode": cp.get("problem_mode", "code"),
                "best_pass_rate": best_score,
                "attempts": attempts,
                "reason": reason,
                "link": f"/student/coding-lab?courseId={cid_str}&problemId={pid_str}" if cid_str else f"/student/coding-lab?problemId={pid_str}",
                "priority_score": round(prio, 1),
            }
        )
    recommended_coding_labs.sort(key=lambda x: -float(x["priority_score"]))

    # 8. Revision Materials (from revision_recommendations + low-mastery topics)
    revision_materials: list[dict] = []
    seen_rev_topics: set[str] = set()
    for rev in rev_docs:
        tid_str = str(rev.get("topic_id") or "")
        cid_str = str(rev.get("course_id") or "")
        seen_rev_topics.add(tid_str)
        revision_materials.append(
            {
                "id": str(rev.get("_id")),
                "topic_id": tid_str or None,
                "course_id": cid_str or None,
                "topic_title": rev.get("topic_title", "Topic"),
                "accuracy": float(rev.get("accuracy", 0) or 0),
                "severity": rev.get("severity", "Medium"),
                "retention_pct": rev.get("retention_pct"),
                "suggested_minutes": int(rev.get("suggested_minutes", 30) or 30),
                "recommended_date": rev.get("recommended_date"),
                "rationale": rev.get("rationale", "Scheduled spaced repetition review."),
                "link": f"/student/courses/{cid_str}?topicId={tid_str}" if cid_str else "/student/ai-learning-path",
            }
        )
    for wc in weak_concepts:
        if wc["topic_id"] in seen_rev_topics:
            continue
        revision_materials.append(
            {
                "id": f"rev_{wc['topic_id']}",
                "topic_id": wc["topic_id"],
                "course_id": wc["course_id"],
                "topic_title": wc["concept"],
                "accuracy": wc["quiz_accuracy"] if wc["quiz_accuracy"] is not None else 0.0,
                "severity": "High" if wc["mastery_level"] == "Low" else "Medium",
                "retention_pct": None,
                "suggested_minutes": 30,
                "recommended_date": now.isoformat(),
                "rationale": wc["reason"],
                "link": wc["link"],
            }
        )

    # 9. Additional Learning Resources (PDFs + activity resources/practice)
    additional_resources: list[dict] = []
    for pdf in pdfs:
        tid_str = str(pdf.get("topic_id") or "")
        cid_str = str(pdf.get("course_id") or "")
        course_obj = course_map.get(cid_str) or {}
        topic_obj = topic_map.get(tid_str) or {}
        additional_resources.append(
            {
                "id": str(pdf["_id"]),
                "title": pdf.get("title", "PDF Workbook"),
                "resource_type": "pdf",
                "url": pdf.get("url", ""),
                "course_id": cid_str,
                "course_title": course_obj.get("title", "Course"),
                "topic_id": tid_str or None,
                "topic_title": topic_obj.get("title", ""),
                "duration_minutes": int(pdf.get("duration_minutes", 15) or 15),
                "reason": f"Reference sheet for {topic_obj.get('title') or course_obj.get('title', 'course review')}.",
            }
        )
    for diag in topic_diagnostics:
        for act in diag["topic_doc"].get("activities") or []:
            if isinstance(act, dict) and act.get("type") in ("practice", "resource", "pdf") and act.get("url"):
                additional_resources.append(
                    {
                        "id": str(act.get("id") or f"res_{diag['topic_id']}"),
                        "title": act.get("title", "Supplemental Resource"),
                        "resource_type": act.get("type", "resource"),
                        "url": act.get("url", ""),
                        "course_id": diag["course_id"],
                        "course_title": diag["course_title"],
                        "topic_id": diag["topic_id"],
                        "topic_title": diag["topic_title"],
                        "duration_minutes": int(act.get("duration_minutes", 10) or 10),
                        "reason": f"Extra {act.get('type')} material for {diag['topic_title']}.",
                    }
                )

    avg_quiz = (
        round(sum(float(q.get("accuracy", 0)) for q in quiz_results) / len(quiz_results), 1)
        if quiz_results
        else None
    )
    avg_coding = (
        round(sum(best_coding_by_prob.values()) / len(best_coding_by_prob), 1)
        if best_coding_by_prob
        else None
    )
    avg_mock = (
        round(sum(float(m.get("accuracy", 0)) for m in mock_attempts) / len(mock_attempts), 1)
        if mock_attempts
        else None
    )
    iv_scores = [float(iv.get("average_score", 0)) for iv in interview_sessions if iv.get("average_score") is not None]
    avg_interview = round(sum(iv_scores) / len(iv_scores), 1) if iv_scores else None
    avg_video_pct = (
        round(sum(video_watch_by_topic.values()) / len(video_watch_by_topic), 1)
        if video_watch_by_topic
        else 0.0
    )

    student_profile = {
        "student_name": user_doc.get("full_name", "Student"),
        "enrolled_courses_count": len(enrolled_course_ids),
        "completed_topics_count": len(completed_topic_set),
        "total_topics_tracked": len(topic_diagnostics),
        "quiz_attempts_count": total_quiz_attempts,
        "avg_quiz_accuracy": avg_quiz,
        "total_incorrect_answers": total_incorrect,
        "avg_coding_pass_rate": avg_coding,
        "avg_mock_accuracy": avg_mock,
        "avg_interview_score": avg_interview,
        "total_study_minutes": total_study_minutes,
        "avg_video_completion_pct": avg_video_pct,
        "reading_completed_count": len(reading_done_topics),
        "weak_concepts_count": len(weak_concepts),
        "watched_without_mastery_count": watched_without_mastery_count,
        "pending_prerequisites_count": sum(1 for d in topic_diagnostics if not d["prerequisite_completed"] and not d["is_completed"]),
        "revision_items_count": len(revision_materials),
    }

    payload = {
        "student_profile": student_profile,
        "recommended_videos": recommended_videos[:12],
        "reading_materials": reading_materials[:12],
        "weak_concepts": weak_concepts[:12],
        "recommended_topics": recommended_topics[:10],
        "practice_questions": practice_questions[:10],
        "recommended_quizzes": recommended_quizzes[:10],
        "recommended_coding_labs": recommended_coding_labs[:10],
        "revision_materials": revision_materials[:10],
        "additional_resources": additional_resources[:12],
        "generated_at": now.isoformat(),
    }

    db.content_recommendations.update_one(
        {"user_id": user_oid},
        {
            "$set": {
                "user_id": user_oid,
                "student_profile": student_profile,
                "counts": {
                    "videos": len(payload["recommended_videos"]),
                    "reading_materials": len(payload["reading_materials"]),
                    "weak_concepts": len(payload["weak_concepts"]),
                    "topics": len(payload["recommended_topics"]),
                    "practice_questions": len(payload["practice_questions"]),
                    "quizzes": len(payload["recommended_quizzes"]),
                    "coding_labs": len(payload["recommended_coding_labs"]),
                    "revisions": len(payload["revision_materials"]),
                    "additional_resources": len(payload["additional_resources"]),
                },
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )
    return payload
