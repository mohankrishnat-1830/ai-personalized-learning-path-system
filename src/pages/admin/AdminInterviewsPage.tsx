import React, { useEffect, useState } from 'react';
import { Plus, Trash2, AlertCircle, CheckCircle2, ClipboardCheck } from 'lucide-react';
import {
  createAdminInterviewQuestion,
  deleteAdminInterviewQuestion,
  fetchAdminInterviewQuestions,
  fetchAdminInterviewSessions,
  reviewAdminInterviewSession,
  type AdminInterviewSession,
} from '../../api/practiceApi';
import { extractApiError } from '../../api/client';
import type { InterviewQuestionItem } from '../../types/platform';
import './AdminInterviewsPage.css';

export function AdminInterviewsPage() {
  const [questions, setQuestions] = useState<InterviewQuestionItem[]>([]);
  const [sessions, setSessions] = useState<AdminInterviewSession[]>([]);
  const [activeReview, setActiveReview] = useState<AdminInterviewSession | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [scoreOverride, setScoreOverride] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [category, setCategory] = useState('Technical');
  const [difficulty, setDifficulty] = useState('Intermediate');
  const [keywords, setKeywords] = useState('index, latency, scalability');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [qs, ss] = await Promise.all([
        fetchAdminInterviewQuestions(),
        fetchAdminInterviewSessions().catch(() => [] as AdminInterviewSession[]),
      ]);
      setQuestions(qs);
      setSessions(ss);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load interview questions.'));
    } finally {
      setLoading(false);
    }
  };

  const openReview = (s: AdminInterviewSession) => {
    setActiveReview(s);
    setReviewNotes(s.faculty_review?.review_notes || '');
    setScoreOverride(s.faculty_review?.score_override != null ? String(s.faculty_review.score_override) : '');
    setNotice(null);
    setError(null);
  };

  const submitReview = async (decision: 'approve' | 'invalidate' | 'request_retake') => {
    if (!activeReview) return;
    setReviewBusy(true);
    setError(null);
    try {
      const trimmed = scoreOverride.trim();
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

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prompt.trim().length < 8) return;
    setSaving(true);
    try {
      const created = await createAdminInterviewQuestion({
        prompt: prompt.trim(),
        category,
        difficulty,
        expected_keywords: keywords.split(',').map((k) => k.trim()).filter(Boolean),
      });
      setQuestions((prev) => [created, ...prev]);
      setPrompt('');
    } catch (err) {
      setError(extractApiError(err, 'Failed to add interview question.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            AI Interview Bank · Rubric Keywords & Track Management
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            Interview Question Management
          </h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Manage rubric keywords, track categories, and structured prompts used during proctored AI interviews.
          </p>
        </div>
        <div className="font-mono-tabular text-xs ui-text-muted shrink-0">
          {questions.length} Rubric Questions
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

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <form onSubmit={handleCreate} className="xl:col-span-5 surface-card rounded-2xl p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold">Add Interview Question</h2>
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
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="Difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="ui-field px-3 py-2 text-sm rounded-lg outline-none"
            >
              {['Beginner', 'Intermediate', 'Advanced'].map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <input
            type="text"
            aria-label="Expected concept keywords"
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="Expected concepts (comma separated)"
            className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
          />
          <button
            type="submit"
            disabled={saving}
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{saving ? 'Adding...' : 'Add Question'}</span>
          </button>
        </form>

        <section className="xl:col-span-7 surface-card rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Question Bank ({questions.length})</h2>
          {loading ? (
            <div className="h-40 animate-pulse" aria-busy="true" />
          ) : questions.length === 0 ? (
            <p className="text-xs ui-text-muted">No interview prompts added yet.</p>
          ) : (
            <div className="admin-interviews__list">
              {questions.map((q) => (
                <div key={q.id} className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-mono-tabular mb-1 ui-text-muted">
                      {q.category} · {q.difficulty}
                    </div>
                    <div className="text-sm font-medium">{q.prompt}</div>
                    <div className="text-xs mt-1 ui-text-muted">
                      Keywords: {(q.expected_keywords || []).join(', ')}
                    </div>
                  </div>
                  {q.id && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteAdminInterviewQuestion(q.id!);
                        setQuestions((prev) => prev.filter((item) => item.id !== q.id));
                      }}
                      aria-label={`Delete interview question ${q.prompt.slice(0, 24)}`}
                      className="p-1.5 text-red-600 dark:text-red-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="surface-card rounded-2xl p-6 space-y-4" id="interview-review">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="w-4 h-4 ui-text-accent" />
          <h2 className="font-display text-lg font-semibold">Student Interview Reviews ({sessions.length})</h2>
        </div>
        {notice && (
          <div className="p-3 rounded-lg text-xs border border-emerald-800 bg-emerald-950/40 text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{notice}</span>
          </div>
        )}
        {sessions.length === 0 ? (
          <p className="text-xs ui-text-muted">No student AI interview sessions recorded yet.</p>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-5 space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {sessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => openReview(s)}
                  className={`w-full text-left surface-subtle rounded-xl p-3 text-xs space-y-0.5 cursor-pointer ${
                    activeReview?.id === s.id ? 'ring-1 ring-blue-500' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span className="truncate">{s.student_name || 'Student'}</span>
                    <span className="font-mono-tabular ui-text-cyan">{s.final_score ?? s.average_score}%</span>
                  </div>
                  <div className="ui-text-muted truncate">
                    {s.category} · {s.role_focus} · {s.status}
                    {s.faculty_review ? ` · Reviewed: ${s.faculty_review.decision.replace('_', ' ')}` : ''}
                  </div>
                </button>
              ))}
            </div>

            <div className="xl:col-span-7">
              {!activeReview ? (
                <p className="text-xs ui-text-muted">Select a session to read the transcript and record a review.</p>
              ) : (
                <div className="space-y-3">
                  <div className="text-sm font-semibold">
                    {activeReview.student_name} · {activeReview.student_email}
                  </div>
                  <div className="surface-subtle rounded-xl p-3 space-y-2 max-h-56 overflow-y-auto text-xs">
                    {(activeReview.conversation || []).map((t) => (
                      <div key={t.id}>
                        <span className="font-semibold">{t.sender === 'ai' ? 'AI: ' : 'Student: '}</span>
                        {t.text}
                      </div>
                    ))}
                  </div>
                  {activeReview.final_report && (
                    <div className="text-xs ui-text-secondary">
                      Grade {activeReview.final_report.overall_grade} · Composite {activeReview.final_report.composite_score}%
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
