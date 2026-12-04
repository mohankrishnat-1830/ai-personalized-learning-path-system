# CognifyPath — Patent & Copyright Filing Progress Dossier

**System Under Filing:** CognifyPath Enterprise Learning (AI-Based Personalized Learning Path, Concept-Gated Mastery & Proctored Assessment Platform)  
**Version:** `v4.2.0`  
**Copyright Notice:** `© 2026 CognifyPath Enterprise Learning. All Rights Reserved.`  
**Related License Document:** [COPYRIGHT_AND_LICENSE.md](./COPYRIGHT_AND_LICENSE.md)

---

## 1. Intellectual Property Strategy Overview

CognifyPath separates its protectable assets cleanly across **Copyright** (creative expression in original source code, UI layouts, curriculum schema, and documentation) and **Utility / Method Patent** candidates (novel technical integration and algorithmic pipelines combining learner telemetry, concept-gated progression, and integrity-aware adaptive remediation). All third-party open-source dependencies (`React`, `Flask`, `scikit-learn`, `MediaPipe`, `OpenCV`, `MongoDB`, etc.) are strictly excluded from proprietary claims and attributed under their respective licenses in [COPYRIGHT_AND_LICENSE.md](./COPYRIGHT_AND_LICENSE.md).

---

## 2. Software Copyright Filing Progress Checklist

| Filing Workstream | Deliverable / Repository Evidence | Status |
| :--- | :--- | :--- |
| **1. Original Source Code Inventory** | Frontend TypeScript SPA ([src/](../src) — 20 Student pages, 18 Admin pages, dual theme CSS tokens), Gateway ([server.ts](../server.ts)), Python Backend ([backend/app/](../backend/app) — 21 REST/WS blueprints, 6 service modules, 2 ML modules). | Completed & Version-Controlled |
| **2. First-25 / Last-25 Pages Code Extract** | Ready for export from committed `master` branch (`git archive` / formatted PDF print of core ML, Proctoring, Course Progression, and UI Shell modules). | Ready for Formatting |
| **3. Originality & Authorship Attestation** | Built-in `originality_attested` & `copyright_owner` / `license_type` provenance metadata fields enforced across admin Course, Topic, Quiz, and Coding Lab authoring endpoints. | Implemented in App & DB Schema |
| **4. Third-Party Dependency Clearance** | Complete software bill of versions & permissive licenses (`MIT`, `BSD-3-Clause`, `Apache-2.0`, `ISC`) audited in Section 6 of [COPYRIGHT_AND_LICENSE.md](./COPYRIGHT_AND_LICENSE.md). | Completed |
| **5. Authorship Declaration & Form Filing** | Pending final institutional/author signature and portal fee submission (Indian Copyright Office Form XIV / USCO TX electronic filing). | Pending Author Submission |

---

## 3. Patent Filing Progress & Technical Novelty Claims

### 3.1 Patent Readiness Tracker

| Milestone | Scope & Status | Artifact Location |
| :--- | :--- | :--- |
| **Invention Disclosure Record (IDR)** | Technical problem, architecture topology, data pipelines, and system novelty documented cleanly. | This document + [PROJECT_ARCHITECTURE.md](./PROJECT_ARCHITECTURE.md) |
| **Prior-Art Differentiation Matrix** | Comparison against conventional MOOC LMS, standalone code judges, and generic LLM chatbots. | Section 3.3 below |
| **Draft Independent & Dependent Claims** | Structured method, system, and computer-readable medium claims prepared for patent attorney review. | Section 4 below |
| **Architecture & Flow Drawings** | System topology, sequential gating, 9-dimension recommender, and multimodal proctoring flowcharts ready for formal USPTO/IPO figure numbering. | [PROJECT_OUTCOMES_AND_DELIVERABLES.md](./PROJECT_OUTCOMES_AND_DELIVERABLES.md) |
| **Provisional / Complete Specification Filing** | Prepared at engineering draft stage; requires patent counsel review prior to statutory submission. | Pending Attorney Review |

### 3.2 Core Novel Technical Contributions Implemented in Code

1. **Watch-Gated Multi-Stage Mastery Progression with Auto-Provisioned Capstone Pipeline** ([course_service.py](../backend/app/services/course_service.py), [progress_routes.py](../backend/app/routes/progress_routes.py))
   - Enforces playback-rate ceiling (`<= 1.5x`) and watch-percentage thresholds alongside ordered mandatory topic activities (`video`, `reading`, `pdf`, `quiz`, `coding_lab`), followed by configurable **Module Checkpoints** and a deterministic 5-stage **Final Assessment Pipeline** (`Final Mock Quiz → Final Mock Coding → Proctored AI Interview → Completion → Certificate`), automatically skipping unconfigured stages while blocking advancement on invalidated proctoring attempts.
2. **9-Signal Adaptive Learning Content & Remediation Recommender** ([content_recommender.py](../backend/app/ml/content_recommender.py))
   - Computes real-time per-topic recommendations across 9 diagnostic signals—explicitly identifying **watched-without-mastery anomalies** (students who completed a lecture video but failed the accompanying quiz/coding lab), **prerequisite concept dependencies**, **spaced-repetition forgetting decay**, and **quiz-vs-coding performance skew**.
3. **5-Fold Cross-Validated Stacking Ensemble + 4-Signal Hybrid ZPD Recommender** ([engine.py](../backend/app/ml/engine.py))
   - Selects among `StackingRegressor(GBR + RF + HGBR -> Ridge)`, `GradientBoostingRegressor`, `HistGradientBoostingRegressor`, `RandomForestRegressor`, and `Ridge` on a 10-dimensional telemetry vector, paired with `KMeans` behavioral clustering and a 4-signal hybrid course ranker (`TF-IDF Cosine Similarity + Collaborative Filtering KNN + Skill-Gap Overlap + Zone of Proximal Development difficulty fit`).
4. **Multimodal Browser + Server Examination Integrity Pipeline** ([AssessmentProctorShell.tsx](../src/components/AssessmentProctorShell.tsx), [proctoring_engine.py](../backend/app/services/proctoring_engine.py))
   - Combines client-side `MediaPipe` face/presence/gaze detection, audio/tab/fullscreen/clipboard/paste-burst telemetry (`detectCodingPasteBurst`), server-side `OpenCV` verification, and an `IsolationForest` anomaly scorer generating progressive warnings, auto-termination locks, and retake gating linked directly into certificate eligibility.

### 3.3 Prior-Art Differentiation Matrix

| System Capability | Typical Conventional LMS | Standalone Coding Judge | Generic LLM Tutor | CognifyPath (`v4.2.0`) |
| :--- | :--- | :--- | :--- | :--- |
| **Course / Topic / Checkpoint Gating** | Binary click completion | None | None | Watch-% + Activity Order + Module Checkpoints + 5-Stage Final Flow |
| **Watched-Without-Mastery Detection** | Not tracked | Not tracked | No | Explicit signal in 9-dimension recommender (`content_recommender.py`) |
| **Readiness & Course Path ML** | Static prerequisites | Tag filtering | Uncalibrated text | 5-fold CV Stacking Ensemble + KMeans + 4-Signal Hybrid ZPD Ranker |
| **Proctored Coding & Voice Interview Link** | External third-party plug-in | Basic copy-paste log | Unproctored chat | Native `MediaPipe` + `OpenCV` + `IsolationForest` tied to DB locks & certification |

---

## 4. Draft Patent Claims (For Counsel Review)

1. **Independent Claim 1 (Method):**  
   A computer-implemented method for adaptive personalized learning and integrity-verified credentialing comprising:
   - ingesting continuous learner interaction telemetry across structured educational modules including playback-bounded media consumption (`<= 1.5x` speed), conceptual quiz responses, sandboxed multi-language/SQL execution verdicts, and proctored conversational technical interview evaluations;
   - evaluating a multi-signal content recommendation engine to detect comprehension divergence (specifically high media completion paired with low practical assessment performance) and generating priority-ranked remedial learning paths;
   - computing a calibrated readiness score using a cross-validated stacking regression ensemble trained on a multi-dimensional feature vector derived from historical and live learner telemetry;
   - gating progression across module checkpoints and a configurable multi-stage final assessment pipeline using integrity scores generated by an anomaly detection model (`IsolationForest`) operating on synchronous browser, clipboard, and computer-vision signals; and
   - issuing a verifiable digital credential only upon joint satisfaction of mastery thresholds and non-invalidated integrity clearance.
2. **Dependent Claim 2:** The method of Claim 1 wherein the course recommender computes a weighted hybrid score combining TF-IDF n-gram curriculum similarity, collaborative neighbor affinity, explicit skill-gap coverage, and Zone of Proximal Development difficulty progression (`Easy → Moderate/Medium → Advanced`).
3. **Dependent Claim 3:** The method of Claim 1 wherein sandboxed practical assessments evaluate student submissions across compiled, interpreted, UI component (`JSX/esbuild`), and isolated relational database (`SQLite3`) engines while logging editor paste-burst anomalies (`addedChars`, `lineDelta`) into an active proctoring session state machine.

---

> [!IMPORTANT]
> This dossier documents technical novelty, engineering progress, and draft IP claim language derived strictly from the implemented CognifyPath codebase. It is an engineering filing preparation document and does not constitute formal legal counsel; consult a registered patent/copyright attorney prior to statutory submission.
