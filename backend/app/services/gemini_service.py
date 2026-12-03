"""
Server-side Gemini API integration using google-genai SDK.
Falls back cleanly to structured deterministic academic feedback when GEMINI_API_KEY
is unconfigured or set to a placeholder so local development never crashes.
"""
import json
import os
import re
from datetime import datetime, timezone
from typing import Any
from flask import current_app


_PLACEHOLDER_KEYS = {"", "your_gemini_api_key", "MY_GEMINI_API_KEY", "changeme"}


def _get_gemini_model() -> str:
    return (os.getenv("GEMINI_MODEL") or "gemini-2.5-flash").strip()


def _get_gemini_client():
    api_key = (
        current_app.config.get("GEMINI_API_KEY")
        if current_app
        else os.getenv("GEMINI_API_KEY", "")
    )
    api_key = (api_key or "").strip()
    if api_key in _PLACEHOLDER_KEYS:
        return None
    try:
        from google import genai
        from google.genai import types

        return genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(headers={"User-Agent": "aistudio-build"}),
        )
    except Exception:
        return None


def gemini_is_configured() -> bool:
    api_key = (
        current_app.config.get("GEMINI_API_KEY")
        if current_app
        else os.getenv("GEMINI_API_KEY", "")
    )
    return bool(api_key and api_key.strip() not in _PLACEHOLDER_KEYS)


def generate_study_assistant_reply(
    question: str,
    weak_topics: list[str],
    readiness_score: float,
    course_titles: list[str],
) -> dict[str, Any]:
    client = _get_gemini_client()
    context_summary = (
        f"Student readiness score: {readiness_score}%. "
        f"Enrolled courses: {', '.join(course_titles) or 'None'}. "
        f"Priority weak topics: {', '.join(weak_topics) or 'None identified'}."
    )
    if client is not None:
        try:
            prompt = (
                "You are an academic mentor for an MCA computer science student. "
                "Give concise, accurate, step-by-step guidance without hype.\n"
                f"Academic context: {context_summary}\n"
                f"Student question: {question}"
            )
            response = client.models.generate_content(
                model=_get_gemini_model(),
                contents=prompt,
            )
            text = (response.text or "").strip()
            if text:
                return {"reply": text, "source": _get_gemini_model()}
        except Exception:
            pass

    focus = weak_topics[0] if weak_topics else (course_titles[0] if course_titles else "Core Algorithms")
    reply_lines = [
        f"Academic Focus ({focus} · Readiness {readiness_score}%):",
        f"Regarding '{question.strip()}':",
        f"1. Break the concept into fundamentals first, verify edge cases, and trace small examples by hand.",
        f"2. Spend 25 minutes revising '{focus}' using topic PDFs and re-attempting missed quiz questions.",
        "3. Validate understanding by solving at least one Easy and one Medium problem in the Coding Lab.",
    ]
    return {"reply": "\n".join(reply_lines), "source": "deterministic-academic-fallback"}


def generate_coding_hint(problem_title: str, problem_desc: str, language: str, student_code: str) -> dict[str, str]:
    client = _get_gemini_client()
    if client is not None:
        try:
            prompt = (
                f"Provide a short, constructive coding hint (do NOT give the full solution) in {language}.\n"
                f"Problem: {problem_title}\nDescription: {problem_desc}\nCurrent attempt:\n{student_code[:1200]}"
            )
            response = client.models.generate_content(model=_get_gemini_model(), contents=prompt)
            text = (response.text or "").strip()
            if text:
                return {"hint": text, "source": _get_gemini_model()}
        except Exception:
            pass

    code_len = len(student_code.strip())
    if code_len < 30:
        hint = (
            f"Start by outlining the function signature for '{problem_title}' in {language}, "
            "parsing the input cleanly and handling empty or single-element edge cases first."
        )
    else:
        hint = (
            f"Check loop bounds and return types for '{problem_title}'. "
            "Verify your solution against boundary inputs (0, negative values, duplicates) before submitting."
        )
    return {"hint": hint, "source": "deterministic-hint-engine"}


def evaluate_interview_answer(
    question_prompt: str,
    category: str,
    expected_keywords: list[str],
    answer_text: str,
    role_focus: str = "Software Engineer",
) -> dict[str, Any]:
    client = _get_gemini_client()
    if client is not None:
        try:
            from google.genai import types

            prompt = (
                f"You are an enterprise principal technical interviewer hiring for '{role_focus}'. "
                "Evaluate this candidate answer strictly and conversationally. Return JSON with integer fields "
                "`clarity` (0-100), `technical_depth` (0-100), `confidence` (0-100), "
                "string `feedback` (concise rubric critique, max 3 sentences), "
                "and string `interviewer_reply` (natural 1-2 sentence conversational response acknowledging what they got right or missed).\n"
                f"Category: {category}\nQuestion: {question_prompt}\nExpected concepts: {', '.join(expected_keywords)}\n"
                f"Candidate Answer: {answer_text[:2000]}"
            )
            response = client.models.generate_content(
                model=_get_gemini_model(),
                contents=prompt,
                config=types.GenerateContentConfig(response_mime_type="application/json"),
            )
            parsed = json.loads(response.text or "{}")
            clarity = max(0, min(100, int(parsed.get("clarity", 70))))
            depth = max(0, min(100, int(parsed.get("technical_depth", 70))))
            conf = max(0, min(100, int(parsed.get("confidence", 70))))
            rel = max(0, min(100, int(parsed.get("relevance", round((clarity + depth) / 2)))))
            overall = round((clarity * 0.25 + depth * 0.35 + conf * 0.2 + rel * 0.2), 1)
            feedback = str(parsed.get("feedback", "")).strip() or "Structured response recorded."
            reply = str(parsed.get("interviewer_reply", "")).strip() or feedback
            matched = [kw for kw in expected_keywords if kw.lower() in answer_text.lower()]
            missing = [kw for kw in expected_keywords if kw not in matched]
            return {
                "clarity": clarity,
                "communication": clarity,
                "technical_depth": depth,
                "technical_knowledge": depth,
                "confidence": conf,
                "relevance": rel,
                "overall_score": overall,
                "feedback": feedback,
                "interviewer_reply": reply,
                "strengths": [f"Covered {', '.join(matched[:3])}" if matched else "Clear structural flow"],
                "weaknesses": [f"Elaborate on {', '.join(missing[:2])}" if missing else "Add quantitative production metrics"],
                "improvement_recommendations": [
                    f"Practice explaining {missing[0]} with concrete trade-offs." if missing else "Include concrete benchmark figures in future rounds."
                ],
                "matched_concepts": matched,
                "source": _get_gemini_model(),
            }
        except Exception:
            pass

    words = re.findall(r"[A-Za-z0-9_+-]+", answer_text)
    word_count = len(words)
    lower_ans = answer_text.lower()
    matched = [kw for kw in expected_keywords if kw.lower() in lower_ans]
    kw_ratio = (len(matched) / len(expected_keywords)) if expected_keywords else min(1.0, word_count / 35.0)

    clarity = min(96, max(25, int(40 + min(45, word_count * 0.9) + (10 if "." in answer_text else 0))))
    technical_depth = min(98, max(20, int(35 + kw_ratio * 50 + min(15, word_count * 0.3))))
    hedges = sum(lower_ans.count(h) for h in ("maybe", "i think", "not sure", "guess", "probably"))
    confidence = min(95, max(30, int(52 + min(35, word_count * 0.7) - hedges * 6)))
    relevance = min(97, max(30, int(42 + kw_ratio * 42 + min(12, word_count * 0.25))))
    overall = round(clarity * 0.25 + technical_depth * 0.35 + confidence * 0.2 + relevance * 0.2, 1)

    missing = [kw for kw in expected_keywords if kw not in matched]
    if word_count < 15:
        feedback = (
            "Your answer is brief. Expand with concrete architecture or algorithmic trade-offs "
            + (f"and cover: {', '.join(missing[:3])}." if missing else "and include a practical example.")
        )
        interviewer_reply = (
            f"Thanks for starting on that. Could you go deeper into {', '.join(missing[:2]) or 'concrete implementation trade-offs'}?"
        )
    elif missing:
        feedback = (
            f"Clear explanation covering {', '.join(matched[:3]) or 'core context'}. "
            f"To raise technical depth, explicitly discuss {', '.join(missing[:3])}."
        )
        interviewer_reply = (
            f"Good point regarding {', '.join(matched[:2]) or 'the core concept'}. I also want to probe how you handle {missing[0]} under load."
        )
    else:
        feedback = (
            "Strong, well-structured answer addressing key technical concepts with clear reasoning and direct examples."
        )
        interviewer_reply = (
            "Solid breakdown covering the core trade-offs cleanly. Let's advance to a deeper follow-up scenario."
        )

    strengths = []
    if matched:
        strengths.append(f"Demonstrated core familiarity with {', '.join(matched[:3])}.")
    if clarity >= 70:
        strengths.append("Coherent explanation structure and terminology.")
    if not strengths:
        strengths.append("Direct engagement with the interview prompt.")

    weaknesses = []
    if missing:
        weaknesses.append(f"Did not explicitly address {', '.join(missing[:3])}.")
    if word_count < 20:
        weaknesses.append("Response depth is brief for senior technical screening.")

    improvement_recommendations = [
        f"Review {', '.join(missing[:2])} concepts before your next assessment." if missing else "Maintain concrete complexity and failure-mode examples.",
        "Frame responses using Problem → Design Choice → Trade-off → Real Example.",
    ]

    return {
        "clarity": clarity,
        "communication": clarity,
        "technical_depth": technical_depth,
        "technical_knowledge": technical_depth,
        "confidence": confidence,
        "relevance": relevance,
        "overall_score": overall,
        "feedback": feedback,
        "interviewer_reply": interviewer_reply,
        "strengths": strengths,
        "weaknesses": weaknesses,
        "improvement_recommendations": improvement_recommendations,
        "matched_concepts": matched,
        "source": "structured-rubric-evaluator",
    }


def generate_course_tailored_questions(
    category: str,
    difficulty: str,
    role_focus: str,
    course_title: str,
    skills: list[str],
    count: int = 3,
) -> list[dict[str, Any]]:
    skill_list = [s.strip() for s in skills if s.strip()] or ["Algorithms", "Databases", "System Design"]
    focus_label = course_title or role_focus
    if category.upper() == "HR":
        base = [
            {
                "question_id": f"course_hr_1_{abs(hash(focus_label)) % 10000}",
                "prompt": f"Having completed modules in {focus_label}, tell me about a complex problem you solved using {', '.join(skill_list[:2])} and what you learned.",
                "category": "HR",
                "difficulty": difficulty,
                "expected_keywords": ["problem", "solution", "testing", "outcome", "learning"],
                "is_ai_followup": False,
            },
            {
                "question_id": f"course_hr_2_{abs(hash(focus_label)) % 10000}",
                "prompt": f"How would you apply your {skill_list[0]} skills to collaborate with an engineering team during your first 90 days as a {role_focus}?",
                "category": "HR",
                "difficulty": difficulty,
                "expected_keywords": ["collaboration", "ownership", "delivery", "communication", "quality"],
                "is_ai_followup": False,
            },
        ]
    else:
        base = [
            {
                "question_id": f"course_tech_1_{abs(hash(focus_label)) % 10000}",
                "prompt": f"In '{focus_label}', how do key trade-offs in {skill_list[0]} affect runtime performance, memory, and maintainability at production scale?",
                "category": category or "Technical",
                "difficulty": difficulty,
                "expected_keywords": [skill_list[0].lower(), "complexity", "trade-off", "scale", "edge case"],
                "is_ai_followup": False,
            },
            {
                "question_id": f"course_tech_2_{abs(hash(focus_label)) % 10000}",
                "prompt": f"Walk through how you would debug a production bottleneck involving {skill_list[min(1, len(skill_list)-1)]} and verify the fix with automated tests.",
                "category": category or "Technical",
                "difficulty": difficulty,
                "expected_keywords": ["root cause", "profiling", "test", "monitoring", "optimization"],
                "is_ai_followup": False,
            },
            {
                "question_id": f"course_tech_3_{abs(hash(focus_label)) % 10000}",
                "prompt": f"Design an end-to-end architecture component demonstrating mastery of {focus_label} ({', '.join(skill_list[:3])}).",
                "category": category or "Technical",
                "difficulty": difficulty,
                "expected_keywords": ["architecture", "reliability", "security", "validation", "scalability"],
                "is_ai_followup": False,
            },
        ]
    return base[:count]


def generate_interview_followup(
    category: str,
    role_focus: str,
    previous_prompt: str,
    candidate_answer: str,
    expected_keywords: list[str],
    turn_number: int,
) -> dict[str, Any]:
    client = _get_gemini_client()
    if client is not None:
        try:
            from google.genai import types

            prompt = (
                f"You are conducting round {turn_number} of a live enterprise interview for '{role_focus}' ({category} track). "
                f"Previous question: {previous_prompt}\n"
                f"Candidate answer: {candidate_answer[:1200]}\n"
                "Generate ONE crisp, probing follow-up interview question directly building on their answer, "
                "and return JSON with string `prompt`, string `difficulty` (Beginner/Intermediate/Advanced), "
                "and array of strings `expected_keywords` (3-4 short technical concepts)."
            )
            response = client.models.generate_content(
                model=_get_gemini_model(),
                contents=prompt,
                config=types.GenerateContentConfig(response_mime_type="application/json"),
            )
            parsed = json.loads(response.text or "{}")
            q_prompt = str(parsed.get("prompt", "")).strip()
            if len(q_prompt) >= 12:
                kws = [str(k).strip() for k in parsed.get("expected_keywords", []) if str(k).strip()][:5]
                return {
                    "prompt": q_prompt,
                    "difficulty": str(parsed.get("difficulty", "Intermediate")),
                    "expected_keywords": kws or expected_keywords[:4] or ["scalability", "trade-offs"],
                    "source": _get_gemini_model(),
                }
        except Exception:
            pass

    lower_ans = candidate_answer.lower()
    missing = [kw for kw in expected_keywords if kw.lower() not in lower_ans]
    probe_focus = missing[0] if missing else (expected_keywords[0] if expected_keywords else category)

    if category == "System Design":
        q_prompt = (
            f"Follow-up on your architecture: how would you prevent bottlenecks around {probe_focus} "
            f"if traffic spikes 10x for a {role_focus} service, and what failure fallback would you enforce?"
        )
        kws = [probe_focus, "fallback", "latency", "throughput"]
    elif category in ("Behavioural", "HR"):
        q_prompt = (
            f"Follow-up: in that situation, what measurable metric improved after your decision, "
            f"and how would you resolve disagreement from a senior stakeholder?"
        )
        kws = ["impact", "metrics", "alignment", "ownership"]
    else:
        q_prompt = (
            f"Follow-up on {probe_focus}: walk through the time and memory edge cases when inputs scale 100x "
            f"or arrive concurrently in production."
        )
        kws = [probe_focus, "complexity", "concurrency", "edge case"]

    return {
        "prompt": q_prompt,
        "difficulty": "Advanced" if turn_number >= 3 else "Intermediate",
        "expected_keywords": kws,
        "source": "adaptive-ai-followup",
    }


def generate_interview_greeting(
    candidate_name: str,
    category: str,
    difficulty: str,
    role_focus: str,
    course_title: str = "",
    skills: list[str] | None = None,
) -> str:
    first_name = (candidate_name or "Candidate").strip().split(" ")[0]
    course_ctx = f" focused on {course_title}" if course_title else ""
    skills_txt = ", ".join((skills or [])[:3]) or "core software engineering"
    client = _get_gemini_client()
    if client is not None:
        try:
            prompt = (
                f"You are CognifyPath AI Interviewer — warm, articulate, calm, and clear like Google Assistant. "
                f"Greet {first_name} warmly before starting their {difficulty} {category} interview for '{role_focus}'{course_ctx} covering {skills_txt}. "
                "Briefly reassure them to take a breath and speak naturally, note that camera & audio monitoring is active, and end cleanly right before asking the opening question (max 3 short sentences, no markdown)."
            )
            response = client.models.generate_content(model=_get_gemini_model(), contents=prompt)
            text = (response.text or "").strip()
            if len(text) >= 20:
                return text
        except Exception:
            pass

    return (
        f"Hello {first_name}, welcome to your {category} voice interview for {role_focus}{course_ctx}. "
        f"Take a comfortable breath — I will listen carefully, analyze your reasoning across {skills_txt}, and ask tailored follow-ups as we talk. "
        "Whenever you are ready, let us begin with your opening question."
    )


def predict_interview_trajectory(responses: list[dict], target_rounds: int) -> dict[str, Any]:
    if not responses:
        return {
            "predicted_final_score": 74.0,
            "trajectory_label": "Baseline Ready",
            "confidence_signal": "Neutral",
            "live_coaching_tip": "Open with a direct summary sentence, then add one concrete example or metric.",
        }

    scores = [float(r.get("overall_score", 0)) for r in responses]
    clars = [float(r.get("clarity", 0)) for r in responses]
    depths = [float(r.get("technical_depth", 0)) for r in responses]
    confs = [float(r.get("confidence", 0)) for r in responses]

    latest = scores[-1]
    mean_so_far = sum(scores) / len(scores)
    momentum = (scores[-1] - scores[0]) * 0.25 if len(scores) >= 2 else 0.0
    predicted_final = round(max(20.0, min(99.0, 0.55 * mean_so_far + 0.45 * latest + momentum)), 1)

    if predicted_final >= 82 and momentum >= 0:
        label = "Accelerating"
    elif predicted_final >= 70:
        label = "Strong Pace"
    elif predicted_final >= 55:
        label = "Steady"
    else:
        label = "Needs Focus"

    avg_clarity = sum(clars) / len(clars)
    avg_depth = sum(depths) / len(depths)
    avg_conf = sum(confs) / len(confs)

    if avg_depth + 6 < avg_clarity:
        tip = "Add deeper architectural trade-offs, edge cases, or time/space complexity in your next answer."
    elif avg_clarity + 6 < avg_depth:
        tip = "Structure your response into 2–3 crisp points first so technical depth lands clearly."
    elif avg_conf < 68:
        tip = "Use decisive active phrasing ('I implemented...', 'Because X reduces latency...') rather than hedging."
    else:
        tip = f"Strong momentum across {len(responses)}/{target_rounds} rounds — keep grounding claims in concrete metrics."

    return {
        "predicted_final_score": predicted_final,
        "trajectory_label": label,
        "confidence_signal": "High" if avg_conf >= 75 else ("Moderate" if avg_conf >= 58 else "Developing"),
        "live_coaching_tip": tip,
    }


def generate_caring_closing_and_report(
    candidate_name: str,
    category: str,
    difficulty: str,
    role_focus: str,
    course_title: str,
    responses: list[dict],
    avg_score: float,
    ml_readiness_score: float = 0.0,
    weak_topics: list[str] | None = None,
) -> dict[str, Any]:
    first_name = (candidate_name or "Candidate").strip().split(" ")[0]
    n = max(1, len(responses))
    avg_clarity = round(sum(float(r.get("clarity", 0)) for r in responses) / n, 1)
    avg_depth = round(sum(float(r.get("technical_depth", 0)) for r in responses) / n, 1)
    avg_conf = round(sum(float(r.get("confidence", 0)) for r in responses) / n, 1)
    avg_rel = round(sum(float(r.get("relevance", 0)) for r in responses) / n, 1)

    if avg_score >= 88:
        grade, verdict = "A+", "Interview Ready — Strong Distinction"
    elif avg_score >= 78:
        grade, verdict = "A", "Hire-Ready Trajectory"
    elif avg_score >= 68:
        grade, verdict = "B+", "Developing Strong — Minor Polish Needed"
    elif avg_score >= 55:
        grade, verdict = "B", "Foundational Competency — Focused Practice Recommended"
    else:
        grade, verdict = "C+", "Needs Guided Revision Before Screening"

    strengths: list[str] = []
    gaps: list[str] = []
    for r in responses:
        for s in r.get("strengths") or []:
            if s not in strengths:
                strengths.append(s)
        for w in r.get("weaknesses") or []:
            if w not in gaps:
                gaps.append(w)

    if not strengths:
        strengths = ["Maintained steady composure across proctored interview turns."]
    if not gaps:
        gaps = ["Quantify production latency, throughput, and failure budgets more explicitly."]

    recommendations: list[dict] = []
    if avg_depth < 74:
        action_text = "Solve 2 Intermediate challenges in the Coding & SQL Lab and articulate Big-O & boundary edge cases aloud."
        recommendations.append(
            {
                "title": "Deepen Applied Coding & Complexity Trade-offs",
                "reason": action_text,
                "action": action_text,
                "priority": "High",
                "action_path": "/student/coding-lab",
                "link": "/student/coding-lab",
            }
        )
    if avg_clarity < 74 or avg_conf < 72:
        action_text = "Use the Situation → Architecture Choice → Trade-off → Outcome 4-part template when responding verbally."
        recommendations.append(
            {
                "title": "Structured Answer Delivery Practice",
                "reason": action_text,
                "action": action_text,
                "priority": "Medium",
                "action_path": "/student/ai-interview",
                "link": "/student/ai-interview",
            }
        )
    if weak_topics:
        action_text = f"Complete the ML-recommended revision sprint on '{weak_topics[0]}' to boost readiness by +6–9%."
        recommendations.append(
            {
                "title": f"Remediate Priority Topic: {weak_topics[0]}",
                "reason": action_text,
                "action": action_text,
                "priority": "High",
                "action_path": "/student/ai-learning-path",
                "link": "/student/ai-learning-path",
            }
        )
    group_action = "Schedule a 30-minute peer discussion or whiteboarding session inside your Study Groups cohort."
    recommendations.append(
        {
            "title": "Peer Mock Review Cohort",
            "reason": group_action,
            "action": group_action,
            "priority": "Normal",
            "action_path": "/student/study-groups",
            "link": "/student/study-groups",
        }
    )

    caring_closing = ""
    client = _get_gemini_client()
    if client is not None:
        try:
            prompt = (
                f"You are CognifyPath AI Interviewer wrapping up an interview with {first_name} for {role_focus} ({category}, {difficulty}). "
                f"Their composite score is {avg_score}%. Write a warm, caring, supportive 2-3 sentence closing statement thanking them for their effort, "
                "reminding them to hydrate/rest after proctoring, highlighting one strength, and encouraging next steps (plain text, no markdown)."
            )
            resp = client.models.generate_content(model=_get_gemini_model(), contents=prompt)
            caring_closing = (resp.text or "").strip()
        except Exception:
            caring_closing = ""

    if not caring_closing:
        caring_closing = (
            f"Thank you so much for your focus and thoughtful answers today, {first_name}. "
            f"You completed the {category} interview with a {avg_score}% composite score ({verdict}). "
            "Take a short break, stretch, and review your personalized action plan below whenever you feel ready."
        )

    readiness_delta = round((avg_score - (ml_readiness_score or 65.0)) * 0.28, 1)
    trajectory_note = (
        "Strong interview alignment reinforces your ML exam readiness forecast."
        if avg_score >= 72
        else "Addressing the prioritized concept gaps above will lift both interview and ML readiness scores."
    )
    delta_prefix = "+" if readiness_delta >= 0 else ""
    return {
        "caring_closing": caring_closing,
        "final_report": {
            "candidate_name": candidate_name,
            "category": category,
            "difficulty": difficulty,
            "role_focus": role_focus,
            "course_title": course_title,
            "composite_score": avg_score,
            "overall_grade": grade,
            "readiness_verdict": verdict,
            "pillars": {
                "communication": avg_clarity,
                "technical_knowledge": avg_depth,
                "confidence": avg_conf,
                "relevance": avg_rel,
            },
            "pillar_averages": {
                "clarity": avg_clarity,
                "technical_depth": avg_depth,
                "confidence": avg_conf,
                "relevance": avg_rel,
            },
            "strengths": strengths[:5],
            "key_strengths": strengths[:5],
            "priority_gaps": gaps[:5],
            "recommendations": recommendations[:4],
            "ml_readiness_impact": f"Projected ML readiness delta: {delta_prefix}{readiness_delta}%. {trajectory_note}",
            "ml_impact": {
                "baseline_readiness": round(float(ml_readiness_score or avg_score), 1),
                "projected_readiness_delta": readiness_delta,
                "trajectory_note": trajectory_note,
            },
            "caring_note": caring_closing,
            "generated_at": datetime.now(timezone.utc).isoformat(),
        },
    }


def synthesize_gemini_tts_audio(text: str, voice_name: str = "Kore", style_hint: str = "Warm, clear, articulate assistant") -> dict[str, Any]:
    clean_text = (text or "").strip()[:1200]
    if not clean_text:
        return {"available": False, "reason": "Empty text"}

    api_key = (
        current_app.config.get("GEMINI_API_KEY")
        if current_app
        else os.getenv("GEMINI_API_KEY", "")
    )
    api_key = (api_key or "").strip()
    if api_key in _PLACEHOLDER_KEYS:
        return {"available": False, "reason": "GEMINI_API_KEY unconfigured"}

    allowed_voices = {"Puck", "Charon", "Kore", "Fenrir", "Zephyr"}
    chosen_voice = voice_name if voice_name in allowed_voices else "Kore"

    try:
        from google import genai
        from google.genai import types

        tts_ai = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(
                api_version="v1beta",
                headers={"User-Agent": "aistudio-build"},
            ),
        )
        response = tts_ai.models.generate_content(
            model=(os.getenv("GEMINI_TTS_MODEL") or "gemini-2.5-flash-preview-tts").strip(),
            contents=[
                {
                    "role": "user",
                    "parts": [
                        {
                            "text": clean_text,
                            "speechMetadata": {"style": style_hint},
                        }
                    ],
                }
            ],
            config=types.GenerateContentConfig(
                response_modalities=["AUDIO"],
                speech_config=types.SpeechConfig(
                    voice_config=types.VoiceConfig(
                        prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=chosen_voice)
                    )
                ),
            ),
        )
        candidates = getattr(response, "candidates", None) or []
        if candidates and candidates[0].content and candidates[0].content.parts:
            part0 = candidates[0].content.parts[0]
            inline = getattr(part0, "inline_data", None)
            if inline and getattr(inline, "data", None):
                import base64

                raw_data = inline.data
                b64 = raw_data if isinstance(raw_data, str) else base64.b64encode(raw_data).decode("ascii")
                return {
                    "available": True,
                    "audio_base64": b64,
                    "mime_type": getattr(inline, "mime_type", None) or "audio/wav",
                    "voice_name": chosen_voice,
                    "model": (os.getenv("GEMINI_TTS_MODEL") or "gemini-2.5-flash-preview-tts").strip(),
                }
    except Exception:
        pass
    return {"available": False, "reason": "Use browser speech synthesis"}

