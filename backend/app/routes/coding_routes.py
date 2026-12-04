import json
import os
import re
try:
    import resource
except ImportError:
    resource = None
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
from bson import ObjectId
from flask import Blueprint, g, request
from pymongo import DESCENDING
from app.extensions import get_db
from app.middleware.auth_middleware import jwt_required
from app.middleware.role_middleware import any_permission_required, roles_required
from app.models.user_model import find_user_by_id, record_audit_log, serialize_doc, utc_now
from app.services.course_service import mark_topic_step_completed
from app.services.gemini_service import generate_coding_hint
from app.utils.response import error_response, success_response
from app.utils.validators import parse_object_id

coding_bp = Blueprint("coding", __name__)

SUPPORTED_LANGUAGES = ("c", "cpp", "java", "javascript", "python", "react", "sql")

DEFAULT_STARTER_CODE: dict[str, str] = {
    "c": "#include <stdio.h>\nint main(void) {\n    return 0;\n}\n",
    "cpp": "#include <iostream>\nusing namespace std;\nint main() {\n    return 0;\n}\n",
    "java": "import java.util.*;\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n    }\n}\n",
    "javascript": "const fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8').trim();\n",
    "python": "import sys\n# Read from sys.stdin.read()\n",
    "react": "export default function App({ input }) {\n  return <div className=\"output\">{input}</div>;\n}\n",
    "sql": "-- Write a standard SQL SELECT query\nSELECT name, department FROM students ORDER BY id;\n",
}


def _safe_int(value, default: int = 100) -> int:
    try:
        if value is None or value == "":
            return default
        return int(value)
    except (TypeError, ValueError):
        return default


def _normalize_difficulty(value: object) -> str:
    raw = str(value or "Medium").strip()
    low = raw.lower()
    if low == "easy":
        return "Easy"
    if low in ("medium", "moderate"):
        return "Medium"
    if low in ("hard", "advanced"):
        return "Hard"
    return raw[:30] or "Medium"


def _normalize_constraints(value: object) -> str:
    if isinstance(value, list):
        parts = [str(item).strip() for item in value if str(item).strip()]
        return "; ".join(parts) if parts else "Time limit: 3s"
    text = str(value or "").strip()
    return text or "Time limit: 3s"


def _synthesize_cases_from_samples(doc: dict) -> list[dict]:
    """Build test cases cleanly when legacy documents provide sample_input/sample_output instead of test_cases."""
    raw_in = str(doc.get("sample_input") or doc.get("input") or "").strip()
    raw_out = str(doc.get("sample_output") or doc.get("expected_output") or "").strip()
    if not raw_in and not raw_out:
        return []
    in_parts = [p.strip() for p in re.split(r"\n\s*or\s*\n", raw_in, flags=re.IGNORECASE) if p.strip()] if raw_in else [""]
    out_parts = [p.strip() for p in re.split(r"\n\s*or\s*\n", raw_out, flags=re.IGNORECASE) if p.strip()] if raw_out else [""]
    count = max(len(in_parts), len(out_parts))
    cases: list[dict] = []
    for idx in range(count):
        inp = in_parts[idx] if idx < len(in_parts) else in_parts[-1]
        exp = out_parts[idx] if idx < len(out_parts) else out_parts[-1]
        cases.append({"input": inp, "expected_output": exp, "is_hidden": False})
    return cases


def _normalize_test_cases(doc: dict) -> list[dict]:
    raw_cases = doc.get("test_cases")
    if not isinstance(raw_cases, list) or not raw_cases:
        return _synthesize_cases_from_samples(doc)
    clean: list[dict] = []
    for tc in raw_cases:
        if not isinstance(tc, dict):
            continue
        item = {
            "input": str(tc.get("input", "")),
            "expected_output": str(tc.get("expected_output", "")),
            "is_hidden": bool(tc.get("is_hidden", False)),
        }
        if tc.get("setup_sql"):
            item["setup_sql"] = str(tc.get("setup_sql"))
        clean.append(item)
    return clean or _synthesize_cases_from_samples(doc)


def normalize_coding_problem_doc(doc: dict, *, hide_hidden_cases: bool = False) -> dict:
    """Serialize and sanitize a coding_problems document so legacy and custom docs work reliably."""
    s = serialize_doc(doc)
    if "_id" in s and "id" not in s:
        s["id"] = str(s["_id"])
    elif "id" in s and "_id" not in s:
        s["_id"] = str(s["id"])

    raw_langs = s.get("supported_languages")
    langs = (
        [str(l).strip().lower() for l in raw_langs if str(l).strip().lower() in SUPPORTED_LANGUAGES]
        if isinstance(raw_langs, list)
        else []
    )
    raw_mode = str(s.get("problem_mode") or "").strip().lower()
    if raw_mode not in ("code", "sql"):
        raw_mode = "sql" if langs == ["sql"] else "code"
    if not langs:
        langs = ["sql"] if raw_mode == "sql" else ["python", "javascript"]

    s["problem_mode"] = raw_mode
    s["supported_languages"] = langs
    s["difficulty"] = _normalize_difficulty(s.get("difficulty"))
    s["constraints"] = _normalize_constraints(s.get("constraints"))
    s["marks"] = max(10, min(500, _safe_int(s.get("marks"), 100)))

    all_cases = _normalize_test_cases(doc)
    s["total_cases"] = len(all_cases)
    s["hidden_cases_count"] = sum(1 for tc in all_cases if tc.get("is_hidden"))
    if hide_hidden_cases:
        visible = [tc for tc in all_cases if not tc.get("is_hidden")]
        s["test_cases"] = visible if visible else all_cases[:1]
    else:
        s["test_cases"] = all_cases

    raw_starter = s.get("starter_code") if isinstance(s.get("starter_code"), dict) else {}
    normalized_starter: dict[str, str] = {}
    for lang in SUPPORTED_LANGUAGES:
        snippet = raw_starter.get(lang)
        if lang == "java" and isinstance(snippet, str) and "#include" in snippet and "class " not in snippet:
            snippet = DEFAULT_STARTER_CODE["java"]
        if isinstance(snippet, str) and snippet.strip():
            normalized_starter[lang] = snippet
        elif lang in langs:
            normalized_starter[lang] = DEFAULT_STARTER_CODE[lang]
    s["starter_code"] = normalized_starter

    if raw_mode == "sql":
        if not str(s.get("sql_schema") or "").strip():
            s["sql_schema"] = DEFAULT_SQL_SCHEMA
        if not str(s.get("sql_seed") or "").strip():
            s["sql_seed"] = DEFAULT_SQL_SEED

    return s


def _split_sql_statements(query: str) -> list[str]:
    """Split SQL statements on semicolons outside single-quoted strings and ignore pure comments."""
    statements: list[str] = []
    buf: list[str] = []
    in_single_quote = False
    i = 0
    n = len(query)
    while i < n:
        ch = query[i]
        if ch == "'" and (i + 1 < n and query[i + 1] == "'" and in_single_quote):
            buf.append("''")
            i += 2
            continue
        if ch == "'":
            in_single_quote = not in_single_quote
            buf.append(ch)
        elif ch == ";" and not in_single_quote:
            stmt = "".join(buf).strip()
            if stmt:
                statements.append(stmt)
            buf = []
        else:
            buf.append(ch)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        statements.append(tail)

    cleaned: list[str] = []
    for stmt in statements:
        non_comment_lines = [
            ln for ln in stmt.splitlines()
            if ln.strip() and not ln.strip().startswith("--")
        ]
        if non_comment_lines:
            cleaned.append(stmt)
    return cleaned

DEFAULT_SQL_SCHEMA = """
CREATE TABLE students (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    department TEXT NOT NULL,
    semester INTEGER NOT NULL,
    gpa REAL NOT NULL
);
CREATE TABLE courses (
    id INTEGER PRIMARY KEY,
    code TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL
);
CREATE TABLE enrollments (
    id INTEGER PRIMARY KEY,
    student_id INTEGER NOT NULL,
    course_id INTEGER NOT NULL,
    score INTEGER NOT NULL,
    status TEXT NOT NULL
);
""".strip()

DEFAULT_SQL_SEED = """
INSERT INTO students (id, name, department, semester, gpa) VALUES
(1, 'Arjun Sharma', 'MCA', 3, 9.2),
(2, 'Priya Nair', 'MCA', 2, 9.4),
(3, 'Rohan Verma', 'MSc CS', 3, 8.1),
(4, 'Sneha Iyer', 'MCA', 3, 8.9),
(5, 'Kabir Patel', 'MSc CS', 2, 7.8);

INSERT INTO courses (id, code, title, category) VALUES
(101, 'CS501', 'Design & Analysis of Algorithms', 'Core CS'),
(102, 'DB502', 'Relational Databases & SQL Engineering', 'Database Systems'),
(103, 'AI503', 'Applied Machine Learning', 'Artificial Intelligence');

INSERT INTO enrollments (id, student_id, course_id, score, status) VALUES
(1, 1, 101, 94, 'completed'),
(2, 1, 102, 91, 'completed'),
(3, 2, 102, 96, 'completed'),
(4, 3, 101, 78, 'in_progress'),
(5, 4, 102, 88, 'completed'),
(6, 5, 103, 74, 'in_progress');
""".strip()


def _normalize_output(raw: str) -> str:
    return "\n".join(line.rstrip() for line in (raw or "").strip().splitlines()).strip()


def _sandbox_preexec():
    """Apply strict POSIX CPU and core-dump limits inside coding execution child processes."""
    if resource is None:
        return
    try:
        resource.setrlimit(resource.RLIMIT_CPU, (3, 3))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    except Exception:
        pass


def _sandbox_popen_kwargs() -> dict:
    """Return platform-safe subprocess limits (POSIX preexec_fn vs Windows)."""
    if os.name != "nt" and resource is not None:
        return {"preexec_fn": _sandbox_preexec}
    return {}


def _build_sandbox_env() -> dict[str, str]:
    env = {"PATH": os.environ.get("PATH", ""), "PYTHONIOENCODING": "utf-8"}
    if os.name == "nt":
        for key in ("SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "TEMP", "TMP"):
            val = os.environ.get(key)
            if val:
                env[key] = val
    return env


def _build_improvement_suggestions(language: str, code: str, results: list[dict], passed_all: bool) -> list[str]:
    suggestions: list[str] = []
    if passed_all:
        suggestions.append("All visible and hidden test cases passed.")
        if len(code.splitlines()) > 45:
            suggestions.append("Consider extracting helper functions to keep logic modular and readable.")
        if language == "sql" and "SELECT *" in code.upper():
            suggestions.append("Prefer explicit column projections instead of SELECT * for production SQL stability.")
        elif language in ("python", "javascript", "cpp", "c", "java"):
            suggestions.append("Verify O(n) / optimal space-time bounds hold cleanly on large inputs.")
        return suggestions

    stderrs = " ".join(str(r.get("stderr", "")) for r in results if r.get("stderr")).lower()
    if "timed out" in stderrs:
        suggestions.append("Your solution timed out; replace nested loops with hash maps, two pointers, or iterative DP.")
    elif "compilation" in stderrs or "syntax" in stderrs:
        suggestions.append("Resolve the compiler/syntax error shown in stderr before re-running test cases.")
    elif stderrs:
        suggestions.append("Guard against runtime exceptions (out-of-bounds indexing, empty input, or type casting).")
    else:
        suggestions.append("Compare your Actual Output against Expected Output on edge cases (empty input, zeros, ordering, trailing spaces).")
    if language == "sql":
        suggestions.append("Inspect table columns with `.tables` or `.schema`, and verify GROUP BY / ORDER BY / WHERE filters match requirements.")
    return suggestions


def _find_esbuild_bin() -> str | None:
    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    candidates = ["esbuild.cmd", "esbuild.exe", "esbuild"] if os.name == "nt" else ["esbuild"]
    for name in candidates:
        local_bin = os.path.join(repo_root, "node_modules", ".bin", name)
        if os.path.isfile(local_bin):
            return local_bin
    return shutil.which("esbuild")


def _check_balanced_braces(code: str) -> str | None:
    stack = []
    pairs = {")": "(", "]": "[", "}": "{"}
    in_str: str | None = None
    escape = False
    for ch in code:
        if escape:
            escape = False
            continue
        if in_str:
            if ch == "\\":
                escape = True
            elif ch == in_str:
                in_str = None
            continue
        if ch in ('"', "'"):
            in_str = ch
        elif ch in ("(", "[", "{"):
            stack.append(ch)
        elif ch in (")", "]", "}"):
            if not stack or stack.pop() != pairs[ch]:
                return f"Syntax error: unmatched '{ch}'."
    if stack:
        return "Syntax error: unclosed block brace or parenthesis."
    return None


def _execute_java_fallback(code: str, stdin_data: str, start: float) -> dict:
    """Deterministic sandboxed Java runner fallback when JDK javac is absent on host."""
    if "class " not in code or "main(" not in code.replace(" ", ""):
        return {
            "ok": False,
            "stdout": "",
            "stderr": "Compilation error: expected public class Main with public static void main(String[] args).",
            "runtime_ms": round((time.perf_counter() - start) * 1000, 1),
        }
    brace_err = _check_balanced_braces(code)
    if brace_err:
        return {
            "ok": False,
            "stdout": "",
            "stderr": brace_err,
            "runtime_ms": round((time.perf_counter() - start) * 1000, 1),
        }

    # Build a small safe transpiled Python script inside subprocess so Java stdin/stdout solutions run cleanly
    runner_py = r'''
import re, sys

code = sys.argv[1]
stdin_text = sys.stdin.read()

# Strip single-line and multi-line comments
clean = re.sub(r'/\*.*?\*/', '', code, flags=re.S)
clean = re.sub(r'//.*', '', clean)

# Extract main body
m_idx = re.search(r'void\s+main\s*\([^)]*\)\s*\{', clean)
if not m_idx:
    sys.stderr.write("Compilation error: main method body not found.\n")
    sys.exit(1)

pos = m_idx.end()
depth = 1
i = pos
while i < len(clean) and depth > 0:
    if clean[i] == '{':
        depth += 1
    elif clean[i] == '}':
        depth -= 1
    i += 1
body = clean[pos:i-1]

# Convert brace blocks to indentation-based python lines
lines_out = []
tokens = stdin_text.split()
raw_lines = stdin_text.splitlines()

class _Scanner:
    def __init__(self, text):
        self.text = text
        self.lines = text.splitlines()
        self.line_idx = 0
        self.toks = text.split()
        self.tok_idx = 0
    def nextLine(self):
        if self.line_idx < len(self.lines):
            val = self.lines[self.line_idx]
            self.line_idx += 1
            return val
        return ""
    def next(self):
        if self.tok_idx < len(self.toks):
            val = self.toks[self.tok_idx]
            self.tok_idx += 1
            return val
        return ""
    def nextInt(self):
        return int(self.next())
    def nextLong(self):
        return int(self.next())
    def nextDouble(self):
        return float(self.next())
    def hasNext(self):
        return self.tok_idx < len(self.toks)

# Translate common Java statements cleanly
def translate_expr(expr: str) -> str:
    e = expr.strip()
    e = e.replace("&&", " and ").replace("||", " or ")
    e = re.sub(r'!(?!=)', ' not ', e)
    e = re.sub(r'\btrue\b', 'True', e)
    e = re.sub(r'\bfalse\b', 'False', e)
    e = re.sub(r'\bnull\b', 'None', e)
    e = re.sub(r'Integer\.parseInt\(([^)]+)\)', r'int(\1)', e)
    e = re.sub(r'Long\.parseLong\(([^)]+)\)', r'int(\1)', e)
    e = re.sub(r'String\.valueOf\(([^)]+)\)', r'str(\1)', e)
    e = re.sub(r'Math\.max\(', 'max(', e)
    e = re.sub(r'Math\.min\(', 'min(', e)
    e = re.sub(r'Math\.abs\(', 'abs(', e)
    e = re.sub(r'(\w+)\.length\(\)', r'len(\1)', e)
    e = re.sub(r'(\w+)\.length\b', r'len(\1)', e)
    e = re.sub(r'(\w+)\.size\(\)', r'len(\1)', e)
    e = re.sub(r'(\w+)\.isEmpty\(\)', r'(len(\1) == 0)', e)
    e = re.sub(r'(\w+)\.charAt\(([^)]+)\)', r'\1[\2]', e)
    e = re.sub(r'(\w+)\.trim\(\)', r'\1.strip()', e)
    e = re.sub(r'(\w+)\.split\(([^)]+)\)', r'\1.split(\2)', e)
    e = re.sub(r'(\w+)\.containsKey\(([^)]+)\)', r'(\2 in \1)', e)
    e = re.sub(r'(\w+)\.get\(([^)]+)\)', r'\1.get(\2)', e)
    e = re.sub(r'(\w+)\.put\(([^,]+),\s*([^)]+)\)', r'\1.__setitem__(\2, \3)', e)
    e = re.sub(r'(\w+)\.push\(([^)]+)\)', r'\1.append(\2)', e)
    e = re.sub(r'(\w+)\.equals\(([^)]+)\)', r'(\1 == \2)', e)
    e = re.sub(r'(\w+)\.toCharArray\(\)', r'list(\1)', e)
    e = re.sub(r'(\w+)\s*\?\s*([^:]+)\s*:\s*(.+)$', r'(\2 if \1 else \3)', e)
    return e

# Tokenize into statements by {, }, ; while preserving for(...)
py_lines = []
indent = 0
idx = 0
buf = ""
in_paren = 0
in_str = None

def emit(line):
    py_lines.append(("    " * indent) + line)

def handle_stmt(stmt):
    global indent
    s = stmt.strip()
    if not s:
        return
    # Multiple comma declarations like int a = 0, b = 1;
    s = re.sub(r'\bnew\s+Scanner\([^)]*\)', '_Scanner(stdin_text)', s)
    s = re.sub(r'\bnew\s+HashMap<[^>]*>\(\)', '{}', s)
    s = re.sub(r'\bnew\s+ArrayList<[^>]*>\(\)', '[]', s)
    s = re.sub(r'\bnew\s+Stack<[^>]*>\(\)', '[]', s)
    s = re.sub(r'\bnew\s+int\[([^\]]+)\]', r'[0] * (\1)', s)

    # println / print
    m_pr = re.match(r'^System\.out\.println\((.*)\)$', s)
    if m_pr:
        arg = translate_expr(m_pr.group(1))
        if '+' in arg and '"' in arg:
            # convert string + int concat conservatively via f-ish helper
            parts = [p.strip() for p in arg.split('+')]
            arg = " + ".join(f"str({p})" if not (p.startswith('"') or p.startswith("'")) else p for p in parts)
        emit(f"print({arg})" if arg else "print()")
        return
    m_p = re.match(r'^System\.out\.print\((.*)\)$', s)
    if m_p:
        arg = translate_expr(m_p.group(1))
        emit(f"print({arg}, end='')")
        return

    # return
    if s == "return" or s.startswith("return "):
        emit("return")
        return
    if s in ("break", "continue"):
        emit(s)
        return

    # strip Java variable types
    s_no_type = re.sub(
        r'^(?:final\s+)?(?:Scanner|String\[\]|int\[\]|long\[\]|char\[\]|Map<[^>]+>|HashMap<[^>]+>|List<[^>]+>|ArrayList<[^>]+>|Stack<[^>]+>|String|int|long|double|float|boolean|char|var)\s+',
        '',
        s,
    )
    # Handle `int a = 0, b = 1`
    if re.match(r'^(?:int|long|double)\s+', s) and ',' in s_no_type and '(' not in s_no_type:
        for part in s_no_type.split(','):
            emit(translate_expr(part))
        return

    # Handle `int[] nums = new ...` or `a++`
    s_no_type = re.sub(r'(\w+)\+\+$', r'\1 += 1', s_no_type)
    s_no_type = re.sub(r'(\w+)--$', r'\1 -= 1', s_no_type)
    emit(translate_expr(s_no_type))

def open_block(header):
    global indent
    h = header.strip()
    # else if
    if h.startswith("else if"):
        inner = h[len("else if"):].strip()
        if inner.startswith("(") and inner.endswith(")"):
            inner = inner[1:-1]
        emit(f"elif {translate_expr(inner)}:")
        indent += 1
        return
    if h == "else":
        emit("else:")
        indent += 1
        return
    if h.startswith("if"):
        inner = h[2:].strip()
        if inner.startswith("(") and inner.endswith(")"):
            inner = inner[1:-1]
        emit(f"if {translate_expr(inner)}:")
        indent += 1
        return
    if h.startswith("while"):
        inner = h[5:].strip()
        if inner.startswith("(") and inner.endswith(")"):
            inner = inner[1:-1]
        emit(f"while {translate_expr(inner)}:")
        indent += 1
        return
    if h.startswith("for"):
        inner = h[3:].strip()
        if inner.startswith("(") and inner.endswith(")"):
            inner = inner[1:-1]
        # enhanced for: char c : s.toCharArray()
        if ":" in inner and ";" not in inner:
            lhs, rhs = inner.split(":", 1)
            var_name = lhs.strip().split()[-1]
            emit(f"for {var_name} in {translate_expr(rhs)}:")
            indent += 1
            return
        parts = [p.strip() for p in inner.split(";")]
        if len(parts) == 3:
            init_s, cond_s, step_s = parts
            if init_s:
                handle_stmt(init_s)
            emit(f"while {translate_expr(cond_s) or 'True'}:")
            indent += 1
            # attach step at block close? mark via special marker
            block_steps.append((indent, step_s))
            return

block_steps = []
block_stack = []

i = 0
while i < len(body):
    ch = body[i]
    if in_str:
        buf += ch
        if ch == '\\' and i + 1 < len(body):
            buf += body[i+1]
            i += 2
            continue
        if ch == in_str:
            in_str = None
        i += 1
        continue
    if ch in ('"', "'"):
        in_str = ch
        buf += ch
        i += 1
        continue
    if ch == '(':
        in_paren += 1
        buf += ch
    elif ch == ')':
        in_paren = max(0, in_paren - 1)
        buf += ch
    elif ch == ';' and in_paren == 0:
        handle_stmt(buf)
        buf = ""
    elif ch == '{' and in_paren == 0:
        open_block(buf)
        block_stack.append(indent)
        buf = ""
    elif ch == '}' and in_paren == 0:
        if buf.strip():
            handle_stmt(buf)
            buf = ""
        if block_steps and block_steps[-1][0] == indent:
            _, step_s = block_steps.pop()
            if step_s:
                handle_stmt(step_s)
        indent = max(0, indent - 1)
    else:
        buf += ch
    i += 1

if buf.strip():
    handle_stmt(buf)

wrapper = "def _main():\n" + "\n".join("    " + ln for ln in py_lines) + "\n_main()\n"
exec(compile(wrapper, "<java_sandbox>", "exec"), {"stdin_text": stdin_text, "_Scanner": _Scanner})
'''
    try:
        proc = subprocess.run(
            [sys.executable, "-I", "-c", runner_py, code],
            input=stdin_data,
            capture_output=True,
            text=True,
            timeout=3,
            env=_build_sandbox_env(),
        )
        elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
        return {
            "ok": proc.returncode == 0,
            "stdout": _normalize_output(proc.stdout),
            "stderr": (proc.stderr or "").strip()[:500],
            "runtime_ms": elapsed_ms,
        }
    except subprocess.TimeoutExpired:
        return {"ok": False, "stdout": "", "stderr": "Java execution timed out (limit: 3.0s).", "runtime_ms": 3000.0}


def _execute_c_cpp_fallback(language: str, code: str, stdin_data: str, start: float) -> dict:
    """Deterministic sandboxed C/C++ runner fallback when gcc/g++ is absent on host."""
    if "main(" not in code.replace(" ", ""):
        return {
            "ok": False,
            "stdout": "",
            "stderr": f"Compilation error: expected main() function in {language.upper()} source.",
            "runtime_ms": round((time.perf_counter() - start) * 1000, 1),
        }
    brace_err = _check_balanced_braces(code)
    if brace_err:
        return {
            "ok": False,
            "stdout": "",
            "stderr": brace_err,
            "runtime_ms": round((time.perf_counter() - start) * 1000, 1),
        }

    runner_py = r'''
import re, sys

code = sys.argv[1]
stdin_text = sys.stdin.read()

clean = re.sub(r'/\*.*?\*/', '', code, flags=re.S)
clean = re.sub(r'//.*', '', clean)
clean = re.sub(r'^\s*#.*$', '', clean, flags=re.M)
clean = re.sub(r'\busing\s+namespace\s+\w+\s*;', '', clean)

m_idx = re.search(r'\bmain\s*\([^)]*\)\s*\{', clean)
if not m_idx:
    sys.stderr.write("Compilation error: main() body not found.\n")
    sys.exit(1)

pos = m_idx.end()
depth = 1
i = pos
while i < len(clean) and depth > 0:
    if clean[i] == '{':
        depth += 1
    elif clean[i] == '}':
        depth -= 1
    i += 1
body = clean[pos:i-1]

class _TokReader:
    def __init__(self, text):
        self.toks = text.split()
        self.idx = 0
    def next_val(self, typ="int"):
        if self.idx >= len(self.toks):
            return 0 if typ != "str" else ""
        v = self.toks[self.idx]
        self.idx += 1
        if typ == "float":
            return float(v)
        if typ == "str":
            return v
        return int(v)

def translate_expr(expr: str) -> str:
    e = expr.strip()
    e = e.replace("&&", " and ").replace("||", " or ")
    e = re.sub(r'!(?!=)', ' not ', e)
    e = re.sub(r'\btrue\b', 'True', e)
    e = re.sub(r'\bfalse\b', 'False', e)
    e = re.sub(r'\bnullptr\b|\bNULL\b', 'None', e)
    e = re.sub(r'(\w+)\s*\?\s*([^:]+)\s*:\s*(.+)$', r'(\2 if \1 else \3)', e)
    return e

py_lines = []
indent = 0
block_steps = []
var_types = {}

def emit(line):
    py_lines.append(("    " * indent) + line)

def handle_stmt(stmt):
    s = stmt.strip()
    if not s:
        return
    if s.startswith("return"):
        emit("return")
        return
    if s in ("break", "continue"):
        emit(s)
        return

    m_sc = re.match(r'^scanf\s*\(\s*"([^"]*)"\s*,\s*(.+)\)$', s)
    if m_sc:
        fmt, args_raw = m_sc.group(1), m_sc.group(2)
        specs = re.findall(r'%[l]*([dfsuc])', fmt)
        vars_list = [a.strip().lstrip("&") for a in args_raw.split(",") if a.strip()]
        for idx_v, vname in enumerate(vars_list):
            sp = specs[idx_v] if idx_v < len(specs) else "d"
            t = "float" if sp == "f" else ("str" if sp in ("s", "c") else "int")
            emit(f"{vname} = _tr.next_val({t!r})")
        return

    if s.startswith("cin") and ">>" in s:
        parts = [p.strip() for p in s.split(">>")[1:]]
        for p in parts:
            if p:
                t = var_types.get(p, "int")
                emit(f"{p} = _tr.next_val({t!r})")
        return

    if s.startswith("cout") and "<<" in s:
        parts = [p.strip() for p in s.split("<<")[1:]]
        out_items = []
        has_nl = False
        for p in parts:
            if p in ("endl", "'\\n'", '"\\n"'):
                has_nl = True
            elif p:
                out_items.append(f"str({translate_expr(p)})")
        joined = " + ".join(out_items) if out_items else "''"
        emit(f"print({joined})" if has_nl else f"print({joined}, end='')")
        return

    m_pr = re.match(r'^printf\s*\(\s*"([^"]*)"(?:\s*,\s*(.+))?\)$', s)
    if m_pr:
        fmt = m_pr.group(1)
        args_str = m_pr.group(2)
        py_fmt = fmt.replace("%lld", "%d").replace("%ld", "%d").replace("\\n", "\n")
        if args_str:
            args_list = [translate_expr(a) for a in args_str.split(",") if a.strip()]
            tup = f"({', '.join(args_list)},)" if len(args_list) == 1 else f"({', '.join(args_list)})"
            emit(f"sys.stdout.write({py_fmt!r} % {tup})")
        else:
            emit(f"sys.stdout.write({py_fmt!r})")
        return

    m_decl = re.match(r'^(?:const\s+|unsigned\s+|long\s+long\s+|long\s+)?(int|long|double|float|char|bool|string|auto)\s+(.+)$', s)
    if m_decl:
        dtype, rest = m_decl.group(1), m_decl.group(2)
        t_kind = "float" if dtype in ("double", "float") else ("str" if dtype in ("char", "string") else "int")
        for part in rest.split(","):
            p = part.strip()
            if "=" in p:
                lhs, rhs = p.split("=", 1)
                vname = lhs.strip().split("[")[0]
                var_types[vname] = t_kind
                emit(f"{vname} = {translate_expr(rhs)}")
            else:
                vname = p.split("[")[0]
                var_types[vname] = t_kind
                emit(f"{vname} = 0" if t_kind != "str" else f"{vname} = ''")
        return

    s = re.sub(r'(\w+)\+\+$', r'\1 += 1', s)
    s = re.sub(r'(\w+)--$', r'\1 -= 1', s)
    emit(translate_expr(s))

def open_block(header):
    global indent
    h = header.strip()
    if h.startswith("else if"):
        inner = h[7:].strip()[1:-1]
        emit(f"elif {translate_expr(inner)}:")
        indent += 1
    elif h == "else":
        emit("else:")
        indent += 1
    elif h.startswith("if"):
        inner = h[2:].strip()[1:-1]
        emit(f"if {translate_expr(inner)}:")
        indent += 1
    elif h.startswith("while"):
        inner = h[5:].strip()[1:-1]
        emit(f"while {translate_expr(inner)}:")
        indent += 1
    elif h.startswith("for"):
        inner = h[3:].strip()[1:-1]
        parts = [p.strip() for p in inner.split(";")]
        if len(parts) == 3:
            if parts[0]:
                handle_stmt(parts[0])
            emit(f"while {translate_expr(parts[1]) or 'True'}:")
            indent += 1
            block_steps.append((indent, parts[2]))

buf = ""
in_paren = 0
in_str = None
i = 0
while i < len(body):
    ch = body[i]
    if in_str:
        buf += ch
        if ch == '\\' and i + 1 < len(body):
            buf += body[i+1]
            i += 2
            continue
        if ch == in_str:
            in_str = None
        i += 1
        continue
    if ch in ('"', "'"):
        in_str = ch
        buf += ch
    elif ch == '(':
        in_paren += 1
        buf += ch
    elif ch == ')':
        in_paren = max(0, in_paren - 1)
        buf += ch
    elif ch == ';' and in_paren == 0:
        handle_stmt(buf)
        buf = ""
    elif ch == '{' and in_paren == 0:
        open_block(buf)
        buf = ""
    elif ch == '}' and in_paren == 0:
        if buf.strip():
            handle_stmt(buf)
            buf = ""
        if block_steps and block_steps[-1][0] == indent:
            _, step_s = block_steps.pop()
            if step_s:
                handle_stmt(step_s)
        indent = max(0, indent - 1)
    else:
        buf += ch
    i += 1

if buf.strip():
    handle_stmt(buf)

wrapper = "def _main():\n" + "\n".join("    " + ln for ln in py_lines) + "\n_main()\n"
exec(compile(wrapper, "<c_cpp_sandbox>", "exec"), {"_tr": _TokReader(stdin_text), "sys": sys})
'''
    try:
        proc = subprocess.run(
            [sys.executable, "-I", "-c", runner_py, code],
            input=stdin_data,
            capture_output=True,
            text=True,
            timeout=3,
            env=_build_sandbox_env(),
        )
        elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
        return {
            "ok": proc.returncode == 0,
            "stdout": _normalize_output(proc.stdout),
            "stderr": (proc.stderr or "").strip()[:500],
            "runtime_ms": elapsed_ms,
        }
    except subprocess.TimeoutExpired:
        return {"ok": False, "stdout": "", "stderr": f"{language.upper()} execution timed out (limit: 3.0s).", "runtime_ms": 3000.0}


def _execute_sql_case(code: str, schema_sql: str, seed_sql: str, setup_sql: str = "") -> dict:
    start = time.perf_counter()
    query = (code or "").strip()
    if not query:
        return {"ok": False, "stdout": "", "stderr": "SQL query cannot be empty.", "runtime_ms": 0}

    upper_q = query.upper()
    if any(forbidden in upper_q for forbidden in ("ATTACH ", "DETACH ", "PRAGMA ", "LOAD_EXTENSION")):
        return {
            "ok": False,
            "stdout": "",
            "stderr": "Restricted SQLite directive blocked in sandbox.",
            "runtime_ms": round((time.perf_counter() - start) * 1000, 1),
        }

    try:
        conn = sqlite3.connect(":memory:")
        cur = conn.cursor()
        if schema_sql.strip():
            cur.executescript(schema_sql)
        if seed_sql.strip():
            cur.executescript(seed_sql)
        if setup_sql.strip():
            cur.executescript(setup_sql)

        statements = _split_sql_statements(query)
        rows = []
        cols = []
        for stmt in statements:
            cur.execute(stmt)
            if cur.description is not None:
                cols = [d[0] for d in cur.description]
                rows = cur.fetchall()
        conn.commit()
        conn.close()

        lines = []
        for r in rows:
            lines.append(" | ".join("" if v is None else str(v) for v in r))
        elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
        return {
            "ok": True,
            "stdout": _normalize_output("\n".join(lines)),
            "stderr": "",
            "runtime_ms": elapsed_ms,
            "columns": cols,
            "rows": [list(r) for r in rows],
        }
    except sqlite3.Error as exc:
        return {
            "ok": False,
            "stdout": "",
            "stderr": f"SQL Error: {exc}",
            "runtime_ms": round((time.perf_counter() - start) * 1000, 1),
        }


def _execute_code_case(language: str, code: str, stdin_data: str, problem: dict | None = None) -> dict:
    start = time.perf_counter()
    env = _build_sandbox_env()

    if language == "sql":
        p = problem or {}
        return _execute_sql_case(
            code,
            schema_sql=str(p.get("sql_schema") or DEFAULT_SQL_SCHEMA),
            seed_sql=str(p.get("sql_seed") or DEFAULT_SQL_SEED),
        )

    if language == "java":
        javac_bin = shutil.which("javac")
        java_bin = shutil.which("java")
        if javac_bin and java_bin:
            cls_match = re.search(r"\bpublic\s+class\s+([A-Za-z_]\w*)", code)
            main_class = cls_match.group(1) if cls_match else "Main"
            with tempfile.TemporaryDirectory(prefix="cognify_java_") as tmp:
                src_path = os.path.join(tmp, f"{main_class}.java")
                with open(src_path, "w", encoding="utf-8") as fh:
                    fh.write(code)
                comp = subprocess.run([javac_bin, src_path], capture_output=True, text=True, timeout=6, env=env)
                if comp.returncode != 0:
                    return {
                        "ok": False,
                        "stdout": "",
                        "stderr": (comp.stderr or "Java compilation failed.").strip()[:600],
                        "runtime_ms": round((time.perf_counter() - start) * 1000, 1),
                    }
                try:
                    proc = subprocess.run(
                        [java_bin, "-cp", tmp, main_class],
                        input=stdin_data,
                        capture_output=True,
                        text=True,
                        timeout=3,
                        env=env,
                    )
                    return {
                        "ok": proc.returncode == 0,
                        "stdout": _normalize_output(proc.stdout),
                        "stderr": (proc.stderr or "").strip()[:500],
                        "runtime_ms": round((time.perf_counter() - start) * 1000, 1),
                    }
                except subprocess.TimeoutExpired:
                    return {"ok": False, "stdout": "", "stderr": "Execution timed out (limit: 3.0s).", "runtime_ms": 3000.0}
        return _execute_java_fallback(code, stdin_data, start)

    if language in ("c", "cpp"):
        compiler = "gcc" if language == "c" else "g++"
        if not shutil.which(compiler):
            return _execute_c_cpp_fallback(language, code, stdin_data, start)
        with tempfile.TemporaryDirectory(prefix=f"cognify_{language}_") as tmp:
            ext = ".c" if language == "c" else ".cpp"
            src_path = os.path.join(tmp, f"solution{ext}")
            bin_path = os.path.join(tmp, "solution_bin.exe" if os.name == "nt" else "solution_bin")
            with open(src_path, "w", encoding="utf-8") as fh:
                fh.write(code)
            comp_cmd = [compiler, "-O2", src_path, "-o", bin_path]
            if language == "cpp":
                comp_cmd.insert(2, "-std=c++17")
            else:
                comp_cmd.append("-lm")
            try:
                comp = subprocess.run(comp_cmd, capture_output=True, text=True, timeout=6, env=env)
                if comp.returncode != 0:
                    return {
                        "ok": False,
                        "stdout": "",
                        "stderr": (comp.stderr or f"{compiler.upper()} compilation failed.").strip()[:600],
                        "runtime_ms": round((time.perf_counter() - start) * 1000, 1),
                    }
                proc = subprocess.run(
                    [bin_path],
                    input=stdin_data,
                    capture_output=True,
                    text=True,
                    timeout=3,
                    env=env,
                    **_sandbox_popen_kwargs(),
                )
                return {
                    "ok": proc.returncode == 0,
                    "stdout": _normalize_output(proc.stdout),
                    "stderr": (proc.stderr or "").strip()[:500],
                    "runtime_ms": round((time.perf_counter() - start) * 1000, 1),
                }
            except subprocess.TimeoutExpired:
                return {"ok": False, "stdout": "", "stderr": "Execution timed out (limit: 3.0s).", "runtime_ms": 3000.0}

    if language == "react":
        esbuild_bin = _find_esbuild_bin()
        if not esbuild_bin:
            return {"ok": False, "stdout": "", "stderr": "React JSX bundler (esbuild) is unavailable.", "runtime_ms": 0}
        with tempfile.TemporaryDirectory(prefix="cognify_react_") as tmp:
            jsx_path = os.path.join(tmp, "App.jsx")
            out_js = os.path.join(tmp, "bundle.cjs")
            harness_js = os.path.join(tmp, "run.cjs")
            with open(jsx_path, "w", encoding="utf-8") as fh:
                fh.write(code)
            comp = subprocess.run(
                [esbuild_bin, jsx_path, "--loader:.jsx=jsx", "--format=cjs", "--platform=node", f"--outfile={out_js}"],
                capture_output=True,
                text=True,
                timeout=5,
                env=env,
            )
            if comp.returncode != 0:
                return {
                    "ok": False,
                    "stdout": "",
                    "stderr": (comp.stderr or "JSX compile error.").strip()[:600],
                    "runtime_ms": round((time.perf_counter() - start) * 1000, 1),
                }
            harness_code = f"""
const fs = require('fs');
const stdinInput = fs.readFileSync(0, 'utf8');
function escapeHtml(v) {{
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}}
function renderVNode(node) {{
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(renderVNode).join('');
  if (typeof node.type === 'function') {{
    return renderVNode(node.type(node.props || {{}}));
  }}
  const tag = String(node.type || 'div');
  const props = node.props || {{}};
  const children = props.children;
  const attrs = Object.keys(props)
    .filter((k) => k !== 'children' && k !== 'key' && !k.startsWith('on') && props[k] !== undefined && props[k] !== false)
    .map((k) => {{
      const attrName = k === 'className' ? 'class' : k;
      return props[k] === true ? attrName : `${{attrName}}="${{escapeHtml(props[k])}}"`;
    }})
    .join(' ');
  if (tag === 'Fragment') return renderVNode(children);
  const open = attrs ? `<${{tag}} ${{attrs}}>` : `<${{tag}}>`;
  return `${{open}}${{renderVNode(children)}}</${{tag}}>`;
}}
const React = {{
  Fragment: 'Fragment',
  createElement(type, props, ...children) {{
    const p = Object.assign({{}}, props || {{}});
    if (children.length === 1) p.children = children[0];
    else if (children.length > 1) p.children = children;
    return {{ type, props: p }};
  }},
  useState(initial) {{ return [typeof initial === 'function' ? initial() : initial, () => {{}}]; }},
  useMemo(fn) {{ return fn(); }},
  useEffect() {{}},
  useCallback(fn) {{ return fn; }},
}};
global.React = React;
global.renderToString = renderVNode;
global.STDIN_INPUT = stdinInput;

let captured = '';
const origLog = console.log;
console.log = (...args) => {{
  captured += args.map((a) => (typeof a === 'object' && a && a.type ? renderVNode(a) : String(a))).join(' ') + '\\n';
}};
const mod = require({json.dumps(out_js)});
if (!captured.trim()) {{
  const Comp = mod.default || mod.App || (typeof mod === 'function' ? mod : null);
  if (typeof Comp === 'function') {{
    const out = renderVNode(React.createElement(Comp, {{ input: stdinInput.trim() }}));
    if (out) captured = out;
  }}
}}
process.stdout.write(captured);
"""
            with open(harness_js, "w", encoding="utf-8") as fh:
                fh.write(harness_code)
            try:
                proc = subprocess.run(
                    ["node", harness_js],
                    input=stdin_data,
                    capture_output=True,
                    text=True,
                    timeout=3,
                    env=env,
                    **_sandbox_popen_kwargs(),
                )
                return {
                    "ok": proc.returncode == 0,
                    "stdout": _normalize_output(proc.stdout),
                    "stderr": (proc.stderr or "").strip()[:500],
                    "runtime_ms": round((time.perf_counter() - start) * 1000, 1),
                }
            except subprocess.TimeoutExpired:
                return {"ok": False, "stdout": "", "stderr": "React execution timed out (limit: 3.0s).", "runtime_ms": 3000.0}

    with tempfile.TemporaryDirectory(prefix=f"cognify_{language}_") as tmp:
        if language == "python":
            src = os.path.join(tmp, "solution.py")
            with open(src, "w", encoding="utf-8") as fh:
                fh.write(code)
            cmd = [sys.executable, "-I", src]
        elif language == "javascript":
            src = os.path.join(tmp, "solution.js")
            with open(src, "w", encoding="utf-8") as fh:
                fh.write(code)
            cmd = ["node", src]
        else:
            return {
                "ok": False,
                "stdout": "",
                "stderr": f"Runtime for '{language}' is not supported.",
                "runtime_ms": 0,
            }

        try:
            proc = subprocess.run(
                cmd,
                input=stdin_data,
                capture_output=True,
                text=True,
                timeout=3,
                env=env,
                **_sandbox_popen_kwargs(),
            )
            elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
            return {
                "ok": proc.returncode == 0,
                "stdout": _normalize_output(proc.stdout),
                "stderr": (proc.stderr or "").strip()[:500],
                "runtime_ms": elapsed_ms,
            }
        except subprocess.TimeoutExpired:
            return {
                "ok": False,
                "stdout": "",
                "stderr": "Execution timed out (limit: 3.0s).",
                "runtime_ms": 3000.0,
            }
        except FileNotFoundError:
            return {
                "ok": False,
                "stdout": "",
                "stderr": f"Interpreter for {language} is unavailable on host.",
                "runtime_ms": 0,
            }


@coding_bp.get("/coding/problems")
@jwt_required
def list_coding_problems():
    db = get_db()
    query: dict = {}
    topic = request.args.get("topic", "").strip()
    difficulty = request.args.get("difficulty", "").strip()
    course_id = request.args.get("course_id", "").strip()
    module_id = request.args.get("module_id", "").strip()
    topic_id = request.args.get("topic_id", "").strip()
    scope = request.args.get("scope", "").strip().lower()
    problem_mode = request.args.get("problem_mode", "").strip().lower()

    if topic and topic.lower() != "all":
        query["topic"] = topic
    if difficulty and difficulty.lower() != "all":
        query["difficulty"] = difficulty
    if problem_mode in ("code", "sql"):
        query["problem_mode"] = problem_mode
    if course_id:
        coid = parse_object_id(course_id)
        if coid:
            query["course_id"] = coid
    if module_id:
        moid = parse_object_id(module_id)
        if moid:
            query["module_id"] = moid
    if topic_id:
        toid = parse_object_id(topic_id)
        if toid:
            query["topic_id"] = toid
    if scope in ("topic", "module"):
        query["scope"] = scope

    courses_by_id = {
        str(c["_id"]): c.get("title", "")
        for c in db.courses.find({}, {"title": 1})
    }
    modules_by_id = {
        str(m["_id"]): m.get("title", "")
        for m in db.modules.find({}, {"title": 1})
    }
    topics_by_id = {
        str(t["_id"]): {
            "title": t.get("title", ""),
            "course_id": str(t.get("course_id") or ""),
            "module_id": str(t.get("module_id") or ""),
            "order": int(t.get("order") or 999),
        }
        for t in db.topics.find({}, {"title": 1, "course_id": 1, "module_id": 1, "order": 1})
    }

    is_student = g.current_user.get("role") == "student"
    problems = []
    for doc in db.coding_problems.find(query).sort("created_at", DESCENDING):
        s = normalize_coding_problem_doc(doc, hide_hidden_cases=is_student)
        tid_str = str(s.get("topic_id") or "")
        topic_meta = topics_by_id.get(tid_str)
        mid_str = str(s.get("module_id") or "") or (topic_meta["module_id"] if topic_meta else "")
        cid_str = str(s.get("course_id") or "") or (topic_meta["course_id"] if topic_meta else "")
        s["course_id"] = cid_str or None
        s["module_id"] = mid_str or None
        s["course_title"] = s.get("course_title") or courses_by_id.get(cid_str, "")
        s["module_title"] = s.get("module_title") or modules_by_id.get(mid_str, "")
        s["topic_title"] = s.get("topic_title") or (topic_meta["title"] if topic_meta else "")
        s["topic_order"] = topic_meta["order"] if topic_meta else 999
        s["scope"] = s.get("scope") or ("module" if (mid_str and not tid_str) else "topic")
        problems.append(s)

    problems.sort(
        key=lambda p: (
            (p.get("course_title") or "zzz").lower(),
            int(p.get("topic_order", 999)),
            (p.get("title") or "").lower(),
        )
    )
    return success_response(data={"problems": problems}, message="Coding problems loaded.")


@coding_bp.get("/coding/submissions")
@jwt_required
@roles_required("student")
def list_my_submissions():
    db = get_db()
    user_oid = ObjectId(g.current_user["id"])
    problem_id = request.args.get("problem_id", "").strip()
    query: dict = {"user_id": user_oid}
    if problem_id:
        poid = parse_object_id(problem_id)
        if poid:
            query["problem_id"] = poid

    items = [
        serialize_doc(doc)
        for doc in db.coding_submissions.find(query).sort("created_at", DESCENDING).limit(25)
    ]
    return success_response(data={"submissions": items}, message="Coding submissions loaded.")


@coding_bp.post("/coding/sql-terminal")
@jwt_required
def run_sql_terminal():
    body = request.get_json(silent=True) or {}
    problem_id = str(body.get("problem_id", "")).strip()
    query = str(body.get("query", "")).strip()
    if not query:
        return error_response("SQL query or terminal command is required.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    problem = None
    if problem_id:
        poid = parse_object_id(problem_id)
        if poid:
            problem = db.coding_problems.find_one({"_id": poid})

    schema_sql = str((problem or {}).get("sql_schema") or body.get("sql_schema") or DEFAULT_SQL_SCHEMA)
    seed_sql = str((problem or {}).get("sql_seed") or body.get("sql_seed") or DEFAULT_SQL_SEED)

    start = time.perf_counter()
    try:
        conn = sqlite3.connect(":memory:")
        cur = conn.cursor()
        if schema_sql.strip():
            cur.executescript(schema_sql)
        if seed_sql.strip():
            cur.executescript(seed_sql)

        cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        table_names = [r[0] for r in cur.fetchall()]
        tables_info = []
        for tname in table_names:
            cur.execute(f'PRAGMA table_info("{tname}")')
            cols_meta = [{"name": row[1], "type": row[2], "pk": bool(row[5])} for row in cur.fetchall()]
            tables_info.append({"name": tname, "columns": cols_meta})

        lower_cmd = query.lower().strip()
        if lower_cmd in (".tables", "show tables", "show tables;"):
            conn.close()
            return success_response(
                data={
                    "ok": True,
                    "columns": ["table_name", "columns"],
                    "rows": [[t["name"], ", ".join(c["name"] for c in t["columns"])] for t in tables_info],
                    "row_count": len(tables_info),
                    "execution_ms": round((time.perf_counter() - start) * 1000, 1),
                    "tables": tables_info,
                },
                message="Database tables listed.",
            )

        if lower_cmd.startswith(".schema"):
            cur.execute("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
            schema_rows = [[r[0], r[1]] for r in cur.fetchall()]
            conn.close()
            return success_response(
                data={
                    "ok": True,
                    "columns": ["table_name", "ddl"],
                    "rows": schema_rows,
                    "row_count": len(schema_rows),
                    "execution_ms": round((time.perf_counter() - start) * 1000, 1),
                    "tables": tables_info,
                },
                message="Database schema inspected.",
            )

        upper_q = query.upper()
        if any(forbidden in upper_q for forbidden in ("ATTACH ", "DETACH ", "LOAD_EXTENSION")):
            conn.close()
            return error_response("Restricted SQLite directive blocked in sandbox.", status=400, code="FORBIDDEN_SQL")

        statements = _split_sql_statements(query)
        columns: list[str] = []
        rows: list[list] = []
        affected = 0
        for stmt in statements:
            cur.execute(stmt)
            if cur.description is not None:
                columns = [d[0] for d in cur.description]
                rows = [list(r) for r in cur.fetchall()[:200]]
            else:
                affected += max(0, cur.rowcount)
        conn.commit()
        conn.close()
        elapsed_ms = round((time.perf_counter() - start) * 1000, 1)

        return success_response(
            data={
                "ok": True,
                "columns": columns or (["affected_rows"] if affected else ["status"]),
                "rows": rows if columns else ([[affected]] if affected else [["OK"]]),
                "row_count": len(rows) if columns else affected,
                "execution_ms": elapsed_ms,
                "tables": tables_info,
            },
            message="SQL query executed in isolated SQLite sandbox.",
        )
    except sqlite3.Error as exc:
        return success_response(
            data={
                "ok": False,
                "columns": [],
                "rows": [],
                "row_count": 0,
                "execution_ms": round((time.perf_counter() - start) * 1000, 1),
                "error": str(exc),
                "tables": [],
            },
            message="SQL execution reported an error.",
        )


def _validate_and_evaluate_problem(problem: dict, language: str, code: str, *, visible_only: bool = False):
    """Run code or SQL against either sample visible test cases (/run) or full suite (/submit)."""
    normalized = normalize_coding_problem_doc(problem, hide_hidden_cases=False)
    if language not in SUPPORTED_LANGUAGES:
        return None, error_response(
            f"Language must be one of: {', '.join(SUPPORTED_LANGUAGES)}.",
            status=400,
            code="VALIDATION_ERROR",
        )

    allowed_langs = normalized.get("supported_languages")
    if isinstance(allowed_langs, list) and allowed_langs and language not in allowed_langs:
        return None, error_response(
            f"This challenge supports: {', '.join(allowed_langs)}.",
            status=400,
            code="UNSUPPORTED_PROBLEM_LANGUAGE",
        )

    if len(code) < 5:
        return None, error_response("Code submission is too short (minimum 5 characters).", status=400, code="VALIDATION_ERROR")
    if len(code) > 25000:
        return None, error_response("Code exceeds maximum length (25 KB).", status=400, code="VALIDATION_ERROR")

    all_cases = normalized.get("test_cases", [])
    if not all_cases:
        return None, error_response("No test cases configured for this problem.", status=400, code="NO_TEST_CASES")

    selected_cases = [tc for tc in all_cases if not tc.get("is_hidden")] if visible_only else all_cases
    if visible_only and not selected_cases:
        selected_cases = all_cases[:2]

    results = []
    passed_count = 0
    total_runtime = 0.0
    for idx, tc in enumerate(selected_cases, start=1):
        stdin_val = str(tc.get("input", ""))
        expected = _normalize_output(str(tc.get("expected_output", "")))
        if language == "sql":
            run = _execute_sql_case(
                code,
                schema_sql=str(problem.get("sql_schema") or DEFAULT_SQL_SCHEMA),
                seed_sql=str(problem.get("sql_seed") or DEFAULT_SQL_SEED),
                setup_sql=str(tc.get("setup_sql", "")),
            )
        else:
            run = _execute_code_case(language, code, stdin_val, problem=problem)

        total_runtime += run["runtime_ms"]
        passed = bool(run["ok"] and run["stdout"] == expected)
        if passed:
            passed_count += 1

        is_hidden = bool(tc.get("is_hidden", False)) and not visible_only
        results.append(
            {
                "case_number": idx,
                "is_hidden": is_hidden,
                "passed": passed,
                "input": "[Hidden]" if is_hidden else stdin_val,
                "expected_output": "[Hidden]" if is_hidden else expected,
                "actual_output": "[Hidden]" if is_hidden else run["stdout"],
                "stderr": run["stderr"],
                "runtime_ms": run["runtime_ms"],
            }
        )

    total_cases = len(selected_cases)
    pass_percentage = round((passed_count / total_cases) * 100, 1)
    passed_all = passed_count == total_cases
    return {
        "results": results,
        "passed_count": passed_count,
        "total_cases": total_cases,
        "pass_percentage": pass_percentage,
        "passed_all": passed_all,
        "runtime_ms": round(total_runtime, 1),
    }, None


@coding_bp.post("/coding/problems/<problem_id>/run")
@jwt_required
@roles_required("student")
def run_coding_tests(problem_id: str):
    """Dry-run student code against visible sample test cases without ending the assessment."""
    poid = parse_object_id(problem_id)
    if poid is None:
        return error_response("Invalid problem ID.", status=400, code="INVALID_ID")

    db = get_db()
    problem = db.coding_problems.find_one({"_id": poid})
    if not problem:
        return error_response("Coding problem not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    language = str(body.get("language", "python")).strip().lower()
    code = str(body.get("code", "")).strip()

    evaluated, err_resp = _validate_and_evaluate_problem(problem, language, code, visible_only=True)
    if err_resp is not None:
        return err_resp

    return success_response(
        data={
            "run": {
                "problem_id": problem_id,
                "language": language,
                "mode": "dry_run",
                "passed_count": evaluated["passed_count"],
                "total_cases": evaluated["total_cases"],
                "pass_percentage": evaluated["pass_percentage"],
                "passed_all": evaluated["passed_all"],
                "runtime_ms": evaluated["runtime_ms"],
                "test_results": evaluated["results"],
            }
        },
        message="Sample test execution completed.",
    )


@coding_bp.post("/coding/problems/<problem_id>/submit")
@jwt_required
@roles_required("student")
def submit_coding_solution(problem_id: str):
    poid = parse_object_id(problem_id)
    if poid is None:
        return error_response("Invalid problem ID.", status=400, code="INVALID_ID")

    db = get_db()
    problem = db.coding_problems.find_one({"_id": poid})
    if not problem:
        return error_response("Coding problem not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    language = str(body.get("language", "python")).strip().lower()
    code = str(body.get("code", "")).strip()
    proctoring_session_id = str(body.get("proctoring_session_id", "")).strip() or None

    user_oid = ObjectId(g.current_user["id"])
    if proctoring_session_id:
        proc_oid = parse_object_id(proctoring_session_id)
        if proc_oid:
            proc_sess = db.proctoring_sessions.find_one({"_id": proc_oid, "user_id": user_oid})
            if proc_sess and (proc_sess.get("locked") or proc_sess.get("status") in ("flagged_terminated", "invalidated_by_admin")):
                return error_response(
                    "Proctored coding submission blocked due to policy violations.",
                    status=403,
                    code="ASSESSMENT_TERMINATED_PROCTOR",
                )

    evaluated, err_resp = _validate_and_evaluate_problem(problem, language, code, visible_only=False)
    if err_resp is not None:
        return err_resp

    results = evaluated["results"]
    passed_count = evaluated["passed_count"]
    total_cases = evaluated["total_cases"]
    pass_percentage = evaluated["pass_percentage"]
    passed_all = evaluated["passed_all"]
    total_runtime = evaluated["runtime_ms"]
    total_marks = max(10, min(500, _safe_int(problem.get("marks"), 100)))
    marks_obtained = round((passed_count / total_cases) * total_marks, 1)

    ref_solutions = problem.get("reference_solution") or problem.get("starter_code") or {}
    ref_code = (
        ref_solutions.get(language)
        if isinstance(ref_solutions, dict)
        else str(ref_solutions)
    ) or (problem.get("starter_code") or {}).get(language, "")
    sol_explanation = str(
        problem.get("solution_explanation")
        or f"Optimal {language.upper()} approach handles edge cases within {problem.get('constraints', 'time/memory constraints')}."
    )
    suggestions = _build_improvement_suggestions(language, code, results, passed_all)
    now = utc_now()

    sub_doc = {
        "user_id": user_oid,
        "problem_id": poid,
        "problem_title": problem.get("title"),
        "problem_description": problem.get("description", ""),
        "topic": problem.get("topic"),
        "course_id": problem.get("course_id"),
        "topic_id": problem.get("topic_id"),
        "proctoring_session_id": proctoring_session_id,
        "invalidated": False,
        "retake_permitted": False,
        "language": language,
        "code": code,
        "passed_count": passed_count,
        "total_cases": total_cases,
        "pass_percentage": pass_percentage,
        "passed_all": passed_all,
        "marks_obtained": marks_obtained,
        "total_marks": total_marks,
        "reference_solution": ref_code,
        "solution_explanation": sol_explanation,
        "improvement_suggestions": suggestions,
        "runtime_ms": round(total_runtime, 1),
        "test_results": results,
        "created_at": now,
    }
    res = db.coding_submissions.insert_one(sub_doc)
    sub_doc["_id"] = res.inserted_id

    if passed_all and problem.get("course_id") and problem.get("topic_id"):
        topic_oid = problem["topic_id"]
        topic_labs = list(
            db.coding_problems.find(
                {"topic_id": topic_oid, "scope": {"$ne": "module"}},
                {"_id": 1},
            )
        )
        all_topic_labs_passed = True
        for tl in topic_labs:
            if tl["_id"] == poid:
                continue
            has_pass = db.coding_submissions.find_one(
                {"user_id": user_oid, "problem_id": tl["_id"], "passed_all": True, "invalidated": {"$ne": True}},
                {"_id": 1},
            )
            if not has_pass:
                all_topic_labs_passed = False
                break
        if all_topic_labs_passed:
            mark_topic_step_completed(
                db,
                user_oid=user_oid,
                course_oid=problem["course_id"],
                topic_oid=topic_oid,
                step="coding",
            )

    if proctoring_session_id and passed_all:
        proc_oid = parse_object_id(proctoring_session_id)
        if proc_oid:
            from app.services.proctoring_engine import evaluate_session_integrity

            proc_sess = db.proctoring_sessions.find_one({"_id": proc_oid, "user_id": user_oid})
            if proc_sess and not proc_sess.get("locked"):
                all_ev = list(db.proctoring_events.find({"session_id": proc_oid}).sort("created_at", 1))
                integ = evaluate_session_integrity(proc_sess, all_ev)
                db.proctoring_sessions.update_one(
                    {"_id": proc_oid, "user_id": user_oid, "locked": False},
                    {
                        "$set": {
                            "status": "completed",
                            "integrity_score": integ["integrity_score"],
                            "risk_classification": integ["risk_classification"],
                            "anomaly_score": integ["anomaly_score"],
                            "integrity_breakdown": integ,
                            "ended_at": now,
                            "updated_at": now,
                        }
                    },
                )

    record_audit_log(
        db,
        action="coding.submitted",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role="student",
        target_type="coding_problem",
        target_id=problem_id,
        details={"language": language, "passed_all": passed_all, "pass_percentage": pass_percentage},
        ip_address=request.remote_addr,
    )

    return success_response(
        data={"submission": serialize_doc(sub_doc)},
        message="All test cases passed!" if passed_all else f"Passed {passed_count}/{total_cases} test cases.",
        status=201,
    )


@coding_bp.post("/coding/problems/<problem_id>/hint")
@jwt_required
@roles_required("student")
def get_coding_problem_hint(problem_id: str):
    poid = parse_object_id(problem_id)
    if poid is None:
        return error_response("Invalid problem ID.", status=400, code="INVALID_ID")

    db = get_db()
    problem = db.coding_problems.find_one({"_id": poid})
    if not problem:
        return error_response("Coding problem not found.", status=404, code="NOT_FOUND")

    body = request.get_json(silent=True) or {}
    language = str(body.get("language", "python"))
    code = str(body.get("code", ""))
    hint_data = generate_coding_hint(
        problem_title=problem.get("title", "Coding Problem"),
        problem_desc=problem.get("description", ""),
        language=language,
        student_code=code,
    )
    return success_response(data=hint_data, message="AI coding hint generated.")


def _can_manage_coding_doc(doc: dict, user: dict) -> bool:
    if user.get("role") in ("admin", "super_admin"):
        return True
    managed_by = str(doc.get("managed_by") or doc.get("created_by") or "")
    return not managed_by or managed_by == user.get("id")


@coding_bp.post("/admin/coding-problems")
@jwt_required
@any_permission_required("coding_lab.manage", "assessments.manage")
def admin_create_coding_problem():
    body = request.get_json(silent=True) or {}
    title = str(body.get("title", "")).strip()
    description = str(body.get("description", "")).strip()
    topic = str(body.get("topic", "Algorithms")).strip()
    difficulty = _normalize_difficulty(body.get("difficulty", "Medium"))
    problem_mode = str(body.get("problem_mode", "code")).strip().lower()
    if problem_mode not in ("code", "sql"):
        problem_mode = "code"

    test_cases = body.get("test_cases", [])
    if len(title) < 3 or len(description) < 10:
        return error_response("Problem title and description are required (description min 10 chars).", status=400, code="VALIDATION_ERROR")
    if not isinstance(test_cases, list) or len(test_cases) < 1:
        return error_response("At least one test case is required.", status=400, code="VALIDATION_ERROR")

    clean_cases = [
        {
            "input": str(tc.get("input", "")),
            "expected_output": str(tc.get("expected_output", "")),
            "is_hidden": bool(tc.get("is_hidden", False)),
        }
        for tc in test_cases[:15]
        if isinstance(tc, dict)
    ]
    if not clean_cases:
        return error_response("At least one valid test case is required.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    course_oid = parse_object_id(str(body.get("course_id", ""))) if body.get("course_id") else None
    module_oid = parse_object_id(str(body.get("module_id", ""))) if body.get("module_id") else None
    topic_oid = parse_object_id(str(body.get("topic_id", ""))) if body.get("topic_id") else None
    course_doc = db.courses.find_one({"_id": course_oid}) if course_oid else None
    module_doc = db.modules.find_one({"_id": module_oid}) if module_oid else None
    topic_doc = db.topics.find_one({"_id": topic_oid}) if topic_oid else None
    if topic_doc and not module_oid and topic_doc.get("module_id"):
        module_oid = topic_doc.get("module_id")
        module_doc = db.modules.find_one({"_id": module_oid})
    if topic_doc and not course_oid and topic_doc.get("course_id"):
        course_oid = topic_doc.get("course_id")
        course_doc = db.courses.find_one({"_id": course_oid})
    raw_scope = str(body.get("scope", "")).strip().lower()
    scope = "module" if (raw_scope == "module" or (module_oid and not topic_oid)) else "topic"

    raw_starter = body.get("starter_code") if isinstance(body.get("starter_code"), dict) else {}
    starter_code = {
        lang: str(raw_starter.get(lang) or DEFAULT_STARTER_CODE[lang])
        for lang in SUPPORTED_LANGUAGES
    }

    supported_langs = body.get("supported_languages")
    if problem_mode == "sql":
        supported_langs = ["sql"]
    elif not isinstance(supported_langs, list) or not supported_langs:
        supported_langs = ["c", "cpp", "java", "javascript", "python", "react"]
    else:
        supported_langs = [
            str(l).strip().lower()
            for l in supported_langs
            if str(l).strip().lower() in SUPPORTED_LANGUAGES and str(l).strip().lower() != "sql"
        ]
        if not supported_langs:
            supported_langs = ["python", "javascript"]

    manager_id = str(body.get("managed_by") or g.current_user["id"]).strip()
    manager_oid = parse_object_id(manager_id)
    manager_doc = find_user_by_id(db, manager_oid) if manager_oid else None
    manager_name = (manager_doc or {}).get("full_name") or g.current_user.get("full_name")
    manager_email = (manager_doc or {}).get("email") or g.current_user.get("email")

    raw_schema = str(body.get("sql_schema") or "").strip()
    raw_seed = str(body.get("sql_seed") or "").strip()
    now = utc_now()
    doc = {
        "title": title[:140],
        "description": description[:2000],
        "topic": topic[:80],
        "difficulty": difficulty,
        "problem_mode": problem_mode,
        "scope": scope,
        "course_id": course_oid,
        "course_title": (course_doc or {}).get("title", ""),
        "module_id": module_oid,
        "module_title": (module_doc or {}).get("title", ""),
        "topic_id": topic_oid,
        "topic_title": (topic_doc or {}).get("title", ""),
        "supported_languages": supported_langs,
        "sql_schema": (raw_schema or DEFAULT_SQL_SCHEMA)[:4000] if problem_mode == "sql" else "",
        "sql_seed": (raw_seed or DEFAULT_SQL_SEED)[:6000] if problem_mode == "sql" else "",
        "constraints": _normalize_constraints(body.get("constraints"))[:400],
        "marks": max(10, min(500, _safe_int(body.get("marks"), 100))),
        "starter_code": starter_code,
        "reference_solution": body.get("reference_solution") or starter_code,
        "solution_explanation": str(body.get("solution_explanation", "")).strip()[:2000],
        "test_cases": clean_cases,
        "managed_by": str((manager_doc or {}).get("_id") or g.current_user["id"]),
        "manager_name": manager_name,
        "manager_email": manager_email,
        "copyright_owner": str(body.get("copyright_owner", "CognifyPath Academic Press")).strip()[:140],
        "license_type": str(body.get("license_type", "Institutional Educational License")).strip()[:100],
        "originality_attested": bool(body.get("originality_attested", True)),
        "is_demo": False,
        "created_by": g.current_user["id"],
        "created_at": now,
        "updated_at": now,
    }
    res = db.coding_problems.insert_one(doc)
    doc["_id"] = res.inserted_id
    record_audit_log(
        db,
        action="admin.coding_problem_created",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="coding_problem",
        target_id=str(res.inserted_id),
        details={"title": title, "problem_mode": problem_mode, "managed_by": doc["manager_email"]},
        ip_address=request.remote_addr,
    )
    return success_response(data={"problem": normalize_coding_problem_doc(doc, hide_hidden_cases=False)}, message="Coding problem created.", status=201)


@coding_bp.put("/admin/coding-problems/<problem_id>")
@jwt_required
@any_permission_required("coding_lab.manage", "assessments.manage")
def admin_update_coding_problem(problem_id: str):
    poid = parse_object_id(problem_id)
    if poid is None:
        return error_response("Invalid problem ID.", status=400, code="INVALID_ID")
    db = get_db()
    existing = db.coding_problems.find_one({"_id": poid})
    if not existing:
        return error_response("Problem not found.", status=404, code="NOT_FOUND")
    if not _can_manage_coding_doc(existing, g.current_user):
        return error_response("Only the assigned manager or an Administrator can edit this lab.", status=403, code="OWNERSHIP_FORBIDDEN")

    body = request.get_json(silent=True) or {}
    updates: dict = {"updated_at": utc_now()}
    if "title" in body:
        t = str(body["title"]).strip()
        if len(t) < 3:
            return error_response("Problem title must be at least 3 characters.", status=400, code="VALIDATION_ERROR")
        updates["title"] = t[:140]
    if "description" in body:
        d = str(body["description"]).strip()
        if len(d) < 10:
            return error_response("Problem description must be at least 10 characters.", status=400, code="VALIDATION_ERROR")
        updates["description"] = d[:2000]
    if "topic" in body:
        updates["topic"] = str(body["topic"]).strip()[:80]
    if "difficulty" in body:
        updates["difficulty"] = _normalize_difficulty(body["difficulty"])

    next_mode = str(body.get("problem_mode") or existing.get("problem_mode") or "code").strip().lower()
    if next_mode not in ("code", "sql"):
        next_mode = "code"
    if "problem_mode" in body:
        updates["problem_mode"] = next_mode

    if "course_id" in body:
        coid = parse_object_id(str(body.get("course_id") or "")) if body.get("course_id") else None
        cdoc = db.courses.find_one({"_id": coid}) if coid else None
        updates["course_id"] = coid
        updates["course_title"] = (cdoc or {}).get("title", "")
    if "module_id" in body:
        moid = parse_object_id(str(body.get("module_id") or "")) if body.get("module_id") else None
        mod_doc = db.modules.find_one({"_id": moid}) if moid else None
        updates["module_id"] = moid
        updates["module_title"] = (mod_doc or {}).get("title", "")
    if "topic_id" in body:
        toid = parse_object_id(str(body.get("topic_id") or "")) if body.get("topic_id") else None
        tdoc = db.topics.find_one({"_id": toid}) if toid else None
        updates["topic_id"] = toid
        updates["topic_title"] = (tdoc or {}).get("title", "")
        if tdoc and "module_id" not in body and tdoc.get("module_id"):
            moid = tdoc.get("module_id")
            mod_doc = db.modules.find_one({"_id": moid})
            updates["module_id"] = moid
            updates["module_title"] = (mod_doc or {}).get("title", "")
    if "scope" in body and body["scope"] in ("topic", "module"):
        updates["scope"] = body["scope"]

    if "supported_languages" in body or "problem_mode" in body:
        raw_langs = body.get("supported_languages", existing.get("supported_languages"))
        if next_mode == "sql":
            updates["supported_languages"] = ["sql"]
        elif isinstance(raw_langs, list):
            langs = [str(l).strip().lower() for l in raw_langs if str(l).strip().lower() in SUPPORTED_LANGUAGES and str(l).strip().lower() != "sql"]
            updates["supported_languages"] = langs or ["python", "javascript"]

    if "sql_schema" in body:
        schema_txt = str(body.get("sql_schema") or "").strip()
        updates["sql_schema"] = (schema_txt or DEFAULT_SQL_SCHEMA)[:4000] if next_mode == "sql" else ""
    elif next_mode == "sql" and not existing.get("sql_schema"):
        updates["sql_schema"] = DEFAULT_SQL_SCHEMA

    if "sql_seed" in body:
        seed_txt = str(body.get("sql_seed") or "").strip()
        updates["sql_seed"] = (seed_txt or DEFAULT_SQL_SEED)[:6000] if next_mode == "sql" else ""
    elif next_mode == "sql" and not existing.get("sql_seed"):
        updates["sql_seed"] = DEFAULT_SQL_SEED

    if "constraints" in body:
        updates["constraints"] = _normalize_constraints(body["constraints"])[:400]
    if "marks" in body:
        updates["marks"] = max(10, min(500, _safe_int(body["marks"], 100)))
    if "starter_code" in body and isinstance(body["starter_code"], dict):
        merged_starter = dict(existing.get("starter_code") or {})
        for lang in SUPPORTED_LANGUAGES:
            if lang in body["starter_code"]:
                val = str(body["starter_code"].get(lang) or "")
                merged_starter[lang] = val if val.strip() else DEFAULT_STARTER_CODE[lang]
            elif lang not in merged_starter:
                merged_starter[lang] = DEFAULT_STARTER_CODE[lang]
        updates["starter_code"] = merged_starter
    if "solution_explanation" in body:
        updates["solution_explanation"] = str(body["solution_explanation"]).strip()[:2000]
    if "reference_solution" in body and isinstance(body["reference_solution"], (dict, str)):
        updates["reference_solution"] = body["reference_solution"]
    if "copyright_owner" in body:
        updates["copyright_owner"] = str(body["copyright_owner"]).strip()[:140]
    if "license_type" in body:
        updates["license_type"] = str(body["license_type"]).strip()[:100]
    if "originality_attested" in body:
        updates["originality_attested"] = bool(body["originality_attested"])
    if "test_cases" in body:
        if not isinstance(body["test_cases"], list) or not body["test_cases"]:
            return error_response("At least one test case is required.", status=400, code="VALIDATION_ERROR")
        updates["test_cases"] = [
            {
                "input": str(tc.get("input", "")),
                "expected_output": str(tc.get("expected_output", "")),
                "is_hidden": bool(tc.get("is_hidden", False)),
            }
            for tc in body["test_cases"][:15]
            if isinstance(tc, dict)
        ]

    db.coding_problems.update_one({"_id": poid}, {"$set": updates})
    updated = db.coding_problems.find_one({"_id": poid})
    return success_response(data={"problem": normalize_coding_problem_doc(updated, hide_hidden_cases=False)}, message="Coding problem updated.")


@coding_bp.patch("/admin/coding-problems/<problem_id>/manager")
@jwt_required
@any_permission_required("managers.assign", "coding_lab.manage")
def admin_assign_coding_manager(problem_id: str):
    poid = parse_object_id(problem_id)
    if poid is None:
        return error_response("Invalid problem ID.", status=400, code="INVALID_ID")
    body = request.get_json(silent=True) or {}
    moid = parse_object_id(str(body.get("managed_by", "")))
    if moid is None:
        return error_response("Valid managed_by user ID is required.", status=400, code="VALIDATION_ERROR")

    db = get_db()
    problem = db.coding_problems.find_one({"_id": poid})
    if not problem:
        return error_response("Coding problem not found.", status=404, code="NOT_FOUND")
    manager_doc = find_user_by_id(db, moid)
    if not manager_doc or manager_doc.get("role") == "student":
        return error_response("Staff manager account not found.", status=404, code="MANAGER_NOT_FOUND")

    now = utc_now()
    db.coding_problems.update_one(
        {"_id": poid},
        {
            "$set": {
                "managed_by": str(manager_doc["_id"]),
                "manager_name": manager_doc.get("full_name"),
                "manager_email": manager_doc.get("email"),
                "updated_at": now,
            }
        },
    )
    updated = db.coding_problems.find_one({"_id": poid})
    record_audit_log(
        db,
        action="admin.coding_manager_assigned",
        actor_id=g.current_user["id"],
        actor_email=g.current_user["email"],
        actor_role=g.current_user["role"],
        target_type="coding_problem",
        target_id=problem_id,
        details={"manager_email": manager_doc.get("email")},
        ip_address=request.remote_addr,
    )
    return success_response(data={"problem": serialize_doc(updated)}, message="Coding lab manager updated.")


@coding_bp.delete("/admin/coding-problems/<problem_id>")
@jwt_required
@any_permission_required("coding_lab.manage", "assessments.manage")
def admin_delete_coding_problem(problem_id: str):
    poid = parse_object_id(problem_id)
    if poid is None:
        return error_response("Invalid problem ID.", status=400, code="INVALID_ID")
    db = get_db()
    existing = db.coding_problems.find_one({"_id": poid})
    if not existing:
        return error_response("Problem not found.", status=404, code="NOT_FOUND")
    if not _can_manage_coding_doc(existing, g.current_user):
        return error_response("Only the assigned manager or an Administrator can delete this lab.", status=403, code="OWNERSHIP_FORBIDDEN")
    db.coding_problems.delete_one({"_id": poid})
    db.coding_submissions.delete_many({"problem_id": poid})
    return success_response(data={"deleted": True, "id": problem_id}, message="Coding problem deleted.")
