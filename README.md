# CognifyPath — AI Based Personalized Learning Path System

An enterprise-grade, database-driven educational & assessment platform built with **React 19 + TypeScript + Vite**, an **Express Gateway (`server.ts`)**, a **Python Flask REST/WebSocket API**, **Scikit-learn** adaptive ML intelligence, server-side **Gemini AI** mentoring (with deterministic offline fallback), and **MongoDB** persistence via **PyMongo**.

---

## Key Platform Capabilities

1. **Multi-Portal RBAC & Security**: Isolated Student and Staff/Admin portals (`student`, `content_manager`, `instructor`, `admin`, `super_admin`), `bcrypt` password hashing (cost 12), `HttpOnly` JWT cookies + Bearer headers, active device session management/revocation, HTTP security headers, and audit logging.
2. **Coursera-Style Curriculum & Three-Panel Course Studio**: Difficulty-ordered course discovery (**Easy -> Medium -> Advanced**), 16:9 banner uploads, structured syllabus (`Modules -> Topics -> Activities -> Module Checkpoints -> 5-Stage Final Assessment Pipeline`), and a three-panel **Admin Course Builder** with drag-and-drop activity reordering and role-based ownership.
3. **Dual AI & ML Personalization (`/backend/app/ml/`)**: 10-feature supervised pipeline (`v2.1-stacking-hybrid`) benchmarking `StackingRegressor (GBR+RF+HGBR -> Ridge)`, `GradientBoostingRegressor`, `HistGradientBoostingRegressor`, `RandomForestRegressor`, and `Ridge` via 5-fold Cross-Validation (`CV R2`, `MAE`, `RMSE`), `RandomForestClassifier` dropout risk, `KMeans` behavioral clustering, 4-signal Hybrid TF-IDF + KNN + Skill-Gap + ZPD course recommender, and a **9-Signal Content & Topic Recommender** (`content_recommender.py`).
4. **Scoped Proctored Assessments & AI Integrity**: Pre-assessment camera/mic & `MediaPipe`/`OpenCV` identity verification, `IsolationForest` behavioral anomaly scoring, and proctoring-window lockdown (`copy`/`cut`/`paste`/tab/fullscreen + editor paste-burst detection) scoped exclusively to proctored quizzes, mock exams, coding labs, and voice AI interviews while allowing normal note-taking and code-copying across regular study views.
5. **7-Language Coding Lab & SQL Terminal**: Isolated execution for Python, JavaScript, React JSX (`esbuild`), Java, C, C++, and in-memory SQLite3 database labs.
6. **Legal & Privacy Compliance (DPDP / GDPR / FERPA)**: Consent-gated registration, proctoring privacy disclosures & appeal ledger, granular telemetry controls, JSON personal data archive export (`GET /api/v1/students/export-data`), and Right-to-Erasure anonymization (`DELETE /api/v1/students/account`).

---

## Local Setup & Running on Laptop

### Prerequisites
- **Node.js** >= 20
- **Python** >= 3.11
- **MongoDB** Community Server running on `127.0.0.1:27017` (or set `MONGO_URI` in `backend/.env`)

### 1. Environment Configuration (Never Commit `.env` Files)
```bash
cp .env.example .env
cp backend/.env.example backend/.env
# Set strong random values for SECRET_KEY, JWT_SECRET_KEY, and optional GEMINI_API_KEY
```

### 2. Python Flask Backend Setup
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate   |   macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python seed.py              # Idempotently seeds demo records (reads SEED_*_PASSWORD or generates random passwords)
python verify_connection.py # Verifies MongoDB + Flask health
```

### 3. Unified Full-Stack Start (Frontend + Gateway + Flask + MongoDB)
From the repository root:
```bash
npm install
npm run dev      # Development server on http://localhost:3000
# Or production build & run:
npm run build
npm start        # Production server on http://localhost:3000
```

---

## Cloud & Container Deployment (Deploy Anywhere)

### Docker / Docker Compose
```bash
docker compose up --build -d
```
The multi-stage `Dockerfile` builds the React SPA into `/dist` and serves both the frontend and `/api/v1/*` REST/WebSocket backend on port `5000` with built-in `/api/v1/health` checks.

### Render / Railway / Fly.io
- Included `render.yaml` configures Docker deployment with `/api/v1/health` healthcheck, auto-generated `SECRET_KEY` and `JWT_SECRET_KEY`, and `COOKIE_SECURE=true`.
- Set `MONGO_URI` (e.g., MongoDB Atlas) and optional `GEMINI_API_KEY` in your hosting provider's environment variables dashboard.

---

## Automated Verification Suites

```bash
# Frontend utility tests, TypeScript check & production build
npx tsx --test src/utils/*.test.ts
npm run lint
npm run build

# Backend integration & security tests (Pytest + MongoDB)
cd backend
pytest -q tests/
```

---

## Documentation, Architecture Diagrams & Project Deliverables

- [Project Outcomes, Working Prototypes & Architecture Diagrams](./documentation/PROJECT_OUTCOMES_AND_DELIVERABLES.md) — Functional prototype inventory, Mermaid architecture & progression diagrams, and GitHub publishing checklist
- [Draft Research Paper](./documentation/RESEARCH_PAPER_DRAFT.md) — Academic manuscript detailing system methodology, stacking ensemble, hybrid/9-signal recommenders, and multimodal proctoring
- [Patent & Copyright Filing Progress Dossier](./documentation/PATENT_AND_COPYRIGHT_FILING_DOSSIER.md) — Intellectual property novelty matrix, filing tracker, and draft patent claims
- [System Architecture & Diagrams Guide](./documentation/SYSTEM_ARCHITECTURE_GUIDE.md) — End-to-end architecture, RBAC sequence, YouTube watch monitoring, AI interview state lifecycle, ML pipeline, ER diagram, and deployment topology
- [Detailed Project Architecture](./documentation/PROJECT_ARCHITECTURE.md)
- [Copyright & Licensing](./documentation/COPYRIGHT_AND_LICENSE.md)
