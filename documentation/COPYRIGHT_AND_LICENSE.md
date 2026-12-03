# CognifyPath — Copyright Notice, Proprietary Rights & Software License Information

**Application Name:** CognifyPath Enterprise Learning  
**Software Version:** `v4.2.0`  
**Copyright Owner:** CognifyPath Enterprise Learning  
**Copyright Notice:** `© 2026 CognifyPath Enterprise Learning. All Rights Reserved.`

---

## 1. Formal Copyright Notice

All original source code, user interface layouts, design tokens, backend service architectures, machine learning training pipelines, proctoring evaluation logic, database schemas, API specifications, documentation, and curated curriculum metadata contained within **CognifyPath Enterprise Learning (`v4.2.0`)** are protected by applicable national and international copyright and intellectual property laws.

Unless explicitly permitted under a signed institutional deployment agreement or under the open-source licenses of respective third-party components listed in Section 6, no part of this proprietary software or its bundled assessment content may be reproduced, redistributed, reverse-engineered for commercial resale, or publicly hosted as a competing commercial service without prior written authorization from CognifyPath Enterprise Learning.

---

## 2. Intellectual Property Ownership Scope

### 2.1 Platform Software & Algorithms
- **Frontend Application (`/src`):** Portal architecture, React UI views, Recharts analytics dashboards, Gmail-format internal mail module, unified academic calendar, Study Cohorts workspace, Settings Center, and dual-theme design token system (`Obsidian Dark` & `Enterprise Adaptive`).
- **Gateway & Backend Services (`/server.ts`, `/backend`):** Process orchestration gateway, REST/WebSocket blueprints, role-based access control (`student`, `admin`, `super_admin`), session management, DPDP/GDPR data portability endpoints, and audit logging.
- **Machine Learning & Integrity Systems (`/backend/app/ml`, `/backend/app/services/proctoring_engine.py`):** Feature engineering pipelines, cross-validated readiness regression models, TF-IDF course recommender, and `IsolationForest` + computer-vision examination integrity scoring.

### 2.2 Educational Materials, Assessments & Brand Assets
- All course syllabi, lecture sequences, study notes, quiz banks, mock examination sets, coding lab test harnesses, and generated performance reports remain the intellectual property of CognifyPath Enterprise Learning and/or the respective authoring academic institution.
- Students retain ownership of their original code submissions, personal study notes, portfolio entries, and uploaded profile materials, subject to institutional licensing for evaluation, plagiarism/proctoring verification, and learning analytics processing.

---

## 3. End User License Agreement (EULA) Summary

By accessing or operating CognifyPath Enterprise Learning, institutions, faculty administrators, and enrolled learners agree to the following license terms:

1. **Permitted Educational Use:** A limited, non-exclusive, non-transferable, revocable license is granted solely for authorized academic learning, coursework delivery, skill assessment, and career readiness coaching.
2. **Prohibited Conduct:** Users must not:
   - Circumvent role-based access boundaries, session tokens, rate limits, or examination proctoring controls;
   - Scrape, harvest, share, or redistribute proprietary quiz questions, mock test answer keys, or hidden coding test suites;
   - Attempt unauthorized automated extraction of platform data, source code, or model weights;
   - Impersonate another learner during proctored quizzes, mock exams, coding labs, or AI voice interviews.
3. **Software Integrity & Updates:** Software version `v4.2.0` is provided under active institutional governance. Security patches, ML model recalibrations, and schema updates may be deployed without altering user ownership of personal educational records.
4. **Limitation of Liability:** Readiness predictions, AI tutor responses, and career recommendations are advisory educational decision-support outputs and do not guarantee employment or external certification outcomes.

---

## 4. Academic Integrity & Examination Compliance

CognifyPath's examination security subsystem operates exclusively to uphold academic fairness during **Proctored Quizzes**, **Mock Tests**, and **Coding Labs**:
- Telemetry collected during active assessments (browser focus state, fullscreen lock checks, clipboard guard events, camera presence metrics, and integrity risk scores) is scoped strictly to the assessment window.
- Violation records (`student_id`, `assessment_id`, `violation_type`, timestamp) are accessible solely to authorized faculty reviewers (`admin` / `super_admin`) and audit systems, with automatic TTL expiration configured for temporary evidence payloads.

---

## 5. Data Privacy & Portability Compliance

CognifyPath is engineered to align with modern student data protection principles (**DPDP Act**, **GDPR**, and **FERPA** academic privacy practices):
- **Role-Minimized Access:** Sensitive credentials are salted and hashed (`bcrypt`, cost factor 12) and never exposed in API responses or client storage.
- **User Controls:** Learners can manage portfolio public visibility, study cohort discoverability, live presence indicators, analytics consent, and session revocation directly from **Student Settings (`/student/settings`)**.
- **Data Export Right:** Authenticated learners can download a structured JSON archive of their profile, enrollments, progress, quiz/coding/mock scores, notes, and privacy preferences via `GET /api/v1/students/export-data`.

---

## 6. Third-Party Open-Source Software Attributions

CognifyPath incorporates open-source libraries used in strict compliance with their respective licenses (no third-party source code ownership is claimed):

| Component | Version | License | Purpose |
| :--- | :--- | :--- | :--- |
| **React & React DOM** | `^19.0.1` | MIT | Declarative UI rendering |
| **React Router DOM** | `^7.18.5` | MIT | Multi-portal client routing |
| **Vite** | `^8.3.0` | MIT | Frontend build toolchain & HMR server |
| **Tailwind CSS** | `^4.3.3` | MIT | Utility CSS framework |
| **Recharts** | `^3.10.1` | MIT | Interactive SVG analytics charts |
| **Lucide React** | `^0.546.0` | ISC | Clean iconography |
| **Express** | `^4.21.2` | MIT | Node gateway & static/proxy server |
| **Axios** | `^1.21.1` | MIT | HTTP client |
| **`@mediapipe/tasks-vision`** | `^1.2.3` | Apache-2.0 | Client-side webcam vision detection |
| **`@google/genai` / `google-genai`** | `^2.4.0` / `3.3.0` | Apache-2.0 | Gemini AI API SDKs |
| **Flask / Flask-Cors / Flask-Limiter / Flask-Sock** | `3.0.3` / `5.0.0` / `3.8.0` / `0.7.0` | BSD-3-Clause / MIT | Python REST & WebSocket backend |
| **PyMongo** | `4.10.1` | Apache-2.0 | MongoDB database driver |
| **PyJWT / bcrypt** | `2.9.0` / `4.2.0` | MIT / Apache-2.0 | Token signing & password hashing |
| **scikit-learn / pandas / numpy** | `1.9.1` / `3.1.1` / `2.4.6` | BSD-3-Clause | ML training, preprocessing & numerical math |
| **OpenCV (`opencv-python-headless`)** | `>=4.10.0` | Apache-2.0 | Server-side image analysis |

---

## 7. Attribution & Legal Contact

- **Official Copyright Line (UI Footer & Legal Disclosure):**  
  `© 2026 CognifyPath Enterprise Learning · Software Version v4.2.0 · All Rights Reserved.`
- **Institutional Inquiries:** Contact your institution's CognifyPath System Administrator or Legal Compliance Office for institutional licensing, data processing addenda (DPA), or academic integrity audit inquiries.
