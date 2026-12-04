import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Play,
  Send,
  Lightbulb,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ShieldCheck,
  Database,
  Terminal,
  Table2,
  ArrowLeft,
  Scale,
  BookOpen,
  History,
  RotateCcw,
} from 'lucide-react';
import {
  fetchCodingProblems,
  fetchCodingSubmissions,
  requestCodingHint,
  runCodingSamples,
  runSqlTerminal,
  submitCodingSolution,
  type CodingDryRunResult,
} from '../../api/practiceApi';
import { extractApiError } from '../../api/client';
import type {
  CodingLanguage,
  CodingProblem,
  CodingSubmission,
  SqlTerminalResponse,
} from '../../types/platform';
import { summarizeCodingStats } from '../../utils/platform';
import { detectCodingPasteBurst } from '../../utils/proctoring';
import { formatShortDate } from '../../utils/validation';
import {
  AssessmentProctorShell,
  type ProctorRuntimeContext,
} from '../../components/AssessmentProctorShell';
import './CodingLabPage.css';

const LANGUAGE_META: Record<CodingLanguage, { label: string; engine: string }> = {
  c: { label: 'C', engine: 'GCC C11' },
  cpp: { label: 'C++', engine: 'G++ 17' },
  java: { label: 'Java', engine: 'Java Sandbox' },
  javascript: { label: 'JavaScript', engine: 'Node.js' },
  python: { label: 'Python', engine: 'Python 3' },
  react: { label: 'React', engine: 'JSX + esbuild' },
  sql: { label: 'SQL (Database)', engine: 'SQLite3 Engine' },
};

const ALL_LANGUAGES: CodingLanguage[] = [
  'c',
  'cpp',
  'java',
  'javascript',
  'python',
  'react',
  'sql',
];

const DEFAULT_STARTER_CODE: Record<CodingLanguage, string> = {
  c: '#include <stdio.h>\nint main(void) {\n    return 0;\n}\n',
  cpp: '#include <iostream>\nusing namespace std;\nint main() {\n    return 0;\n}\n',
  java: 'import java.util.*;\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n    }\n}\n',
  javascript: "const fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8').trim();\n",
  python: 'import sys\n# Read from sys.stdin.read()\n',
  react: 'export default function App({ input }) {\n  return <div className="output">{input}</div>;\n}\n',
  sql: '-- Write a standard SQL SELECT query\nSELECT name, department FROM students ORDER BY id;\n',
};

function formatConstraintsText(val: unknown): string {
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean).join(' · ');
  return String(val || '').trim();
}

export function CodingLabPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const requestedProblemId = searchParams.get('problemId');
  const requestedTopicId = searchParams.get('topicId');
  const requestedCourseId = searchParams.get('courseId');
  const returnTimerRef = useRef<number | null>(null);

  const [dryRun, setDryRun] = useState<CodingDryRunResult | null>(null);
  const [dryRunning, setDryRunning] = useState(false);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);
  const [returnTo, setReturnTo] = useState<string>('/student/my-learning');
  const [scopeToTopic, setScopeToTopic] = useState<boolean>(
    Boolean(requestedTopicId || requestedProblemId),
  );
  const [courseFilter, setCourseFilter] = useState<string>(requestedCourseId || 'all');

  useEffect(
    () => () => {
      if (returnTimerRef.current !== null) window.clearTimeout(returnTimerRef.current);
    },
    [],
  );

  const [problems, setProblems] = useState<CodingProblem[]>([]);
  const [submissions, setSubmissions] = useState<CodingSubmission[]>([]);
  const [selected, setSelected] = useState<CodingProblem | null>(null);
  const [language, setLanguage] = useState<CodingLanguage>('python');
  const [code, setCode] = useState('');
  const [topicFilter, setTopicFilter] = useState('all');

  const [sqlTerminalResult, setSqlTerminalResult] = useState<SqlTerminalResponse | null>(null);
  const [runningSql, setRunningSql] = useState(false);

  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [hintLoading, setHintLoading] = useState(false);
  const [lastResult, setLastResult] = useState<CodingSubmission | null>(null);
  const [showReferenceSolution, setShowReferenceSolution] = useState(false);
  const [hintText, setHintText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draftsRef = useRef<Record<string, string>>({});

  const pickDefaultLanguage = (p: CodingProblem): CodingLanguage => {
    if (p.problem_mode === 'sql') return 'sql';
    const supported =
      p.supported_languages && p.supported_languages.length > 0
        ? p.supported_languages
        : ALL_LANGUAGES.filter((l) => l !== 'sql');
    return supported.includes('python') ? 'python' : supported[0];
  };

  const getStarterOrDraft = (p: CodingProblem, lang: CodingLanguage): string => {
    const key = `${p.id}:${lang}`;
    if (draftsRef.current[key] !== undefined) {
      return draftsRef.current[key];
    }
    return p.starter_code?.[lang] || DEFAULT_STARTER_CODE[lang] || '';
  };

  const applyProblemSelection = (p: CodingProblem) => {
    if (selected) {
      draftsRef.current[`${selected.id}:${language}`] = code;
    }
    if (returnTimerRef.current !== null) {
      window.clearTimeout(returnTimerRef.current);
      returnTimerRef.current = null;
    }
    const defaultLang = pickDefaultLanguage(p);
    setSelected(p);
    setLanguage(defaultLang);
    setCode(getStarterOrDraft(p, defaultLang));
    setSubmittedNotice(null);
    setLastResult(null);
    setDryRun(null);
    setShowReferenceSolution(false);
    setSqlTerminalResult(null);
    setHintText(null);
    setError(null);
  };

  useEffect(() => {
    setScopeToTopic(Boolean(requestedTopicId || requestedProblemId));
    setCourseFilter(requestedCourseId || 'all');
  }, [requestedProblemId, requestedTopicId, requestedCourseId]);

  useEffect(() => {
    const loadAll = async () => {
      setLoading(true);
      setError(null);
      try {
        const [probs, subs] = await Promise.all([fetchCodingProblems(), fetchCodingSubmissions()]);
        setProblems(probs);
        setSubmissions(subs);
        if (probs.length > 0) {
          const initial =
            (requestedProblemId && probs.find((p) => p.id === requestedProblemId)) ||
            (requestedTopicId && probs.find((p) => p.topic_id === requestedTopicId)) ||
            (requestedCourseId && probs.find((p) => p.course_id === requestedCourseId)) ||
            probs[0];
          applyProblemSelection(initial);
        }
      } catch (err) {
        setError(extractApiError(err, 'Unable to load Coding Lab problems.'));
      } finally {
        setLoading(false);
      }
    };
    loadAll();
  }, [requestedProblemId, requestedTopicId, requestedCourseId]);

  const handleLanguageChange = (lang: CodingLanguage) => {
    if (selected) {
      draftsRef.current[`${selected.id}:${language}`] = code;
    }
    setLanguage(lang);
    if (selected) {
      setCode(getStarterOrDraft(selected, lang));
    }
    setLastResult(null);
    setDryRun(null);
    setShowReferenceSolution(false);
  };

  const handleResetStarter = () => {
    if (!selected) return;
    const starter = selected.starter_code?.[language] || DEFAULT_STARTER_CODE[language] || '';
    draftsRef.current[`${selected.id}:${language}`] = starter;
    setCode(starter);
  };

  const handleCodeChange = (nextCode: string, proctorCtx: ProctorRuntimeContext) => {
    const burst = detectCodingPasteBurst(code, nextCode, 110);
    if (burst.suspicious) {
      void proctorCtx.reportCustomViolation(
        'coding_paste_burst',
        `Large external code injection (+${burst.addedChars} chars / +${burst.lineDelta} lines) detected in editor.`,
      );
    }
    if (selected) {
      draftsRef.current[`${selected.id}:${language}`] = nextCode;
    }
    setCode(nextCode);
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const updated = `${code.slice(0, start)}  ${code.slice(end)}`;
      if (selected) {
        draftsRef.current[`${selected.id}:${language}`] = updated;
      }
      setCode(updated);
      window.requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  const handleRunSqlTerminal = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? code).trim();
    if (!q) return;
    setRunningSql(true);
    setError(null);
    try {
      const res = await runSqlTerminal({
        query: q,
        problem_id: selected?.id,
      });
      setSqlTerminalResult(res);
    } catch (err) {
      setError(extractApiError(err, 'SQL terminal execution failed.'));
    } finally {
      setRunningSql(false);
    }
  };

  const handleRunCode = async (proctorCtx: ProctorRuntimeContext) => {
    if (!selected) return;
    setDryRunning(true);
    setError(null);
    try {
      if (language === 'sql') {
        await handleRunSqlTerminal(code);
      }
      const res = await runCodingSamples(selected.id, { language, code });
      setDryRun(res);
    } catch (err) {
      const msg = extractApiError(err, 'Code execution failed.');
      if (msg.toLowerCase().includes('proctoring') || msg.toLowerCase().includes('locked')) {
        proctorCtx.markExternallyLocked(msg);
        return;
      }
      setError(msg);
    } finally {
      setDryRunning(false);
    }
  };

  const handleRun = async (proctorCtx: ProctorRuntimeContext) => {
    if (!selected) return;
    setRunning(true);
    setError(null);
    try {
      const sub = await submitCodingSolution(selected.id, {
        language,
        code,
        proctoring_session_id: proctorCtx.proctoringSessionId,
      });
      setLastResult(sub);
      setSubmissions((prev) => [sub, ...prev]);
      setDryRun(null);
      const target = selected.course_id ? `/student/courses/${selected.course_id}` : '/student/my-learning';
      setReturnTo(target);
      if (sub.passed_all) {
        // Passed all test cases: release camera/mic/fullscreen and allow student to review or return.
        await proctorCtx.finishProctoring();
        setSubmittedNotice(
          `Assessment passed (${sub.passed_count}/${sub.total_cases} cases · ${sub.pass_percentage}%). Camera and microphone are now off.`,
        );
        if (returnTimerRef.current !== null) window.clearTimeout(returnTimerRef.current);
        returnTimerRef.current = window.setTimeout(() => navigate(target), 4500);
      } else {
        setSubmittedNotice(null);
      }
    } catch (err) {
      const msg = extractApiError(err, 'Code execution failed.');
      if (msg.toLowerCase().includes('proctoring') || msg.toLowerCase().includes('locked')) {
        proctorCtx.markExternallyLocked(msg);
        return;
      }
      setError(msg);
    } finally {
      setRunning(false);
    }
  };

  const handleHint = async () => {
    if (!selected) return;
    setHintLoading(true);
    try {
      const res = await requestCodingHint(selected.id, { language, code });
      setHintText(`${res.hint} (${res.source})`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load coding hint.'));
    } finally {
      setHintLoading(false);
    }
  };

  const solvedIds = new Set(submissions.filter((s) => s.passed_all).map((s) => s.problem_id));
  const focusTopicId = requestedTopicId || (scopeToTopic ? selected?.topic_id || null : null);
  const topics = Array.from(new Set(problems.map((p) => p.topic)));
  const coursesList = Array.from(
    new Map(
      problems
        .filter((p) => p.course_id && p.course_title)
        .map((p) => [p.course_id as string, p.course_title as string]),
    ).entries(),
  );

  const visibleProblems = problems.filter((p) => {
    if (scopeToTopic && focusTopicId) {
      return p.topic_id === focusTopicId;
    }
    if (scopeToTopic && requestedProblemId) {
      return p.id === requestedProblemId;
    }
    if (courseFilter !== 'all' && p.course_id !== courseFilter) return false;
    if (topicFilter !== 'all' && p.topic !== topicFilter) return false;
    return true;
  });

  const groupedByCourseTopic: Array<{ key: string; courseLabel: string; topicLabel: string; items: CodingProblem[] }> = [];
  const groupMap = new Map<string, number>();
  for (const p of visibleProblems) {
    const cLabel = p.course_title || 'General Algorithms & Practice';
    const tLabel = p.topic_title || p.topic || 'Core Topic';
    const key = `${cLabel}::${tLabel}`;
    const existingIdx = groupMap.get(key);
    if (existingIdx !== undefined) {
      groupedByCourseTopic[existingIdx].items.push(p);
    } else {
      groupMap.set(key, groupedByCourseTopic.length);
      groupedByCourseTopic.push({ key, courseLabel: cLabel, topicLabel: tLabel, items: [p] });
    }
  }
  const stats = summarizeCodingStats(submissions);
  const problemHistory = selected
    ? submissions.filter((s) => s.problem_id === selected.id).slice(0, 6)
    : [];

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="surface-card rounded-2xl p-6 h-28 animate-pulse" />
        <div className="surface-card rounded-2xl p-6 h-96 animate-pulse" />
      </div>
    );
  }

  const supportedForSelected: CodingLanguage[] =
    selected?.supported_languages && selected.supported_languages.length > 0
      ? selected.supported_languages
      : ALL_LANGUAGES;
  const isSqlMode = language === 'sql' || selected?.problem_mode === 'sql';

  return (
    <div className="space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-medium ui-text-cyan flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>
              AI Proctored Coding Lab · C · C++ · Java · JavaScript · Python · React · SQL Terminal
            </span>
          </div>
          <h1 className="font-display text-2xl font-bold">
            {selected ? selected.title : 'Multi-Language & Database Coding Lab'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono-tabular">
          <div>
            <span className="ui-text-muted">Solved: </span>
            <span className="font-bold">{stats.solvedCount} problems</span>
          </div>
          <div>
            <span className="ui-text-muted">Pass Rate: </span>
            <span className="font-bold">{stats.passRate}%</span>
          </div>
        </div>
      </section>

      <AssessmentProctorShell
        assessmentType="coding_lab"
        assessmentTitle={selected ? `Proctored Lab: ${selected.title}` : 'Proctored Multi-Language & SQL Lab'}
        referenceId={selected?.id}
        courseId={selected?.course_id || undefined}
        courseTitle={selected?.course_title}
        allowEditorInput
        subtitle="Camera + AI monitoring, external paste burst guard, and fullscreen focus tracking are active."
        durationMinutes={45}
      >
        {(proctorCtx) => (
          <div className="space-y-5">
            {error && (
              <div
                role="alert"
                className="surface-card rounded-xl p-4 text-xs text-red-400 border border-red-800"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <aside className="xl:col-span-4 space-y-4">
                <div className="surface-card rounded-2xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-base font-semibold whitespace-nowrap shrink-0">
                      {scopeToTopic && (focusTopicId || requestedProblemId) ? 'Topic Coding Challenge' : 'Lab Problems'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setScopeToTopic((prev) => !prev)}
                      className="ui-btn-outline px-2.5 py-1 text-[11px] font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      {scopeToTopic && (focusTopicId || requestedProblemId)
                        ? 'Show All Lab Problems'
                        : 'Focus Current Topic'}
                    </button>
                  </div>

                  {scopeToTopic && selected && (
                    <div className="surface-subtle rounded-xl px-3 py-2 text-[11px] space-y-0.5">
                      <div className="font-semibold ui-text-cyan truncate">
                        {selected.course_title || 'Focused Curriculum Track'}
                      </div>
                      <div className="ui-text-secondary truncate">
                        Topic: {selected.topic_title || selected.topic} ({visibleProblems.length}{' '}
                        {visibleProblems.length === 1 ? 'problem' : 'problems'})
                      </div>
                    </div>
                  )}

                  {!scopeToTopic && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {coursesList.length > 0 && (
                        <select
                          value={courseFilter}
                          onChange={(e) => setCourseFilter(e.target.value)}
                          aria-label="Filter problems by course"
                          className="ui-field text-xs px-2.5 py-1.5 rounded-lg outline-none"
                        >
                          <option value="all">All Courses</option>
                          {coursesList.map(([cid, ctitle]) => (
                            <option key={cid} value={cid}>
                              {ctitle}
                            </option>
                          ))}
                        </select>
                      )}
                      <select
                        value={topicFilter}
                        onChange={(e) => setTopicFilter(e.target.value)}
                        aria-label="Filter problems by topic"
                        className="ui-field text-xs px-2.5 py-1.5 rounded-lg outline-none"
                      >
                        <option value="all">All Topics</option>
                        {topics.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                    {groupedByCourseTopic.map((group) => (
                      <div key={group.key} className="space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider ui-text-muted pt-1 border-t border-[var(--border-hairline)] first:border-t-0">
                          {group.courseLabel} · {group.topicLabel}
                        </div>
                        <div className="divide-y">
                          {group.items.map((p) => {
                            const active = selected?.id === p.id;
                            const isSolved = solvedIds.has(p.id);
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => applyProblemSelection(p)}
                                className="w-full text-left py-2 cursor-pointer transition-colors"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className={`text-xs font-semibold flex items-center gap-1.5 ${
                                      active ? 'coding-lab__problem-title--active' : 'coding-lab__problem-title'
                                    }`}
                                  >
                                    {isSolved && (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                    )}
                                    <span>{p.title}</span>
                                  </span>
                                  {p.scope === 'module' && (
                                    <span className="coding-lab__mode-badge">
                                      Checkpoint
                                    </span>
                                  )}
                                  {p.problem_mode === 'sql' && (
                                    <span className="coding-lab__mode-badge coding-lab__mode-badge--sql">
                                      SQL DB
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] mt-0.5 ui-text-muted">
                                  {p.difficulty} · {p.marks ?? 100} pts
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    {groupedByCourseTopic.length === 0 && (
                      <p className="text-xs ui-text-muted py-2">No coding problems match the current filter.</p>
                    )}
                  </div>
                </div>

                {selected && (
                  <div className="surface-card proctor-no-copy rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-semibold">{selected.title}</h3>
                      <span className="text-[11px] font-mono-tabular ui-text-muted">
                        {selected.marks ?? 100} Marks
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed ui-text-secondary whitespace-pre-line">
                      {selected.description}
                    </p>
                    {selected.input_format && (
                      <div className="text-[11px] ui-text-secondary">
                        <span className="font-semibold ui-text-primary">Input: </span>
                        {selected.input_format}
                      </div>
                    )}
                    {selected.output_format && (
                      <div className="text-[11px] ui-text-secondary">
                        <span className="font-semibold ui-text-primary">Output: </span>
                        {selected.output_format}
                      </div>
                    )}
                    <div className="text-[11px] font-mono-tabular ui-text-muted">
                      Constraints: {formatConstraintsText(selected.constraints) || 'Time limit: 3s'}
                    </div>

                    {selected.copyright_owner && (
                      <div className="text-[11px] ui-text-muted flex items-center gap-1.5 pt-1">
                        <Scale className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          © {selected.copyright_owner} · {selected.license_type || 'Institutional License'}
                        </span>
                      </div>
                    )}

                    {isSqlMode && selected.sql_schema && (
                      <div className="space-y-1.5 pt-2 border-t border-[var(--border-hairline)]">
                        <div className="text-xs font-semibold flex items-center gap-1.5">
                          <Database className="w-3.5 h-3.5 ui-text-cyan" />
                          <span>Database Schema Reference</span>
                        </div>
                        <pre className="coding-lab__schema-box text-[11px] font-mono-tabular p-3 rounded-lg overflow-x-auto">
                          {selected.sql_schema}
                        </pre>
                      </div>
                    )}

                    <div className="space-y-2 pt-2">
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                        <span>Sample Test Cases</span>
                        {(selected.hidden_cases_count ?? 0) > 0 && (
                          <span className="text-[10px] font-normal ui-text-muted">
                            +{selected.hidden_cases_count} hidden grading{' '}
                            {selected.hidden_cases_count === 1 ? 'case' : 'cases'}
                          </span>
                        )}
                      </div>
                      {(selected.test_cases || []).length === 0 ? (
                        <div className="surface-subtle rounded-lg p-2.5 text-xs ui-text-muted">
                          No visible sample test cases configured.
                        </div>
                      ) : (
                        (selected.test_cases || []).map((tc, i) => (
                          <div
                            key={i}
                            className="surface-subtle rounded-lg p-2.5 text-xs font-mono-tabular space-y-1"
                          >
                            <div>
                              <span className="ui-text-muted">In:</span>{' '}
                              {String(tc.input || '').replace(/\n/g, ' | ') || '(empty)'}
                            </div>
                            <div>
                              <span className="ui-text-muted">Expected:</span> {tc.expected_output}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </aside>

              <section className="xl:col-span-8 space-y-4">
                <div className="surface-card rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {supportedForSelected.map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => handleLanguageChange(lang)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap ${
                            language === lang ? 'coding-lab__lang-btn--active' : 'coding-lab__lang-btn'
                          }`}
                        >
                          {LANGUAGE_META[lang]?.label || lang}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-3 text-[11px] font-mono-tabular ui-text-muted">
                      <span>Runtime: {LANGUAGE_META[language]?.engine || language}</span>
                      <button
                        type="button"
                        onClick={handleResetStarter}
                        disabled={!selected || Boolean(submittedNotice)}
                        className="hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Starter</span>
                      </button>
                    </div>
                  </div>

                  <textarea
                    value={code}
                    onChange={(e) => handleCodeChange(e.target.value, proctorCtx)}
                    onKeyDown={handleEditorKeyDown}
                    onDrop={(e) => e.preventDefault()}
                    rows={isSqlMode ? 8 : 13}
                    aria-label="Code and SQL query editor"
                    spellCheck={false}
                    className="ui-field w-full p-4 rounded-xl font-mono-tabular text-xs leading-relaxed outline-none"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleHint}
                        disabled={hintLoading || !selected}
                        className="ui-btn-outline px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Lightbulb className="w-3.5 h-3.5" />
                        <span>{hintLoading ? 'Generating...' : 'Guidance Hint'}</span>
                      </button>

                      {isSqlMode && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRunSqlTerminal('.tables')}
                            disabled={runningSql}
                            className="ui-btn-outline px-3 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Table2 className="w-3.5 h-3.5" />
                            <span>.tables</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRunSqlTerminal('.schema')}
                            disabled={runningSql}
                            className="ui-btn-outline px-3 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Database className="w-3.5 h-3.5" />
                            <span>.schema</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRunSqlTerminal()}
                            disabled={runningSql}
                            className="ui-btn-primary px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Terminal className="w-3.5 h-3.5" />
                            <span>{runningSql ? 'Executing...' : 'Run in SQL Terminal'}</span>
                          </button>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleRunCode(proctorCtx)}
                        disabled={dryRunning || running || !selected || Boolean(submittedNotice)}
                        className="ui-btn-primary px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                      >
                        {dryRunning ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        <span>{dryRunning ? 'Running...' : 'Run Code'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRun(proctorCtx)}
                        disabled={running || dryRunning || !selected || Boolean(submittedNotice)}
                        className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                      >
                        {running ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>{running ? 'Submitting...' : 'Submit Assessment'}</span>
                      </button>
                    </div>
                  </div>

                  {submittedNotice && (
                    <div
                      role="status"
                      className="rounded-xl p-3.5 text-xs border border-emerald-800 bg-emerald-950/40 text-emerald-200 flex flex-wrap items-center justify-between gap-3"
                    >
                      <span>{submittedNotice}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (returnTimerRef.current !== null) {
                              window.clearTimeout(returnTimerRef.current);
                              returnTimerRef.current = null;
                            }
                          }}
                          className="ui-btn-outline px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Stay on Results
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(returnTo)}
                          className="ui-btn-outline px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Return to Course
                        </button>
                      </div>
                    </div>
                  )}

                  {dryRun && !submittedNotice && (
                    <div className="space-y-2 pt-3 border-t border-[var(--border-hairline)]">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
                        <span className="flex items-center gap-2">
                          {dryRun.passed_all ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <XCircle className="w-4 h-4 text-amber-400" />
                          )}
                          Sample Run: {dryRun.passed_count}/{dryRun.total_cases} passed · not submitted yet
                        </span>
                        <span className="text-xs font-mono-tabular ui-text-muted">{dryRun.runtime_ms}ms</span>
                      </div>
                      {dryRun.test_results.map((tr) => (
                        <div
                          key={tr.case_number}
                          className="surface-subtle rounded-lg p-2.5 text-xs font-mono-tabular space-y-0.5"
                        >
                          <div className={tr.passed ? 'text-emerald-400' : 'text-red-400'}>
                            Case {tr.case_number}: {tr.passed ? 'Passed' : 'Failed'}
                          </div>
                          <div><span className="ui-text-muted">In:</span> {tr.input.replace(/\n/g, ' | ')}</div>
                          <div><span className="ui-text-muted">Expected:</span> {tr.expected_output}</div>
                          <div><span className="ui-text-muted">Actual:</span> {tr.actual_output}</div>
                          {tr.stderr && <div className="text-rose-300 whitespace-pre-wrap">{tr.stderr}</div>}
                        </div>
                      ))}
                      <p className="text-[11px] ui-text-muted">
                        Run Code only tests the sample cases. Use Submit Assessment to grade all cases and finish.
                      </p>
                    </div>
                  )}

                  {hintText && (
                    <div className="surface-subtle rounded-xl p-3.5 text-xs leading-relaxed">
                      <span className="font-semibold">Hint: </span>
                      {hintText}
                    </div>
                  )}

                  {isSqlMode && sqlTerminalResult && (
                    <div className="coding-lab__sql-terminal rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between text-xs font-mono-tabular">
                        <span className="flex items-center gap-1.5 font-semibold text-emerald-400">
                          <Terminal className="w-3.5 h-3.5" />
                          Database Terminal Output ({sqlTerminalResult.row_count} rows ·{' '}
                          {sqlTerminalResult.execution_ms}ms)
                        </span>
                        {sqlTerminalResult.tables && sqlTerminalResult.tables.length > 0 && (
                          <span className="text-slate-300">
                            Tables: {sqlTerminalResult.tables.map((t) => t.name).join(', ')}
                          </span>
                        )}
                      </div>

                      {!sqlTerminalResult.ok ? (
                        <pre className="text-xs font-mono-tabular text-rose-300 whitespace-pre-wrap">
                          {sqlTerminalResult.error || 'SQL execution failed.'}
                        </pre>
                      ) : sqlTerminalResult.columns.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs font-mono-tabular border-collapse">
                            <thead>
                              <tr className="border-b border-slate-700 text-cyan-300">
                                {sqlTerminalResult.columns.map((col) => (
                                  <th key={col} className="py-1.5 px-2.5">
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {sqlTerminalResult.rows.map((row, rIdx) => (
                                <tr key={rIdx} className="border-b border-slate-800 text-slate-100">
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx} className="py-1.5 px-2.5">
                                      {cell === null ? 'NULL' : String(cell)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <pre className="text-xs font-mono-tabular text-slate-200 whitespace-pre-wrap">
                          Statement executed successfully (0 rows returned).
                        </pre>
                      )}
                    </div>
                  )}

                  {lastResult && (
                    <div className="space-y-4 pt-3 border-t border-[var(--border-hairline)]">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
                        <span className="flex items-center gap-2">
                          {lastResult.passed_all ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <XCircle className="w-4 h-4 text-red-400" />
                          )}
                          Evaluation: {lastResult.passed_count}/{lastResult.total_cases} Passed (
                          {lastResult.pass_percentage}%) · Marks: {lastResult.marks_obtained ?? 0}/
                          {lastResult.total_marks ?? selected?.marks ?? 10}
                        </span>
                        <span className="text-xs font-mono-tabular ui-text-muted">
                          Runtime: {lastResult.runtime_ms}ms
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {lastResult.test_results.map((tr) => (
                          <div key={tr.case_number} className="surface-subtle rounded-xl p-3 text-xs space-y-1">
                            <div className="flex items-center justify-between font-semibold">
                              <span>
                                Case #{tr.case_number} {tr.is_hidden ? '(Hidden)' : ''}
                              </span>
                              {tr.passed ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                              ) : (
                                <XCircle className="w-4 h-4 text-red-400" />
                              )}
                            </div>
                            {!tr.is_hidden && (
                              <div className="font-mono-tabular text-[11px] ui-text-muted space-y-0.5">
                                <div>Expected: {tr.expected_output}</div>
                                <div>Actual: {tr.actual_output || tr.stderr || '(empty)'}</div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      {lastResult.improvement_suggestions && lastResult.improvement_suggestions.length > 0 && (
                        <div className="surface-subtle rounded-xl p-3.5 text-xs space-y-1">
                          <div className="font-semibold">Optimization &amp; Code Quality Feedback</div>
                          <ul className="list-disc pl-4 ui-text-secondary space-y-0.5">
                            {lastResult.improvement_suggestions.map((sg, idx) => (
                              <li key={idx}>{sg}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {(lastResult.reference_solution || lastResult.solution_explanation) && (
                        <div className="space-y-2">
                          <button
                            type="button"
                            onClick={() => setShowReferenceSolution((v) => !v)}
                            className="ui-btn-outline px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>
                              {showReferenceSolution
                                ? 'Hide Reference Solution'
                                : 'View Reference Solution & Explanation'}
                            </span>
                          </button>

                          {showReferenceSolution && (
                            <div className="surface-subtle rounded-xl p-4 space-y-2 text-xs">
                              {lastResult.solution_explanation && (
                                <p className="ui-text-secondary">{lastResult.solution_explanation}</p>
                              )}
                              {lastResult.reference_solution && (
                                <pre className="coding-lab__schema-box p-3 rounded-lg font-mono-tabular overflow-x-auto">
                                  {lastResult.reference_solution}
                                </pre>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {lastResult.passed_all && selected?.course_id && (
                        <div className="pt-1 flex justify-end">
                          <Link
                            to={`/student/courses/${selected.course_id}`}
                            onClick={() => {
                              proctorCtx.finishProctoring();
                            }}
                            className="ui-btn-outline px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Lab Completed · Return to Course Progression</span>
                          </Link>
                        </div>
                      )}
                    </div>
                  )}

                  {problemHistory.length > 0 && (
                    <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
                      <div className="text-xs font-semibold flex items-center gap-1.5 ui-text-muted">
                        <History className="w-3.5 h-3.5" />
                        <span>Submission History ({selected?.title})</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {problemHistory.map((sub) => (
                          <div key={sub.id} className="surface-subtle rounded-lg p-2.5 flex items-center justify-between gap-2">
                            <span className="font-mono-tabular">
                              {sub.language.toUpperCase()} · {sub.passed_count}/{sub.total_cases} ({sub.pass_percentage}%)
                            </span>
                            <span className={sub.invalidated ? 'text-red-400' : 'ui-text-muted'}>
                              {sub.invalidated ? 'Invalidated' : formatShortDate(sub.created_at)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}
      </AssessmentProctorShell>
    </div>
  );
}
