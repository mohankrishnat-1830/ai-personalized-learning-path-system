import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Eye,
  History,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  fetchQuizForAttempt,
  fetchQuizResultDetail,
  fetchQuizResults,
  submitQuizAttempt,
} from '../../api/lmsApi';
import { extractApiError } from '../../api/client';
import type {
  Quiz,
  QuizQuestion,
  QuizResultHistoryItem,
  QuizSubmissionResult,
} from '../../types/lms';
import { summarizeQuizNavigator } from '../../utils/lms';
import { formatShortDate } from '../../utils/validation';
import {
  AssessmentProctorShell,
  type ProctorRuntimeContext,
} from '../../components/AssessmentProctorShell';
import './QuizRunnerPage.css';

export function QuizRunnerPage() {
  const { quizId = '' } = useParams();
  const navigate = useNavigate();
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [markedForReview, setMarkedForReview] = useState<Record<string, boolean>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [pastAttempts, setPastAttempts] = useState<QuizResultHistoryItem[]>([]);
  const [reviewedAttempt, setReviewedAttempt] = useState<QuizResultHistoryItem | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const [result, setResult] = useState<QuizSubmissionResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startedAtRef = useRef<number>(Date.now());

  const loadQuiz = useCallback(async () => {
    if (!quizId) return;
    setLoading(true);
    setError(null);
    try {
      const [payload, hist] = await Promise.all([
        fetchQuizForAttempt(quizId),
        fetchQuizResults().catch(() => []),
      ]);
      setQuiz(payload.quiz);
      setQuestions(payload.questions);
      setPastAttempts(hist.filter((h: QuizResultHistoryItem) => h.quiz_id === quizId));
      setCurrentIdx(0);
      startedAtRef.current = Date.now();
    } catch (err) {
      setError(extractApiError(err, 'Unable to load quiz questions.'));
    } finally {
      setLoading(false);
    }
  }, [quizId]);

  useEffect(() => {
    loadQuiz();
  }, [loadQuiz]);

  const handleOpenPastAttempt = async (resultId: string) => {
    try {
      const detail = await fetchQuizResultDetail(resultId);
      setReviewedAttempt(detail);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load attempt details.'));
    }
  };

  const handleSubmit = async (proctorCtx: ProctorRuntimeContext) => {
    if (!quizId || questions.length === 0) return;
    setError(null);
    setSubmitting(true);
    const elapsedSeconds = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    try {
      const evaluated = await submitQuizAttempt(quizId, {
        answers,
        time_spent_seconds: elapsedSeconds,
        proctoring_session_id: proctorCtx.proctoringSessionId,
      });
      await proctorCtx.finishProctoring();
      setPreviewOpen(false);
      setResult(evaluated);
    } catch (err) {
      const msg = extractApiError(err, 'Unable to submit quiz answers.');
      if (msg.toLowerCase().includes('proctoring') || msg.toLowerCase().includes('locked')) {
        proctorCtx.markExternallyLocked(msg);
        return;
      }
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="surface-card rounded-2xl p-6 h-32 animate-pulse" />
        <div className="surface-card rounded-2xl p-6 h-72 animate-pulse" />
      </div>
    );
  }

  if (!quiz) {
    return (
      <div className="surface-card rounded-2xl p-8 max-w-xl space-y-4">
        <div className="flex items-start gap-2.5 text-red-400 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{error || 'Quiz not found.'}</span>
        </div>
        <Link
          to="/student/my-learning"
          className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ui-text-accent"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to My Learning</span>
        </Link>
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="surface-card rounded-2xl p-8 text-center max-w-xl space-y-3">
        <div className="text-sm font-semibold">No questions added to this quiz yet</div>
        <p className="text-xs ui-text-muted">
          An instructor or manager can add multiple-choice questions in the Admin Quiz Bank.
        </p>
        <Link
          to={`/student/courses/${quiz.course_id}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ui-text-accent"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Return to Course</span>
        </Link>
      </div>
    );
  }

  if (result) {
    const passed = result.passed ?? result.accuracy >= (result.passing_score ?? quiz.passing_score ?? 60);
    return (
      <div className="space-y-6 max-w-4xl proctor-no-copy">
        <section className="enterprise-hero-gradient rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="text-xs font-medium ui-text-cyan flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>
                Proctored Quiz Evaluation · {quiz.scope === 'module' ? 'Module Assessment' : 'Topic Quiz'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-2xl font-bold">
                Score: <span className="font-mono-tabular">{result.marks_obtained ?? result.score}/{result.total_marks}</span>
              </h2>
              <span className={`text-xs font-semibold ${passed ? 'text-emerald-400' : 'text-amber-400'}`}>
                {passed ? 'Passed' : 'Revision Recommended'} ({result.accuracy}% · Pass Mark {result.passing_score ?? 60}%)
              </span>
            </div>
            <p className="text-xs ui-text-secondary">
              {result.correct_count} of {result.total_questions} questions answered correctly.
              {result.performance_summary ? ` ${result.performance_summary}` : ''}
            </p>
            {result.weak_topics_identified && result.weak_topics_identified.length > 0 && (
              <div className="text-xs text-amber-300">
                Focus areas flagged: {result.weak_topics_identified.join(', ')}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {result.next_coding_problem_id && (
              <Link
                to={`/student/coding-lab?courseId=${quiz.course_id}${quiz.topic_id ? `&topicId=${quiz.topic_id}` : ''}&problemId=${result.next_coding_problem_id}`}
                className="gradient-accent-btn px-4 py-2.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Code2 className="w-4 h-4" />
                <span>Proceed to Topic Coding Lab</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
            <Link
              to={`/student/courses/${quiz.course_id}`}
              className="ui-btn-outline px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              Back to Course
            </Link>
          </div>
        </section>

        <section className="space-y-4 proctor-no-copy">
          <h3 className="font-display text-lg font-semibold">Detailed Answer Breakdown</h3>
          {result.breakdown.map((item, idx) => (
            <article key={item.question_id} className="surface-card rounded-2xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="text-sm font-semibold">
                  {idx + 1}. {item.prompt}
                </div>
                <span
                  className={`text-xs font-semibold inline-flex items-center gap-1 shrink-0 font-mono-tabular ${
                    item.is_correct ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {item.is_correct ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                  <span>
                    {item.is_correct ? `+${item.marks_obtained ?? item.marks} pts` : '0 pts'}
                  </span>
                </span>
              </div>

              <div className="text-xs space-y-1">
                <div>
                  <span className="ui-text-muted">Your Answer: </span>
                  <span className="font-medium">
                    {item.selected_option_index >= 0 ? item.options[item.selected_option_index] : 'Not answered'}
                  </span>
                </div>
                {!item.is_correct && (
                  <div>
                    <span className="ui-text-muted">Correct Answer: </span>
                    <span className="font-semibold text-emerald-400">
                      {item.options[item.correct_option_index]}
                    </span>
                  </div>
                )}
                {item.explanation && (
                  <p className="pt-1 leading-relaxed ui-text-secondary">
                    Explanation: {item.explanation}
                  </p>
                )}
              </div>
            </article>
          ))}
        </section>
      </div>
    );
  }

  const navSummary = summarizeQuizNavigator(questions, answers, markedForReview);
  const activeQuestion = questions[Math.min(currentIdx, questions.length - 1)];
  const activeAnswered = typeof answers[activeQuestion.id] === 'number';
  const activeReviewed = Boolean(markedForReview[activeQuestion.id]);
  const activeMarks = Number(activeQuestion.marks ?? 1) || 1;

  return (
    <div className="space-y-4">
      {pastAttempts.length > 0 && (
        <div className="surface-card rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 ui-text-accent" />
            <span>
              You have <strong className="font-mono-tabular">{pastAttempts.length}</strong> prior attempt(s) on this quiz.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="ui-btn-outline px-3 py-1 rounded-lg font-semibold cursor-pointer"
          >
            {showHistory ? 'Hide Past Attempts' : 'Review Past Attempts'}
          </button>
        </div>
      )}

      {showHistory && pastAttempts.length > 0 && (
        <div className="surface-card rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {pastAttempts.map((att) => (
              <button
                key={att.id}
                type="button"
                onClick={() => handleOpenPastAttempt(att.id)}
                className="surface-subtle rounded-xl p-3 text-left text-xs cursor-pointer hover:border-[var(--accent-primary)] space-y-1"
              >
                <div className="flex items-center justify-between font-semibold">
                  <span className="font-mono-tabular">{att.accuracy}% ({att.score}/{att.total_marks})</span>
                  <span className={att.invalidated ? 'text-red-400' : att.passed ? 'ui-text-cyan' : 'text-amber-400'}>
                    {att.invalidated ? 'Invalidated' : att.passed ? 'Passed' : 'Needs Review'}
                  </span>
                </div>
                <div className="ui-text-muted">{formatShortDate(att.created_at)}</div>
              </button>
            ))}
          </div>

          {reviewedAttempt?.breakdown && (
            <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Attempt Breakdown ({reviewedAttempt.accuracy}%)</span>
                <button
                  type="button"
                  onClick={() => setReviewedAttempt(null)}
                  className="ui-text-muted hover:underline cursor-pointer"
                >
                  Close
                </button>
              </div>
              {reviewedAttempt.breakdown.map((b, idx) => (
                <div key={b.question_id} className="surface-subtle rounded-lg p-2.5 text-xs space-y-0.5">
                  <div className="font-semibold">
                    {idx + 1}. {b.prompt}
                  </div>
                  <div className={b.is_correct ? 'text-emerald-400' : 'text-red-400'}>
                    {b.is_correct ? 'Correct' : `Incorrect · Correct: ${b.options[b.correct_option_index]}`}
                  </div>
                  {b.explanation && <div className="ui-text-muted">{b.explanation}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <AssessmentProctorShell
        assessmentType="quiz"
        assessmentTitle={quiz.title}
        referenceId={quiz.id}
        courseId={quiz.course_id}
        subtitle={`${quiz.scope === 'module' ? 'Module Assessment' : 'Topic Quiz'} · ${
          quiz.topic_title || quiz.module_title || 'Curriculum'
        } · ${quiz.difficulty} · ${questions.length} Questions · Pass Mark ${quiz.passing_score ?? 60}%`}
        durationMinutes={quiz.time_limit_minutes || 15}
        onCancel={() => navigate(`/student/courses/${quiz.course_id}`)}
      >
        {(proctorCtx) => (
          <div className="quiz-runner proctor-no-copy space-y-5">
            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-red-800 bg-red-950/50 text-red-200"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="quiz-runner__stats-strip grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="surface-card rounded-xl p-3.5">
                <div className="ui-text-muted text-[11px] font-medium">Attended</div>
                <div className="font-mono-tabular text-xl font-bold text-emerald-400">
                  {navSummary.attendedCount} / {navSummary.totalQuestions}
                </div>
              </div>
              <div className="surface-card rounded-xl p-3.5">
                <div className="ui-text-muted text-[11px] font-medium">Not Attended</div>
                <div className="font-mono-tabular text-xl font-bold">{navSummary.notAttendedCount}</div>
              </div>
              <div className="surface-card rounded-xl p-3.5">
                <div className="ui-text-muted text-[11px] font-medium">Marked for Review</div>
                <div className="font-mono-tabular text-xl font-bold text-amber-400">
                  {navSummary.markedForReviewCount}
                </div>
              </div>
              <div className="surface-card rounded-xl p-3.5">
                <div className="ui-text-muted text-[11px] font-medium">Total Marks</div>
                <div className="font-mono-tabular text-xl font-bold ui-text-accent">
                  {navSummary.totalMarks} pts
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 space-y-4">
                <fieldset className="surface-card rounded-2xl p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-hairline)]">
                    <div className="flex items-center gap-2">
                      <span className="quiz-runner__q-badge font-mono-tabular">
                        Question {currentIdx + 1} of {questions.length}
                      </span>
                      <span className="quiz-runner__marks-badge font-mono-tabular">
                        {activeMarks} {activeMarks === 1 ? 'Mark' : 'Marks'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      {activeReviewed && (
                        <span className="quiz-runner__status-pill quiz-runner__status-pill--review">
                          Marked for Review
                        </span>
                      )}
                      <span
                        className={`quiz-runner__status-pill ${
                          activeAnswered
                            ? 'quiz-runner__status-pill--attended'
                            : 'quiz-runner__status-pill--unattended'
                        }`}
                      >
                        {activeAnswered ? 'Attended' : 'Not Attended'}
                      </span>
                    </div>
                  </div>

                  <legend className="text-base font-semibold leading-relaxed">
                    {activeQuestion.prompt}
                  </legend>

                  <div className="space-y-2.5">
                    {activeQuestion.options.map((opt, optIdx) => {
                      const inputId = `q-${activeQuestion.id}-opt-${optIdx}`;
                      const checked = answers[activeQuestion.id] === optIdx;
                      return (
                        <label
                          key={inputId}
                          htmlFor={inputId}
                          className={`quiz-runner__option flex items-center gap-3 p-3.5 rounded-xl cursor-pointer text-sm ${
                            checked ? 'quiz-runner__option--checked' : ''
                          }`}
                        >
                          <input
                            id={inputId}
                            type="radio"
                            name={`question-${activeQuestion.id}`}
                            checked={checked}
                            onChange={() =>
                              setAnswers((prev) => ({ ...prev, [activeQuestion.id]: optIdx }))
                            }
                            className="accent-blue-600"
                          />
                          <span className="font-mono-tabular text-xs ui-text-muted w-5">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          <span>{opt}</span>
                        </label>
                      );
                    })}
                  </div>

                  <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={currentIdx === 0}
                        onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                        className="ui-btn-outline px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Previous</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setMarkedForReview((prev) => ({
                            ...prev,
                            [activeQuestion.id]: !prev[activeQuestion.id],
                          }))
                        }
                        className={`quiz-runner__review-btn px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          activeReviewed ? 'quiz-runner__review-btn--active' : ''
                        }`}
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        <span>{activeReviewed ? 'Unmark Review' : 'Mark for Review'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={!activeAnswered}
                        onClick={() =>
                          setAnswers((prev) => {
                            const next = { ...prev };
                            delete next[activeQuestion.id];
                            return next;
                          })
                        }
                        className="ui-btn-outline px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Clear</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewOpen(true)}
                        className="ui-btn-outline px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Preview</span>
                      </button>

                      {currentIdx < questions.length - 1 ? (
                        <button
                          type="button"
                          onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                          className="ui-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>Next</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleSubmit(proctorCtx)}
                          className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{submitting ? 'Submitting...' : 'Submit Quiz'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </fieldset>
              </div>

              <aside className="lg:col-span-4 space-y-4">
                <div className="surface-card rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold">Question Navigator</h3>
                    <span className="font-mono-tabular text-[11px] ui-text-muted">
                      {navSummary.attendedCount}/{navSummary.totalQuestions} Answered
                    </span>
                  </div>

                  <div className="grid grid-cols-5 gap-2">
                    {questions.map((q, idx) => {
                      const isAttended = typeof answers[q.id] === 'number';
                      const isReview = Boolean(markedForReview[q.id]);
                      const isCurrent = idx === currentIdx;
                      let stateClass = 'quiz-runner__num-btn--unattended';
                      if (isReview) stateClass = 'quiz-runner__num-btn--review';
                      else if (isAttended) stateClass = 'quiz-runner__num-btn--attended';

                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => setCurrentIdx(idx)}
                          aria-label={`Jump to question ${idx + 1}`}
                          className={`quiz-runner__num-btn font-mono-tabular ${stateClass} ${
                            isCurrent ? 'quiz-runner__num-btn--current' : ''
                          }`}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-3 border-t border-[var(--border-hairline)] grid grid-cols-2 gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <span className="quiz-runner__legend-dot quiz-runner__legend-dot--attended" />
                      <span>Attended ({navSummary.attendedCount})</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="quiz-runner__legend-dot quiz-runner__legend-dot--unattended" />
                      <span>Not Attended ({navSummary.notAttendedCount})</span>
                    </div>
                    <div className="flex items-center gap-1.5 col-span-2">
                      <span className="quiz-runner__legend-dot quiz-runner__legend-dot--review" />
                      <span>Marked for Review ({navSummary.markedForReviewCount})</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPreviewOpen(true)}
                    className="ui-btn-outline w-full py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview All Questions</span>
                  </button>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSubmit(proctorCtx)}
                    className="gradient-accent-btn w-full py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{submitting ? 'Evaluating...' : 'Submit Proctored Quiz'}</span>
                  </button>
                </div>
              </aside>
            </div>

            {previewOpen && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Quiz response preview"
                className="quiz-runner__modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
              >
                <div className="surface-card rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] flex flex-col">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg font-bold">Submission Preview</h3>
                      <p className="text-xs ui-text-muted">
                        Attended: {navSummary.attendedCount} · Not Attended: {navSummary.notAttendedCount} ·
                        Marked for Review: {navSummary.markedForReviewCount}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewOpen(false)}
                      aria-label="Close preview"
                      className="p-1.5 rounded-lg ui-btn-outline cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="overflow-y-auto space-y-2 pr-1">
                    {questions.map((q, idx) => {
                      const ansIdx = answers[q.id];
                      const hasAns = typeof ansIdx === 'number';
                      const isRev = Boolean(markedForReview[q.id]);
                      return (
                        <div
                          key={q.id}
                          className="surface-subtle rounded-xl p-3 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold truncate">
                              Q{idx + 1}. {q.prompt}
                            </div>
                            <div className="ui-text-muted text-[11px] mt-0.5 truncate">
                              {hasAns ? `Selected: ${q.options[ansIdx]}` : 'Not attended yet'}
                              {isRev ? ' · Marked for Review' : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setCurrentIdx(idx);
                              setPreviewOpen(false);
                            }}
                            className="ui-btn-outline px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer shrink-0"
                          >
                            Open
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
                    <button
                      type="button"
                      onClick={() => setPreviewOpen(false)}
                      className="ui-btn-outline px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Continue Reviewing
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleSubmit(proctorCtx)}
                      className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? 'Submitting...' : 'Confirm & Submit Quiz'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </AssessmentProctorShell>
    </div>
  );
}
