# CognifyPath: A Multimodal AI-Driven Personalized Learning Path, Concept-Gated Mastery, and Integrity-Verified Assessment Architecture

**Document Type:** Draft Research Paper Manuscript  
**Target Venues:** IEEE Transactions on Learning Technologies / EDM / ACM Learning @ Scale / Capstone Research Submission  
**System Implementation:** CognifyPath Enterprise Learning (`v4.2.0`)

---

## Abstract

Technical higher-education platforms frequently suffer from fragmented tooling: video portals lack mastery enforcement, automated programming judges operate outside curriculum progression, adaptive recommenders rely on uncalibrated heuristics, and remote assessments lack lightweight native academic integrity verification. This paper presents **CognifyPath**, an integrated full-stack personalized learning and assessment architecture built on React 19, TypeScript, Flask 3, MongoDB, Scikit-learn, MediaPipe/OpenCV, and generative conversational AI (`google-genai`). First, CognifyPath introduces a **concept-gated sequential mastery engine** enforcing bounded playback telemetry (`<= 1.5x`), flexible ordered topic activities, configurable module checkpoints, and an automated five-stage final verification pipeline (`Mock Quiz → Mock Coding → Proctored AI Interview → Completion → Certificate`). Second, it combines a **5-fold cross-validated Stacking Ensemble** readiness predictor with a **4-signal Hybrid Course Recommender** (TF-IDF cosine similarity, user-item collaborative KNN, skill-gap analysis, and Zone of Proximal Development difficulty matching) and a **9-dimension Content & Remediation Recommender** that detects *watched-without-mastery* comprehension gaps. Third, assessments run inside a synchronous multimodal proctoring shell pairing client-side webcam/audio/focus guards with an `IsolationForest` anomaly scorer and a sandboxed multi-language (C, C++, Java, JavaScript, Python, React JSX) and in-memory SQL evaluator. Software verification across automated API, RBAC, ML, proctoring, and frontend test suites confirms deterministic enforcement of progression rules and end-to-end execution reliability.

**Keywords:** *Personalized Learning Paths, Educational Data Mining, Stacking Ensemble, Hybrid Recommender Systems, Automated Code Assessment, AI Proctoring, Conversational Assessment.*

---

## 1. Introduction

Self-paced online technical education often exhibits high enrollment-to-completion attrition and shallow certification reliability. Learners frequently fast-forward video lectures without practicing, struggle to identify prerequisite gaps after failing quizzes, and encounter disconnected environments when moving from conceptual tutorials to coding labs or oral technical interviews.

To overcome these limitations, we designed and implemented **CognifyPath**, a unified multi-portal web platform with three research-motivated objectives:
1. **Closed-Loop Mastery Gating:** Couple consumption telemetry (video watch ratio, study materials) directly with diagnostic quizzes, sandboxed coding/SQL exercises, module checkpoints, and final capstone assessments inside a single directed progression graph.
2. **Dual-Granularity Adaptive Personalization:** Operate both at the *macro curriculum level* (course recommendations, Zone of Proximal Development difficulty targeting, readiness prediction) and at the *micro concept level* (9-signal topic, video, lab, and spaced-revision ranking).
3. **Integrity-Aware Assessment Verification:** Embed real-time client/server proctoring telemetry and behavioral anomaly scoring natively across quizzes, mock exams, coding labs, and voice-enabled AI technical interviews without external browser extensions.

---

## 2. Related Work & Identified Gaps

Prior educational platforms cluster into three separate categories:
- **MOOC & LMS Systems:** Deliver modular courses and quizzes but commonly mark units complete on video load rather than verified comprehension, creating false completion signals.
- **Automated Programming Judges:** Evaluate code via test-case stdin/stdout harnesses (`GCC/G++`, `Python`, `Node.js`) yet rarely synchronize pass verdicts with topic prerequisites, SQL schema sandboxes, or proctored editor paste-burst monitoring.
- **Single-Signal Recommenders:** Recommend items purely via collaborative filtering or keyword tags without incorporating ZPD readiness trajectories, forgetting decay, or *watched-without-mastery* diagnostics.

CognifyPath bridges all three categories under a shared MongoDB document model and role-based Flask REST/WebSocket backend.

---

## 3. System Architecture & Methodology

### 3.1 Layered Software Topology

```mermaid
flowchart TB
    UI["Client Tier: React 19 + TypeScript + Recharts + MediaPipe Vision"]
    GW["Gateway Tier: Express Reverse Proxy & Supervisor (server.ts)"]
    API["Application Tier: Flask 3 REST/WS (21 Blueprints) + PyJWT + RBAC"]
    ENG["Core Services: Course Progression · Coding/SQL Sandbox · IsolationForest Proctor"]
    ML["ML & AI Tier: StackingRegressor Engine · 9-Signal Recommender · Gemini GenAI"]
    DB[("Storage Tier: MongoDB (ai_based_learning_path_system) & Joblib Artifacts")]

    UI <--> GW <--> API
    API --> ENG --> DB
    API --> ML --> DB
```

### 3.2 Feature Engineering & Ensemble Readiness Prediction

Implemented in `backend/app/ml/engine.py` (`MODEL_VERSION = "2.1-stacking-hybrid"`), the predictive pipeline constructs a 10-feature numeric representation $x \in \mathbb{R}^{10}$ per learner from live telemetry:
1. `avg_quiz_accuracy`
2. `topic_completion_rate`
3. `coding_pass_rate`
4. `mock_test_avg`
5. `interview_score`
6. `study_minutes_score`
7. `streak_score`
8. `weak_topic_ratio`
9. `assessment_consistency`
10. `learning_velocity_score`

Using 5-fold cross-validation (`KFold`), the training orchestrator benchmarks five candidate regressors:
- `StackingRegressor` combining `GradientBoostingRegressor`, `RandomForestRegressor`, and `HistGradientBoostingRegressor` with a `Ridge` meta-learner
- Standalone `GradientBoostingRegressor`
- `HistGradientBoostingRegressor`
- `RandomForestRegressor`
- `Ridge` regression baseline

The pipeline persists the best cross-validated estimator alongside a `RandomForestClassifier` for dropout risk (`Low`, `Medium`, `High`) and `KMeans` behavioral clustering (evaluated via Silhouette Score) to `ml_models/readiness_model.joblib`.

### 3.3 Hybrid Course & 9-Dimension Content Recommendation

- **Macro Course Recommendation (`engine.py`):** Computes a 4-signal composite ranking per candidate course:
  $$S_{\text{course}}(u, c) = w_1 S_{\text{TF-IDF}}(u, c) + w_2 S_{\text{KNN}}(u, c) + w_3 S_{\text{gap}}(u, c) + w_4 S_{\text{ZPD}}(u, c)$$
  enforcing Zone of Proximal Development alignment across `Easy`, `Moderate`/`Medium`, and `Advanced` difficulty tiers.
- **Micro Topic & Resource Recommendation (`content_recommender.py`):** Scores topics across **9 explicit diagnostic dimensions**—concept mastery score, unwatched video ratio, watched-without-mastery flag, quiz-vs-coding performance skew, prerequisite deficits, spaced revision decay, study pace, course alignment, and engagement streaks—producing prioritized lists of videos, readings, coding labs, and weak-concept revision schedules.

### 3.4 Sandboxed Multi-Runtime Evaluator & AI Voice Interviewer

- **Coding & Database Sandbox (`coding_routes.py`):** Compiles/executes isolated subprocesses with sandboxed environments (`C`, `C++`, `Java` with dynamic `public class` resolution, `Node.js JavaScript`, isolated `Python -I`, `React JSX` via `esbuild`, and an in-memory `SQLite3` sandbox enforcing forbidden-directive guards and custom string-safe SQL statement splitting).
- **Adaptive Conversational Interview (`interview_routes.py`, `gemini_service.py`):** Conducts structured technical/system-design/behavioural/HR sessions with dynamic follow-up generation, rubric keyword matching, clarity/depth/confidence scoring, faculty override review, and deterministic fallback evaluation when running offline.

### 3.5 Multimodal Proctoring & Anomaly Scoring

During assessments, `AssessmentProctorShell` monitors webcam face visibility/count (`@mediapipe/tasks-vision`), microphone signal, fullscreen locks, tab switches, and editor paste-bursts (`detectCodingPasteBurst`). Server-side `proctoring_engine.py` fits an `IsolationForest` (`contamination=0.08`) over a 7-feature behavioral vector (`[tab_switches, paste_events, multi_face_events, no_face_events, gaze_events, tech_blips, violation_rate]`) to calculate integrity deductions, issue progressive alerts, auto-lock compromised sessions, and block certificate issuance until faculty review or retake resolution.

---

## 4. Prototype Implementation & Engineering Scope

| Subsystem | Implemented Components |
| :--- | :--- |
| **Frontend Portals** | React 19 + TypeScript SPA: 20 Student pages, 18 Admin pages, dual adaptive themes (`Obsidian Dark`, `Enterprise Adaptive`), Recharts analytics, Gmail-format mail, calendar, study cohorts. |
| **Backend Services** | Flask 3 REST API across 21 modular blueprints (`/api/v1/*`), PyJWT (`HttpOnly` cookies + Bearer), cost-12 `bcrypt`, granular RBAC (`roles_required`, `any_permission_required`), rate limiting, and audit logs. |
| **Database Schema** | MongoDB (`ai_based_learning_path_system`) with automated unique, compound, sparse, and TTL indexes enforced at application startup (`backend/app/extensions.py`). |

---

## 5. Verification & Evaluation Framework

System correctness is verified through automated integration and unit test suites executing against live Flask/MongoDB test instances and TypeScript build pipelines:
- **Backend Automated Verification (`pytest`):** Validates JWT/RBAC portal isolation, difficulty-ordered course discovery, banner media persistence, multi-activity & checkpoint progression gating, 5-stage final assessment triggering, coding/SQL multi-runtime execution and legacy problem normalization, ML model training/inference (`2.1-stacking-hybrid`), proctoring session termination/appeals, and Student 360 faculty review workflows.
- **Frontend Static & Unit Verification (`tsc`, `tsx --test`, `vite build`):** Validates strict TypeScript typing, 34 deterministic unit tests (mastery state machines, difficulty grouping, integrity scoring, paste-burst heuristics, date/calendar utilities), and production bundling.

*(Note: Quantitative longitudinal classroom A/B studies—such as semester-over-semester student grade lift and false-positive human proctor agreement rates—constitute planned empirical fieldwork on deployed cohorts and are intentionally not extrapolated in this pre-deployment draft.)*

---

## 6. Privacy, Security & Academic Governance

CognifyPath implements student privacy safeguards aligned with **DPDP** and **GDPR** principles:
- Strict portal credential isolation (`bcrypt` cost factor 12) and revocable JTI session records (`user_sessions`).
- Automatic TTL expiration (`evidence_expires_at`) on sensitive proctoring snapshot records (`proctoring_events`).
- Granular student privacy controls (`StudentSettingsPage`) and one-click structured JSON personal data export (`GET /api/v1/students/export-data`).
- Mandatory faculty human-in-the-loop appeal & override mechanisms for both AI Interview scoring and Proctoring locks, ensuring automated decisions remain auditable and contestable.

---

## 7. Conclusion & Future Work

CognifyPath demonstrates that personalized recommendation, competency-gated curriculum delivery, multi-runtime practical coding evaluation, conversational technical interviewing, and lightweight multimodal proctoring can coexist in one cohesive web architecture. Future research extensions include longitudinal institutional cohort studies measuring completion-rate uplift, item-response-theory (IRT) difficulty calibration for dynamic quiz banks, and federated privacy-preserving model updates across participating universities.

---

## References

1. Pedregosa, F., et al. (2011). *Scikit-learn: Machine Learning in Python*. Journal of Machine Learning Research (JMLR), 12, 2825–2830.
2. Liu, F. T., Ting, K. M., & Zhou, Z.-H. (2008). *Isolation Forest*. IEEE International Conference on Data Mining (ICDM).
3. Vygotsky, L. S. (1978). *Mind in Society: The Development of Higher Psychological Processes* (Zone of Proximal Development). Harvard University Press.
4. Corbett, A. T., & Anderson, J. R. (1994). *Knowledge Tracing: Modeling the Acquisition of Procedural Knowledge*. User Modeling and User-Adapted Interaction.
5. Lugaresi, C., et al. (2019). *MediaPipe: A Framework for Building Perception Pipelines*. arXiv:1906.08172.
