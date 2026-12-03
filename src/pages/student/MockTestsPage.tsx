import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  ShieldCheck,
} from 'lucide-react';
import {
  fetchMockAttemptDetail,
  fetchMockTestAttempts,
  fetchMockTests,
  submitMockTestAttempt,
} from '../../api/practiceApi';
import { extractApiError } from '../../api/client';
import type { MockTest, MockTestAttempt } from '../../types/platform';
import { formatShortDate } from '../../utils/validation';
import {
  AssessmentProctorShell,
  type ProctorRuntimeContext,
} from '../../components/AssessmentProctorShell';
import './MockTestsPage.css';

export function MockTestsPage() {
  const [tests, setTests] = useState<MockTest[]>([]);
  const [attempts, setAttempts] = useState<MockTestAttempt[]>([]);
  const [modelFilter, setModelFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [skillFilter, setSkillFilter] = useState('all');

  const [activeTest, setActiveTest] = useState<MockTest | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [startedAtMs, setStartedAtMs] = useState<number>(Date.now());
  const [result, setResult] = useState<MockTestAttempt | null>(null);
  const [reviewedAttempt, setReviewedAttempt] = useState<MockTestAttempt | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [tList, aList] = await Promise.all([fetchMockTests(), fetchMockTestAttempts()]);
      setTests(tList);
      setAttempts(aList);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load mock tests.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const startTest = (test: MockTest) => {
    setActiveTest(test);
    setAnswers({});
    setCurrentIdx(0);
    setResult(null);
    setError(null);
    setStartedAtMs(Date.now());
  };

  const handleReviewPastAttempt = async (attemptId: string) => {
    try {
      const detail = await fetchMockAttemptDetail(attemptId);
      setReviewedAttempt(detail);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load mock attempt breakdown.'));
    }
  };

  const handleSubmit = async (proctorCtx: ProctorRuntimeContext) => {
    if (!activeTest) return;
    setSubmitting(true);
    setError(null);
    try {
      const elapsed = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));
      const attempt = await submitMockTestAttempt(activeTest.id, {
        answers,
        time_spent_seconds: elapsed,
        proctoring_session_id: proctorCtx.proctoringSessionId,
      });
      await proctorCtx.finishProctoring();
      setResult(attempt);
      setAttempts((prev) => [attempt, ...prev]);
    } catch (err) {
      const msg = extractApiError(err, 'Failed to submit mock test.');
      if (msg.toLowerCase().includes('proctoring') || msg.toLowerCase().includes('locked')) {
        proctorCtx.markExternallyLocked(msg);
        return;
      }
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const models = ['all', ...Array.from(new Set(tests.map((t) => t.model_type)))];
  const subjects = ['all', ...Array.from(new Set(tests.map((t) => t.subject)))];
  const difficulties = ['all', ...Array.from(new Set(tests.map((t) => t.difficulty)))];
  const skills = ['all', ...Array.from(new Set(tests.flatMap((t) => t.skills || [])))];

  const visibleTests = tests.filter((t) => {
    if (modelFilter !== 'all' && t.model_type !== modelFilter) return false;
    if (subjectFilter !== 'all' && t.subject !== subjectFilter) return false;
    if (difficultyFilter !== 'all' && t.difficulty !== difficultyFilter) return false;
    if (skillFilter !== 'all' && !(t.skills || []).includes(skillFilter)) return false;
    return true;
  });

  if (loading) {
    return <div className="surface-card rounded-2xl p-6 h-64 animate-pulse" aria-busy="true" />;
  }

  if (activeTest && result) {
    return (
      <div className="space-y-6 max-w-4xl">
        <div className="surface-card rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={() => setActiveTest(null)}
              className="text-xs font-semibold flex items-center gap-1.5 mb-2 cursor-pointer ui-text-accent"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Mock Tests</span>
            </button>
            <h1 className="font-display text-xl font-bold">{activeTest.title}</h1>
          </div>
          <div className="text-right font-mono-tabular">
            <div className="text-2xl font-bold text-emerald-400">
              {result.score}/{result.total_questions} ({result.accuracy}%)
            </div>
            <div className="text-xs ui-text-muted">Time: {result.time_spent_seconds}s</div>
          </div>
        </div>

        <div className="surface-card rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-400" />
            <div>
              <h2 className="font-display text-lg font-bold">Full Question Breakdown</h2>
              <p className="text-xs ui-text-muted">
                Saved to MongoDB with AI proctored integrity verification.
              </p>
            </div>
          </div>

          <div className="divide-y">
            {result.breakdown.map((b, i) => (
              <div key={b.question_id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                <div className="text-sm font-semibold">
                  Q{i + 1}. {b.prompt}
                </div>
                <div className={`text-xs font-semibold ${b.is_correct ? 'text-emerald-400' : 'text-red-400'}`}>
                  {b.is_correct ? 'Correct' : `Incorrect · Correct Answer: ${b.options[b.correct_option_index]}`}
                </div>
                {b.explanation && <p className="text-xs ui-text-muted">{b.explanation}</p>}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (activeTest) {
    const q = activeTest.questions[Math.min(currentIdx, Math.max(0, activeTest.questions.length - 1))];
    const answeredCount = activeTest.questions.filter(
      (item, idx) => typeof answers[item.id || String(idx)] === 'number',
    ).length;

    return (
      <AssessmentProctorShell
        assessmentType="mock_test"
        assessmentTitle={activeTest.title}
        referenceId={activeTest.id}
        subtitle={`${activeTest.model_type} · ${activeTest.subject} · ${activeTest.difficulty}`}
        durationMinutes={activeTest.duration_minutes || 15}
        onCancel={() => setActiveTest(null)}
      >
        {(proctorCtx) => (
          <div className="space-y-4 proctor-no-copy">
            {error && (
              <div className="surface-card rounded-xl p-4 text-xs text-red-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-8 surface-card rounded-2xl p-6 space-y-5">
                {q && (
                  <>
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-hairline)] text-xs">
                      <span className="font-mono-tabular font-bold ui-text-accent">
                        Question {currentIdx + 1} of {activeTest.questions.length}
                      </span>
                      <span className="ui-text-muted font-mono-tabular">
                        {answeredCount}/{activeTest.questions.length} Answered
                      </span>
                    </div>

                    <div className="text-base font-semibold leading-relaxed">{q.prompt}</div>

                    <div className="space-y-2.5">
                      {q.options.map((opt, optIdx) => {
                        const qKey = q.id || String(currentIdx);
                        const checked = answers[qKey] === optIdx;
                        return (
                          <label
                            key={optIdx}
                            className={`mock-tests__option flex items-center gap-3 p-3.5 rounded-xl text-sm cursor-pointer ${
                              checked ? 'mock-tests__option--checked' : ''
                            }`}
                          >
                            <input
                              type="radio"
                              name={`q_${qKey}`}
                              checked={checked}
                              onChange={() => setAnswers((prev) => ({ ...prev, [qKey]: optIdx }))}
                              className="accent-blue-600"
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>

                    <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={currentIdx === 0}
                        onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                        className="ui-btn-outline px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Previous</span>
                      </button>

                      {currentIdx < activeTest.questions.length - 1 ? (
                        <button
                          type="button"
                          onClick={() => setCurrentIdx((i) => Math.min(activeTest.questions.length - 1, i + 1))}
                          className="ui-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>Next</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSubmit(proctorCtx)}
                          disabled={submitting}
                          className="gradient-accent-btn px-5 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                        >
                          {submitting ? 'Submitting...' : 'Submit Proctored Mock'}
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="lg:col-span-4 surface-card rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>Question Palette</span>
                  <span className="font-mono-tabular ui-text-muted">{activeTest.duration_minutes}m</span>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {activeTest.questions.map((item, idx) => {
                    const qKey = item.id || String(idx);
                    const isAnswered = typeof answers[qKey] === 'number';
                    return (
                      <button
                        key={qKey}
                        type="button"
                        onClick={() => setCurrentIdx(idx)}
                        className={`h-8 rounded-lg text-xs font-mono-tabular font-bold border cursor-pointer ${
                          idx === currentIdx
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                            : isAnswered
                              ? 'border-emerald-700 bg-emerald-950/40 text-emerald-300'
                              : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] ui-text-muted'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => handleSubmit(proctorCtx)}
                  disabled={submitting}
                  className="gradient-accent-btn w-full py-2.5 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Evaluating...' : 'Finish & Submit Mock Test'}
                </button>
              </div>
            </div>
          </div>
        )}
      </AssessmentProctorShell>
    );
  }

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold mb-1 ui-text-cyan">
              <ShieldCheck className="w-4 h-4" />
              <span>Proctored Examination Engine · MongoDB Scored</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold">Model-Wise Mock Tests</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {models.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setModelFilter(m)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer capitalize whitespace-nowrap ${
                  modelFilter === m ? 'mock-tests__filter-btn--active' : 'mock-tests__filter-btn'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <select
            aria-label="Filter by subject"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="ui-field px-3 py-2 rounded-lg outline-none"
          >
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s === 'all' ? 'All Subjects' : s}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by difficulty"
            value={difficultyFilter}
            onChange={(e) => setDifficultyFilter(e.target.value)}
            className="ui-field px-3 py-2 rounded-lg outline-none"
          >
            {difficulties.map((d) => (
              <option key={d} value={d}>
                {d === 'all' ? 'All Difficulties' : d}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by skill"
            value={skillFilter}
            onChange={(e) => setSkillFilter(e.target.value)}
            className="ui-field px-3 py-2 rounded-lg outline-none"
          >
            {skills.map((sk) => (
              <option key={sk} value={sk}>
                {sk === 'all' ? 'All Skills' : sk}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {visibleTests.map((t) => (
          <div key={t.id} className="surface-card surface-card-interactive rounded-2xl p-6 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-xs font-medium ui-text-muted">
                {t.model_type} · {t.subject} · {t.difficulty}
              </div>
              <h2 className="font-display text-lg font-semibold">{t.title}</h2>
              {t.skills && t.skills.length > 0 && (
                <div className="text-xs ui-text-secondary">{t.skills.join(' · ')}</div>
              )}
              <div className="text-xs font-mono-tabular ui-text-muted flex items-center gap-2 pt-1">
                <Clock className="w-3.5 h-3.5" />
                <span>{t.question_count} questions · {t.duration_minutes} minutes · Monitored</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => startTest(t)}
              className="gradient-accent-btn self-start px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Start Proctored Mock</span>
            </button>
          </div>
        ))}
      </section>

      <section className="surface-card rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold">Attempt History</h2>
        {attempts.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="text-xs ui-table-head">
                  <th className="py-2 font-semibold">Mock Test</th>
                  <th className="py-2 font-semibold">Model</th>
                  <th className="py-2 font-semibold">Score</th>
                  <th className="py-2 font-semibold">Date</th>
                  <th className="py-2 font-semibold text-right">Review</th>
                </tr>
              </thead>
              <tbody>
                {attempts.map((a) => (
                  <tr key={a.id} className="ui-row-divider">
                    <td className="py-2.5 pr-4 font-medium">{a.mock_test_title}</td>
                    <td className="py-2.5 pr-4 text-xs ui-text-muted">{a.model_type}</td>
                    <td className="py-2.5 pr-4 font-mono-tabular font-semibold">
                      {a.score}/{a.total_questions} ({a.accuracy}%)
                    </td>
                    <td className="py-2.5 pr-4 font-mono-tabular text-xs ui-text-muted">
                      {formatShortDate(a.created_at)}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleReviewPastAttempt(a.id)}
                        className="ui-btn-outline px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs ui-text-muted">No mock test attempts recorded yet.</p>
        )}

        {reviewedAttempt?.breakdown && (
          <div className="pt-4 border-t border-[var(--border-hairline)] space-y-3">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>
                Review: {reviewedAttempt.mock_test_title} ({reviewedAttempt.accuracy}%)
              </span>
              <button
                type="button"
                onClick={() => setReviewedAttempt(null)}
                className="ui-text-muted hover:underline cursor-pointer"
              >
                Close Review
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {reviewedAttempt.breakdown.map((b, idx) => (
                <div key={b.question_id} className="surface-subtle rounded-xl p-3 text-xs space-y-1">
                  <div className="font-semibold">
                    Q{idx + 1}. {b.prompt}
                  </div>
                  <div className={b.is_correct ? 'text-emerald-400' : 'text-red-400'}>
                    {b.is_correct ? 'Correct' : `Incorrect · Answer: ${b.options[b.correct_option_index]}`}
                  </div>
                  {b.explanation && <div className="ui-text-muted">{b.explanation}</div>}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
