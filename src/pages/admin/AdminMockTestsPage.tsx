import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import {
  createAdminMockTest,
  deleteAdminMockTest,
  fetchMockTests,
  updateAdminMockTest,
} from '../../api/practiceApi';
import { extractApiError } from '../../api/client';
import type { MockTest } from '../../types/platform';
import './AdminMockTestsPage.css';

export function AdminMockTestsPage() {
  const [tests, setTests] = useState<MockTest[]>([]);
  const [title, setTitle] = useState('');
  const [modelType, setModelType] = useState('Topic-Wise');
  const [subject, setSubject] = useState('Algorithms');
  const [difficulty, setDifficulty] = useState('Intermediate');
  const [skillsText, setSkillsText] = useState('');
  const [duration, setDuration] = useState(20);
  const [qPrompt, setQPrompt] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [correctIdx, setCorrectIdx] = useState(0);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editModelType, setEditModelType] = useState('Topic-Wise');
  const [editSubject, setEditSubject] = useState('');
  const [editDifficulty, setEditDifficulty] = useState('Intermediate');
  const [editSkillsText, setEditSkillsText] = useState('');
  const [editDuration, setEditDuration] = useState(20);
  const [savingEdit, setSavingEdit] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setTests(await fetchMockTests());
    } catch (err) {
      setError(extractApiError(err, 'Unable to load mock tests.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const parseSkills = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const options = [optA, optB, optC].map((s) => s.trim()).filter(Boolean);
    if (title.trim().length < 3 || qPrompt.trim().length < 4 || options.length < 2) return;
    setSaving(true);
    setError(null);
    setStatusMessage(null);
    try {
      const created = await createAdminMockTest({
        title: title.trim(),
        model_type: modelType,
        subject: subject.trim(),
        difficulty,
        skills: parseSkills(skillsText),
        duration_minutes: duration,
        questions: [{ prompt: qPrompt.trim(), options, correct_option_index: correctIdx }],
      });
      setTests((prev) => [created, ...prev]);
      setTitle('');
      setSkillsText('');
      setQPrompt('');
      setOptA('');
      setOptB('');
      setOptC('');
      setStatusMessage(`Published mock test "${created.title}".`);
    } catch (err) {
      setError(extractApiError(err, 'Failed to create mock test.'));
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (t: MockTest) => {
    setEditingId(t.id);
    setEditTitle(t.title);
    setEditModelType(t.model_type);
    setEditSubject(t.subject);
    setEditDifficulty(t.difficulty || 'Intermediate');
    setEditSkillsText((t.skills || []).join(', '));
    setEditDuration(t.duration_minutes || 20);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || editTitle.trim().length < 3) {
      return setError('Mock test title must be at least 3 characters.');
    }
    setSavingEdit(true);
    setError(null);
    setStatusMessage(null);
    try {
      const updated = await updateAdminMockTest(editingId, {
        title: editTitle.trim(),
        model_type: editModelType,
        subject: editSubject.trim(),
        difficulty: editDifficulty,
        skills: parseSkills(editSkillsText),
        duration_minutes: editDuration,
      });
      setTests((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setEditingId(null);
      setStatusMessage(`Updated mock test "${updated.title}".`);
    } catch (err) {
      setError(extractApiError(err, 'Failed to update mock test.'));
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            Examination Engine · Topic-Wise, Unit-Wise, Subject & Company Pattern
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            Mock Test Management
          </h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Publish proctored mock exam blueprints calibrated by duration, pattern tier, difficulty, and skill tags.
          </p>
        </div>
        <div className="font-mono-tabular text-xs ui-text-muted shrink-0">
          {tests.length} Active Blueprints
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

      {statusMessage && (
        <div
          role="status"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-200"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <form onSubmit={handleCreate} className="xl:col-span-5 surface-card rounded-2xl p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold">Publish Mock Test</h2>
          <input
            type="text"
            aria-label="Mock test title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Mock test title"
            required
            className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
          />
          <div className="grid grid-cols-3 gap-2">
            <select
              aria-label="Exam model type"
              value={modelType}
              onChange={(e) => setModelType(e.target.value)}
              className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
            >
              {['Topic-Wise', 'Unit-Wise', 'Subject-Wise', 'Company-Pattern'].map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <select
              aria-label="Mock test difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
            >
              {['Beginner', 'Intermediate', 'Advanced'].map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <input
              type="number"
              aria-label="Exam duration minutes"
              min={5}
              max={180}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value) || 20)}
              placeholder="Minutes"
              className="ui-field px-3 py-2 text-xs rounded-lg outline-none font-mono-tabular"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              aria-label="Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
            />
            <input
              type="text"
              aria-label="Target skills comma separated"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              placeholder="Skills (e.g. Trees, DP, SQL)"
              className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
            />
          </div>
          <input
            type="text"
            aria-label="Initial MCQ prompt"
            value={qPrompt}
            onChange={(e) => setQPrompt(e.target.value)}
            placeholder="Initial MCQ prompt"
            required
            className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
          />
          <div className="grid grid-cols-3 gap-2">
            <input type="text" aria-label="Option A" value={optA} onChange={(e) => setOptA(e.target.value)} placeholder="Option A" required className="ui-field px-2.5 py-2 text-xs rounded-lg outline-none" />
            <input type="text" aria-label="Option B" value={optB} onChange={(e) => setOptB(e.target.value)} placeholder="Option B" required className="ui-field px-2.5 py-2 text-xs rounded-lg outline-none" />
            <input type="text" aria-label="Option C" value={optC} onChange={(e) => setOptC(e.target.value)} placeholder="Option C" className="ui-field px-2.5 py-2 text-xs rounded-lg outline-none" />
          </div>
          <select
            value={correctIdx}
            onChange={(e) => setCorrectIdx(Number(e.target.value))}
            aria-label="Correct option"
            className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
          >
            <option value={0}>Correct: Option A</option>
            <option value={1}>Correct: Option B</option>
            <option value={2}>Correct: Option C</option>
          </select>
          <button
            type="submit"
            disabled={saving}
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{saving ? 'Publishing...' : 'Publish Mock Test'}</span>
          </button>
        </form>

        <section className="xl:col-span-7 surface-card rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Configured Mock Tests ({tests.length})</h2>
          {loading ? (
            <div className="h-40 animate-pulse" aria-busy="true" />
          ) : tests.length === 0 ? (
            <p className="text-xs ui-text-muted">No mock tests configured yet.</p>
          ) : (
            <div className="admin-mock-tests__list">
              {tests.map((t) => (
                <div key={t.id} className="py-3.5 first:pt-0 last:pb-0 space-y-3">
                  {editingId === t.id ? (
                    <form onSubmit={handleSaveEdit} className="space-y-2.5 p-3 rounded-xl surface-subtle">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          aria-label={`Edit title for ${t.title}`}
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="ui-field px-3 py-1.5 text-xs rounded-lg outline-none"
                          required
                        />
                        <input
                          type="text"
                          aria-label={`Edit subject for ${t.title}`}
                          value={editSubject}
                          onChange={(e) => setEditSubject(e.target.value)}
                          className="ui-field px-3 py-1.5 text-xs rounded-lg outline-none"
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <select
                          aria-label={`Edit model type for ${t.title}`}
                          value={editModelType}
                          onChange={(e) => setEditModelType(e.target.value)}
                          className="ui-field px-2.5 py-1.5 text-xs rounded-lg outline-none"
                        >
                          {['Topic-Wise', 'Unit-Wise', 'Subject-Wise', 'Company-Pattern'].map((m) => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                        <select
                          aria-label={`Edit difficulty for ${t.title}`}
                          value={editDifficulty}
                          onChange={(e) => setEditDifficulty(e.target.value)}
                          className="ui-field px-2.5 py-1.5 text-xs rounded-lg outline-none"
                        >
                          {['Beginner', 'Intermediate', 'Advanced'].map((d) => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={5}
                          max={180}
                          aria-label={`Edit duration for ${t.title}`}
                          value={editDuration}
                          onChange={(e) => setEditDuration(Number(e.target.value) || 20)}
                          className="ui-field px-2.5 py-1.5 text-xs rounded-lg outline-none font-mono-tabular"
                        />
                      </div>
                      <input
                        type="text"
                        aria-label={`Edit skills for ${t.title}`}
                        value={editSkillsText}
                        onChange={(e) => setEditSkillsText(e.target.value)}
                        placeholder="Comma-separated skills"
                        className="ui-field w-full px-3 py-1.5 text-xs rounded-lg outline-none"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="ui-btn-outline px-2.5 py-1 text-xs rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingEdit}
                          className="gradient-accent-btn px-3 py-1 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" /> {savingEdit ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="text-sm font-semibold">{t.title}</div>
                        <div className="text-xs font-mono-tabular mt-0.5 ui-text-muted">
                          {t.model_type} · {t.subject} · {t.difficulty || 'Intermediate'} · {t.question_count} Qs · {t.duration_minutes}m
                        </div>
                        {t.skills && t.skills.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            {t.skills.map((skill) => (
                              <span
                                key={skill}
                                className="px-2 py-0.5 text-[11px] rounded surface-subtle ui-text-secondary"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(t)}
                          aria-label={`Edit ${t.title}`}
                          className="ui-btn-outline p-1.5 rounded-lg cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteAdminMockTest(t.id);
                            setTests((prev) => prev.filter((item) => item.id !== t.id));
                            setStatusMessage(`Deleted mock test "${t.title}".`);
                          }}
                          aria-label={`Delete ${t.title}`}
                          className="p-1.5 text-red-600 dark:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
