import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCheck } from 'lucide-react';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api/lmsApi';
import { extractApiError } from '../../api/client';
import type { NotificationItem } from '../../types/auth';
import { formatDateTime } from '../../utils/validation';
import './NotificationsPage.css';

export function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchNotifications(1, 50);
      setNotifications(res.notifications);
      setUnreadCount(res.unread_count);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load notifications from MongoDB.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (id: string) => {
    setError(null);
    setBusyId(id);
    try {
      await markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n._id === id ? { ...n, is_read: true } : n)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      setError(extractApiError(err, 'Unable to mark notification as read.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setError(null);
    setBusyId('all');
    try {
      await markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch (err) {
      setError(extractApiError(err, 'Unable to mark all notifications as read.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            Alert Stream · {unreadCount} Unread
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">Notification Center</h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Course enrollments, quiz evaluations, and institutional announcements.
          </p>
        </div>

        <button
          type="button"
          disabled={unreadCount === 0 || busyId === 'all'}
          onClick={handleMarkAllRead}
          className="ui-btn-outline px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto disabled:opacity-50"
        >
          <CheckCheck className="w-4 h-4" />
          <span>{busyId === 'all' ? 'Updating...' : 'Mark All Read'}</span>
        </button>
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

      <div className="surface-card rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm ui-text-muted">
            Loading notifications...
          </div>
        ) : notifications.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <div className="text-sm font-semibold">No notifications recorded</div>
            <p className="text-xs ui-text-muted">
              Alerts appear here when you enroll in courses, submit quizzes, or receive admin broadcasts.
            </p>
          </div>
        ) : (
          <div className="notifications-page__list">
            {notifications.map((note) => (
              <div
                key={note._id}
                className={`notifications-page__row p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  note.is_read ? '' : 'notifications-page__row--unread'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-mono-tabular ui-text-muted">
                    {note.category} · {note.is_read ? 'Read' : 'Unread'} · {formatDateTime(note.created_at)}
                  </div>
                  <h2 className="text-sm font-semibold">{note.title}</h2>
                  <p className="text-xs leading-relaxed ui-text-secondary">
                    {note.message}
                  </p>
                </div>

                {!note.is_read && (
                  <button
                    type="button"
                    disabled={busyId === note._id}
                    onClick={() => handleMarkRead(note._id)}
                    className="ui-btn-outline px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    {busyId === note._id ? 'Saving...' : 'Mark Read'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
