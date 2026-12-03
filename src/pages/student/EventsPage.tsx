import React, { useEffect, useState } from 'react';
import { CalendarDays, Award, CheckCircle2, AlertCircle } from 'lucide-react';
import { fetchEvents, fetchMyCertificates, registerForEvent } from '../../api/communityApi';
import { extractApiError } from '../../api/client';
import type { CertificateItem, PlatformEvent } from '../../types/platform';
import { formatShortDate } from '../../utils/validation';
import './EventsPage.css';

export function EventsPage() {
  const [events, setEvents] = useState<PlatformEvent[]>([]);
  const [certificates, setCertificates] = useState<CertificateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [evList, certList] = await Promise.all([fetchEvents(), fetchMyCertificates()]);
      setEvents(evList);
      setCertificates(certList);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load events and certificates.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleRegister = async (eventId: string) => {
    setBusyId(eventId);
    try {
      await registerForEvent(eventId);
      setEvents((prev) =>
        prev.map((e) =>
          e.id === eventId ? { ...e, is_registered: true, registration_count: e.registration_count + 1 } : e,
        ),
      );
    } catch (err) {
      setError(extractApiError(err, 'Registration failed.'));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return <div className="surface-card rounded-2xl p-6 h-64 animate-pulse" aria-busy="true" />;
  }

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            Academic Calendar · Hackathons, Workshops & Verified Certificates
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">Events & Certificates</h1>
          <p className="text-sm mt-1.5 max-w-2xl ui-text-secondary">
            Reserve seats in institutional technical sessions and access verified digital credentials issued upon completion.
          </p>
        </div>
        <div className="font-mono-tabular text-xs ui-text-muted shrink-0">
          {events.length} Upcoming · {certificates.length} Issued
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

      {events.length === 0 ? (
        <section className="surface-card rounded-2xl p-8 text-center">
          <p className="text-sm ui-text-muted">No upcoming events scheduled yet.</p>
        </section>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {events.map((ev) => (
            <article key={ev.id} className="surface-card events-page__card rounded-2xl p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="text-xs font-mono-tabular flex items-center gap-2 ui-text-muted">
                  <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                  <span>{ev.type} · {ev.mode} · {formatShortDate(ev.start_date)}</span>
                </div>
                <h2 className="font-display text-lg font-semibold leading-snug">{ev.title}</h2>
                {ev.description && (
                  <p className="text-xs leading-relaxed ui-text-secondary">
                    {ev.description}
                  </p>
                )}
                <div className="text-xs font-mono-tabular ui-text-muted">
                  {ev.registration_count} registered participant(s)
                </div>
              </div>

              {ev.is_registered ? (
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Registered</span>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busyId === ev.id}
                  onClick={() => handleRegister(ev.id)}
                  className="gradient-accent-btn self-start px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {busyId === ev.id ? 'Registering...' : 'Register for Event'}
                </button>
              )}
            </article>
          ))}
        </section>
      )}

      <section className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Award className="w-4 h-4 ui-text-accent" />
          <h2 className="font-display text-lg font-semibold">My Issued Certificates</h2>
        </div>
        {certificates.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {certificates.map((cert) => (
              <div key={cert.id} className="surface-subtle events-page__cert-item rounded-xl p-4 space-y-1">
                <div className="text-sm font-semibold">{cert.title}</div>
                <div className="text-xs ui-text-secondary">
                  Issued by {cert.issuer}
                </div>
                <div className="text-xs font-mono-tabular ui-text-muted">
                  Credential ID: {cert.credential_code} · {formatShortDate(cert.issued_at)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs ui-text-muted">
            Certificates issued by administrators for attended workshops & hackathons appear here.
          </p>
        )}
      </section>
    </div>
  );
}
