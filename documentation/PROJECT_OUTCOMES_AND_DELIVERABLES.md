# CognifyPath — Project Outcomes, Working Prototypes, Architecture Diagrams & Tangible Deliverables

**Project Title:** AI-Based Personalized Learning Path System (*CognifyPath Enterprise Learning*)  
**Codebase Version:** `v4.2.0`  
**Stack:** React 19 + TypeScript + Vite 8 · Node.js Express Gateway · Python Flask 3 REST & WebSocket API · MongoDB (`ai_based_learning_path_system`) · Scikit-Learn 1.9.1 · OpenCV / MediaPipe · Google Gemini SDK (`google-genai`)

---

## 1. Tangible Deliverables Summary

| Deliverable Category | Repository Artifacts | Status |
| :--- | :--- | :--- |
| **1. Functional Working Prototype** | Full-stack web platform ([src/](../src), [server.ts](../server.ts), [backend/](../backend)) with **20 Student views**, **18 Admin views**, **21 Flask API blueprints**, **7-runtime Coding & SQL Lab**, and live **AI Voice Interview**. | Operational & Test-Verified |
| **2. GitHub Repository Package** | Modular monorepo structure with environment template ([backend/.env.example](../backend/.env.example)), TypeScript build config, `pytest` + `tsx` suites, and documentation suite. | Ready for Public Remote (`git remote` configurable; see Section 3) |
| **3. Copyright & Patent Filing Progress** | [PATENT_AND_COPYRIGHT_FILING_DOSSIER.md](./PATENT_AND_COPYRIGHT_FILING_DOSSIER.md) & [COPYRIGHT_AND_LICENSE.md](./COPYRIGHT_AND_LICENSE.md) | Draft Claims, Novelty Matrix & Filing Preparation Complete |
| **4. Draft Research Paper** | [RESEARCH_PAPER_DRAFT.md](./RESEARCH_PAPER_DRAFT.md) | Complete Manuscript Draft (IEEE/Academic Structure) |
| **5. Engineering Architecture & Diagrams** | This document, [PROJECT_ARCHITECTURE.md](./PROJECT_ARCHITECTURE.md), & [SYSTEM_ARCHITECTURE_GUIDE.md](./SYSTEM_ARCHITECTURE_GUIDE.md) | Complete with Mermaid Architecture & Sequence Diagrams |

---

## 2. Detailed Project Explanation & Working Prototype Modules

CognifyPath is an end-to-end adaptive Learning Management System (LMS) and proctored technical assessment platform engineered to bridge passive video consumption and verifiable job readiness. Unlike conventional LMS tools that track only binary "clicked/completed" flags, CognifyPath couples **content delivery**, **multi-stage mastery gating**, **machine learning readiness forecasting**, and **integrity-verified assessment** into a unified loop.

### 2.1 End-to-End Platform Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["Presentation Tier (React 19 + TypeScript + Vite 8)"]
        SP["Student Portal (20 Views): Discovery, Course Player, Coding/SQL Lab, Mock Tests, AI Interview, Recommendations, My Learning, Portfolio"]
        AP["Admin Portal (18 Views): Course Builder, Quiz/Mock Bank, Coding/SQL Authoring, Interview Bank & Review, Proctoring, Student 360 Analytics"]
        CV["Browser Runtimes: @mediapipe/tasks-vision (Webcam), WebAudio Mic, Web Speech & TTS, YouTube IFrame API"]
    end

    subgraph Gateway["Express Gateway (server.ts :3000)"]
        PX["Reverse Proxy (/api/* REST + WebSocket Upgrade) & Static/HMR Host"]
        SUP["Local Process Supervisor (mongod :27017 & Flask :5000)"]
    end

    subgraph Backend["Flask 3 Application Tier (backend/app :5000)"]
        SEC["Security Layer: PyJWT (HttpOnly Cookie / Bearer), bcrypt (cost 12), RBAC Permissions, Flask-Limiter"]
        BP["21 Modular Blueprints (/api/v1/*): auth, courses, progress, quizzes, mock_tests, coding, interviews, proctoring, ai, analytics, admin, mail, calendar, etc."]
        CS["Course & Progression Engine (course_service.py): Activity Lock, Module Checkpoint Gate, 5-Stage Final Assessment Pipeline"]
        SB["Sandboxed Coding & SQL Executor (coding_routes.py): Python, JavaScript, React (esbuild), C/C++, Java, SQLite3"]
    end

    subgraph Intelligence["AI & Machine Learning Layer"]
        MLE["Supervised Stacking Ensemble & Hybrid Course Recommender (backend/app/ml/engine.py)"]
        CREC["9-Signal Content & Topic Recommender (backend/app/ml/content_recommender.py)"]
        PROC["Multimodal Proctoring Engine (proctoring_engine.py): OpenCV + IsolationForest"]
        GEN["Google Gemini Service (gemini_service.py): Course-Tailored Interview, Study Chat, Coding Hints, TTS"]
    end

    DB[("MongoDB: ai_based_learning_path_system\nIndexed Collections & TTL Evidence")]
    JOBLIB["Persisted ML Model Artifact\n(ml_models/readiness_model.joblib)"]

    Client <-->|"HTTP/JSON & WS"| PX
    PX <-->|"Proxy :5000"| SEC --> BP
    BP --> CS
    BP --> SB
    BP --> MLE
    BP --> CREC
    BP --> PROC
    BP --> GEN
    MLE <--> JOBLIB
    BP <-->|"PyMongo 4.10.1"| DB
```

### 2.2 Core Functional Subsystems (Working Prototype Inventory)

1. **Course Management, Flexible Authoring & Banner Media ([course_routes.py](../backend/app/routes/course_routes.py), [course_service.py](../backend/app/services/course_service.py)):**
   - Difficulty-stratified **Course Discovery** organized strictly as **Easy → Medium → Advanced** ordered by admin-configured `display_order`.
   - 16:9 course banners & thumbnails with file-storage uploads (`/api/v1/admin/courses/upload-media`, `/api/v1/admin/courses/<id>/banner`), SVG gradient fallbacks, and genuine review-backed ratings.
   - Three-panel **Admin Course Builder** ([AdminCourseBuilderPage.tsx](../src/pages/admin/AdminCourseBuilderPage.tsx)) supporting Courses, Modules, Topics, drag-and-drop activity reordering, flexible topic activities (video, PDF, reading, practice, quiz, coding lab), mandatory/optional flags, passing thresholds, retry rules, module checkpoints (`quiz`, `coding_lab`, `both`, `none`), and final assessment stages.

2. **Sequential Mastery & Final Assessment Workflow Diagram:**

```mermaid
flowchart LR
    Enr["Course Enrollment"] --> Top["Topic Activities\n(Video <=1.5x · Notes/PDF · Quiz · Coding Lab)"]
    Top -->|"All Mandatory Topic Activities Passed"| ModGate{"Module Checkpoint\n(Quiz / Coding Lab / Both)"}
    ModGate -->|"Passed >= Passing %"| NextMod["Unlock Next Module"]
    NextMod -->|"All Modules Complete"| Stg1["1. Final Mock Quiz"]
    Stg1 -->|"Auto-Skip if Unconfigured\nor Pass"| Stg2["2. Final Mock Coding"]
    Stg2 -->|"Auto-Skip if Unconfigured\nor Pass"| Stg3["3. Proctored AI Interview"]
    Stg3 -->|"Complete & Verified"| Stg4["4. Final Course Completion & Certificate"]
```

3. **Multi-Language & SQL Coding Lab ([coding_routes.py](../backend/app/routes/coding_routes.py), [CodingLabPage.tsx](../src/pages/student/CodingLabPage.tsx), [AdminCodingLabPage.tsx](../src/pages/admin/AdminCodingLabPage.tsx)):**
   - Supports **C, C++, Java, JavaScript (Node.js), Python, React JSX (`esbuild`), and SQL (`SQLite3` in-memory sandbox)**.
   - Students get sample **Run Code**, full visible + hidden **Submit Assessment**, SQL schema/table inspection (`.tables`, `.schema`), AI guidance hints, draft persistence across language switches, and reference solution playback.
   - Admins can author and edit coding/SQL labs, link them cleanly to Courses / Modules (`scope: module`) / Topics (`scope: topic`), manage multi-language starter & reference solutions, and define visible & hidden test cases.

4. **AI-Proctored Assessment & Integrity Scoring Pipeline:**

```mermaid
sequenceDiagram
    actor S as Student
    participant UI as AssessmentProctorShell (MediaPipe + Guard)
    participant API as Flask Proctoring & Assessment API
    participant IF as IsolationForest + OpenCV Engine
    participant DB as MongoDB (proctoring_sessions, proctoring_events)

    S->>API: POST /api/v1/proctoring/sessions/start (camera + mic + identity check)
    API->>DB: Create session (active)
    loop Every Assessment Heartbeat / Event
        UI->>API: Telemetry (tab_switch, paste_burst, multi_face, no_face, gaze)
        API->>IF: Evaluate frame + feature vector (IsolationForest)
        IF-->>API: Risk level, anomaly score, warning tier
        API->>DB: Log proctoring_events (TTL) & update integrity_score
        API-->>UI: Warning banner OR auto_terminate=true (lock session)
    end
    S->>API: Submit Quiz / Mock / Coding / Interview
    API->>DB: Persist result linked to proctoring_session_id & audit log
```

5. **Dual AI / Machine Learning Recommender Architecture:**

```mermaid
flowchart LR
    subgraph Telemetry["Learner Multi-Source Telemetry"]
        Q["Quiz & Mock Scores"]
        V["Video Watch %"]
        C["Coding Lab Pass Rate"]
        I["AI Interview Evaluations"]
        P["Skills & Study Minutes"]
    end

    subgraph EngineA["engine.py (v2.1-stacking-hybrid)"]
        F10["10-Feature Engineering Vector"]
        REG["5-Fold CV Model Selector:\nStackingRegressor (GBR+RF+HGBR -> Ridge)"]
        CLU["KMeans Archetype Clustering + Dropout Risk Classifier"]
        HYB["4-Signal Course Recommender:\nTF-IDF + Collaborative KNN + Skill Gap + ZPD Fit"]
    end

    subgraph EngineB["content_recommender.py"]
        SIG9["9-Dimension Topic Scoring:\nMastery · Unwatched Videos · Watched-Unmastered\nTopic Difficulty · Streak/Pacing · Quiz/Coding Balance\nWeak Prerequisites · Revision Decay"]
        REC["Ranked Course, Topic, Video, Lab & Study Plans"]
    end

    Telemetry --> F10 --> REG & CLU --> HYB
    Telemetry --> SIG9 --> REC
```

6. **Institutional Collaboration, Faculty Governance & Data Privacy:**
   - Internal Gmail-style Mail, Academic Calendar, Study Cohorts with WebSocket messaging, Community Q&A, Public/Shareable Verified Portfolio, DPDP/GDPR JSON Data Export (`GET /api/v1/students/export-data`), and **Student 360** admin inspection.

---

## 3. Publicly Accessible GitHub Repository Readiness Checklist

Because git repository hosting credentials and remote publication belong to the project maintainer (`git remote -v` currently has no remote configured locally), the codebase is structured and verified for immediate public or institutional GitHub publishing:

### 3.1 Verification Checklist Before Pushing to GitHub
- **Secrets Hygiene:** Verify `.env` files, API keys (`GEMINI_API_KEY`), and local uploaded media are excluded via `.gitignore` (use [backend/.env.example](../backend/.env.example) as the template).
- **Automated Checks:**
  - Frontend typecheck, unit tests & production bundle:
    - `npx.cmd tsc --noEmit`
    - `npx.cmd tsx --test src/utils/*.test.ts`
    - `npm.cmd run build`
  - Backend integration & ML suite:
    - `cd backend; python -m pytest -q`
- **Repository Root Essentials Present:**
  - Frontend entrypoints (`package.json`, `vite.config.ts`, `server.ts`, `src/`)
  - Backend Flask factory & tests (`backend/run.py`, `backend/requirements.txt`, `backend/app/`, `backend/tests/`)
  - Pre-trained or reproducible ML directory (`ml_models/`)
  - Full documentation & IP notices (`documentation/`)

### 3.2 Commands to Publish to a Public GitHub Repository
```bash
git remote add origin https://github.com/<your-username>/<repo-name>.git
git branch -M master
git push -u origin master
```

---

## 4. Verification Summary Snapshot (Observed Checks)

- **Frontend TypeScript (`tsc --noEmit`):** Exit 0.
- **Frontend Unit Test Suite (`tsx --test src/utils/*.test.ts`):** 34/34 tests passing across utilities (course grouping, difficulty sorting, progression state, proctoring integrity & paste-burst detection, validation, calendar grids).
- **Frontend Production Build (`npm run build`):** Vite production bundle builds cleanly into `dist/`.
- **Backend Pytest Suite (`python -m pytest -q`):** Full API, RBAC, LMS progression, ML training/inference, proctoring security, coding/SQL sandbox execution, and admin interview tests passing cleanly.
