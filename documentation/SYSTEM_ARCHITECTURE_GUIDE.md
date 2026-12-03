# CognifyPath System Architecture & Engineering Guide

Comprehensive technical reference with architecture, authentication, learning mastery, AI interview, proctoring, machine learning, database schema, and deployment diagrams for the **AI-Based Personalized Learning Path System**.

---

## 1. Platform Overview & Stack

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Frontend UI** | React 19, TypeScript, Vite 8, Tailwind CSS, Recharts, Motion | Student & Admin portals, Coursera-style syllabus, YouTube watch telemetry, AI Voice Interview, Monaco/textarea Coding & SQL Lab |
| **Client Media & CV** | `@mediapipe/tasks-vision`, Web Speech API, YouTube IFrame API | Webcam face/phone detection, microphone loudness meter, live captions & voice dictation, non-skippable watch percentage |
| **Gateway / Static Host** | Express (`server.ts`, port `3000`) | Orchestrates local `mongod` & Flask backend in dev/prod, serves compiled Vite bundle (`dist/`), proxies `/api/*` |
| **Backend API** | Python 3, Flask 3 (`backend/app`), Gunicorn | Modular REST API (`/api/v1/*`), JWT session cookies + Bearer auth, RBAC enforcement, sandboxed code/SQL runner |
| **ML & AI Engines** | Scikit-learn (`backend/app/ml/engine.py`), Google Gemini (`google-genai`) | 10-feature ensemble readiness prediction, K-Means clustering, TF-IDF path recommender, adaptive AI interviewer & hints |
| **Primary Database** | MongoDB (`ai_based_learning_path_system`) | 52 collections with automatic unique, compound, sparse, and TTL indexes in `backend/app/extensions.py` |

---

## 2. End-to-End System Architecture

```mermaid
flowchart TB
    Browser["Browser Client (React 19 + TypeScript)"]

    subgraph ClientEngines["In-Browser Runtime Modules"]
        YT["YouTube IFrame API + HTML5 Video Watch Tracker"]
        Proctor["MediaPipe Vision + WebAudio Mic + Lockdown Guard"]
        Speech["Web Speech Recognition + Live Captions + TTS Audio"]
    end

    Browser --> ClientEngines

    subgraph Gateway["Node.js Gateway (server.ts :3000)"]
        Express["Express Static Host + /api Proxy"]
    end

    Browser -->|"HTTP / JSON / Cookies"| Express
    Express -->|"/api/v1/*"| Flask

    subgraph Backend["Flask Application Factory (backend/app :5000)"]
        Middleware["JWT Auth + RBAC + Rate Limiter + Security Headers"]
        Routes["Domain Blueprints (Auth, Courses, Quizzes, Coding, Interviews, Proctoring, Admin)"]
        ML["Scikit-learn ML Engine (Ensemble + Hybrid Recommender)"]
        Gemini["Gemini Service (TTS, Interview Eval, Study Chat)"]
        Sandbox["Isolated Code & SQLite Execution Sandbox"]
    end

    Flask --> Middleware --> Routes
    Routes --> ML
    Routes --> Gemini
    Routes --> Sandbox

    Mongo[("MongoDB: ai_based_learning_path_system")]
    Routes <-->|"PyMongo + Indexes"| Mongo
    ML <-->|"Student Telemetry & Predictions"| Mongo
```

---

## 3. Authentication, Cookies & Role-Based Access Control (RBAC)

```mermaid
sequenceDiagram
    actor User as Student / Staff User
    participant UI as React AuthContext
    participant API as Flask Auth + RBAC Middleware
    participant DB as MongoDB (users, user_sessions, audit_logs)

    User->>API: POST /api/v1/auth/login (or /admin/login)
    API->>DB: Verify bcrypt password & account status
    DB-->>API: User document + role
    API->>API: Resolve effective permissions (ROLE_PERMISSIONS + custom overrides)
    API->>DB: Insert active JTI record into user_sessions & audit_logs
    API-->>UI: Set HttpOnly JWT cookie + return user + permissions
    UI->>API: Protected request (Cookie or Authorization Bearer JWT)
    API->>DB: Validate JWT signature, session revocation, and @permissions_required
    alt Authorized
        DB-->>API: Session active & permission granted
        API-->>UI: 200 OK JSON payload
    else Denied or Revoked
        API->>DB: Log rbac.access_denied to audit_logs
        API-->>UI: 401 UNAUTHORIZED or 403 FORBIDDEN
    end
```

### Institutional Roles
- **`student`**: Course enrollment, tracked lectures, proctored quizzes, coding/SQL labs, AI interviews, analytics, portfolio, account deletion (DPDP/GDPR/FERPA).
- **`content_manager`**: Manages courses, modules, topics, videos/PDFs, quizzes, coding problems, and analytics.
- **`instructor`**: Content management plus student management, proctoring inspection/overrides, AI interview reviews, broadcasts, and exports.
- **`admin`**: Full program governance including manager assignment, copyright/compliance audits, session revocation, security audits, and settings.
- **`super_admin`**: Unrestricted governance including role delegation and administrator lifecycle management.

---

## 4. Sequential Course Mastery & YouTube Watch Monitoring

Students progress through each topic sequentially (`Video -> Quiz -> Coding Lab`), enforced both visually in `CourseDetailPage.tsx` and server-side in `backend/app/services/course_service.py`:

```mermaid
flowchart LR
    Enroll["Enroll in Course"] --> Video["Step 1: Watch Lecture (Max 1.5x Speed)"]

    subgraph VideoMonitor["YouTube / Direct Video Watch Engine"]
        YTCheck{"YouTube URL?"}
        YTCheck -->|"Yes"| YTAPI["YouTubeLecturePlayer (YT.Player 1s poll, Set of watched seconds)"]
        YTCheck -->|"Direct .mp4/.webm"| HTML5["HTML5 <video> onTimeUpdate"]
        YTAPI -->|"No forward-skip credit, sync every 5%"| PostPct["POST /api/v1/progress/video-complete"]
        HTML5 --> PostPct
    end

    Video --> VideoMonitor
    PostPct -->|"watch_percentage >= 90%"| UnlockQuiz["Unlock Step 2: Topic Quiz"]
    UnlockQuiz -->|"Proctored Pass"| UnlockLab["Unlock Step 3: Topic Coding / SQL Lab"]
    UnlockLab -->|"Dry-Run Sample Tests -> Final Submit"| Done["Topic Completed -> Progress Recomputed"]
    Done -->|"100% Course Topics + Mock Test + Clean Integrity"| Interview["Course-Completion AI Interview & Certificate"]
```

---

## 5. Proctored Assessments & Speaking AI Interview Lifecycle

Hardware camera, microphone audio analyzer, MediaPipe AI vision monitor, and SpeechRecognition clean up synchronously on submission, termination, cancellation, or unmount inside `AssessmentProctorShell.tsx`.

```mermaid
stateDiagram-v2
    [*] --> PolicyCheck: Step 1 Privacy & Integrity Policy
    PolicyCheck --> HardwareCheck: Step 2 Camera, Mic & Browser Check
    HardwareCheck --> IdentityVerify: Step 3 Selfie Verification
    IdentityVerify --> DemoGuard: Step 4 Security Demo
    DemoGuard --> MonitoringActive: Enter Fullscreen Proctored Assessment

    state MonitoringActive {
        [*] --> AgentSpeaking: AI Interviewer Speaks + Live Captions
        AgentSpeaking --> MicListening: TTS Ends -> Auto Microphone Opens
        MicListening --> Evaluating: 3.8s Silence or Send Response
        Evaluating --> AgentSpeaking: Adaptive Follow-up / Next Question
    }

    MonitoringActive --> CleanFinish: Assessment Submitted / Final Answer Complete
    MonitoringActive --> FlaggedLock: Critical or Max Violations Exceeded

    CleanFinish --> HardwareReleased: Stop Tracks + Close AudioCtx + Null srcObject + Exit Fullscreen
    FlaggedLock --> HardwareReleased
    HardwareReleased --> AdminReview: Admin Reviews Proctoring / Interview Session in MongoDB
    AdminReview --> [*]
```

---

## 6. 10-Feature ML Readiness & Hybrid Recommendation Engine

Implemented in `backend/app/ml/engine.py`:

```mermaid
flowchart LR
    MongoSignals["Student Signals: Quiz Scores, Mock Tests, Coding Pass Rate, Interview Score, Study Minutes, Consistency, Watch %, Integrity, Weak Topics"] --> Vector["10-Feature Student Vector"]

    Vector --> Reg["Ensemble Regression (GradientBoosting + RandomForest + Ridge 5-Fold CV)"]
    Vector --> Clf["RandomForest Dropout / Revision Risk Classifier"]
    Vector --> Clust["K-Means Learner Persona Clustering"]

    Reg --> Score["Predicted Readiness Score + Feature Importances + What-If Projections"]
    Clf --> Risk["Risk Tier (Low / Moderate / High)"]
    Clust --> Track["Hybrid TF-IDF + Skill-Gap Path & Revision Recommendations"]
```

---

## 7. MongoDB Data Model (`ai_based_learning_path_system`)

```mermaid
erDiagram
    users ||--o{ enrollments : enrolls
    courses ||--o{ modules : organizes
    modules ||--o{ topics : contains
    courses ||--o{ topics : contains
    topics ||--o{ videos : has
    topics ||--o{ pdfs : has
    topics ||--o{ quizzes : assesses
    topics ||--o{ coding_problems : practices

    users ||--o{ progress : tracks
    users ||--o{ quiz_results : submits
    users ||--o{ coding_submissions : runs_and_submits
    users ||--o{ interview_sessions : completes
    users ||--o{ proctoring_sessions : monitored_by

    proctoring_sessions ||--o{ proctoring_events : logs
    courses ||--o{ certificates : awards
```

---

## 8. Local & Production Deployment Topology

```mermaid
flowchart LR
    Dev["npm run dev / npm start (tsx server.ts :3000)"] --> MongoBoot["Ensure MongoDB :27017 Running"]
    Dev --> FlaskBoot["Ensure Flask API :5000 Running"]
    Container["Docker Compose / Render (Dockerfile, docker-compose.yml, render.yaml)"] --> Gunicorn["Gunicorn Flask API :5000"]
    Container --> ExpressProd["Express Gateway Serving dist/ :3000"]
    Gunicorn --> AtlasOrLocal["MongoDB (MONGO_URI / ai_based_learning_path_system)"]
```

### Related Docs
- [PROJECT_ARCHITECTURE.md](./PROJECT_ARCHITECTURE.md) — Detailed feature ledger and module notes
- [PHASE_1_ARCHITECTURE.md](./PHASE_1_ARCHITECTURE.md) — Foundation phase specification
- [COPYRIGHT_AND_LICENSE.md](./COPYRIGHT_AND_LICENSE.md) — Institutional licensing and compliance notes
