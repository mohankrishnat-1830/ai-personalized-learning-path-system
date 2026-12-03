import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Send } from 'lucide-react';
import { broadcastAdminNotification } from '../../api/lmsApi';
import { extractApiError } from '../../api/client';
import './AdminNotificationsPage.css';

export function AdminNotificationsPage() {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('announcement');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentInfo, setSentInfo] = useState<{ recipients: number; title: string } | null>(null);

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSentInfo(null);
    if (title.trim().length < 3 || message.trim().length < 5) {
      return setError('Provide both a notification title (min 3 chars) and message (min 5 chars).');
    }
    setSending(true);
    try {
      const res = await broadcastAdminNotification({
        title: title.trim(),
        message: message.trim(),
        category,
      });
      setSentInfo(res);
      setTitle('');
      setMessage('');
    } catch (err) {
      setError(extractApiError(err, 'Unable to broadcast notification.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7">
        <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
          Institutional Dispatch · Active Student Alert Streams
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">Notification Broadcasts</h1>
        <p className="text-sm mt-1 ui-text-secondary">
          Publish institutional announcements directly into active students&apos; MongoDB notification feeds.
        </p>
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

      {sentInfo && (
        <div
          role="status"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-200"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            Broadcast &ldquo;{sentInfo.title}&rdquo; delivered to{' '}
            <strong className="font-mono-tabular">{sentInfo.recipients}</strong> active student(s).
          </span>
        </div>
      )}

      <form onSubmit={handleBroadcast} className="surface-card admin-notifications__card rounded-2xl p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="broadcast-title" className="block text-xs font-medium mb-1">
              Announcement Title
            </label>
            <input
              id="broadcast-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Midterm Assessment Schedule"
              className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
              required
            />
          </div>
          <div>
            <label htmlFor="broadcast-category" className="block text-xs font-medium mb-1">
              Category
            </label>
            <select
              id="broadcast-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
            >
              <option value="announcement">Announcement</option>
              <option value="course">Course Update</option>
              <option value="event">Event Alert</option>
              <option value="system">System Notice</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="broadcast-message" className="block text-xs font-medium mb-1">
            Message Body
          </label>
          <textarea
            id="broadcast-message"
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write the full announcement for enrolled students..."
            className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
            required
          />
        </div>

        <button
          type="submit"
          disabled={sending}
          className="gradient-accent-btn px-5 py-2.5 text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{sending ? 'Sending...' : 'Send Broadcast'}</span>
        </button>
      </form>
    </div>
  );
}
