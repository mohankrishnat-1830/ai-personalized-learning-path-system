import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Award, AlertCircle, CheckCircle2 } from 'lucide-react';
import {
  createAdminEvent,
  deleteAdminEvent,
  fetchEvents,
  issueAdminEventCertificates,
} from '../../api/communityApi';
import { extractApiError } from '../../api/client';
import type { PlatformEvent } from '../../types/platform';
import { formatShortDate } from '../../utils/validation';
import './AdminEventsPage.css';

export function AdminEventsPage() {
  const [events, setEvents] = useState<PlatformEvent[]>([]);
  const [title, setTitle] = useState('');
  const [evType, setEvType] = useState('Hackathon');
  const [mode, setMode] = useState('Online');
  const [startDate, setStartDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchEvents()
      .then(setEvents)
      .catch((err) => setError(extractApiError(err, 'Unable to load events.')))
      .finally(() => setLoading(false));
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createAdminEvent({
        title: title.trim(),
        type: evType,
        mode,
        start_date: new Date(startDate).toISOString(),
        description: description.trim(),
      });
      setEvents((prev) => [created, ...prev]);
      setTitle('');
      setDescription('');
    } catch (err) {
      setError(extractApiError(err, 'Failed to create event.'));
    } finally {
      setSaving(false);
    }
  };

  const handleIssueCerts = async (eventId: string) => {
    setStatusMsg(null);
    try {
      const res = await issueAdminEventCertificates(eventId);
      setStatusMsg(`Issued ${res.issued_count} verified certificate(s) to registered participants.`);
    } catch (err) {
      setError(extractApiError(err, 'Certificate issuance failed.'));
    }
  };

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            Workshops, Hackathons & Credential Issuance
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">Events & Certificates</h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Schedule academic cohorts and issue verified digital certificates to registered attendees.
          </p>
        </div>
        <div className="font-mono-tabular text-xs ui-text-muted shrink-0">
          {events.length} Scheduled Events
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
      {statusMsg && (
        <div
          role="status"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-200"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <form onSubmit={handleCreate} className="xl:col-span-5 surface-card rounded-2xl p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold">Schedule Event</h2>
          <input
            type="text"
            aria-label="Event title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Event title"
            required
            className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Event type"
              value={evType}
              onChange={(e) => setEvType(e.target.value)}
              className="ui-field px-3 py-2 text-sm rounded-lg outline-none"
            >
              {['Hackathon', 'Technical Workshop', 'Coding Contest', 'Guest Lecture'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <select
              aria-label="Event delivery mode"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              className="ui-field px-3 py-2 text-sm rounded-lg outline-none"
            >
              {['Online', 'Hybrid', 'In-Person'].map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <input
            type="date"
            aria-label="Event start date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
          />
          <textarea
            rows={3}
            aria-label="Event agenda"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Agenda and participant instructions..."
            className="ui-field w-full p-3 text-sm rounded-xl outline-none"
          />
          <button
            type="submit"
            disabled={saving}
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{saving ? 'Scheduling...' : 'Publish Event'}</span>
          </button>
        </form>

        <section className="xl:col-span-7 surface-card rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Scheduled Events ({events.length})</h2>
          {loading ? (
            <div className="h-40 animate-pulse" aria-busy="true" />
          ) : events.length === 0 ? (
            <p className="text-xs ui-text-muted">No scheduled events yet.</p>
          ) : (
            <div className="admin-events__list">
              {events.map((ev) => (
                <div key={ev.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold">{ev.title}</div>
                    <div className="text-xs font-mono-tabular mt-0.5 ui-text-muted">
                      {ev.type} · {ev.mode} · {formatShortDate(ev.start_date)} · {ev.registration_count} registered
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleIssueCerts(ev.id)}
                      className="ui-btn-outline ui-text-accent px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Award className="w-3.5 h-3.5 shrink-0" />
                      <span>Issue Certificates</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteAdminEvent(ev.id);
                        setEvents((prev) => prev.filter((item) => item.id !== ev.id));
                      }}
                      aria-label={`Delete ${ev.title}`}
                      className="p-1.5 text-red-600 dark:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
