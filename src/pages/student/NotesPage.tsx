import React, { useEffect, useState } from 'react';
import { Trash2, Plus, CheckSquare, Square, ExternalLink, AlertCircle } from 'lucide-react';
import {
  createBookmark,
  createNote,
  createSchedule,
  deleteBookmark,
  deleteNote,
  deleteScheduleItem,
  fetchBookmarks,
  fetchNotes,
  fetchSchedules,
  toggleScheduleItem,
} from '../../api/workspaceApi';
import { extractApiError } from '../../api/client';
import type { StudyBookmark, StudyNote, StudySchedule } from '../../types/platform';
import './NotesPage.css';

export function NotesPage() {
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [bookmarks, setBookmarks] = useState<StudyBookmark[]>([]);
  const [schedules, setSchedules] = useState<StudySchedule[]>([]);

  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteTag, setNoteTag] = useState('Algorithms');

  const [bmTitle, setBmTitle] = useState('');
  const [bmUrl, setBmUrl] = useState('');

  const [schedTitle, setSchedTitle] = useState('');
  const [schedDate, setSchedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [schedMins, setSchedMins] = useState(45);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [n, b, s] = await Promise.all([fetchNotes(), fetchBookmarks(), fetchSchedules()]);
      setNotes(n);
      setBookmarks(b);
      setSchedules(s);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load notes and study planner.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (noteTitle.trim().length < 2 || noteContent.trim().length < 2) return;
    try {
      const created = await createNote({ title: noteTitle.trim(), content: noteContent.trim(), tag: noteTag });
      setNotes((prev) => [created, ...prev]);
      setNoteTitle('');
      setNoteContent('');
    } catch (err) {
      setError(extractApiError(err, 'Failed to save study note.'));
    }
  };

  const handleAddBookmark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bmTitle.trim() || !bmUrl.trim()) return;
    try {
      const created = await createBookmark({ title: bmTitle.trim(), url: bmUrl.trim(), category: 'Study Reference' });
      setBookmarks((prev) => [created, ...prev]);
      setBmTitle('');
      setBmUrl('');
    } catch (err) {
      setError(extractApiError(err, 'Failed to save bookmark.'));
    }
  };

  const handleAddSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedTitle.trim() || !schedDate) return;
    try {
      const created = await createSchedule({
        title: schedTitle.trim(),
        scheduled_date: schedDate,
        duration_minutes: schedMins,
      });
      setSchedules((prev) => [...prev, created]);
      setSchedTitle('');
    } catch (err) {
      setError(extractApiError(err, 'Failed to schedule study task.'));
    }
  };

  if (loading) {
    return <div className="surface-card rounded-2xl p-6 h-72 animate-pulse" aria-busy="true" />;
  }

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            Personal Study Workspace · Persisted in MongoDB
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">Notes, Bookmarks & Study Planner</h1>
          <p className="text-sm mt-1.5 max-w-2xl ui-text-secondary">
            Capture topic summaries, organize external documentation links, and track daily study blocks.
          </p>
        </div>
        <div className="font-mono-tabular text-xs ui-text-muted shrink-0">
          {notes.length} Notes · {schedules.length} Tasks · {bookmarks.length} Links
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
        <section className="xl:col-span-7 surface-card rounded-2xl p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold">Study Notes</h2>
          <form onSubmit={handleAddNote} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Note title"
                aria-label="Note title"
                className="ui-field sm:col-span-2 px-3 py-2 text-sm rounded-lg outline-none"
              />
              <input
                type="text"
                value={noteTag}
                onChange={(e) => setNoteTag(e.target.value)}
                placeholder="Topic tag"
                aria-label="Topic tag"
                className="ui-field px-3 py-2 text-sm rounded-lg outline-none"
              />
            </div>
            <textarea
              rows={3}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Write key formulas, complexity bounds, or revision summaries..."
              aria-label="Note content"
              className="ui-field w-full p-3 text-sm rounded-xl outline-none"
            />
            <button
              type="submit"
              className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save Note</span>
            </button>
          </form>

          <div className="space-y-3">
            {notes.length === 0 ? (
              <p className="text-xs ui-text-muted">No study notes saved yet. Add your first revision summary above.</p>
            ) : (
              notes.map((n) => (
                <div key={n.id} className="surface-subtle notes-page__note-card rounded-xl p-4 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs font-mono-tabular ui-text-muted">{n.tag}</div>
                    <div className="text-sm font-semibold mt-0.5">{n.title}</div>
                    <p className="text-xs mt-1 whitespace-pre-line ui-text-secondary">
                      {n.content}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteNote(n.id);
                      setNotes((prev) => prev.filter((item) => item.id !== n.id));
                    }}
                    aria-label={`Delete note ${n.title}`}
                    className="p-1.5 text-red-600 dark:text-red-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="xl:col-span-5 space-y-6">
          <div className="surface-card rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Study Planner</h2>
            <form onSubmit={handleAddSchedule} className="space-y-2">
              <input
                type="text"
                value={schedTitle}
                onChange={(e) => setSchedTitle(e.target.value)}
                placeholder="Study task (e.g. Solve 2 DP problems)"
                aria-label="Study task title"
                className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
              />
              <div className="flex gap-2">
                <input
                  type="date"
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  aria-label="Scheduled study date"
                  className="ui-field flex-1 px-3 py-2 text-xs rounded-lg outline-none"
                />
                <input
                  type="number"
                  min={15}
                  max={240}
                  value={schedMins}
                  onChange={(e) => setSchedMins(Number(e.target.value))}
                  aria-label="Duration in minutes"
                  className="ui-field w-20 px-2.5 py-2 text-xs rounded-lg outline-none font-mono-tabular"
                />
                <button
                  type="submit"
                  className="gradient-accent-btn px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  Schedule
                </button>
              </div>
            </form>

            <div className="notes-page__schedule-list">
              {schedules.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await toggleScheduleItem(s.id);
                      setSchedules((prev) =>
                        prev.map((item) => (item.id === s.id ? { ...item, completed: res.completed } : item)),
                      );
                    }}
                    className="flex items-center gap-2 text-left cursor-pointer min-w-0"
                  >
                    {s.completed ? (
                      <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 shrink-0 ui-text-muted" />
                    )}
                    <div className="min-w-0">
                      <div className={`text-xs font-semibold truncate ${s.completed ? 'line-through opacity-60' : ''}`}>
                        {s.title}
                      </div>
                      <div className="text-[11px] font-mono-tabular ui-text-muted">
                        {s.scheduled_date} · {s.duration_minutes}m
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteScheduleItem(s.id);
                      setSchedules((prev) => prev.filter((item) => item.id !== s.id));
                    }}
                    className="p-1 text-red-600 dark:text-red-400 cursor-pointer shrink-0"
                    aria-label={`Delete schedule item ${s.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="surface-card rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Saved Bookmarks</h2>
            <form onSubmit={handleAddBookmark} className="space-y-2">
              <input
                type="text"
                value={bmTitle}
                onChange={(e) => setBmTitle(e.target.value)}
                placeholder="Resource label"
                aria-label="Bookmark resource label"
                className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
              />
              <div className="flex gap-2">
                <input
                  type="url"
                  value={bmUrl}
                  onChange={(e) => setBmUrl(e.target.value)}
                  placeholder="https://..."
                  aria-label="Bookmark URL"
                  className="ui-field flex-1 px-3 py-2 text-xs rounded-lg outline-none"
                />
                <button
                  type="submit"
                  className="gradient-accent-btn px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  Save
                </button>
              </div>
            </form>
            <div className="space-y-2">
              {bookmarks.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-2 text-xs">
                  <a
                    href={b.url}
                    target="_blank"
                    rel="noreferrer"
                    className="notes-page__bookmark-link flex items-center gap-1.5 font-semibold truncate hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{b.title}</span>
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteBookmark(b.id);
                      setBookmarks((prev) => prev.filter((item) => item.id !== b.id));
                    }}
                    className="p-1 text-red-600 dark:text-red-400 cursor-pointer shrink-0"
                    aria-label={`Remove bookmark ${b.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
