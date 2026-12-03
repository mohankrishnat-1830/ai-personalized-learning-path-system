# CognifyPath — Enterprise AI Learning Management Platform: Project Architecture & Engineering Specification

**Platform Name:** CognifyPath Enterprise Learning  
**Version:** `v4.2.0`  
**Architecture Pattern:** Unified Full-Stack Web Application (React 19 SPA + Express Proxy Gateway + Python Flask REST/WebSocket Backend + MongoDB + Local Scikit-Learn ML Pipeline)

---

## 1. Executive Overview & Product Vision

CognifyPath is an enterprise-grade, AI-powered Learning Management System (LMS) and proctored academic assessment platform designed for computer science, software engineering, and technical degree cohorts. It unifies structured course delivery, adaptive scikit-learn readiness forecasting, TF-IDF course recommendations, proctored quizzes/mock tests/coding labs, Gemini-powered conversational voice interviews, institutional communication (Gmail-style internal mail and shared calendar), and full Student 360 faculty administration inside a cohesive dual-theme interface (**Obsidian Dark**, **Enterprise Adaptive Daylight**, and **Custom Brand Accent**).

### Key Architectural Pillars
1. **Strict Multi-Portal RBAC:** Distinct authenticated workflows for **Students**, **Admins / Faculty Instructors**, and **Super Admins**, enforced server-side on every API route and WebSocket handshake.
2. **Sequential Mastery Progression:** Enforces structured progression across each course topic (`Lecture Video (max 1.5x speed)` -> `Topic Notes & Study PDFs` -> `Proctored Topic Quiz / Coding Lab` -> `Module Assessment`).
3. **Real-Time AI Proctoring & Anti-Cheating:** Combines browser lockdown signals, client-side webcam/MediaPipe telemetry, OpenCV frame analysis, and `IsolationForest` behavioral risk scoring persisted to MongoDB.
4. **Trained Local ML Engine + Server-Side Gemini AI:** Pairs calibrated `scikit-learn` regression/classification/clustering models persisted on disk with server-side `google-genai` reasoning (plus deterministic fallbacks when offline or unkeyed).
5. **Institutional Productivity Suite:** Built-in Gmail-format internal Mail (`Inbox`, `Sent`, `Drafts`, `Starred`, `Archive`, `Trash`), unified Academic Calendar, Markdown Notes, Structured Study Cohorts, Global Quick Search (`Ctrl+K` / `Cmd+K`), and Real-Time Notification Stream.

---

## 2. End-to-End System Topology

```
+-----------------------------------------------------------------------------+
|                         Browser / Client Layer                              |
|  React 19.0.1 + TypeScript 7 + Vite 8.3.0 + Tailwind CSS 4 + Recharts 3.10  |
|  MediaPipe Tasks Vision (Webcam) | Web Speech / Web Audio TTS | Ctrl+K UI   |
+--------------------------------------+--------------------------------------+
                                       | HTTP/HTTPS & WebSocket (/api/*)
                                       v  Port 3000
+-----------------------------------------------------------------------------+
|                    Node.js Express Gateway (`server.ts`)                    |
|  - Serves Vite Dev Middleware (dev) or `dist/` SPA bundle (prod)            |
|  - Auto-manages local `mongod` (:27017) & `run.py` Flask API (:5000)        |
|  - Reverse-proxies `/api/*` REST & WS Upgrade streams to Flask              |
+--------------------------------------+--------------------------------------+
                                       | Proxy HTTP / Raw TCP WS Upgrade
                                       v  127.0.0.1:5000
+-----------------------------------------------------------------------------+
|               Python Flask REST & WebSocket API (`/backend`)                |
|  Flask 3.0.3 + PyJWT + bcrypt + Flask-Limiter + Flask-Sock + OpenCV         |
|  21 Modular Route Blueprints (/api/v1/*) + RBAC Middleware + Audit Logger   |
+------------------+-----------------------------+----------------------------+
                   | PyMongo 4.10.1              | Joblib + Google GenAI SDK
                   v  127.0.0.1:27017            v
+----------------------------------+  +---------------------------------------+
|  MongoDB (`ai_based_learning_path_system`) | ML & AI Engines                     |
|  39 Indexed Collections          |  | - `/ml_models/readiness_model.joblib` |
|  (Users, Sessions, LMS, ML,      |  | - Scikit-learn 1.9.1 Pipelines        |
|   Proctoring, Mail, Calendar)    |  | - `google-genai` 3.3.0 Server Client  |
+----------------------------------+  +---------------------------------------+
```

---

## 3. Technology Stack Inventory

| Layer | Technology | Version | Responsibility |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | React + React Router | `19.0.1` / `7.18.5` | Modular SPA portals (Public, Student, Admin) |
| **Styling & Design** | Tailwind CSS + CSS Tokens | `4.3.3` | Dual-theme system (`dark`, `adaptive`, `custom`) |
| **Data Visualization** | Recharts | `3.10.1` | Area, Bar, Line, Radar, and Radial readiness charts |
| **Client Proctoring** | `@mediapipe/tasks-vision` | `1.2.3` | Face mesh / presence / gaze / multi-face signals |
| **HTTP Client** | Axios | `1.21.1` | Credentialed REST calls (`withCredentials: true`) |
| **Gateway Server** | Express + `tsx` | `4.21.2` / `4.21.0` | Process lifecycle supervisor & `/api` reverse proxy |
| **Backend API** | Python Flask + Flask-Sock | `3.0.3` / `0.7.0` | REST blueprints (`/api/v1/*`) & live notification WS |
| **Security & Auth** | `PyJWT` + `bcrypt` + `Flask-Limiter` | `2.9.0` / `4.2.0` / `3.8.0` | HS256 JWT (`HttpOnly` cookies), cost-12 bcrypt, rate limiting |
| **Database** | MongoDB (`pymongo`) | `4.10.1` | Document store with automated index & TTL enforcement |
| **ML & Data Science** | `scikit-learn`, `pandas`, `numpy` | `1.9.1` / `3.1.1` / `2.4.6` | Readiness regression, K-Means clustering, IsolationForest, TF-IDF |
| **Computer Vision** | `opencv-python-headless` | `>=4.10.0` | Server-side webcam verification & anomaly detection |
| **Generative AI** | `google-genai` | `3.3.0` | Conversational interview scoring, adaptive tutor & coding hints |

---

## 4. Repository & Directory Structure

```
/
├── server.ts                         # Node Express gateway, process manager & WS/HTTP proxy
├── package.json                      # Frontend & Express dependencies/scripts
├── index.html                        # SPA entry HTML & Google Fonts
├── metadata.json                     # App metadata & capability declarations
├── src/
│   ├── App.tsx                       # Route tree & role-guarded layout nesting
│   ├── index.css                     # Core design tokens (Obsidian Dark & Enterprise Adaptive)
│   ├── contexts/
│   │   ├── AuthContext.tsx           # Session hydration, login/logout, role state
│   │   └── ThemeContext.tsx          # Dynamic theme engine (`dark`, `adaptive`, `custom`)
│   ├── api/                          # Typed Axios API clients per functional domain
│   ├── components/                   # Reusable UI (ThemeSwitcher, ProctoredExamShell, etc.)
│   ├── layouts/
│   │   ├── StudentLayout.tsx         # Workspace / Learning / Practice / Career / Account nav + Ctrl+K
│   │   ├── AdminLayout.tsx           # Governance / Curriculum / Integrity / Comms sidebar + Ctrl+K
│   │   └── PublicLayout.tsx          # Auth & public portfolio shell
│   ├── pages/
│   │   ├── auth/                     # Student & Admin sign-in, register, password reset
│   │   ├── shared/                   # Gmail-format MailPage & shared CalendarPage
│   │   ├── student/                  # Dashboard, Courses, Quiz, Coding Lab, Mock Tests, AI Interview, Settings
│   │   └── admin/                    # Admin Dashboard, Student 360 Management, Proctoring, Courses, ML Metrics
│   └── utils/                        # Pure utility modules + Node unit tests (`*.test.ts`)
├── backend/
│   ├── run.py                        # Flask entry point & app factory bootstrap
│   ├── seed.py                       # Idempotent catalog, user & baseline ML telemetry seeder
│   ├── requirements.txt              # Pinned Python dependencies
│   ├── app/
│   │   ├── config.py                 # Environment-driven security, DB & upload limits
│   │   ├── extensions.py             # PyMongo init & schema index/TTL bootstrapping
│   │   ├── middleware/               # JWT auth verification & strict RBAC decorators
│   │   ├── ml/engine.py              # Trained Scikit-Learn & TF-IDF ML Pipeline
│   │   ├── models/                   # Document serializers & schema normalizers
│   │   ├── routes/                   # 21 Blueprints mounted at `/api/v1/*`
│   │   ├── services/                 # Auth, RBAC, Gemini AI, OpenCV Proctoring, Notifications
│   │   └── ws/                       # WebSocket notification stream handlers
│   └── tests/                        # Pytest integration & security verification suites
├── ml_models/
│   └── readiness_model.joblib        # Serialized best-CV readiness model & scaler bundle
└── documentation/
    ├── PHASE_1_ARCHITECTURE.md
    ├── PROJECT_ARCHITECTURE.md       # This system architecture specification
    └── COPYRIGHT_AND_LICENSE.md      # Formal copyright, EULA & license disclosures
```

---

## 5. Authentication, Security & Role-Based Access Control (RBAC)

### 5.1 Dual-Portal Authentication
- **Password Hashing:** `bcrypt` with cost factor `12` (`app/services/auth_service.py`).
- **Session Issuance:** HS256 JWT stored in `HttpOnly`, `SameSite=Lax` cookie (`access_token`) with optional Bearer header fallback, backed by a persisted record in `user_sessions` containing a unique `jti` token ID and TTL expiration (`idx_sessions_ttl`).
- **Portal Isolation:**
  - `POST /api/v1/auth/login` permits `student` accounts exclusively.
  - `POST /api/v1/auth/admin/login` permits `admin` and `super_admin` accounts exclusively.
- **Session Lifecycle & Revocation:**
  - Every authenticated request checks both `users.is_active` and non-revocation of the current `jti` in `user_sessions`.
  - Users can inspect active device sessions and invoke `POST /api/v1/auth/sessions/revoke-other` or revoke individual sessions via `DELETE /api/v1/auth/sessions/<jti>`.

### 5.2 Granular RBAC Matrix

| Role | Portal Scope | Key Capabilities |
| :--- | :--- | :--- |
| **`student`** | `/student/*` | Course enrollment, video/notes/quiz progression, proctored assessments, coding lab, Gemini AI interviews, study cohorts, Mail, Calendar, Notes, Settings & data export |
| **`admin`** | `/admin/*` | Curriculum CRUD, topic quizzes/coding lab authoring, Student 360 profile & enrollment oversight, proctoring review & violation override, Mail, shared Calendar, reports |
| **`super_admin`** | `/admin/*` | All `admin` capabilities + platform security logs, role provisioning, admin creation/deactivation, platform theme defaults & global system settings |

---

## 6. MongoDB Data Architecture

Database: `ai_based_learning_path_system` (`backend/app/extensions.py` enforces unique, compound, sparse, and TTL indexes automatically on boot).

### Core Domain Collections
- **Identity & Security:** `users`, `user_sessions` (TTL), `password_resets` (TTL), `audit_logs`, `system_settings`
- **Curriculum & Learning Progression:** `courses`, `course_categories`, `modules`, `topics`, `videos`, `pdfs`, `enrollments`, `progress`, `topic_performance`
- **Assessments & Labs:** `quizzes`, `questions`, `quiz_results`, `coding_problems`, `coding_submissions`, `mock_tests`, `mock_test_attempts`
- **AI, ML & Voice Interviews:** `learning_paths`, `weak_topics`, `ml_predictions`, `revision_recommendations`, `interview_questions`, `interview_sessions`
- **Proctoring & Academic Integrity:** `proctoring_sessions`, `proctoring_events` (including evidence TTL expiration `idx_proc_evidence_ttl`)
- **Communication, Productivity & Community:** `mail_messages`, `calendar_events`, `notifications`, `notes`, `bookmarks`, `study_schedules`, `study_groups`, `group_messages`, `group_resources`, `group_sessions`, `event_registrations`, `community_posts`, `connections`, `chat_messages`, `portfolios`, `certificates`

---

## 7. AI, Machine Learning & Voice Interview Subsystems

### 7.1 Supervised ML Engine (`backend/app/ml/engine.py`)
1. **Feature Vector (8-Dimensional):**
   - `avg_quiz_accuracy`, `topic_completion_rate`, `coding_pass_rate`, `mock_test_avg`, `study_minutes_score`, `streak_score`, `weak_topic_ratio`, `assessment_consistency`.
2. **Model Selection & Cross-Validation:**
   - Evaluates **RandomForestRegressor**, **GradientBoostingRegressor**, and **Ridge Regression** inside standardized `scikit-learn` `Pipeline` wrappers using **5-fold Cross-Validation (`KFold`)**.
   - Computes $R^2$, 5-fold CV $R^2$, MAE, and RMSE; selects and serializes the winning model bundle to `/ml_models/readiness_model.joblib`.
3. **Learner Segmentation & At-Risk Classification:**
   - Uses `KMeans` behavioral clustering and `RandomForestClassifier` risk stratification to identify learners needing revision interventions.
4. **Course Recommender:**
   - Constructs a TF-IDF vector space across course descriptions, tags, and skills, computing **Cosine Similarity** against each student's weak-topic profile, target career track, and current readiness band.

### 7.2 Gemini Voice Interview & Academic Tutor (`backend/app/services/gemini_service.py`)
- Server-side `google-genai` integration ensures API keys remain strictly on the backend (`GEMINI_API_KEY`).
- **Voice AI Interview Flow:** Greet candidate -> Stream contextual technical/behavioral prompt with clear speech synthesis -> Capture spoken transcript via Web Speech / audio recorder -> Analyze semantic alignment, clarity, and keyword mastery -> Ask adaptive follow-up -> Generate structured scorecard, strengths, weak areas, and study recommendations.
- **Resilient Offline Fallback:** When no API key is configured, deterministic keyword/rubric scoring and academic study recommendations preserve full platform functionality without crashing.

---

## 8. Online Examination Proctoring & Anti-Cheating Architecture

Implemented across `src/components/ProctoredExamShell.tsx`, `src/pages/student/CodingLabPage.tsx`, `src/pages/student/MockTestsPage.tsx`, `src/pages/student/QuizRunnerPage.tsx`, and `backend/app/services/proctoring_engine.py`:

1. **Pre-Assessment Verification Gate:** Requires explicit webcam & microphone permissions, runs face framing confirmation before entering proctored Quizzes, Mock Tests, and Coding Labs.
2. **Restricted Browser Environment:** Fullscreen lock monitoring, `visibilitychange` / `window.blur` focus tracking, clipboard copy/paste/cut & burst-paste detection, context-menu blocking, and dev-tools shortcut detection.
3. **Live Camera & AI Behavioral Analysis:**
   - Client MediaPipe + Server OpenCV (`cv2`) verify presence, detect missing face (`face_not_visible`), `multiple_faces`, `looking_away`, `head_movement`, and `phone_detected`.
   - `IsolationForest` (`_INTEGRITY_FOREST`) scores behavioral feature vectors (`[tab_switches, paste_events, multi_face_events, no_face_events, gaze_events, tech_blips, violation_rate]`) in real time.
4. **Backend Violation Logging & Admin Review:**
   - Real-time violations persist via `POST /api/v1/proctoring/violations` capturing `student_id`, `assessment_id`, `violation_type`, severity, risk score, and UTC timestamp.
   - Admins review flagged sessions, inspect violation timelines, and approve or invalidate attempts from `/admin/proctoring` and Student 360.

---

## 9. Student Workspace, Communication & Settings Architecture

### 9.1 Student Portal Navigation (`src/layouts/StudentLayout.tsx`)
Organized into five clean sidebar sections plus a global `Ctrl+K` / `Cmd+K` Quick Search modal:
- **Workspace:** `Dashboard`, `Mail` (Gmail-format inbox/compose), `Calendar` (unified academic schedule & event planner), `Notes` (personal study notes). *(Notifications live inside the Header Bell Popover, Dashboard Overview card, and Settings -> Notifications to avoid sidebar clutter.)*
- **Learning:** `My Learning`, `Explore Courses`, `AI Learning Path`
- **Practice & Labs:** `Mock Tests`, `Coding Lab`, `AI Interview`
- **Community & Career:** `Study Groups`, `Events & Hackathons`, `Analytics`, `Portfolio`
- **Account:** `Settings`

### 9.2 Comprehensive Student Settings Center (`src/pages/student/StudentSettingsPage.tsx`)
Provides a responsive sticky 2-column control center covering 10 sections:
1. **Profile & Referrals:** Personal details, avatar upload, email verification badge, and referral code/invite link redemption.
2. **Account Preferences & Theme:** Weekly study hours calibration, lecture playback speed ceiling (`1.0x`–`1.5x` max), target difficulty band, and instant Theme switcher.
3. **Sign In & Security:** Credential rotation, active session table with single-revoke and `Revoke All Other Devices`, quick Sign In / Sign Out actions, and Proctoring Policy link.
4. **Visibility:** Public portfolio toggle, study cohort discoverability, live online indicator, and faculty mentor visibility.
5. **Data Privacy:** Granular analytics/ML telemetry consent toggles plus live DPDP/GDPR JSON archive export (`GET /api/v1/students/export-data`).
6. **Notifications:** Email, in-app alert, assessment reminder, and cohort notification controls with deep link to Notification Stream.
7. **Help Center:** Searchable platform guide + direct academic support composer in Mail.
8. **User Agreement:** Institutional terms governing platform accounts and academic usage.
9. **Professional Community Policy:** Peer conduct standards for Study Cohorts and peer feedback.
10. **End User License Agreement (EULA):** Software licensing terms, assessment integrity rules, copyright notice, and version badge (`v4.2.0`).

### 9.3 Dual-Theme Design Token Engine (`src/contexts/ThemeContext.tsx` & `src/index.css`)
- Supports **Obsidian Dark (`dark`)**, **Enterprise Adaptive Daylight (`adaptive`)**, and **Custom Theme (`custom`)** with selectable base surface (`Dark` or `Daylight`) and custom primary/secondary accent colors.
- Dynamically updates CSS custom properties (`--bg-canvas`, `--bg-surface`, `--text-primary`, `--accent-primary`, `--accent-soft`, `--accent-primary-hover`, `--border-sidebar-active`), sets `document.documentElement.dataset.theme` & `colorScheme`, persists immediately to `localStorage`, and syncs cleanly to backend user/admin preferences.

---

## 10. Deployment & Runtime Operations

- **Development (`npm run dev`):** Runs `tsx server.ts` on `http://0.0.0.0:3000`. Automatically ensures MongoDB (`:27017`), runs idempotent seeding if `users` collection is empty, boots Flask (`:5000`), and mounts Vite middleware.
- **Production (`npm run build && npm start`):** Compiles the TypeScript + Vite bundle into `/dist`, serves static assets via Express on port `3000`, and supervises Python Flask + MongoDB in the background.
- **Automated Verification Suites:**
  - Backend integration & security tests: `backend/.venv/bin/pytest -q backend/tests/`
  - Frontend pure utility tests: `npx --yes tsx --test src/utils/*.test.ts`
  - TypeScript & production build check: `npm run lint` and `npm run build`
