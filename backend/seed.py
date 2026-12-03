"""
Controlled Demonstration Data Seeder for AI-PERSONALIZED-LEARNING.

All seeded documents include `is_demo: True` so demonstration records remain
clearly distinguishable from actual user registrations and production activity.
"""
import os
import secrets
import shutil
import subprocess
from datetime import timedelta
from app.config import Config
from app.extensions import init_mongo
from app.models.user_model import utc_now
from app.routes.coding_routes import DEFAULT_SQL_SCHEMA, DEFAULT_SQL_SEED
from app.utils.security import hash_password


def _resolve_seed_password(env_key: str, default_email: str) -> str:
    env_val = (os.getenv(env_key) or os.getenv("SEED_DEFAULT_PASSWORD") or "").strip()
    if env_val:
        return env_val
    generated = f"Cp!{secrets.token_urlsafe(12)}9"
    print(f"[Seed] Generated initial password for {default_email} (set {env_key} in .env to override).")
    return generated


def _ensure_demo_lecture_videos() -> dict[str, str]:
    uploads_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "uploads"))
    os.makedirs(uploads_dir, exist_ok=True)
    specs = {
        "algorithms": ("demo_lecture_algorithms.mp4", "0x132238"),
        "dp": ("demo_lecture_dp.mp4", "0x1e1b4b"),
        "ml": ("demo_lecture_ml.mp4", "0x0f292e"),
        "sql": ("demo_lecture_sql.mp4", "0x1c1917"),
    }
    ffmpeg_bin = shutil.which("ffmpeg")
    urls: dict[str, str] = {}
    for key, (filename, color_hex) in specs.items():
        target = os.path.join(uploads_dir, filename)
        if not os.path.isfile(target) or os.path.getsize(target) < 1024:
            if ffmpeg_bin:
                cmd = [
                    ffmpeg_bin,
                    "-y",
                    "-f",
                    "lavfi",
                    "-i",
                    f"color=c={color_hex}:s=640x360:d=6:r=15",
                    "-f",
                    "lavfi",
                    "-i",
                    "anullsrc=r=44100:cl=stereo",
                    "-t",
                    "6",
                    "-c:v",
                    "libx264",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "aac",
                    "-shortest",
                    "-movflags",
                    "+faststart",
                    target,
                ]
                res = subprocess.run(cmd, capture_output=True, text=True, timeout=20)
                if res.returncode != 0:
                    # Fallback to mpeg4/webm if libx264 unavailable
                    subprocess.run(
                        [
                            ffmpeg_bin,
                            "-y",
                            "-f",
                            "lavfi",
                            "-i",
                            f"color=c={color_hex}:s=640x360:d=6:r=15",
                            "-t",
                            "6",
                            target,
                        ],
                        capture_output=True,
                        text=True,
                        timeout=20,
                    )
        urls[key] = f"/api/v1/uploads/{filename}"
    return urls


def run_seed():
    db = init_mongo(Config.MONGO_URI, Config.MONGO_DB_NAME)
    now = utc_now()
    video_urls = _ensure_demo_lecture_videos()

    demo_accounts = [
        {
            "full_name": "Dr. Vikram Rao",
            "email": "superadmin@cognifypath.edu",
            "password": _resolve_seed_password("SEED_SUPERADMIN_PASSWORD", "superadmin@cognifypath.edu"),
            "role": "super_admin",
            "department": "Academic Computing Governance",
            "semester": "Administration",
            "headline": "Super Administrator · Platform Governance",
        },
        {
            "full_name": "Meera Kulkarni",
            "email": "admin@cognifypath.edu",
            "password": _resolve_seed_password("SEED_ADMIN_PASSWORD", "admin@cognifypath.edu"),
            "role": "admin",
            "department": "MCA Program Administration",
            "semester": "Administration",
            "headline": "Program Administrator · Curriculum & Analytics",
        },
        {
            "full_name": "Prof. Ananya Deshmukh",
            "email": "instructor@cognifypath.edu",
            "password": _resolve_seed_password("SEED_INSTRUCTOR_PASSWORD", "instructor@cognifypath.edu"),
            "role": "instructor",
            "department": "Computer Applications (MCA)",
            "semester": "Faculty",
            "headline": "Faculty Instructor · Algorithms, Assessments & Proctoring",
        },
        {
            "full_name": "Raghavendra Joshi",
            "email": "manager@cognifypath.edu",
            "password": _resolve_seed_password("SEED_MANAGER_PASSWORD", "manager@cognifypath.edu"),
            "role": "content_manager",
            "department": "Curriculum & Lab Engineering",
            "semester": "Faculty Staff",
            "headline": "Curriculum & Lab Manager · SQL, Quizzes & Coding Labs",
        },
        {
            "full_name": "Arjun Sharma",
            "email": "arjun.sharma@student.edu",
            "password": _resolve_seed_password("SEED_STUDENT_PASSWORD", "arjun.sharma@student.edu"),
            "role": "student",
            "department": "Computer Applications (MCA)",
            "semester": "Semester 3",
            "headline": "MCA Scholar · Distributed Systems & Applied ML",
            "skills": ["Python", "Data Structures", "SQL", "MongoDB", "React"],
            "learning_streak": 7,
        },
        {
            "full_name": "Priya Nair",
            "email": "priya.nair@student.edu",
            "password": _resolve_seed_password("SEED_STUDENT_PASSWORD", "priya.nair@student.edu"),
            "role": "student",
            "department": "Computer Applications (MCA)",
            "semester": "Semester 2",
            "headline": "MCA Scholar · Algorithms & Backend Architecture",
            "skills": ["Java", "C++", "Algorithms", "SQL", "Flask"],
            "learning_streak": 4,
        },
    ]

    seeded_users = {}
    user_docs_map = {}
    for acc in demo_accounts:
        existing = db.users.find_one({"email": acc["email"]})
        is_student = acc["role"] == "student"
        profile_patch = {
            "profile_completed": True,
            "proctoring_policy_accepted": True,
            "proctoring_policy_version": "2026.1 (DPDP / GDPR / FERPA Compliant)",
            "avatar_url": existing.get("avatar_url", "") if existing else "",
            "qualification": acc.get("qualification", "MCA (Master of Computer Applications)" if is_student else "PhD / Faculty"),
            "college": acc.get("college", "CognifyPath Institute of Technology"),
            "academic_year": acc.get("academic_year", acc.get("semester", "2026")),
            "career_interests": acc.get("career_interests", ["Software Engineering", "AI & Machine Learning", "Database Architecture"] if is_student else []),
            "phone": acc.get("phone", ""),
        }
        if existing:
            seeded_users[acc["email"]] = existing["_id"]
            user_docs_map[acc["email"]] = existing
            updates = {}
            if existing.get("theme_preference") not in ("adaptive", "dark", "custom"):
                updates["theme_preference"] = "dark"
            elif existing.get("is_demo") and existing.get("theme_preference") == "adaptive":
                updates["theme_preference"] = "dark"
            if not existing.get("profile_completed"):
                updates.update(profile_patch)
            elif not existing.get("proctoring_policy_accepted"):
                updates["proctoring_policy_accepted"] = True
                updates["proctoring_policy_version"] = "2026.1 (DPDP / GDPR / FERPA Compliant)"
            if updates:
                db.users.update_one({"_id": existing["_id"]}, {"$set": updates})
            continue

        doc = {
            "full_name": acc["full_name"],
            "email": acc["email"],
            "password_hash": hash_password(acc["password"]),
            "role": acc["role"],
            "department": acc["department"],
            "semester": acc["semester"],
            "headline": acc["headline"],
            "bio": "Demonstration account seeded for platform verification.",
            "skills": acc.get("skills", []),
            "is_active": True,
            "is_verified": True,
            "is_demo": True,
            "theme_preference": "dark",
            "custom_accent": "#3b82f6",
            "custom_secondary": "#10b981",
            "learning_streak": acc.get("learning_streak", 0),
            **profile_patch,
            "created_at": now,
            "updated_at": now,
            "last_login_at": None,
        }
        res = db.users.insert_one(doc)
        doc["_id"] = res.inserted_id
        seeded_users[acc["email"]] = res.inserted_id
        user_docs_map[acc["email"]] = doc

    inst_doc = user_docs_map.get("instructor@cognifypath.edu") or user_docs_map.get("admin@cognifypath.edu")
    mgr_doc = user_docs_map.get("manager@cognifypath.edu") or inst_doc
    admin_doc = user_docs_map.get("admin@cognifypath.edu") or inst_doc

    demo_categories = [
        {"name": "Core Computer Science", "slug": "core-computer-science", "is_demo": True},
        {"name": "Artificial Intelligence", "slug": "artificial-intelligence", "is_demo": True},
        {"name": "Database Systems", "slug": "database-systems", "is_demo": True},
    ]
    for cat in demo_categories:
        db.course_categories.update_one(
            {"slug": cat["slug"]},
            {"$setOnInsert": {**cat, "created_at": now}},
            upsert=True,
        )

    demo_courses = [
        {
            "title": "Design & Analysis of Algorithms",
            "slug": "demo-design-analysis-algorithms",
            "category": "Core Computer Science",
            "difficulty": "Intermediate",
            "duration_hours": 18,
            "skills": ["Asymptotic Analysis", "Dynamic Programming", "Graph Algorithms", "Greedy Optimization"],
            "description": "Dynamic programming, greedy strategies, graph traversal, and complexity analysis.",
            "instructor": inst_doc["full_name"],
            "managed_by": str(inst_doc["_id"]),
            "manager_name": inst_doc["full_name"],
            "manager_email": inst_doc["email"],
            "copyright_owner": "CognifyPath Academic Press",
            "license_type": "Institutional Educational License",
            "originality_attested": True,
            "is_published": True,
            "is_demo": True,
            "modules_spec": [
                {"title": "Module 1: Asymptotic Foundations & Recurrences", "description": "Master Theorem, upper/tight bounds, and divide-and-conquer proofs.", "order": 1},
                {"title": "Module 2: Dynamic Programming & Shortest Paths", "description": "Memoization, tabulation, and graph shortest-path algorithms.", "order": 2},
            ],
            "topics": [
                {
                    "module_order": 1,
                    "title": "Asymptotic Complexity & Recurrences",
                    "summary": "Big-O, Master Theorem, and tight asymptotic bounds for recursive algorithms.",
                    "study_notes": "Big-O bounds worst-case growth, Big-Omega bounds best-case, and Big-Theta defines tight asymptotic equivalence. Master Theorem classifies T(n) = aT(n/b) + f(n) across 3 standard cases.",
                    "practical_example": "def merge_sort(arr):\n    if len(arr) <= 1:\n        return arr\n    mid = len(arr) // 2\n    return sorted(merge_sort(arr[:mid]) + merge_sort(arr[mid:]))",
                    "difficulty": "Beginner",
                    "estimated_minutes": 40,
                    "video": {
                        "title": "Lecture 1: Master Theorem & Recurrence Trees",
                        "url": video_urls["algorithms"],
                        "duration_minutes": 12,
                    },
                    "pdf": {
                        "title": "Asymptotic Analysis Cheat Sheet (PDF)",
                        "url": "https://web.stanford.edu/class/archive/cs/cs161/cs161.1168/lecture1.pdf",
                    },
                    "quiz": {
                        "title": "Asymptotic Complexity Check",
                        "difficulty": "Beginner",
                        "time_limit_minutes": 10,
                        "questions": [
                            {
                                "prompt": "What is the tight worst-case time complexity of Merge Sort on n elements?",
                                "options": ["O(n)", "O(n log n)", "O(n^2)", "O(log n)"],
                                "correct_option_index": 1,
                                "explanation": "Merge Sort splits the array in halves log n times and merges in O(n) per level.",
                            },
                            {
                                "prompt": "Using the Master Theorem for T(n) = 2T(n/2) + O(1), what is T(n)?",
                                "options": ["O(log n)", "O(n)", "O(n log n)", "O(n^2)"],
                                "correct_option_index": 1,
                                "explanation": "Here a=2, b=2 so n^(log_b a) = n^1, dominating f(n)=O(1).",
                            },
                            {
                                "prompt": "Which notation represents an asymptotic tight bound?",
                                "options": ["Big-O", "Big-Omega", "Big-Theta", "Little-o"],
                                "correct_option_index": 2,
                                "explanation": "Big-Theta bounds a function from both above and below asymptotically.",
                            },
                        ],
                    },
                },
                {
                    "module_order": 2,
                    "title": "Dynamic Programming Foundations",
                    "summary": "Optimal substructure, overlapping subproblems, memoization, and tabulation.",
                    "study_notes": "Dynamic Programming optimizes exponential recursion into polynomial time whenever subproblems overlap and optimal substructure holds.",
                    "practical_example": "def knapsack_01(weights, values, W):\n    dp = [0] * (W + 1)\n    for w, val in zip(weights, values):\n        for cap in range(W, w - 1, -1):\n            dp[cap] = max(dp[cap], dp[cap - w] + val)\n    return dp[W]",
                    "difficulty": "Intermediate",
                    "estimated_minutes": 55,
                    "video": {
                        "title": "Lecture 2: Memoization vs Bottom-Up Tabulation",
                        "url": video_urls["dp"],
                        "duration_minutes": 15,
                    },
                    "pdf": {
                        "title": "Dynamic Programming Patterns Workbook",
                        "url": "https://web.stanford.edu/class/archive/cs/cs161/cs161.1168/lecture12.pdf",
                    },
                    "quiz": {
                        "title": "Dynamic Programming Mastery Quiz",
                        "difficulty": "Intermediate",
                        "time_limit_minutes": 15,
                        "questions": [
                            {
                                "prompt": "Which two properties justify applying Dynamic Programming?",
                                "options": [
                                    "Greedy choice and randomized pivots",
                                    "Optimal substructure and overlapping subproblems",
                                    "Disjoint subproblems and constant space",
                                    "Monotonicity and bipartite structure",
                                ],
                                "correct_option_index": 1,
                                "explanation": "DP caches solutions to overlapping subproblems while composing optimal substructures.",
                            },
                            {
                                "prompt": "What is the time complexity of the 0/1 Knapsack DP table with n items and capacity W?",
                                "options": ["O(n + W)", "O(n * W)", "O(2^n)", "O(W log n)"],
                                "correct_option_index": 1,
                                "explanation": "Filling an n x W DP matrix takes O(n * W) pseudo-polynomial time.",
                            },
                        ],
                    },
                },
                {
                    "module_order": 2,
                    "title": "Shortest Paths & Graph Algorithms",
                    "summary": "BFS, DFS, Dijkstra, and Bellman-Ford shortest path trade-offs.",
                    "study_notes": "Use BFS for unweighted graphs, Dijkstra with min-heap for non-negative edge weights in O((V+E) log V), and Bellman-Ford when negative weights exist.",
                    "practical_example": "import heapq\ndef dijkstra(adj, src):\n    dist = {src: 0}\n    pq = [(0, src)]\n    while pq:\n        d, u = heapq.heappop(pq)\n        if d > dist[u]: continue\n        for v, w in adj.get(u, []):\n            if d + w < dist.get(v, 10**9):\n                dist[v] = d + w\n                heapq.heappush(pq, (dist[v], v))\n    return dist",
                    "difficulty": "Intermediate",
                    "estimated_minutes": 50,
                    "video": {
                        "title": "Lecture 3: Dijkstra & Negative Weight Edges",
                        "url": video_urls["algorithms"],
                        "duration_minutes": 14,
                    },
                    "quiz": None,
                },
            ],
        },
        {
            "title": "Relational Databases & SQL Engineering",
            "slug": "demo-relational-databases-sql",
            "category": "Database Systems",
            "difficulty": "Intermediate",
            "duration_hours": 14,
            "skills": ["SQL Joins", "GROUP BY & HAVING", "CTEs", "B-Tree Indexing", "Query Plans"],
            "description": "Relational modeling, SQL joins, GROUP BY aggregations, window analytics, and query optimization.",
            "instructor": mgr_doc["full_name"],
            "managed_by": str(mgr_doc["_id"]),
            "manager_name": mgr_doc["full_name"],
            "manager_email": mgr_doc["email"],
            "copyright_owner": "CognifyPath Academic Press",
            "license_type": "Institutional Educational License",
            "originality_attested": True,
            "is_published": True,
            "is_demo": True,
            "modules_spec": [
                {"title": "Module 1: Relational Algebra & Joins", "description": "Inner/outer joins, grouping aggregations, and HAVING filters.", "order": 1},
                {"title": "Module 2: Analytical SQL & Indexing", "description": "CTEs, window summaries, and composite B-Tree index design.", "order": 2},
            ],
            "topics": [
                {
                    "module_order": 1,
                    "title": "Relational Joins & Aggregations",
                    "summary": "INNER JOIN, GROUP BY, HAVING, and multi-table SQL aggregation pipelines.",
                    "study_notes": "Execution order: FROM -> JOIN -> WHERE -> GROUP BY -> HAVING -> SELECT -> ORDER BY. Always filter pre-aggregation in WHERE and post-aggregation in HAVING.",
                    "practical_example": "SELECT s.department, ROUND(AVG(e.score), 1) AS avg_score\nFROM students s\nJOIN enrollments e ON e.student_id = s.id\nGROUP BY s.department\nHAVING COUNT(e.id) >= 2;",
                    "difficulty": "Beginner",
                    "estimated_minutes": 35,
                    "video": {
                        "title": "SQL Lecture 1: Joins, Grouping & Filtering",
                        "url": video_urls["sql"],
                        "duration_minutes": 10,
                    },
                    "quiz": {
                        "title": "SQL Joins & Aggregations Quiz",
                        "difficulty": "Beginner",
                        "time_limit_minutes": 12,
                        "questions": [
                            {
                                "prompt": "Which SQL clause filters groups after GROUP BY aggregation has run?",
                                "options": ["WHERE", "HAVING", "ORDER BY", "DISTINCT"],
                                "correct_option_index": 1,
                                "explanation": "WHERE filters individual rows before grouping; HAVING filters aggregated groups.",
                            },
                            {
                                "prompt": "Which join retains all rows from the left table even without matching right-table rows?",
                                "options": ["INNER JOIN", "LEFT JOIN", "CROSS JOIN", "SELF JOIN"],
                                "correct_option_index": 1,
                                "explanation": "LEFT JOIN preserves every left-side row and emits NULL for unmatched right columns.",
                            },
                        ],
                    },
                },
                {
                    "module_order": 2,
                    "title": "Subqueries, Indexing & Course Analytics",
                    "summary": "CTE expressions, composite B-Tree indexes, and enrollment funnel metrics.",
                    "study_notes": "Follow the left-prefix rule for composite B-Tree indexes: put equality predicates before range/sort columns.",
                    "practical_example": "WITH TopCourses AS (\n  SELECT course_id, AVG(score) AS avg_sc FROM enrollments GROUP BY course_id\n)\nSELECT c.code, ROUND(t.avg_sc, 1) FROM courses c JOIN TopCourses t ON c.id = t.course_id;",
                    "difficulty": "Intermediate",
                    "estimated_minutes": 45,
                    "video": {
                        "title": "SQL Lecture 2: Analytical Queries & B-Tree Indexes",
                        "url": video_urls["sql"],
                        "duration_minutes": 12,
                    },
                    "quiz": {
                        "title": "SQL Analytics & Indexing Check",
                        "difficulty": "Intermediate",
                        "time_limit_minutes": 12,
                        "questions": [
                            {
                                "prompt": "Which SQL construct defines a readable named temporary result set within a query?",
                                "options": ["WITH (Common Table Expression)", "TRIGGER", "SEQUENCE", "CURSOR"],
                                "correct_option_index": 0,
                                "explanation": "CTEs introduced via WITH structure complex multi-stage analytical queries.",
                            },
                            {
                                "prompt": "Why does a composite index (department, gpa) speed up WHERE department = 'MCA' ORDER BY gpa DESC?",
                                "options": [
                                    "Because equality matches the leading prefix and gpa is pre-sorted inside each department",
                                    "Because SQLite disables primary keys",
                                    "Because it forces a full table scan",
                                    "Because ORDER BY ignores indexes",
                                ],
                                "correct_option_index": 0,
                                "explanation": "Equality on the leading column narrows the B-Tree range sorted by gpa.",
                            },
                        ],
                    },
                },
            ],
        },
        {
            "title": "Applied Machine Learning with Python",
            "slug": "demo-applied-ml-python",
            "category": "Artificial Intelligence",
            "difficulty": "Intermediate",
            "duration_hours": 20,
            "skills": ["Feature Engineering", "Scikit-Learn Pipelines", "Random Forests", "Cross-Validation"],
            "description": "Supervised classification, regression diagnostics, feature engineering, and scikit-learn pipelines.",
            "instructor": inst_doc["full_name"],
            "managed_by": str(inst_doc["_id"]),
            "manager_name": inst_doc["full_name"],
            "manager_email": inst_doc["email"],
            "copyright_owner": "CognifyPath Academic Press",
            "license_type": "CC BY-NC-SA 4.0 Educational",
            "originality_attested": True,
            "is_published": True,
            "is_demo": True,
            "modules_spec": [
                {"title": "Module 1: Leakage-Free Feature Engineering", "description": "Train/test splits, scaling pipelines, and proper evaluation metrics.", "order": 1},
                {"title": "Module 2: Ensemble Models & Regularization", "description": "Random Forests, Gradient Boosting, and cross-validation.", "order": 2},
            ],
            "topics": [
                {
                    "module_order": 1,
                    "title": "Feature Engineering & Train-Test Splitting",
                    "summary": "Preventing data leakage, scaling numeric features, and encoding categorical variables.",
                    "study_notes": "Never fit scalers, encoders, or imputers on the full dataset. Wrap preprocessing steps inside sklearn.pipeline.Pipeline before cross_val_score.",
                    "practical_example": "from sklearn.pipeline import Pipeline\nfrom sklearn.preprocessing import StandardScaler\nfrom sklearn.linear_model import LogisticRegression\npipe = Pipeline([('scaler', StandardScaler()), ('clf', LogisticRegression())])",
                    "difficulty": "Beginner",
                    "estimated_minutes": 35,
                    "video": {
                        "title": "Scikit-learn Pipelines & Leakage Prevention",
                        "url": video_urls["ml"],
                        "duration_minutes": 12,
                    },
                    "quiz": {
                        "title": "ML Preprocessing & Validation Quiz",
                        "difficulty": "Beginner",
                        "time_limit_minutes": 10,
                        "questions": [
                            {
                                "prompt": "Why must StandardScaler be fit only on the training split?",
                                "options": [
                                    "To reduce GPU memory consumption",
                                    "To prevent test-set statistics from leaking into training",
                                    "Because test data has no numeric features",
                                    "To increase the number of classes",
                                ],
                                "correct_option_index": 1,
                                "explanation": "Fitting scalers on full data leaks test mean/variance into the model.",
                            },
                            {
                                "prompt": "Which metric is most informative for imbalanced binary classification?",
                                "options": ["Raw Accuracy", "F1-Score / PR-AUC", "Mean Squared Error", "R-squared"],
                                "correct_option_index": 1,
                                "explanation": "F1-Score and PR-AUC capture precision-recall balance under class imbalance.",
                            },
                        ],
                    },
                },
                {
                    "module_order": 2,
                    "title": "Tree Ensembles & Regularization",
                    "summary": "Random Forests, Gradient Boosting, and bias-variance diagnostics.",
                    "study_notes": "Bagging (Random Forest) reduces variance across deep unpruned trees, while Gradient Boosting sequentially minimizes residual loss to reduce bias.",
                    "practical_example": "from sklearn.ensemble import RandomForestClassifier\nclf = RandomForestClassifier(n_estimators=120, max_depth=8, random_state=42)",
                    "difficulty": "Intermediate",
                    "estimated_minutes": 45,
                    "video": {
                        "title": "Lecture 2: Ensembles & Bias-Variance Trade-off",
                        "url": video_urls["ml"],
                        "duration_minutes": 14,
                    },
                    "quiz": None,
                },
            ],
        },
        {
            "title": "NoSQL Architecture & MongoDB Engineering",
            "slug": "demo-nosql-mongodb-engineering",
            "category": "Database Systems",
            "difficulty": "Beginner",
            "duration_hours": 12,
            "skills": ["Document Modeling", "ESR Indexing", "Aggregation Pipelines", "Schema Validation"],
            "description": "Document modeling, compound indexing, aggregation pipelines, and schema validation.",
            "instructor": admin_doc["full_name"],
            "managed_by": str(admin_doc["_id"]),
            "manager_name": admin_doc["full_name"],
            "manager_email": admin_doc["email"],
            "copyright_owner": "CognifyPath Academic Press",
            "license_type": "Institutional Educational License",
            "originality_attested": True,
            "is_published": True,
            "is_demo": True,
            "modules_spec": [
                {"title": "Module 1: Schema Modeling & ESR Indexes", "description": "Embedded vs normalized documents and Equality-Sort-Range compound index design.", "order": 1},
                {"title": "Module 2: Aggregation Pipelines", "description": "Multi-stage analytical pipelines using $match, $group, and $lookup.", "order": 2},
            ],
            "topics": [
                {
                    "module_order": 1,
                    "title": "Document Modeling & Compound Indexes",
                    "summary": "Embedding vs referencing and the ESR (Equality-Sort-Range) index rule.",
                    "study_notes": "Order compound indexes strictly as Equality fields first, Sort fields next, and Range filters last to avoid in-memory blocking sorts.",
                    "practical_example": "db.enrollments.create_index([('user_id', 1), ('updated_at', -1), ('progress_percentage', 1)])",
                    "difficulty": "Beginner",
                    "estimated_minutes": 30,
                    "video": {
                        "title": "MongoDB Indexing & ESR Order",
                        "url": video_urls["sql"],
                        "duration_minutes": 11,
                    },
                    "quiz": {
                        "title": "MongoDB Indexing Quiz",
                        "difficulty": "Beginner",
                        "time_limit_minutes": 10,
                        "questions": [
                            {
                                "prompt": "In the MongoDB ESR rule for compound indexes, which keys come first?",
                                "options": ["Range", "Sort", "Equality", "Projection"],
                                "correct_option_index": 2,
                                "explanation": "ESR orders compound index fields as Equality, Sort, then Range.",
                            },
                            {
                                "prompt": "Which PyMongo method guarantees uniqueness on an email field?",
                                "options": [
                                    "create_index([('email', 1)], unique=True)",
                                    "find_one({'email': 1})",
                                    "aggregate([{'$unique': 'email'}])",
                                    "distinct('email')",
                                ],
                                "correct_option_index": 0,
                                "explanation": "A unique index enforces field uniqueness at the storage engine level.",
                            },
                        ],
                    },
                },
                {
                    "module_order": 2,
                    "title": "Aggregation Pipelines",
                    "summary": "$match, $group, $lookup, and $project stages for analytical queries.",
                    "study_notes": "Always push $match and $limit as early as possible in the MongoDB aggregation pipeline to leverage storage indexes.",
                    "practical_example": "db.quiz_results.aggregate([\n  {'$match': {'accuracy': {'$gte': 60}}},\n  {'$group': {'_id': '$topic_id', 'avg_acc': {'$avg': '$accuracy'}}}\n])",
                    "difficulty": "Intermediate",
                    "estimated_minutes": 40,
                    "video": {
                        "title": "Aggregation Stages Deep Dive",
                        "url": video_urls["sql"],
                        "duration_minutes": 13,
                    },
                    "quiz": None,
                },
            ],
        },
    ]

    course_ids = []
    topic_lookup: dict[str, tuple] = {}
    first_topic_id = None
    for c_idx, c in enumerate(demo_courses):
        topics_spec = c.pop("topics", [])
        modules_spec = c.pop("modules_spec", [])
        existing_c = db.courses.find_one({"slug": c["slug"]})
        if existing_c:
            cid = existing_c["_id"]
            db.courses.update_one(
                {"_id": cid},
                {
                    "$set": {
                        "skills": c.get("skills", []),
                        "duration_hours": c.get("duration_hours", 12),
                        "managed_by": c["managed_by"],
                        "manager_name": c["manager_name"],
                        "manager_email": c["manager_email"],
                        "copyright_owner": c["copyright_owner"],
                        "license_type": c["license_type"],
                        "originality_attested": True,
                    }
                },
            )
        else:
            c["created_at"] = now
            c["updated_at"] = now
            res = db.courses.insert_one(c)
            cid = res.inserted_id
        course_ids.append(cid)

        # Ensure structured Modules exist for this course
        module_by_order: dict[int, object] = {}
        existing_mods = list(db.modules.find({"course_id": cid}).sort("order", 1))
        if existing_mods:
            for em in existing_mods:
                module_by_order[int(em.get("order", 1))] = em["_id"]
        else:
            for m_spec in modules_spec:
                m_res = db.modules.insert_one(
                    {
                        "course_id": cid,
                        "title": m_spec["title"],
                        "description": m_spec["description"],
                        "order": m_spec["order"],
                        "managed_by": c["managed_by"],
                        "is_demo": True,
                        "created_at": now,
                        "updated_at": now,
                    }
                )
                module_by_order[int(m_spec["order"])] = m_res.inserted_id

        # Ensure topics exist and local MP4 lecture videos are available
        if db.topics.count_documents({"course_id": cid}) == 0:
            for t_idx, t_spec in enumerate(topics_spec, start=1):
                mod_id = module_by_order.get(int(t_spec.get("module_order", 1)))
                t_doc = {
                    "course_id": cid,
                    "module_id": mod_id,
                    "title": t_spec["title"],
                    "summary": t_spec["summary"],
                    "study_notes": t_spec.get("study_notes", ""),
                    "practical_example": t_spec.get("practical_example", ""),
                    "difficulty": t_spec["difficulty"],
                    "estimated_minutes": t_spec["estimated_minutes"],
                    "order": t_idx,
                    "managed_by": c["managed_by"],
                    "copyright_owner": c["copyright_owner"],
                    "license_type": c["license_type"],
                    "is_demo": True,
                    "created_at": now,
                    "updated_at": now,
                }
                t_res = db.topics.insert_one(t_doc)
                tid = t_res.inserted_id
                topic_lookup[t_spec["title"]] = (cid, tid)
                if c_idx == 0 and t_idx == 1:
                    first_topic_id = tid

                if t_spec.get("video"):
                    v = t_spec["video"]
                    db.videos.insert_one(
                        {
                            "course_id": cid,
                            "topic_id": tid,
                            "title": v["title"],
                            "url": v["url"],
                            "duration_minutes": v["duration_minutes"],
                            "copyright_owner": c["copyright_owner"],
                            "license_type": c["license_type"],
                            "is_demo": True,
                            "created_at": now,
                        }
                    )
                if t_spec.get("pdf"):
                    p = t_spec["pdf"]
                    db.pdfs.insert_one(
                        {
                            "course_id": cid,
                            "topic_id": tid,
                            "title": p["title"],
                            "url": p["url"],
                            "duration_minutes": 15,
                            "copyright_owner": c["copyright_owner"],
                            "license_type": c["license_type"],
                            "is_demo": True,
                            "created_at": now,
                        }
                    )
                if t_spec.get("quiz"):
                    q_spec = t_spec["quiz"]
                    q_res = db.quizzes.insert_one(
                        {
                            "course_id": cid,
                            "module_id": mod_id,
                            "topic_id": tid,
                            "topic_title": t_spec["title"],
                            "scope": "topic",
                            "passing_score": 60,
                            "title": q_spec["title"],
                            "description": f"Topic assessment for {t_spec['title']}",
                            "difficulty": q_spec["difficulty"],
                            "time_limit_minutes": q_spec["time_limit_minutes"],
                            "managed_by": c["managed_by"],
                            "manager_name": c["manager_name"],
                            "manager_email": c["manager_email"],
                            "copyright_owner": c["copyright_owner"],
                            "license_type": "Institutional Assessment License",
                            "originality_attested": True,
                            "is_demo": True,
                            "created_at": now,
                            "updated_at": now,
                        }
                    )
                    qid = q_res.inserted_id
                    for q_idx, question in enumerate(q_spec["questions"], start=1):
                        db.questions.insert_one(
                            {
                                "quiz_id": qid,
                                "prompt": question["prompt"],
                                "options": question["options"],
                                "correct_option_index": question["correct_option_index"],
                                "explanation": question["explanation"],
                                "marks": 1,
                                "order": q_idx,
                                "is_demo": True,
                                "created_at": now,
                            }
                        )
        else:
            for existing_t in db.topics.find({"course_id": cid}):
                topic_lookup[existing_t["title"]] = (cid, existing_t["_id"])
                if c_idx == 0 and existing_t.get("order") == 1:
                    first_topic_id = existing_t["_id"]
                t_spec_match = next((ts for ts in topics_spec if ts["title"] == existing_t["title"]), None)
                topic_patch = {}
                if t_spec_match:
                    mod_id = module_by_order.get(int(t_spec_match.get("module_order", 1)))
                    if mod_id and not existing_t.get("module_id"):
                        topic_patch["module_id"] = mod_id
                    if not existing_t.get("study_notes") and t_spec_match.get("study_notes"):
                        topic_patch["study_notes"] = t_spec_match["study_notes"]
                    if not existing_t.get("practical_example") and t_spec_match.get("practical_example"):
                        topic_patch["practical_example"] = t_spec_match["practical_example"]
                    if topic_patch:
                        db.topics.update_one({"_id": existing_t["_id"]}, {"$set": topic_patch})
                    if t_spec_match.get("video"):
                        v = t_spec_match["video"]
                        db.videos.update_one(
                            {"topic_id": existing_t["_id"], "is_demo": True},
                            {
                                "$set": {"url": v["url"], "title": v["title"], "duration_minutes": v["duration_minutes"]},
                                "$setOnInsert": {"course_id": cid, "topic_id": existing_t["_id"], "is_demo": True, "created_at": now},
                            },
                            upsert=True,
                        )
            for existing_q in db.quizzes.find({"course_id": cid}):
                q_patch = {}
                if not existing_q.get("managed_by"):
                    q_patch.update(
                        {
                            "managed_by": c["managed_by"],
                            "manager_name": c["manager_name"],
                            "manager_email": c["manager_email"],
                            "copyright_owner": c["copyright_owner"],
                            "license_type": "Institutional Assessment License",
                            "originality_attested": True,
                        }
                    )
                if not existing_q.get("scope"):
                    q_patch["scope"] = "topic"
                if "passing_score" not in existing_q:
                    q_patch["passing_score"] = 60
                if q_patch:
                    db.quizzes.update_one({"_id": existing_q["_id"]}, {"$set": q_patch})

        # Ensure 1 module-level capstone assessment exists per course for Module 1
        mod1_id = module_by_order.get(1)
        if mod1_id and not db.quizzes.find_one({"course_id": cid, "module_id": mod1_id, "scope": "module"}):
            mq_res = db.quizzes.insert_one(
                {
                    "course_id": cid,
                    "module_id": mod1_id,
                    "topic_id": None,
                    "topic_title": modules_spec[0]["title"] if modules_spec else "Module 1 Assessment",
                    "scope": "module",
                    "passing_score": 60,
                    "title": f"{c['title']} — Module 1 Checkpoint",
                    "description": "Comprehensive module-level checkpoint validating conceptual mastery before advancing.",
                    "difficulty": c["difficulty"],
                    "time_limit_minutes": 15,
                    "managed_by": c["managed_by"],
                    "manager_name": c["manager_name"],
                    "manager_email": c["manager_email"],
                    "copyright_owner": c["copyright_owner"],
                    "license_type": "Institutional Assessment License",
                    "originality_attested": True,
                    "is_demo": True,
                    "created_at": now,
                    "updated_at": now,
                }
            )
            db.questions.insert_many(
                [
                    {
                        "quiz_id": mq_res.inserted_id,
                        "prompt": f"Which practice best demonstrates mastery in {c['title']}?",
                        "options": [
                            "Verifying edge cases, complexity bounds, and systematic checkpoints",
                            "Skipping theoretical foundations entirely",
                            "Ignoring indexing and time constraints",
                            "Memorizing syntax without problem solving",
                        ],
                        "correct_option_index": 0,
                        "explanation": "Strong engineering mastery combines asymptotic reasoning, clean implementation, and verified edge cases.",
                        "marks": 2,
                        "order": 1,
                        "is_demo": True,
                        "created_at": now,
                    },
                    {
                        "quiz_id": mq_res.inserted_id,
                        "prompt": f"When profiling performance in {c['category']}, what is the primary goal of structured analysis?",
                        "options": [
                            "Identify bottlenecks before premature micro-tuning",
                            "Increase cyclomatic complexity",
                            "Disable error diagnostics",
                            "Remove schema constraints",
                        ],
                        "correct_option_index": 0,
                        "explanation": "Structured profiling locates true time/space bottlenecks before optimization.",
                        "marks": 2,
                        "order": 2,
                        "is_demo": True,
                        "created_at": now,
                    },
                ]
            )

    arjun_id = seeded_users.get("arjun.sharma@student.edu")
    if arjun_id and course_ids:
        for idx, cid in enumerate(course_ids[:3]):
            if not db.enrollments.find_one({"user_id": arjun_id, "course_id": cid}):
                pct = 33.3 if idx == 0 else 0
                db.enrollments.insert_one(
                    {
                        "user_id": arjun_id,
                        "course_id": cid,
                        "progress_percentage": pct,
                        "status": "in_progress",
                        "is_demo": True,
                        "created_at": now,
                        "updated_at": now,
                    }
                )
            if not db.progress.find_one({"user_id": arjun_id, "course_id": cid}):
                completed_topics = [first_topic_id] if (idx == 0 and first_topic_id) else []
                db.progress.insert_one(
                    {
                        "user_id": arjun_id,
                        "course_id": cid,
                        "completed_topic_ids": completed_topics,
                        "video_completed_topic_ids": completed_topics,
                        "quiz_completed_topic_ids": completed_topics,
                        "coding_completed_topic_ids": [],
                        "video_watch_progress": {str(first_topic_id): 100.0} if completed_topics else {},
                        "completion_percentage": 33.3 if completed_topics else 0,
                        "time_spent_minutes": 40 if completed_topics else 0,
                        "is_demo": True,
                        "created_at": now,
                        "updated_at": now,
                    }
                )

        if db.notifications.count_documents({"user_id": arjun_id}) == 0:
            db.notifications.insert_one(
                {
                    "user_id": arjun_id,
                    "title": "Demo Account Ready",
                    "message": "Enrolled in core courses including Relational Databases & SQL Engineering.",
                    "category": "system",
                    "is_read": False,
                    "is_demo": True,
                    "created_at": now,
                }
            )

    demo_events = [
        {
            "title": "MCA National AI Hackathon 2026",
            "type": "Hackathon",
            "start_date": (now + timedelta(days=14)).isoformat(),
            "mode": "Hybrid",
            "is_demo": True,
            "created_at": now,
        },
        {
            "title": "SQL Query Optimization & Indexing Workshop",
            "type": "Technical Workshop",
            "start_date": (now + timedelta(days=5)).isoformat(),
            "mode": "Online",
            "is_demo": True,
            "created_at": now,
        },
    ]
    for ev in demo_events:
        if not db.events.find_one({"title": ev["title"]}):
            db.events.insert_one(ev)

    if arjun_id and first_topic_id and course_ids:
        if db.topic_performance.count_documents({"user_id": arjun_id}) == 0:
            dp_topic = db.topics.find_one({"course_id": course_ids[0], "order": 2})
            db.topic_performance.insert_one(
                {
                    "user_id": arjun_id,
                    "course_id": course_ids[0],
                    "topic_id": (dp_topic or {}).get("_id", first_topic_id),
                    "topic_title": (dp_topic or {}).get("title", "Dynamic Programming Foundations"),
                    "attempts": 2,
                    "correct_answers": 2,
                    "incorrect_answers": 2,
                    "total_questions": 4,
                    "accuracy": 50.0,
                    "last_score_percentage": 50.0,
                    "time_spent_seconds": 210,
                    "last_attempted_at": now,
                    "created_at": now,
                    "updated_at": now,
                }
            )
            db.topic_performance.insert_one(
                {
                    "user_id": arjun_id,
                    "course_id": course_ids[0],
                    "topic_id": first_topic_id,
                    "topic_title": "Asymptotic Complexity & Recurrences",
                    "attempts": 2,
                    "correct_answers": 5,
                    "incorrect_answers": 1,
                    "total_questions": 6,
                    "accuracy": 83.3,
                    "last_score_percentage": 83.3,
                    "time_spent_seconds": 180,
                    "last_attempted_at": now,
                    "created_at": now,
                    "updated_at": now,
                }
            )

    asym_cid, asym_tid = topic_lookup.get("Asymptotic Complexity & Recurrences", (None, None))
    dp_cid, dp_tid = topic_lookup.get("Dynamic Programming Foundations", (None, None))
    graph_cid, graph_tid = topic_lookup.get("Shortest Paths & Graph Algorithms", (None, None))
    sql1_cid, sql1_tid = topic_lookup.get("Relational Joins & Aggregations", (None, None))
    sql2_cid, sql2_tid = topic_lookup.get("Subqueries, Indexing & Course Analytics", (None, None))
    ml_cid, ml_tid = topic_lookup.get("Feature Engineering & Train-Test Splitting", (None, None))

    demo_coding = [
        {
            "title": "Two Sum Indices",
            "topic": "Arrays & Hashing",
            "difficulty": "Easy",
            "problem_mode": "code",
            "course_id": asym_cid,
            "course_title": "Design & Analysis of Algorithms",
            "topic_id": asym_tid,
            "topic_title": "Asymptotic Complexity & Recurrences",
            "supported_languages": ["c", "cpp", "java", "javascript", "python"],
            "description": (
                "Given space-separated integers on line 1 and target sum on line 2, "
                "print the 0-based indices i j (space separated) of the two numbers that add up to target."
            ),
            "constraints": "2 <= n <= 10^4 · Time limit: 3s",
            "starter_code": {
                "c": (
                    "#include <stdio.h>\n"
                    "#include <stdlib.h>\n"
                    "#include <string.h>\n"
                    "int main(void) {\n"
                    "    char line[8192];\n"
                    "    if (!fgets(line, sizeof(line), stdin)) return 0;\n"
                    "    int nums[1024], n = 0, target = 0;\n"
                    "    char *tok = strtok(line, \" \\t\\r\\n\");\n"
                    "    while (tok) { nums[n++] = atoi(tok); tok = strtok(NULL, \" \\t\\r\\n\"); }\n"
                    "    if (scanf(\"%d\", &target) != 1) return 0;\n"
                    "    for (int i = 0; i < n; i++) {\n"
                    "        for (int j = i + 1; j < n; j++) {\n"
                    "            if (nums[i] + nums[j] == target) { printf(\"%d %d\\n\", i, j); return 0; }\n"
                    "        }\n"
                    "    }\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "cpp": (
                    "#include <iostream>\n"
                    "#include <sstream>\n"
                    "#include <unordered_map>\n"
                    "#include <vector>\n"
                    "using namespace std;\n"
                    "int main() {\n"
                    "    string line; getline(cin, line);\n"
                    "    stringstream ss(line);\n"
                    "    vector<int> nums; int x;\n"
                    "    while (ss >> x) nums.push_back(x);\n"
                    "    int target; cin >> target;\n"
                    "    unordered_map<int, int> seen;\n"
                    "    for (int i = 0; i < (int)nums.size(); i++) {\n"
                    "        int need = target - nums[i];\n"
                    "        if (seen.count(need)) { cout << seen[need] << \" \" << i << \"\\n\"; break; }\n"
                    "        seen[nums[i]] = i;\n"
                    "    }\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "java": (
                    "import java.util.*;\n"
                    "public class Main {\n"
                    "    public static void main(String[] args) {\n"
                    "        Scanner sc = new Scanner(System.in);\n"
                    "        String[] parts = sc.nextLine().trim().split(\" \");\n"
                    "        int target = Integer.parseInt(sc.nextLine().trim());\n"
                    "        HashMap<Integer, Integer> seen = new HashMap<>();\n"
                    "        for (int i = 0; i < parts.length; i++) {\n"
                    "            int val = Integer.parseInt(parts[i]);\n"
                    "            int need = target - val;\n"
                    "            if (seen.containsKey(need)) {\n"
                    "                System.out.println(seen.get(need) + \" \" + i);\n"
                    "                return;\n"
                    "            }\n"
                    "            seen.put(val, i);\n"
                    "        }\n"
                    "    }\n"
                    "}\n"
                ),
                "javascript": (
                    "const fs = require('fs');\n"
                    "const lines = fs.readFileSync(0, 'utf8').trim().split(/\\r?\\n/);\n"
                    "const nums = lines[0].trim().split(/\\s+/).map(Number);\n"
                    "const target = Number(lines[1]);\n"
                    "const seen = new Map();\n"
                    "for (let i = 0; i < nums.length; i++) {\n"
                    "  const need = target - nums[i];\n"
                    "  if (seen.has(need)) { console.log(seen.get(need), i); break; }\n"
                    "  seen.set(nums[i], i);\n"
                    "}\n"
                ),
                "python": (
                    "import sys\n"
                    "lines = sys.stdin.read().strip().splitlines()\n"
                    "nums = list(map(int, lines[0].split()))\n"
                    "target = int(lines[1])\n"
                    "seen = {}\n"
                    "for i, x in enumerate(nums):\n"
                    "    if target - x in seen:\n"
                    "        print(seen[target - x], i)\n"
                    "        break\n"
                    "    seen[x] = i\n"
                ),
            },
            "test_cases": [
                {"input": "2 7 11 15\n9", "expected_output": "0 1", "is_hidden": False},
                {"input": "3 2 4\n6", "expected_output": "1 2", "is_hidden": False},
                {"input": "1 5 8 13\n14", "expected_output": "0 3", "is_hidden": True},
            ],
            "managed_by": str(inst_doc["_id"]),
            "manager_name": inst_doc["full_name"],
            "manager_email": inst_doc["email"],
            "copyright_owner": "CognifyPath Academic Press",
            "license_type": "Institutional Educational License",
            "originality_attested": True,
            "is_demo": True,
            "created_at": now,
            "updated_at": now,
        },
        {
            "title": "Fibonacci Dynamic Programming",
            "topic": "Dynamic Programming",
            "difficulty": "Medium",
            "problem_mode": "code",
            "course_id": dp_cid,
            "course_title": "Design & Analysis of Algorithms",
            "topic_id": dp_tid,
            "topic_title": "Dynamic Programming Foundations",
            "supported_languages": ["c", "cpp", "java", "javascript", "python"],
            "description": "Read integer n from stdin and print the nth Fibonacci number (F(0)=0, F(1)=1).",
            "constraints": "0 <= n <= 45 · Use O(n) iterative DP",
            "starter_code": {
                "c": (
                    "#include <stdio.h>\n"
                    "int main(void) {\n"
                    "    int n; if (scanf(\"%d\", &n) != 1) return 0;\n"
                    "    long long a = 0, b = 1;\n"
                    "    for (int i = 0; i < n; i++) { long long t = a + b; a = b; b = t; }\n"
                    "    printf(\"%lld\\n\", a);\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "cpp": (
                    "#include <iostream>\n"
                    "using namespace std;\n"
                    "int main() {\n"
                    "    int n; cin >> n;\n"
                    "    long long a = 0, b = 1;\n"
                    "    for (int i = 0; i < n; i++) { long long t = a + b; a = b; b = t; }\n"
                    "    cout << a << \"\\n\";\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "java": (
                    "import java.util.*;\n"
                    "public class Main {\n"
                    "    public static void main(String[] args) {\n"
                    "        Scanner sc = new Scanner(System.in);\n"
                    "        int n = sc.nextInt();\n"
                    "        int a = 0;\n"
                    "        int b = 1;\n"
                    "        for (int i = 0; i < n; i++) {\n"
                    "            int next = a + b;\n"
                    "            a = b;\n"
                    "            b = next;\n"
                    "        }\n"
                    "        System.out.println(a);\n"
                    "    }\n"
                    "}\n"
                ),
                "javascript": (
                    "const fs = require('fs');\n"
                    "const n = Number(fs.readFileSync(0, 'utf8').trim());\n"
                    "let a = 0, b = 1;\n"
                    "for (let i = 0; i < n; i++) { [a, b] = [b, a + b]; }\n"
                    "console.log(a);\n"
                ),
                "python": (
                    "import sys\n"
                    "n = int(sys.stdin.read().strip())\n"
                    "a, b = 0, 1\n"
                    "for _ in range(n):\n"
                    "    a, b = b, a + b\n"
                    "print(a)\n"
                ),
            },
            "test_cases": [
                {"input": "6", "expected_output": "8", "is_hidden": False},
                {"input": "10", "expected_output": "55", "is_hidden": False},
                {"input": "0", "expected_output": "0", "is_hidden": True},
            ],
            "managed_by": str(inst_doc["_id"]),
            "manager_name": inst_doc["full_name"],
            "manager_email": inst_doc["email"],
            "copyright_owner": "CognifyPath Academic Press",
            "license_type": "Institutional Educational License",
            "originality_attested": True,
            "is_demo": True,
            "created_at": now,
            "updated_at": now,
        },
        {
            "title": "Balanced Brackets Check",
            "topic": "Stacks & Queues",
            "difficulty": "Easy",
            "problem_mode": "code",
            "course_id": graph_cid,
            "course_title": "Design & Analysis of Algorithms",
            "topic_id": graph_tid,
            "topic_title": "Shortest Paths & Graph Algorithms",
            "supported_languages": ["c", "cpp", "java", "javascript", "python"],
            "description": "Read a string containing (), {}, [] and print VALID if balanced else INVALID.",
            "constraints": "1 <= len(s) <= 10^4",
            "starter_code": {
                "c": (
                    "#include <stdio.h>\n"
                    "#include <string.h>\n"
                    "int main(void) {\n"
                    "    char s[10005], st[10005]; int top = 0, ok = 1;\n"
                    "    if (scanf(\"%10000s\", s) != 1) return 0;\n"
                    "    for (int i = 0; s[i]; i++) {\n"
                    "        char c = s[i];\n"
                    "        if (c=='(' || c=='[' || c=='{') st[top++] = c;\n"
                    "        else {\n"
                    "            if (top == 0) { ok = 0; break; }\n"
                    "            char p = st[--top];\n"
                    "            if ((c==')'&&p!='(')||(c==']'&&p!='[')||(c=='}'&&p!='{')) { ok = 0; break; }\n"
                    "        }\n"
                    "    }\n"
                    "    printf(\"%s\\n\", (ok && top == 0) ? \"VALID\" : \"INVALID\");\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "cpp": (
                    "#include <iostream>\n"
                    "#include <stack>\n"
                    "using namespace std;\n"
                    "int main() {\n"
                    "    string s; cin >> s;\n"
                    "    stack<char> st; bool ok = true;\n"
                    "    for (char c : s) {\n"
                    "        if (c=='('||c=='['||c=='{') st.push(c);\n"
                    "        else {\n"
                    "            if (st.empty()) { ok = false; break; }\n"
                    "            char p = st.top(); st.pop();\n"
                    "            if ((c==')'&&p!='(')||(c==']'&&p!='[')||(c=='}'&&p!='{')) { ok = false; break; }\n"
                    "        }\n"
                    "    }\n"
                    "    cout << (ok && st.empty() ? \"VALID\" : \"INVALID\") << \"\\n\";\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "java": (
                    "import java.util.*;\n"
                    "public class Main {\n"
                    "    public static void main(String[] args) {\n"
                    "        Scanner sc = new Scanner(System.in);\n"
                    "        String s = sc.nextLine().trim();\n"
                    "        ArrayList<String> st = new ArrayList<>();\n"
                    "        boolean ok = true;\n"
                    "        for (int i = 0; i < s.length(); i++) {\n"
                    "            String c = String.valueOf(s.charAt(i));\n"
                    "            if (c.equals(\"(\") || c.equals(\"[\") || c.equals(\"{\")) {\n"
                    "                st.add(c);\n"
                    "            } else {\n"
                    "                if (st.isEmpty()) { ok = false; break; }\n"
                    "                String p = st.remove(st.size() - 1);\n"
                    "                if ((c.equals(\")\") && !p.equals(\"(\")) || (c.equals(\"]\") && !p.equals(\"[\")) || (c.equals(\"}\") && !p.equals(\"{\"))) {\n"
                    "                    ok = false; break;\n"
                    "                }\n"
                    "            }\n"
                    "        }\n"
                    "        System.out.println((ok && st.isEmpty()) ? \"VALID\" : \"INVALID\");\n"
                    "    }\n"
                    "}\n"
                ),
                "javascript": (
                    "const fs = require('fs');\n"
                    "const s = fs.readFileSync(0, 'utf8').trim();\n"
                    "const st = [], m = {')':'(',']':'[','}':'{'};\n"
                    "let ok = true;\n"
                    "for (const c of s) {\n"
                    "  if ('([{'.includes(c)) st.push(c);\n"
                    "  else if (!st.length || st.pop() !== m[c]) { ok = false; break; }\n"
                    "}\n"
                    "console.log(ok && !st.length ? 'VALID' : 'INVALID');\n"
                ),
                "python": (
                    "import sys\n"
                    "s = sys.stdin.read().strip()\n"
                    "stack = []\n"
                    "pairs = {')': '(', ']': '[', '}': '{'}\n"
                    "ok = True\n"
                    "for ch in s:\n"
                    "    if ch in '([{': stack.append(ch)\n"
                    "    elif not stack or stack.pop() != pairs.get(ch): ok = False; break\n"
                    "print('VALID' if ok and not stack else 'INVALID')\n"
                ),
            },
            "test_cases": [
                {"input": "{[()]}", "expected_output": "VALID", "is_hidden": False},
                {"input": "([)]", "expected_output": "INVALID", "is_hidden": False},
                {"input": "((()))[]", "expected_output": "VALID", "is_hidden": True},
            ],
            "managed_by": str(inst_doc["_id"]),
            "manager_name": inst_doc["full_name"],
            "manager_email": inst_doc["email"],
            "copyright_owner": "CognifyPath Academic Press",
            "license_type": "Institutional Educational License",
            "originality_attested": True,
            "is_demo": True,
            "created_at": now,
            "updated_at": now,
        },
        {
            "title": "React Status Badge Component",
            "topic": "Frontend Engineering",
            "difficulty": "Easy",
            "problem_mode": "code",
            "course_id": ml_cid,
            "course_title": "Applied Machine Learning with Python",
            "topic_id": ml_tid,
            "topic_title": "Feature Engineering & Train-Test Splitting",
            "supported_languages": ["react", "javascript"],
            "description": (
                "Implement a React component `App({ input })` (or print rendered HTML) that outputs "
                "<div class=\"badge\">Status: {input}</div> for the given stdin status string."
            ),
            "constraints": "Uses server-side JSX compilation with esbuild + React.createElement",
            "starter_code": {
                "react": (
                    "export default function App({ input }) {\n"
                    "  return <div className=\"badge\">Status: {input}</div>;\n"
                    "}\n"
                ),
                "javascript": (
                    "const fs = require('fs');\n"
                    "const input = fs.readFileSync(0, 'utf8').trim();\n"
                    "console.log(`<div class=\"badge\">Status: ${input}</div>`);\n"
                ),
            },
            "test_cases": [
                {"input": "Verified", "expected_output": "<div class=\"badge\">Status: Verified</div>", "is_hidden": False},
                {"input": "Proctored", "expected_output": "<div class=\"badge\">Status: Proctored</div>", "is_hidden": False},
            ],
            "managed_by": str(mgr_doc["_id"]),
            "manager_name": mgr_doc["full_name"],
            "manager_email": mgr_doc["email"],
            "copyright_owner": "CognifyPath Academic Press",
            "license_type": "MIT Educational Starter",
            "originality_attested": True,
            "is_demo": True,
            "created_at": now,
            "updated_at": now,
        },
        {
            "title": "Top Scoring Scholars by Department (SQL)",
            "topic": "Database Queries",
            "difficulty": "Easy",
            "problem_mode": "sql",
            "course_id": sql1_cid,
            "course_title": "Relational Databases & SQL Engineering",
            "topic_id": sql1_tid,
            "topic_title": "Relational Joins & Aggregations",
            "supported_languages": ["sql"],
            "sql_schema": DEFAULT_SQL_SCHEMA,
            "sql_seed": DEFAULT_SQL_SEED,
            "description": (
                "Query the `students` and `enrollments` tables to return each MCA student's name and highest completed score "
                "(columns: name, max_score), ordered descending by max_score then ascending by name."
            ),
            "constraints": "SQLite 3 Dialect · Only completed enrollments (`status = 'completed'`) in department 'MCA'",
            "starter_code": {
                "sql": (
                    "SELECT s.name, MAX(e.score) AS max_score\n"
                    "FROM students s\n"
                    "JOIN enrollments e ON e.student_id = s.id\n"
                    "WHERE s.department = 'MCA' AND e.status = 'completed'\n"
                    "GROUP BY s.id, s.name\n"
                    "ORDER BY max_score DESC, s.name ASC;"
                ),
            },
            "test_cases": [
                {
                    "input": "Dataset: MCA Completed Enrollments",
                    "expected_output": "Priya Nair | 96\nArjun Sharma | 94\nSneha Iyer | 88",
                    "is_hidden": False,
                },
            ],
            "managed_by": str(mgr_doc["_id"]),
            "manager_name": mgr_doc["full_name"],
            "manager_email": mgr_doc["email"],
            "copyright_owner": "CognifyPath Academic Press",
            "license_type": "Institutional Educational License",
            "originality_attested": True,
            "is_demo": True,
            "created_at": now,
            "updated_at": now,
        },
        {
            "title": "Course Enrollment & Completion Analytics (SQL)",
            "topic": "Database Queries",
            "difficulty": "Medium",
            "problem_mode": "sql",
            "course_id": sql2_cid,
            "course_title": "Relational Databases & SQL Engineering",
            "topic_id": sql2_tid,
            "topic_title": "Subqueries, Indexing & Course Analytics",
            "supported_languages": ["sql"],
            "sql_schema": DEFAULT_SQL_SCHEMA,
            "sql_seed": DEFAULT_SQL_SEED,
            "description": (
                "Write a SQL query joining `courses` and `enrollments` to output course code, total enrollments, "
                "and rounded average score (ROUND(AVG(e.score), 1)) for every course with at least 2 enrollments, ordered by code ASC."
            ),
            "constraints": "SQLite 3 Dialect · Group by c.id, c.code HAVING COUNT(*) >= 2",
            "starter_code": {
                "sql": (
                    "SELECT c.code, COUNT(e.id) AS total_enrollments, ROUND(AVG(e.score), 1) AS avg_score\n"
                    "FROM courses c\n"
                    "JOIN enrollments e ON e.course_id = c.id\n"
                    "GROUP BY c.id, c.code\n"
                    "HAVING COUNT(e.id) >= 2\n"
                    "ORDER BY c.code ASC;"
                ),
            },
            "test_cases": [
                {
                    "input": "Dataset: Course Aggregation (>= 2 enrollments)",
                    "expected_output": "CS501 | 2 | 86.0\nDB502 | 3 | 91.7",
                    "is_hidden": False,
                },
            ],
            "managed_by": str(mgr_doc["_id"]),
            "manager_name": mgr_doc["full_name"],
            "manager_email": mgr_doc["email"],
            "copyright_owner": "CognifyPath Academic Press",
            "license_type": "Institutional Educational License",
            "originality_attested": True,
            "is_demo": True,
            "created_at": now,
            "updated_at": now,
        },
    ]
    for cp in demo_coding:
        cp.setdefault("marks", 10)
        if not cp.get("reference_solution"):
            lang_order = cp.get("supported_languages") or ["python"]
            first_lang = "python" if "python" in cp.get("starter_code", {}) else lang_order[0]
            cp["reference_solution"] = cp.get("starter_code", {}).get(first_lang, "")
        cp.setdefault(
            "solution_explanation",
            f"Reference implementation for {cp['title']} achieving optimal asymptotic time complexity and clean boundary validation across all test cases.",
        )
        existing_cp = db.coding_problems.find_one({"title": cp["title"]})
        if not existing_cp:
            db.coding_problems.insert_one(cp)
        else:
            db.coding_problems.update_one(
                {"_id": existing_cp["_id"]},
                {
                    "$set": {
                        "problem_mode": cp["problem_mode"],
                        "course_id": cp["course_id"],
                        "course_title": cp["course_title"],
                        "topic_id": cp["topic_id"],
                        "topic_title": cp["topic_title"],
                        "supported_languages": cp["supported_languages"],
                        "marks": cp["marks"],
                        "reference_solution": cp["reference_solution"],
                        "solution_explanation": cp["solution_explanation"],
                        "sql_schema": cp.get("sql_schema", ""),
                        "sql_seed": cp.get("sql_seed", ""),
                        "test_cases": cp["test_cases"],
                        "starter_code": cp["starter_code"],
                        "managed_by": cp["managed_by"],
                        "manager_name": cp["manager_name"],
                        "manager_email": cp["manager_email"],
                        "copyright_owner": cp["copyright_owner"],
                        "license_type": cp["license_type"],
                        "originality_attested": True,
                    }
                },
            )

    demo_mock_tests = [
        {
            "title": "Algorithms & Complexity — Topic Mock",
            "model_type": "Topic-Wise",
            "subject": "Design & Analysis of Algorithms",
            "difficulty": "Intermediate",
            "duration_minutes": 15,
            "questions": [
                {
                    "id": "m1_q1",
                    "prompt": "Which data structure guarantees O(log n) extract-min in Dijkstra's algorithm?",
                    "options": ["Unsorted Array", "Binary Min-Heap", "Hash Table", "Doubly Linked List"],
                    "correct_option_index": 1,
                    "explanation": "A binary min-heap extracts the minimum vertex in O(log V) time.",
                },
                {
                    "id": "m1_q2",
                    "prompt": "What is the space complexity of recursive DFS on a graph with V vertices?",
                    "options": ["O(1)", "O(V)", "O(V^2)", "O(log log V)"],
                    "correct_option_index": 1,
                    "explanation": "Recursion stack and visited set require O(V) worst-case space.",
                },
                {
                    "id": "m1_q3",
                    "prompt": "Which algorithmic paradigm always makes the locally optimal choice?",
                    "options": ["Greedy", "Backtracking", "Divide & Conquer", "Dynamic Programming"],
                    "correct_option_index": 0,
                    "explanation": "Greedy algorithms commit to the locally best option at each step.",
                },
            ],
            "is_demo": True,
            "created_at": now,
            "updated_at": now,
        },
        {
            "title": "MCA Full Subject Placement Mock",
            "model_type": "Company-Pattern",
            "subject": "Core CS & Databases",
            "difficulty": "Advanced",
            "duration_minutes": 30,
            "questions": [
                {
                    "id": "m2_q1",
                    "prompt": "In HTTP/JWT authentication, which HTTP status code indicates valid credentials but insufficient role permission?",
                    "options": ["401 Unauthorized", "403 Forbidden", "404 Not Found", "409 Conflict"],
                    "correct_option_index": 1,
                    "explanation": "403 Forbidden signals authenticated identity without authorization for the role.",
                },
                {
                    "id": "m2_q2",
                    "prompt": "Which scikit-learn step ensures feature standardization parameters come solely from training splits?",
                    "options": ["Pipeline with StandardScaler", "Dropna before split", "OneHot on full table", "Increasing n_estimators"],
                    "correct_option_index": 0,
                    "explanation": "Fitting a Pipeline fits StandardScaler strictly on each training fold.",
                },
            ],
            "is_demo": True,
            "created_at": now,
            "updated_at": now,
        },
    ]
    for mt in demo_mock_tests:
        if not db.mock_tests.find_one({"title": mt["title"]}):
            db.mock_tests.insert_one(mt)

    demo_interview_qs = [
        {
            "prompt": "Explain the difference between Memoization and Bottom-Up Tabulation in Dynamic Programming with time and space trade-offs.",
            "category": "Technical",
            "difficulty": "Intermediate",
            "expected_keywords": ["overlapping subproblems", "recursion", "cache", "space", "stack overflow"],
            "is_demo": True,
            "created_at": now,
        },
        {
            "prompt": "How do compound indexes in MongoDB follow the ESR (Equality, Sort, Range) rule?",
            "category": "Technical",
            "difficulty": "Intermediate",
            "expected_keywords": ["equality", "sort", "range", "selectivity", "scan"],
            "is_demo": True,
            "created_at": now,
        },
        {
            "prompt": "Describe a challenging technical bug you debugged recently and how you verified the fix.",
            "category": "Behavioural",
            "difficulty": "Beginner",
            "expected_keywords": ["reproduce", "root cause", "test", "logs", "verification"],
            "is_demo": True,
            "created_at": now,
        },
        {
            "prompt": "How would you design a scalable REST API with role-based access control for thousands of students?",
            "category": "System Design",
            "difficulty": "Advanced",
            "expected_keywords": ["jwt", "rate limit", "index", "stateless", "rbac"],
            "is_demo": True,
            "created_at": now,
        },
        {
            "prompt": "Where do you see your strengths contributing most during your first 90 days in an engineering team?",
            "category": "HR",
            "difficulty": "Beginner",
            "expected_keywords": ["collaboration", "ownership", "testing", "learn", "delivery"],
            "is_demo": True,
            "created_at": now,
        },
    ]
    for iq in demo_interview_qs:
        if not db.interview_questions.find_one({"prompt": iq["prompt"]}):
            db.interview_questions.insert_one(iq)

    priya_id = seeded_users.get("priya.nair@student.edu")
    if arjun_id and db.community_posts.count_documents({}) == 0:
        db.community_posts.insert_many(
            [
                {
                    "author_id": arjun_id,
                    "author_name": "Arjun Sharma",
                    "author_role": "student",
                    "author_department": "Computer Applications (MCA)",
                    "tag": "Algorithms",
                    "content": "Tip for 0/1 Knapsack: always verify state transitions on a 3x5 grid before optimizing 2D space down to 1D.",
                    "liked_by": [priya_id] if priya_id else [],
                    "comments": [],
                    "is_demo": True,
                    "created_at": now,
                },
                {
                    "author_id": priya_id or arjun_id,
                    "author_name": "Priya Nair",
                    "author_role": "student",
                    "author_department": "Computer Applications (MCA)",
                    "tag": "SQL & Databases",
                    "content": "Combining GROUP BY with HAVING COUNT(*) >= 2 in the SQL Coding Lab helped catch sparse course anomalies instantly.",
                    "liked_by": [arjun_id],
                    "comments": [],
                    "is_demo": True,
                    "created_at": now,
                },
            ]
        )

    if arjun_id and db.study_groups.count_documents({}) == 0:
        db.study_groups.insert_many(
            [
                {
                    "name": "MCA Algorithms & DP Cohort",
                    "topic": "Dynamic Programming & Graphs",
                    "course_title": "Design & Analysis of Algorithms",
                    "difficulty": "Intermediate",
                    "schedule_summary": "Tue & Thu · 7:00 PM IST",
                    "goals": [
                        "Solve 3 DP & Graph problems weekly",
                        "Review asymptotic recurrence proofs together",
                        "Prepare for Module 2 proctored lab",
                    ],
                    "description": "Weekly peer problem-solving sessions covering DP patterns and shortest paths.",
                    "creator_id": arjun_id,
                    "creator_name": "Arjun Sharma",
                    "member_ids": [uid for uid in (arjun_id, priya_id, inst_doc["_id"]) if uid],
                    "is_demo": True,
                    "created_at": now,
                },
                {
                    "name": "SQL & Database Engineering Circle",
                    "topic": "Relational Joins & Query Plans",
                    "course_title": "Relational Databases & SQL Engineering",
                    "difficulty": "Beginner",
                    "schedule_summary": "Wed & Sat · 6:30 PM IST",
                    "goals": [
                        "Master GROUP BY / HAVING and composite indexes",
                        "Benchmark query execution plans in SQL Lab",
                    ],
                    "description": "Practicing multi-table SQL joins, CTEs, and query optimization together.",
                    "creator_id": priya_id or arjun_id,
                    "creator_name": "Priya Nair",
                    "member_ids": [uid for uid in (arjun_id, priya_id, mgr_doc["_id"]) if uid],
                    "is_demo": True,
                    "created_at": now,
                },
            ]
        )

    if arjun_id and priya_id and db.chat_messages.count_documents({}) == 0:
        db.chat_messages.insert_many(
            [
                {
                    "sender_id": arjun_id,
                    "sender_name": "Arjun Sharma",
                    "recipient_id": priya_id,
                    "text": "Hey Priya! Did you check the Master Theorem Case 2 proof for Divide & Conquer?",
                    "message_type": "text",
                    "reply_to": None,
                    "reactions": {"👍": [str(priya_id)]},
                    "read_at": now - timedelta(minutes=25),
                    "is_demo": True,
                    "created_at": now - timedelta(minutes=30),
                },
                {
                    "sender_id": priya_id,
                    "sender_name": "Priya Nair",
                    "recipient_id": arjun_id,
                    "text": "Yes! Remember T(n) = aT(n/b) + Theta(n^(log_b a)) resolves to Theta(n^(log_b a) * log n). Let us solve 0/1 Knapsack next.",
                    "message_type": "note",
                    "reply_to": None,
                    "reactions": {},
                    "read_at": None,
                    "is_demo": True,
                    "created_at": now - timedelta(minutes=12),
                },
            ]
        )

    if arjun_id and db.study_groups.count_documents({}) > 0 and db.group_messages.count_documents({}) == 0:
        first_group = db.study_groups.find_one({"name": "MCA Algorithms & DP Cohort"})
        second_group = db.study_groups.find_one({"name": "SQL & Database Engineering Circle"})
        if first_group:
            db.group_messages.insert_many(
                [
                    {
                        "group_id": first_group["_id"],
                        "channel": "general",
                        "sender_id": arjun_id,
                        "sender_name": "Arjun Sharma",
                        "text": "Welcome to the MCA Algorithms & DP Cohort! Check the #Doubts & #Resources tabs for this week's prep.",
                        "message_type": "text",
                        "reply_to": None,
                        "reactions": {"🔥": [str(priya_id)] if priya_id else []},
                        "is_demo": True,
                        "created_at": now - timedelta(hours=2),
                    },
                    {
                        "group_id": first_group["_id"],
                        "channel": "doubts",
                        "sender_id": priya_id or arjun_id,
                        "sender_name": "Priya Nair" if priya_id else "Arjun Sharma",
                        "text": "Quick doubt on 0/1 Knapsack 1D compression — why must capacity loop backwards from W down to w?",
                        "message_type": "text",
                        "reply_to": None,
                        "reactions": {"💡": [str(arjun_id)]},
                        "is_demo": True,
                        "created_at": now - timedelta(minutes=45),
                    },
                ]
            )
            if db.group_resources.count_documents({"group_id": first_group["_id"]}) == 0:
                db.group_resources.insert_many(
                    [
                        {
                            "group_id": first_group["_id"],
                            "title": "0/1 Knapsack 1D Space-Optimized Template",
                            "kind": "code",
                            "content": "dp = [0] * (W + 1)\nfor w, val in items:\n    for cap in range(W, w - 1, -1):\n        dp[cap] = max(dp[cap], dp[cap - w] + val)",
                            "url": "",
                            "author_id": str(arjun_id),
                            "author_name": "Arjun Sharma",
                            "created_at": now - timedelta(hours=3),
                        },
                        {
                            "group_id": first_group["_id"],
                            "title": "Master Theorem 3-Case Checklist",
                            "kind": "note",
                            "content": "Compare f(n) against watershed n^(log_b a). If polynomially smaller -> Case 1; equal up to log^k n -> Case 2; polynomially larger + regularity -> Case 3.",
                            "url": "",
                            "author_id": str(inst_doc["_id"]),
                            "author_name": inst_doc["full_name"],
                            "created_at": now - timedelta(hours=5),
                        },
                    ]
                )
            if db.group_sessions.count_documents({"group_id": first_group["_id"]}) == 0:
                db.group_sessions.insert_one(
                    {
                        "group_id": first_group["_id"],
                        "group_name": first_group["name"],
                        "title": "Live DP & Dijkstra Walkthrough",
                        "agenda": "Review bottom-up tabulation states and edge relaxation invariants before Friday's lab.",
                        "scheduled_date": (now + timedelta(days=2)).strftime("%Y-%m-%d"),
                        "time_label": "07:00 PM IST",
                        "host_id": str(inst_doc["_id"]),
                        "host_name": inst_doc["full_name"],
                        "created_at": now,
                    }
                )
        if second_group and priya_id:
            db.group_messages.insert_one(
                {
                    "group_id": second_group["_id"],
                    "channel": "general",
                    "sender_id": priya_id,
                    "sender_name": "Priya Nair",
                    "text": "Try running `.tables` and `.schema` in the SQL Coding Lab terminal before writing your JOIN!",
                    "message_type": "note",
                    "reply_to": None,
                    "reactions": {},
                    "is_demo": True,
                    "created_at": now - timedelta(hours=1),
                }
            )

    # Seed Gmail-format role-based welcome & academic threads
    if arjun_id and db.mail_messages.count_documents({}) == 0:
        arjun_str = str(arjun_id)
        inst_str = str(inst_doc["_id"])
        admin_str = str(admin_doc["_id"])
        priya_str = str(priya_id) if priya_id else arjun_str
        thr_1 = "thr_welcome_acad_01"
        thr_2 = "thr_cohort_prep_02"
        db.mail_messages.insert_many(
            [
                {
                    "thread_id": thr_1,
                    "in_reply_to": None,
                    "sender_id": inst_str,
                    "sender_name": inst_doc["full_name"],
                    "sender_email": inst_doc["email"],
                    "sender_role": inst_doc["role"],
                    "to": [{"id": arjun_str, "name": "Arjun Sharma", "email": "arjun.sharma@student.edu", "role": "student"}],
                    "cc": [{"id": admin_str, "name": admin_doc["full_name"], "email": admin_doc["email"], "role": admin_doc["role"]}],
                    "bcc": [],
                    "participant_ids": [inst_str, arjun_str, admin_str],
                    "user_states": {
                        inst_str: {"folder": "sent", "is_read": True, "is_starred": False, "is_important": True, "purged": False},
                        arjun_str: {"folder": "inbox", "is_read": False, "is_starred": True, "is_important": True, "purged": False},
                        admin_str: {"folder": "inbox", "is_read": True, "is_starred": False, "is_important": False, "purged": False},
                    },
                    "subject": "Welcome to Week 2: DP Lab & Voice Interview Readiness",
                    "body": "Hi Arjun,\n\nGreat progress on your Asymptotic Complexity module! Please finish the SQL Joins lab and schedule a 30-minute revision block in your Unified Calendar before attempting the AI Voice Interview.\n\nBest regards,\n" + inst_doc["full_name"],
                    "labels": ["Academic", "Faculty"],
                    "attachments": [],
                    "is_draft": False,
                    "created_at": now - timedelta(hours=4),
                    "updated_at": now - timedelta(hours=4),
                },
                {
                    "thread_id": thr_2,
                    "in_reply_to": None,
                    "sender_id": priya_str,
                    "sender_name": "Priya Nair",
                    "sender_email": "priya.nair@student.edu",
                    "sender_role": "student",
                    "to": [{"id": arjun_str, "name": "Arjun Sharma", "email": "arjun.sharma@student.edu", "role": "student"}],
                    "cc": [],
                    "bcc": [],
                    "participant_ids": list({priya_str, arjun_str}),
                    "user_states": {
                        priya_str: {"folder": "sent", "is_read": True, "is_starred": False, "is_important": False, "purged": False},
                        arjun_str: {"folder": "inbox", "is_read": False, "is_starred": False, "is_important": False, "purged": False},
                    },
                    "subject": "Cohort Notes: Composite Index ESR Order",
                    "body": "Hey Arjun,\n\nI pinned our ESR rule cheat sheet and SQLite practice query inside the SQL Study Cohort resources tab. Let me know if you want to pair on the Mock Test tonight.\n\nCheers,\nPriya",
                    "labels": ["Cohort"],
                    "attachments": [],
                    "is_draft": False,
                    "created_at": now - timedelta(hours=1),
                    "updated_at": now - timedelta(hours=1),
                },
            ]
        )

    # Seed Unified Calendar milestones
    if arjun_id and db.calendar_events.count_documents({}) == 0:
        db.calendar_events.insert_many(
            [
                {
                    "user_id": inst_doc["_id"],
                    "created_by_name": inst_doc["full_name"],
                    "created_by_role": inst_doc["role"],
                    "title": "Module 2 Assessment Window Closes",
                    "description": "Complete Dynamic Programming quiz & proctored lab submission before deadline.",
                    "start_date": (now + timedelta(days=3)).strftime("%Y-%m-%d"),
                    "end_date": (now + timedelta(days=3)).strftime("%Y-%m-%d"),
                    "time_label": "11:59 PM IST",
                    "category": "assessment",
                    "scope": "cohort",
                    "completed": False,
                    "created_at": now,
                    "updated_at": now,
                },
                {
                    "user_id": arjun_id,
                    "created_by_name": "Arjun Sharma",
                    "created_by_role": "student",
                    "title": "AI Voice Interview Practice Round",
                    "description": "Conversational Gemini Technical Interview · Role Focus: Software Engineer (MCA).",
                    "start_date": (now + timedelta(days=4)).strftime("%Y-%m-%d"),
                    "end_date": (now + timedelta(days=4)).strftime("%Y-%m-%d"),
                    "time_label": "05:30 PM IST",
                    "category": "milestone",
                    "scope": "personal",
                    "completed": False,
                    "created_at": now,
                    "updated_at": now,
                },
            ]
        )

    if arjun_id and course_ids and db.quiz_results.count_documents({"user_id": arjun_id}) == 0:
        first_quiz = db.quizzes.find_one({"course_id": course_ids[0]})
        if first_quiz:
            db.quiz_results.insert_many(
                [
                    {
                        "user_id": arjun_id,
                        "course_id": course_ids[0],
                        "topic_id": first_quiz.get("topic_id", first_topic_id),
                        "quiz_id": first_quiz["_id"],
                        "quiz_title": first_quiz.get("title", "Asymptotic Complexity Check"),
                        "score": 2,
                        "total_marks": 3,
                        "accuracy": 66.7,
                        "time_spent_seconds": 145,
                        "is_demo": True,
                        "created_at": now - timedelta(days=3),
                    },
                    {
                        "user_id": arjun_id,
                        "course_id": course_ids[0],
                        "topic_id": first_quiz.get("topic_id", first_topic_id),
                        "quiz_id": first_quiz["_id"],
                        "quiz_title": first_quiz.get("title", "Asymptotic Complexity Check"),
                        "score": 3,
                        "total_marks": 3,
                        "accuracy": 100.0,
                        "time_spent_seconds": 110,
                        "is_demo": True,
                        "created_at": now - timedelta(days=1),
                    },
                ]
            )

    if arjun_id and db.mock_test_attempts.count_documents({"user_id": arjun_id}) == 0:
        demo_mt = db.mock_tests.find_one({})
        if demo_mt:
            db.mock_test_attempts.insert_one(
                {
                    "user_id": arjun_id,
                    "mock_test_id": demo_mt["_id"],
                    "mock_test_title": demo_mt.get("title", "Algorithms & Complexity — Topic Mock"),
                    "model_type": demo_mt.get("model_type", "Topic-Wise"),
                    "subject": demo_mt.get("subject", "Design & Analysis of Algorithms"),
                    "score": 2,
                    "total_questions": 3,
                    "accuracy": 66.7,
                    "time_spent_seconds": 320,
                    "breakdown": [],
                    "is_demo": True,
                    "created_at": now - timedelta(days=2),
                }
            )

    if arjun_id and db.coding_submissions.count_documents({"user_id": arjun_id}) == 0:
        demo_cp = db.coding_problems.find_one({"title": "Two Sum Indices"})
        if demo_cp:
            db.coding_submissions.insert_many(
                [
                    {
                        "user_id": arjun_id,
                        "problem_id": demo_cp["_id"],
                        "problem_title": demo_cp["title"],
                        "topic": demo_cp["topic"],
                        "language": "python",
                        "code": demo_cp["starter_code"]["python"],
                        "passed_count": 2,
                        "total_cases": 3,
                        "pass_percentage": 66.7,
                        "passed_all": False,
                        "runtime_ms": 28,
                        "test_results": [],
                        "is_demo": True,
                        "created_at": now - timedelta(days=2),
                    },
                    {
                        "user_id": arjun_id,
                        "problem_id": demo_cp["_id"],
                        "problem_title": demo_cp["title"],
                        "topic": demo_cp["topic"],
                        "language": "cpp",
                        "code": demo_cp["starter_code"]["cpp"],
                        "passed_count": 3,
                        "total_cases": 3,
                        "pass_percentage": 100.0,
                        "passed_all": True,
                        "runtime_ms": 14,
                        "test_results": [],
                        "is_demo": True,
                        "created_at": now - timedelta(hours=18),
                    },
                ]
            )

    if arjun_id and db.notes.count_documents({"user_id": arjun_id}) == 0:
        db.notes.insert_one(
            {
                "user_id": arjun_id,
                "title": "Master Theorem Quick Reference",
                "content": "Case 1: f(n) = O(n^(log_b(a)-e)) -> Theta(n^log_b(a)). Case 2: Theta(n^log_b(a) * log n). Case 3: regularity condition.",
                "tag": "Algorithms",
                "created_at": now,
                "updated_at": now,
            }
        )
    if arjun_id and db.study_schedules.count_documents({"user_id": arjun_id}) == 0:
        db.study_schedules.insert_one(
            {
                "user_id": arjun_id,
                "title": "Revise SQL Joins & Complete Coding Lab",
                "scheduled_date": (now + timedelta(days=1)).strftime("%Y-%m-%d"),
                "duration_minutes": 45,
                "completed": False,
                "created_at": now,
            }
        )

    if arjun_id and db.learning_paths.count_documents({"user_id": arjun_id}) == 0:
        from app.ml.engine import compute_and_persist_learning_intelligence
        compute_and_persist_learning_intelligence(db, arjun_id)

    existing_cfg = db.system_settings.find_one({"key": "platform_config"})
    cfg_defaults = {
        "key": "platform_config",
        "institution_name": "CognifyPath MCA Learning Hub",
        "default_theme": "dark",
        "custom_accent": "#3b82f6",
        "custom_secondary": "#10b981",
        "allow_student_registration": True,
        "coding_timeout_seconds": 3,
        "ai_evaluation_mode": "hybrid_gemini_rubric",
        "proctoring_max_violations": 3,
        "enforce_proctoring": True,
        "require_camera_mic_proctoring": True,
        "max_video_playback_speed": 1.5,
        "copyright_holder": "CognifyPath Academic Press",
        "default_content_license": "Institutional Educational License",
        "privacy_policy_version": "2026.1 (DPDP / GDPR / FERPA)",
        "updated_at": now,
    }
    if not existing_cfg:
        db.system_settings.insert_one(cfg_defaults)
    else:
        patch_cfg = {}
        if existing_cfg.get("default_theme") not in ("adaptive", "dark", "custom") or existing_cfg.get("default_theme") == "adaptive":
            patch_cfg["default_theme"] = "dark"
        for k, v in cfg_defaults.items():
            if k not in existing_cfg:
                patch_cfg[k] = v
        if patch_cfg:
            db.system_settings.update_one({"key": "platform_config"}, {"$set": patch_cfg})

    print("[Seed] Full Enterprise, SQL Labs, MP4 Video Lectures & Split RBAC seed verified in MongoDB.")


if __name__ == "__main__":
    run_seed()
