import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { fetchAdminCourses } from '../../api/dashboardApi';
import {
  createAdminInterviewQuestion,
  deleteAdminInterviewQuestion,
  deleteAdminInterviewTrigger,
  fetchAdminInterviewQuestions,
  fetchAdminInterviewSessions,
  fetchAdminInterviewTriggers,
  reviewAdminInterviewSession,
  updateAdminInterviewQuestion,
  type AdminInterviewSession,
  type AdminInterviewTrigger,
} from '../../api/practiceApi';
import { extractApiError } from '../../api/client';
import type { CourseItem } from '../../types/auth';
import type { InterviewQuestionItem } from '../../types/platform';
import './AdminInterviewsPage.css';

export function AdminInterviewsPage() {
  const [questions, setQuestions] = useState<InterviewQuestionItem[]>([]);
  const [sessions, setSessions] = useState<AdminInterviewSession[]>([]);
  const [triggers, setTriggers] = useState<AdminInterviewTrigger[]>([]);
  const [courses, setCourses] = useState<CourseItem[]>([]);

  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [category, setCategory] = useState('Technical');
  const [difficulty, setDifficulty] = useState('Intermediate');
  const [keywords, setKeywords] = useState('index, latency, scalability');
  const [courseId, setCourseId] = useState('');
  const [referenceAnswer, setReferenceAnswer] = useState('');

  const [questionSearch, setQuestionSearch] = useState('');
  const [questionCatFilter, setQuestionCatFilter] = useState('all');
  const [sessionStatusFilter, setSessionStatusFilter] = useState('all');
  const [sessionSearch, setSessionSearch] = useState('');

  const [activeReview, setActiveReview] = useState<AdminInterviewSession | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [scoreOverride, setScoreOverride] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [qs, ss, trigs, cs] = await Promise.all([
        fetchAdminInterviewQuestions(),
        fetchAdminInterviewSessions().catch((err) => {
          setError(extractApiError(err, 'Unable to load student interview sessions.'));
          return [] as AdminInterviewSession[];
        }),
        fetchAdminInterviewTriggers().catch(() => [] as AdminInterviewTrigger[]),
        fetchAdminCourses().catch(() => [] as CourseItem[]),
      ]);
      setQuestions(qs);
      setSessions(ss);
      setTriggers(trigs);
      setCourses(cs);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load interview management data.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const resetQuestionForm = () => {
    setEditingQuestionId(null);
    setPrompt('');
    setCategory('Technical');
    setDifficulty('Intermediate');
    setKeywords('index, latency, scalability');
    setCourseId('');
    setReferenceAnswer('');
  };

  const handleStartEditQuestion = (q: InterviewQuestionItem) => {
    const qId = q.id || '';
    if (!qId) return;
    setEditingQuestionId(qId);
    setPrompt(q.prompt || q.question || '');
    setCategory(q.category || 'Technical');
    setDifficulty(q.difficulty || 'Intermediate');
    setKeywords((q.expected_keywords || []).join(', '));
    setCourseId(q.course_id || '');
    setReferenceAnswer(q.reference_answer || '');
    setNotice(null);
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (prompt.trim().length < 8) {
      return setError('Interview prompt must be at least 8 characters.');
    }
    const keywordList = keywords
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);

    setSaving(true);
    try {
      if (editingQuestionId) {
        const updated = await updateAdminInterviewQuestion(editingQuestionId, {
          prompt: prompt.trim(),
          category,
          difficulty,
          expected_keywords: keywordList,
          course_id: courseId || null,
          reference_answer: referenceAnswer.trim(),
        });
        setQuestions((prev) => prev.map((item) => (item.id === editingQuestionId ? updated : item)));
        setNotice('Interview question updated.');
        resetQuestionForm();
      } else {
        const created = await createAdminInterviewQuestion({
          prompt: prompt.trim(),
          category,
          difficulty,
          expected_keywords: keywordList,
          course_id: courseId || null,
          reference_answer: referenceAnswer.trim() || undefined,
        });
        setQuestions((prev) => [created, ...prev]);
        setNotice('Interview question added to bank.');
        resetQuestionForm();
      }
    } catch (err) {
      setError(
        extractApiError(
          err,
          editingQuestionId ? 'Failed to update interview question.' : 'Failed to add interview question.',
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteQuestion = async (q: InterviewQuestionItem) => {
    const qId = q.id;
    if (!qId) return;
    setBusyId(qId);
    setError(null);
    setNotice(null);
    try {
      await deleteAdminInterviewQuestion(qId);
      setQuestions((prev) => prev.filter((item) => item.id !== qId));
      if (editingQuestionId === qId) resetQuestionForm();
      setNotice('Interview question deleted.');
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete interview question.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTrigger = async (triggerId: string) => {
    setBusyId(triggerId);
    setError(null);
    setNotice(null);
    try {
      await deleteAdminInterviewTrigger(triggerId);
      setTriggers((prev) => prev.filter((t) => t.id !== triggerId));
      setNotice('Pending interview trigger removed.');
    } catch (err) {
      setError(extractApiError(err, 'Unable to remove interview trigger.'));
    } finally {
      setBusyId(null);
    }
  };

  const openReview = (s: AdminInterviewSession) => {
    setActiveReview(s);
    setReviewNotes(s.faculty_review?.review_notes || '');
    setScoreOverride(
      s.faculty_review?.score_override != null ? String(s.faculty_review.score_override) : '',
    );
    setNotice(null);
    setError(null);
  };

  const submitReview = async (decision: 'approve' | 'invalidate' | 'request_retake') => {
    if (!activeReview) return;
    const trimmed = scoreOverride.trim();
    if (trimmed !== '') {
      const parsed = Number(trimmed);
      if (Number.isNaN(parsed) || parsed < 0 || parsed > 100) {
        setError('Score override must be between 0 and 100.');
        return;
      }
    }
    setReviewBusy(true);
    setError(null);
    try {
      const updated = await reviewAdminInterviewSession(activeReview.id, {
        decision,
        review_notes: reviewNotes.trim(),
        score_override: trimmed === '' ? null : Number(trimmed),
      });
      const merged = { ...activeReview, ...updated };
      setSessions((prev) => prev.map((s) => (s.id === merged.id ? merged : s)));
      setActiveReview(merged);
      setNotice(`Review saved (${decision.replace('_', ' ')}) and student notified.`);
    } catch (err) {
      setError(extractApiError(err, 'Failed to save interview review.'));
    } finally {
      setReviewBusy(false);
    }
  };

  const filteredQuestions = questions.filter((q) => {
    if (questionCatFilter !== 'all' && q.category !== questionCatFilter) return false;
    if (questionSearch.trim()) {
      const needle = questionSearch.toLowerCase();
      const hay = `${q.prompt || q.question || ''} ${q.category} ${q.course_title || ''} ${(q.expected_keywords || []).join(' ')}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  const filteredSessions = sessions.filter((s) => {
    if (sessionStatusFilter !== 'all' && s.status !== sessionStatusFilter) return false;
    if (sessionSearch.trim()) {
      const needle = sessionSearch.toLowerCase();
      const hay = `${s.student_name || ''} ${s.student_email || ''} ${s.category} ${s.role_focus} ${s.course_title || ''}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            AI Interview Bank · Rubric Keywords, Course Linking &amp; Faculty Review
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            Interview Question Management &amp; Session Review
          </h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Manage rubric prompts, linked courses, and inspect proctored AI interview transcripts and evaluations.
          </p>
        </div>
        <div className="font-mono-tabular text-xs ui-text-muted shrink-0">
          {questions.length} Rubric Questions · {sessions.length} Sessions
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-red-300 bg-red-50 text-red-900 dark:bg-red-950/40 dark:border-red-900 dark:text-red-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-xs border border-emerald-800 bg-emerald-950/40 text-emerald-200"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <form
          onSubmit={handleSaveQuestion}
          className="xl:col-span-5 surface-card rounded-2xl p-6 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              {editingQuestionId ? (
                <>
                  <Pencil className="w-4 h-4 ui-text-cyan" />
                  <span>Edit Interview Question</span>
                </>
              ) : (
                <span>Add Interview Question</span>
              )}
            </h2>
            {editingQuestionId && (
              <button
                type="button"
                onClick={resetQuestionForm}
                className="ui-btn-outline px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            )}
          </div>

          <textarea
            rows={4}
            aria-label="Interview question prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Interview question prompt (min 8 characters)..."
            required
            className="ui-field w-full p-3 text-sm rounded-xl outline-none"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Interview category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="ui-field px-3 py-2 text-sm rounded-lg outline-none"
            >
              {['Technical', 'System Design', 'Behavioural', 'HR'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="ui-field px-3 py-2 text-sm rounded-lg outline-none"
            >
              {['Beginner', 'Intermediate', 'Advanced'].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <select
            aria-label="Linked course"
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
          >
            <option value="">General Pool (All Tracks)</option>
            {courses.map((c) => (
              <option key={c._id} value={c._id}>
                Course: {c.title}
              </option>
            ))}
          </select>

          <input
            type="text"
            aria-label="Expected concept keywords"
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="Expected concepts (comma separated)"
            className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
          />

          <textarea
            rows={2}
            aria-label="Reference key points"
            value={referenceAnswer}
            onChange={(e) => setReferenceAnswer(e.target.value)}
            placeholder="Optional reference answer / faculty rubric guide..."
            className="ui-field w-full p-3 text-xs rounded-xl outline-none"
          />

          <button
            type="submit"
            disabled={saving}
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {editingQuestionId ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span>
              {saving
                ? 'Saving...'
                : editingQuestionId
                  ? 'Update Question'
                  : 'Add Question'}
            </span>
          </button>
        </form>

        <section className="xl:col-span-7 surface-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold">
              Question Bank ({filteredQuestions.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 ui-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  aria-label="Search interview questions"
                  value={questionSearch}
                  onChange={(e) => setQuestionSearch(e.target.value)}
                  placeholder="Search prompts..."
                  className="ui-field pl-8 pr-2.5 py-1.5 text-xs rounded-lg outline-none"
                />
              </div>
              <select
                aria-label="Filter by category"
                value={questionCatFilter}
                onChange={(e) => setQuestionCatFilter(e.target.value)}
                className="ui-field px-2.5 py-1.5 text-xs rounded-lg outline-none"
              >
                <option value="all">All Categories</option>
                {['Technical', 'System Design', 'Behavioural', 'HR'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="h-40 animate-pulse" aria-busy="true" />
          ) : filteredQuestions.length === 0 ? (
            <p className="text-xs ui-text-muted">No interview prompts match the filter.</p>
          ) : (
            <div className="admin-interviews__list">
              {filteredQuestions.map((q) => {
                const displayPrompt = q.prompt || q.question || 'Untitled interview prompt';
                const qId = q.id || '';
                const isEditingThis = Boolean(editingQuestionId && editingQuestionId === qId);
                return (
                  <div
                    key={qId || displayPrompt}
                    className={`py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4 ${
                      isEditingThis ? 'rounded-xl px-2.5 border border-[var(--accent-primary)]' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-mono-tabular mb-1 ui-text-muted">
                        {q.category} · {q.difficulty}
                        {q.course_title ? ` · Course: ${q.course_title}` : ''}
                      </div>
                      <div className="text-sm font-medium">{displayPrompt}</div>
                      {(q.expected_keywords || []).length > 0 && (
                        <div className="text-xs mt-1 ui-text-muted">
                          Keywords: {(q.expected_keywords || []).join(', ')}
                        </div>
                      )}
                      {q.reference_answer && (
                        <div className="text-[11px] mt-1 ui-text-secondary">
                          Rubric Guide: {q.reference_answer}
                        </div>
                      )}
                    </div>
                    {qId && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEditQuestion(q)}
                          aria-label={`Edit interview question ${displayPrompt.slice(0, 24)}`}
                          className="ui-btn-outline px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === qId}
                          onClick={() => handleDeleteQuestion(q)}
                          aria-label={`Delete interview question ${displayPrompt.slice(0, 24)}`}
                          className="p-1.5 text-red-600 dark:text-red-400 cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Pending / Assigned Interview Triggers */}
      {triggers.length > 0 && (
        <section className="surface-card rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 ui-text-cyan" />
            <h2 className="font-display text-base font-semibold">
              Assigned Interview Triggers ({triggers.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {triggers.map((t) => (
              <div
                key={t.id}
                className="surface-subtle rounded-xl p-3 text-xs flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate">{t.student_name || 'Student'}</div>
                  <div className="ui-text-muted truncate">{t.student_email}</div>
                  <div className="ui-text-secondary truncate mt-0.5">
                    {t.course_title || 'Technical Readiness Verification'} · Status:{' '}
                    <span className="font-semibold uppercase">{t.status}</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId === t.id}
                  onClick={() => handleDeleteTrigger(t.id)}
                  aria-label={`Remove trigger for ${t.student_email || t.id}`}
                  className="ui-text-muted hover:text-red-400 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="surface-card rounded-2xl p-6 space-y-4" id="interview-review">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 ui-text-accent" />
            <h2 className="font-display text-lg font-semibold">
              Student Interview Reviews ({filteredSessions.length})
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 ui-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                aria-label="Search interview sessions"
                value={sessionSearch}
                onChange={(e) => setSessionSearch(e.target.value)}
                placeholder="Student or role..."
                className="ui-field pl-8 pr-2.5 py-1.5 text-xs rounded-lg outline-none"
              />
            </div>
            <select
              aria-label="Filter interview sessions by status"
              value={sessionStatusFilter}
              onChange={(e) => setSessionStatusFilter(e.target.value)}
              className="ui-field px-2.5 py-1.5 text-xs rounded-lg outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="in_progress">In Progress</option>
              <option value="terminated_proctor">Terminated (Proctor)</option>
            </select>
          </div>
        </div>

        {filteredSessions.length === 0 ? (
          <p className="text-xs ui-text-muted">No student AI interview sessions match the active filter.</p>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-5 space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {filteredSessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => openReview(s)}
                  className={`w-full text-left surface-subtle rounded-xl p-3 text-xs space-y-0.5 cursor-pointer ${
                    activeReview?.id === s.id ? 'ring-1 ring-[var(--accent-primary)]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span className="truncate">{s.student_name || 'Student'}</span>
                    <span className="font-mono-tabular ui-text-cyan">
                      {s.final_score ?? s.average_score ?? 0}%
                    </span>
                  </div>
                  <div className="ui-text-muted truncate">
                    {s.category} · {s.role_focus} · {s.status}
                    {s.faculty_review
                      ? ` · Reviewed: ${s.faculty_review.decision.replace('_', ' ')}`
                      : ''}
                  </div>
                </button>
              ))}
            </div>

            <div className="xl:col-span-7">
              {!activeReview ? (
                <p className="text-xs ui-text-muted">
                  Select a session to inspect the transcript, AI scoring rubric breakdown, and record a review.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold">
                      {activeReview.student_name} · {activeReview.student_email}
                    </div>
                    <span className="text-xs font-mono-tabular ui-text-cyan">
                      Average: {activeReview.average_score ?? 0}%
                      {activeReview.final_score != null ? ` · Override: ${activeReview.final_score}%` : ''}
                    </span>
                  </div>

                  <div className="surface-subtle rounded-xl p-3 space-y-2 max-h-52 overflow-y-auto text-xs">
                    {(activeReview.conversation || []).length === 0 ? (
                      <div className="ui-text-muted">No conversation turns recorded yet.</div>
                    ) : (
                      (activeReview.conversation || []).map((t, idx) => (
                        <div key={t.id || idx}>
                          <span className="font-semibold">
                            {t.sender === 'ai' ? 'AI: ' : 'Student: '}
                          </span>
                          <span>{t.text || '(No text recorded)'}</span>
                        </div>
                      ))
                    )}
                  </div>

                  {(activeReview.responses || []).length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold flex items-center gap-1.5 ui-text-muted">
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Per-Question AI Rubric Evaluation</span>
                      </div>
                      <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                        {activeReview.responses.map((resp, idx) => (
                          <div key={resp.question_id || idx} className="surface-subtle rounded-lg p-2.5 text-xs space-y-1">
                            <div className="flex items-center justify-between gap-2 font-semibold">
                              <span className="truncate">{resp.prompt || `Question ${idx + 1}`}</span>
                              <span className="font-mono-tabular ui-text-cyan shrink-0">
                                {resp.overall_score}%
                              </span>
                            </div>
                            <div className="ui-text-secondary">{resp.feedback}</div>
                            <div className="text-[11px] font-mono-tabular ui-text-muted">
                              Clarity {resp.clarity}% · Depth {resp.technical_depth}% · Confidence {resp.confidence}%
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeReview.final_report && (
                    <div className="text-xs ui-text-secondary">
                      Grade {activeReview.final_report.overall_grade} · Composite{' '}
                      {activeReview.final_report.composite_score}%
                    </div>
                  )}

                  <textarea
                    rows={2}
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    placeholder="Faculty feedback notes (visible to the student)..."
                    aria-label="Faculty review notes"
                    className="ui-field w-full p-2.5 text-xs rounded-lg outline-none"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={scoreOverride}
                      onChange={(e) => setScoreOverride(e.target.value)}
                      placeholder="Score override %"
                      aria-label="Score override"
                      className="ui-field w-36 px-3 py-2 text-xs rounded-lg outline-none"
                    />
                    <button
                      type="button"
                      disabled={reviewBusy}
                      onClick={() => submitReview('approve')}
                      className="gradient-accent-btn px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={reviewBusy}
                      onClick={() => submitReview('request_retake')}
                      className="ui-btn-outline px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      Request Retake
                    </button>
                    <button
                      type="button"
                      disabled={reviewBusy}
                      onClick={() => submitReview('invalidate')}
                      className="ui-btn-outline px-3.5 py-2 text-xs font-semibold rounded-lg text-red-400 cursor-pointer disabled:opacity-60"
                    >
                      Invalidate
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
