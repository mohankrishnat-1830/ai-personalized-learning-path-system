import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Mail, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../api/lmsApi';
import { fetchMailMessages } from '../api/mailApi';
import type { NotificationItem } from '../types/auth';
import { formatDateTime } from '../utils/validation';
import './NotificationCenterPopover.css';

interface NotificationWithLink extends NotificationItem {
  link?: string;
}

interface LiveToastItem {
  id: string;
  title: string;
  message: string;
  link?: string;
}

interface NotificationCenterPopoverProps {
  portal: 'student' | 'admin';
  onMailCountChange?: (unreadMail: number) => void;
}

export function NotificationCenterPopover({
  portal,
  onMailCountChange,
}: NotificationCenterPopoverProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationWithLink[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMailCount, setUnreadMailCount] = useState(0);
  const [toasts, setToasts] = useState<LiveToastItem[]>([]);

  const seenIdsRef = useRef<Set<string>>(new Set());
  const firstFetchDoneRef = useRef(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const pushToast = useCallback((toast: LiveToastItem) => {
    setToasts((prev) => [toast, ...prev.slice(0, 2)]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== toast.id));
    }, 6500);
  }, []);

  const syncAlerts = useCallback(async () => {
    try {
      const [notifRes, mailRes] = await Promise.all([
        fetchNotifications(1, 12),
        fetchMailMessages({ folder: 'inbox' }).catch(() => null),
      ]);
      const list = notifRes.notifications as NotificationWithLink[];
      setNotifications(list);
      setUnreadCount(notifRes.unread_count);

      if (mailRes) {
        setUnreadMailCount(mailRes.counts.inbox_unread);
        onMailCountChange?.(mailRes.counts.inbox_unread);
      }

      if (!firstFetchDoneRef.current) {
        list.forEach((n) => seenIdsRef.current.add(n._id));
        firstFetchDoneRef.current = true;
      } else {
        for (const n of list) {
          if (!seenIdsRef.current.has(n._id)) {
            seenIdsRef.current.add(n._id);
            if (!n.is_read) {
              pushToast({
                id: n._id,
                title: n.title,
                message: n.message,
                link: n.link || (portal === 'student' ? '/student/notifications' : '/admin/notifications'),
              });
            }
          }
        }
      }
    } catch {
      // Non-blocking background sync
    }
  }, [onMailCountChange, portal, pushToast]);

  useEffect(() => {
    syncAlerts();
    const timer = window.setInterval(syncAlerts, 15000);
    return () => window.clearInterval(timer);
  }, [syncAlerts]);

  // Live WebSocket listener for immediate incoming mail & notification popups
  useEffect(() => {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
    const token = window.sessionStorage.getItem('cognifypath_access_token') || '';
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/api/v1/ws/chat${token ? `?token=${encodeURIComponent(token)}` : ''}`;

    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      ws.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data);
          if (payload?.type === 'notification:new' && payload.notification) {
            const n = payload.notification as NotificationWithLink;
            if (!seenIdsRef.current.has(n._id)) {
              seenIdsRef.current.add(n._id);
              setNotifications((prev) => [n, ...prev.slice(0, 11)]);
              setUnreadCount((c) => c + 1);
              pushToast({
                id: n._id,
                title: n.title,
                message: n.message,
                link: n.link,
              });
            }
          } else if (payload?.type === 'mail:new' && payload.message) {
            setUnreadMailCount((c) => {
              const next = c + 1;
              onMailCountChange?.(next);
              return next;
            });
            pushToast({
              id: `mail_${payload.message.id || Date.now()}`,
              title: `Incoming Mail: ${payload.message.subject || 'New Message'}`,
              message: `From ${payload.message.sender?.name || 'Colleague'}`,
              link: portal === 'student' ? '/student/mail' : '/admin/mail',
            });
          }
        } catch {
          // Ignore malformed frame
        }
      };
    } catch {
      // Fallback polling remains active
    }
    return () => {
      try {
        ws?.close();
      } catch {
        // Ignore close error
      }
    };
  }, [onMailCountChange, portal, pushToast]);

  // Click outside to close dropdown
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const handleItemClick = async (item: NotificationWithLink) => {
    if (!item.is_read) {
      try {
        await markNotificationRead(item._id);
        setNotifications((prev) =>
          prev.map((n) => (n._id === item._id ? { ...n, is_read: true } : n)),
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // Ignore
      }
    }
    setOpen(false);
    const fallbackPath = portal === 'student' ? '/student/notifications' : '/admin/notifications';
    const rawLink = item.link || fallbackPath;
    const safeLink = rawLink.startsWith('/') ? rawLink : fallbackPath;
    navigate(safeLink);
  };

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch {
      // Ignore
    }
  };

  const mailPath = portal === 'student' ? '/student/mail' : '/admin/mail';
  const allNotifPath = portal === 'student' ? '/student/notifications' : '/admin/notifications';

  return (
    <>
      <div className="relative flex items-center gap-2" ref={containerRef}>
        <button
          type="button"
          onClick={() => navigate(mailPath)}
          aria-label="Open institutional mail"
          title="Mail Inbox"
          className="notif-bell__btn p-2 rounded-lg cursor-pointer"
        >
          <Mail className="w-4 h-4" />
          {unreadMailCount > 0 && (
            <span className="notif-bell__badge font-mono-tabular">
              {unreadMailCount > 9 ? '9+' : unreadMailCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            if (!open) syncAlerts();
          }}
          aria-label="Open notifications popover"
          title="Notifications"
          className="notif-bell__btn p-2 rounded-lg cursor-pointer"
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span className="notif-bell__badge font-mono-tabular">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <div className="notif-popover absolute right-0 top-12 w-80 sm:w-96 rounded-2xl overflow-hidden z-50">
            <div className="px-4 py-3 flex items-center justify-between border-b border-[var(--border-hairline)]">
              <div>
                <div className="text-xs font-bold">Live Notifications</div>
                <div className="text-[11px] ui-text-muted">{unreadCount} unread alert(s)</div>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAll}
                  className="text-[11px] font-semibold ui-text-accent flex items-center gap-1 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Mark all read</span>
                </button>
              )}
            </div>

            <div className="max-h-80 overflow-y-auto">
              {notifications.length > 0 ? (
                notifications.slice(0, 7).map((item) => (
                  <button
                    key={item._id}
                    type="button"
                    onClick={() => handleItemClick(item)}
                    className={`notif-popover__row w-full px-4 py-3 text-left cursor-pointer hover:bg-[var(--surface-subtle)] ${
                      item.is_read ? '' : 'notif-popover__row--unread'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono-tabular ui-text-muted">
                      <span className="uppercase">{item.category}</span>
                      <span>{formatDateTime(item.created_at)}</span>
                    </div>
                    <div className="text-xs font-semibold mt-0.5">{item.title}</div>
                    <p className="text-[11px] ui-text-secondary line-clamp-2 mt-0.5">{item.message}</p>
                  </button>
                ))
              ) : (
                <div className="p-6 text-center text-xs ui-text-muted">
                  All caught up — no notifications yet.
                </div>
              )}
            </div>

            <div className="px-4 py-2.5 flex items-center justify-between border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)]">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate(mailPath);
                }}
                className="text-[11px] font-semibold ui-text-cyan cursor-pointer"
              >
                Open Mail ({unreadMailCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate(allNotifPath);
                }}
                className="text-[11px] font-semibold ui-text-accent cursor-pointer"
              >
                View All Alerts
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Live Incoming Toast Stack */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.18 }}
              className="notif-toast rounded-xl p-3.5 pointer-events-auto flex items-start justify-between gap-3"
            >
              <div
                onClick={() => {
                  setToasts((prev) => prev.filter((x) => x.id !== t.id));
                  if (t.link && t.link.startsWith('/')) navigate(t.link);
                }}
                className="cursor-pointer min-w-0 flex-1"
              >
                <div className="text-[10px] font-semibold ui-text-cyan uppercase">Live Alert</div>
                <div className="text-xs font-bold mt-0.5 truncate">{t.title}</div>
                <p className="text-[11px] ui-text-secondary line-clamp-2 mt-0.5">{t.message}</p>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification toast"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="ui-text-muted cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}
