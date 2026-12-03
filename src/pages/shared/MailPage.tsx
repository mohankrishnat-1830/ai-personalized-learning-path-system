import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  CheckSquare,
  FileText,
  Forward,
  Inbox,
  MailCheck,
  Paperclip,
  PenSquare,
  RefreshCw,
  Reply,
  ReplyAll,
  Search,
  Send,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  deleteMailMessage,
  fetchMailMessages,
  fetchMailRecipients,
  fetchMailThread,
  saveMailDraft,
  sendMailMessage,
  updateMailMessageState,
  uploadMailAttachment,
} from '../../api/mailApi';
import { extractApiError } from '../../api/client';
import type {
  MailAttachment,
  MailBroadcastOption,
  MailCounts,
  MailFolder,
  MailMessage,
  MailRecipientOption,
  MailThreadSummary,
} from '../../types/platform';
import {
  filterMailRecipients,
  formatMailTimestamp,
  getMailFolderTitle,
} from '../../utils/mailAndCalendar';
import { formatDateTime } from '../../utils/validation';
import './MailPage.css';

const EMPTY_COUNTS: MailCounts = {
  inbox_unread: 0,
  inbox_total: 0,
  starred: 0,
  important: 0,
  drafts: 0,
  sent: 0,
  trash: 0,
};

const FOLDERS: Array<{ id: MailFolder; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'starred', label: 'Starred', icon: Star },
  { id: 'important', label: 'Important', icon: Bookmark },
  { id: 'sent', label: 'Sent', icon: Send },
  { id: 'drafts', label: 'Drafts', icon: FileText },
  { id: 'trash', label: 'Trash', icon: Trash2 },
];

export function MailPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [folder, setFolder] = useState<MailFolder>('inbox');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');

  const [threads, setThreads] = useState<MailThreadSummary[]>([]);
  const [counts, setCounts] = useState<MailCounts>(EMPTY_COUNTS);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<MailMessage[]>([]);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  const [recipientsPool, setRecipientsPool] = useState<MailRecipientOption[]>([]);
  const [broadcastOptions, setBroadcastOptions] = useState<MailBroadcastOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [threadLoading, setThreadLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Compose / Draft modal state
  const [composeOpen, setComposeOpen] = useState(false);
  const [draftId, setDraftId] = useState<string | undefined>(undefined);
  const [toList, setToList] = useState<MailRecipientOption[]>([]);
  const [ccList, setCcList] = useState<MailRecipientOption[]>([]);
  const [bccList, setBccList] = useState<MailRecipientOption[]>([]);
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [broadcastGroup, setBroadcastGroup] = useState('');
  const [toSearch, setToSearch] = useState('');
  const [ccSearch, setCcSearch] = useState('');
  const [bccSearch, setBccSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<MailAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Inline thread reply box state
  const [replyMode, setReplyMode] = useState<'none' | 'reply' | 'reply_all' | 'forward'>('none');
  const [replyText, setReplyText] = useState('');
  const [forwardToIds, setForwardToIds] = useState<MailRecipientOption[]>([]);
  const [forwardSearch, setForwardSearch] = useState('');
  const [replySending, setReplySending] = useState(false);

  const loadMailbox = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMailMessages({ folder, q: activeQuery || undefined });
      setThreads(res.threads);
      setCounts(res.counts);
      setCheckedIds(new Set());
    } catch (err) {
      setError(extractApiError(err, 'Unable to load mailbox.'));
    } finally {
      setLoading(false);
    }
  }, [folder, activeQuery]);

  useEffect(() => {
    loadMailbox();
  }, [loadMailbox]);

  useEffect(() => {
    fetchMailRecipients()
      .then((res) => {
        setRecipientsPool(res.recipients);
        setBroadcastOptions(res.broadcast_options);
      })
      .catch(() => undefined);
  }, []);

  // Support deep link from Student 360 or Quick Jump (?compose=1&to=email&subject=...)
  useEffect(() => {
    const composeParam = searchParams.get('compose');
    const toParam = searchParams.get('to');
    const subjectParam = searchParams.get('subject');
    if (composeParam === '1' || toParam) {
      if (toParam && recipientsPool.length > 0) {
        const match = recipientsPool.find(
          (r) => r.email.toLowerCase() === toParam.toLowerCase() || r.id === toParam,
        );
        if (match) {
          setToList([match]);
        }
      }
      if (subjectParam) {
        setSubject(subjectParam);
      }
      setComposeOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, recipientsPool, setSearchParams]);

  const openThread = async (item: MailThreadSummary) => {
    if (item.is_draft) {
      // Re-open draft in Compose dialog
      setDraftId(item.id);
      setToList(
        item.to.map((p) => ({
          id: p.id,
          full_name: p.name,
          email: p.email,
          role: p.role,
        })),
      );
      setCcList(
        item.cc.map((p) => ({
          id: p.id,
          full_name: p.name,
          email: p.email,
          role: p.role,
        })),
      );
      setBccList(
        item.bcc.map((p) => ({
          id: p.id,
          full_name: p.name,
          email: p.email,
          role: p.role,
        })),
      );
      setShowCcBcc(item.cc.length > 0 || item.bcc.length > 0);
      setSubject(item.subject === '(No Subject)' ? '' : item.subject);
      setBody(item.body);
      setAttachments(item.attachments || []);
      setBroadcastGroup('');
      setComposeOpen(true);
      return;
    }

    setSelectedThreadId(item.thread_id);
    setReplyMode('none');
    setReplyText('');
    setForwardToIds([]);
    setThreadLoading(true);
    try {
      const data = await fetchMailThread(item.thread_id, true);
      setThreadMessages(data.messages);
      setCounts(data.counts);
      setThreads((prev) =>
        prev.map((t) => (t.thread_id === item.thread_id ? { ...t, has_unread: false, is_read: true } : t)),
      );
    } catch (err) {
      setError(extractApiError(err, 'Unable to load conversation thread.'));
    } finally {
      setThreadLoading(false);
    }
  };

  const resetCompose = () => {
    setComposeOpen(false);
    setDraftId(undefined);
    setToList([]);
    setCcList([]);
    setBccList([]);
    setShowCcBcc(false);
    setBroadcastGroup('');
    setToSearch('');
    setCcSearch('');
    setBccSearch('');
    setSubject('');
    setBody('');
    setAttachments([]);
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadMailAttachment(file);
      setAttachments((prev) => [...prev, uploaded]);
    } catch (err) {
      setError(extractApiError(err, 'Attachment upload failed.'));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSendCompose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastGroup && toList.length === 0 && ccList.length === 0 && bccList.length === 0) {
      setError('Select at least one recipient or cohort broadcast group.');
      return;
    }
    if (!subject.trim() || !body.trim()) {
      setError('Subject and message body are required.');
      return;
    }

    setSending(true);
    setError(null);
    try {
      const res = await sendMailMessage({
        to: toList.map((r) => r.id),
        cc: ccList.map((r) => r.id),
        bcc: bccList.map((r) => r.id),
        broadcast_group: broadcastGroup || undefined,
        subject: subject.trim(),
        body: body.trim(),
        draft_id: draftId,
        attachments,
      });
      setCounts(res.counts);
      resetCompose();
      setNotice('Message dispatched securely.');
      await loadMailbox();
    } catch (err) {
      setError(extractApiError(err, 'Failed to dispatch email.'));
    } finally {
      setSending(false);
    }
  };

  const handleSaveDraft = async () => {
    setSending(true);
    setError(null);
    try {
      const res = await saveMailDraft({
        draft_id: draftId,
        to: toList.map((r) => r.id),
        cc: ccList.map((r) => r.id),
        bcc: bccList.map((r) => r.id),
        subject: subject.trim() || '(No Subject)',
        body: body.trim(),
        attachments,
      });
      setCounts(res.counts);
      resetCompose();
      setNotice('Saved to Drafts.');
      if (folder === 'drafts') {
        await loadMailbox();
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to save draft.'));
    } finally {
      setSending(false);
    }
  };

  const handleToggleFlag = async (
    e: React.MouseEvent,
    msg: MailThreadSummary,
    field: 'is_starred' | 'is_important',
  ) => {
    e.stopPropagation();
    const nextVal = field === 'is_starred' ? !msg.any_starred : !msg.any_important;
    try {
      const res = await updateMailMessageState(msg.id, { [field]: nextVal });
      setCounts(res.counts);
      setThreads((prev) =>
        prev.map((t) =>
          t.id === msg.id
            ? {
                ...t,
                [field]: nextVal,
                any_starred: field === 'is_starred' ? nextVal : t.any_starred,
                any_important: field === 'is_important' ? nextVal : t.any_important,
              }
            : t,
        ),
      );
    } catch (err) {
      setError(extractApiError(err, 'Unable to update mail state.'));
    }
  };

  const handleBulkAction = async (mode: 'read' | 'trash') => {
    if (checkedIds.size === 0) return;
    try {
      await Promise.all(
        Array.from(checkedIds).map((id) =>
          mode === 'read' ? updateMailMessageState(id, { is_read: true }) : deleteMailMessage(id),
        ),
      );
      setNotice(mode === 'read' ? 'Selected mail marked read.' : 'Selected conversations moved to Trash.');
      await loadMailbox();
    } catch (err) {
      setError(extractApiError(err, 'Bulk mail action failed.'));
    }
  };

  const handleDeleteCurrentThread = async () => {
    if (!threadMessages.length) return;
    const latest = threadMessages[threadMessages.length - 1];
    try {
      const res = await deleteMailMessage(latest.id);
      setCounts(res.counts);
      setSelectedThreadId(null);
      setThreadMessages([]);
      setNotice('Conversation moved to Trash.');
      await loadMailbox();
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete conversation.'));
    }
  };

  const handleInlineReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!threadMessages.length || !replyText.trim()) return;
    const latest = threadMessages[threadMessages.length - 1];
    const myId = user?.id || '';

    let toIds: string[] = [];
    let ccIds: string[] = [];
    let nextThreadId: string | undefined = latest.thread_id;
    let nextSubject = latest.subject.startsWith('Re:') ? latest.subject : `Re: ${latest.subject}`;

    if (replyMode === 'forward') {
      if (forwardToIds.length === 0) {
        setError('Choose at least one recipient to forward this conversation.');
        return;
      }
      toIds = forwardToIds.map((r) => r.id);
      nextThreadId = undefined;
      nextSubject = latest.subject.startsWith('Fwd:') ? latest.subject : `Fwd: ${latest.subject}`;
    } else if (replyMode === 'reply_all') {
      const others = new Set<string>();
      if (latest.sender.id && latest.sender.id !== myId) others.add(latest.sender.id);
      latest.to.forEach((p) => {
        if (p.id && p.id !== myId) others.add(p.id);
      });
      toIds = Array.from(others);
      ccIds = latest.cc.map((p) => p.id).filter((id) => id && id !== myId && !others.has(id));
      if (toIds.length === 0 && latest.sender.id) toIds = [latest.sender.id];
    } else {
      const targetId =
        latest.sender.id && latest.sender.id !== myId
          ? latest.sender.id
          : latest.to.find((p) => p.id !== myId)?.id || latest.sender.id;
      if (targetId) toIds = [targetId];
    }

    setReplySending(true);
    setError(null);
    try {
      const sent = await sendMailMessage({
        to: toIds,
        cc: ccIds,
        subject: nextSubject,
        body:
          replyMode === 'forward'
            ? `${replyText.trim()}\n\n---------- Forwarded message ----------\nFrom: ${latest.sender.name} <${latest.sender.email}>\nSubject: ${latest.subject}\n\n${latest.body}`
            : replyText.trim(),
        thread_id: nextThreadId,
        in_reply_to: latest.id,
      });
      setCounts(sent.counts);
      setReplyMode('none');
      setReplyText('');
      setForwardToIds([]);
      if (nextThreadId) {
        const refreshed = await fetchMailThread(nextThreadId, true);
        setThreadMessages(refreshed.messages);
      } else {
        setNotice('Forwarded message sent.');
      }
      await loadMailbox();
    } catch (err) {
      setError(extractApiError(err, 'Failed to send reply.'));
    } finally {
      setReplySending(false);
    }
  };

  const toSuggestions = useMemo(
    () =>
      filterMailRecipients(recipientsPool, toSearch, [
        ...toList.map((r) => r.id),
        ...ccList.map((r) => r.id),
        ...bccList.map((r) => r.id),
      ]),
    [recipientsPool, toSearch, toList, ccList, bccList],
  );
  const ccSuggestions = useMemo(
    () =>
      filterMailRecipients(recipientsPool, ccSearch, [
        ...toList.map((r) => r.id),
        ...ccList.map((r) => r.id),
        ...bccList.map((r) => r.id),
      ]),
    [recipientsPool, ccSearch, toList, ccList, bccList],
  );
  const bccSuggestions = useMemo(
    () =>
      filterMailRecipients(recipientsPool, bccSearch, [
        ...toList.map((r) => r.id),
        ...ccList.map((r) => r.id),
        ...bccList.map((r) => r.id),
      ]),
    [recipientsPool, bccSearch, toList, ccList, bccList],
  );
  const forwardSuggestions = useMemo(
    () =>
      filterMailRecipients(
        recipientsPool,
        forwardSearch,
        forwardToIds.map((r) => r.id),
      ),
    [recipientsPool, forwardSearch, forwardToIds],
  );

  const roleScopeCopy =
    user?.role === 'student'
      ? 'Student Scope: Direct mail with faculty instructors, advisors, administrators, and enrolled peers.'
      : user?.role === 'instructor' || user?.role === 'content_manager'
        ? 'Faculty Scope: Individual mail, CC/BCC, and All Active Students cohort broadcasts.'
        : 'Enterprise Admin Scope: Full institutional messaging across students, faculty, and platform broadcasts.';

  const folderBadgeCount = (id: MailFolder): number => {
    if (id === 'inbox') return counts.inbox_unread;
    if (id === 'drafts') return counts.drafts;
    if (id === 'starred') return counts.starred;
    if (id === 'important') return counts.important;
    if (id === 'trash') return counts.trash;
    return 0;
  };

  return (
    <div className="space-y-5">
      <section className="enterprise-hero-gradient rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1 ui-text-cyan">
            Institutional Mail Workspace · RBAC Audited Messaging
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">CognifyPath Mail</h1>
          <p className="text-xs sm:text-sm mt-1 ui-text-secondary">
            Communicate in structured threaded conversations across students, instructors, and program administrators.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetCompose();
            setComposeOpen(true);
          }}
          className="gradient-accent-btn px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <PenSquare className="w-4 h-4" />
          <span>Compose Mail</span>
        </button>
      </section>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl flex items-center justify-between gap-2 text-xs border border-red-700/60 bg-red-950/40 text-red-200"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl flex items-center justify-between gap-2 text-xs border border-emerald-700/60 bg-emerald-950/30 text-emerald-200">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="mail-shell rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Gmail Rail */}
        <aside className="mail-rail lg:col-span-3 p-4 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            {FOLDERS.map((f) => {
              const Icon = f.icon;
              const active = folder === f.id;
              const badge = folderBadgeCount(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setFolder(f.id);
                    setSelectedThreadId(null);
                    setThreadMessages([]);
                  }}
                  className={`mail-folder-btn w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs cursor-pointer ${
                    active ? 'mail-folder-btn--active' : ''
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{f.label}</span>
                  </span>
                  {badge > 0 && <span className="font-mono-tabular text-[11px] font-bold">{badge}</span>}
                </button>
              );
            })}
          </div>

          <div className="mail-role-note rounded-xl p-3.5 space-y-1.5 text-[11px]">
            <div className="font-semibold ui-text-cyan flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              <span>Role Messaging Policy</span>
            </div>
            <p className="ui-text-secondary leading-relaxed">{roleScopeCopy}</p>
          </div>
        </aside>

        {/* Right Mailbox List / Thread View */}
        <section className="lg:col-span-9 flex flex-col min-w-0">
          <div className="mail-toolbar px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setActiveQuery(searchInput.trim());
                setSelectedThreadId(null);
              }}
              className="relative flex-1 min-w-[200px] max-w-md"
            >
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ui-text-muted pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (!e.target.value.trim()) setActiveQuery('');
                }}
                placeholder={`Search in ${getMailFolderTitle(folder)}...`}
                aria-label="Search mailbox"
                className="ui-field w-full pl-9 pr-3 py-1.5 text-xs rounded-lg outline-none"
              />
            </form>

            <div className="flex items-center gap-2">
              {checkedIds.size > 0 && !selectedThreadId && (
                <>
                  <button
                    type="button"
                    onClick={() => handleBulkAction('read')}
                    className="ui-btn-outline px-2.5 py-1.5 text-xs rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <MailCheck className="w-3.5 h-3.5" />
                    <span>Mark Read</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkAction('trash')}
                    className="ui-btn-outline px-2.5 py-1.5 text-xs rounded-lg flex items-center gap-1 text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Trash ({checkedIds.size})</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={loadMailbox}
                aria-label="Refresh mailbox"
                className="ui-btn-outline p-2 rounded-lg cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {selectedThreadId ? (
            <div className="p-5 space-y-5 flex-1 overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedThreadId(null);
                    setThreadMessages([]);
                    setReplyMode('none');
                  }}
                  className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to {getMailFolderTitle(folder)}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDeleteCurrentThread}
                  className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Move to Trash</span>
                </button>
              </div>

              {threadLoading ? (
                <div className="py-12 text-center text-xs ui-text-muted">Loading conversation thread...</div>
              ) : (
                <>
                  {threadMessages.length > 0 && (
                    <div className="space-y-1">
                      <h2 className="font-display text-xl font-bold">{threadMessages[0].subject}</h2>
                      <div className="text-xs ui-text-muted flex flex-wrap items-center gap-2">
                        <span>{threadMessages.length} message(s) in thread</span>
                        {threadMessages[0].labels.length > 0 && (
                          <span>· {threadMessages[0].labels.join(', ')}</span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-4">
                    {threadMessages.map((msg) => (
                      <article key={msg.id} className="mail-message-card rounded-xl p-4 sm:p-5 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold">
                              {msg.sender.name}{' '}
                              <span className="text-xs font-normal ui-text-muted">
                                &lt;{msg.sender.email}&gt; · {msg.sender.role.replace('_', ' ')}
                              </span>
                            </div>
                            <div className="text-[11px] ui-text-muted mt-0.5">
                              To:{' '}
                              {msg.to.map((r) => `${r.name} <${r.email}>`).join(', ') || 'Recipient'}
                              {msg.cc.length > 0 && (
                                <span className="ml-2">
                                  · Cc: {msg.cc.map((r) => r.name).join(', ')}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="text-[11px] font-mono-tabular ui-text-muted">
                            {formatDateTime(msg.created_at)}
                          </span>
                        </div>

                        <div className="text-sm leading-relaxed whitespace-pre-wrap ui-text-secondary">
                          {msg.body}
                        </div>

                        {msg.attachments.length > 0 && (
                          <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap gap-2">
                            {msg.attachments.map((att) => (
                              <a
                                key={att.url}
                                href={att.url}
                                download={att.filename}
                                className="mail-chip px-2.5 py-1 rounded-lg text-xs flex items-center gap-1.5 hover:opacity-85"
                              >
                                <Paperclip className="w-3 h-3" />
                                <span>{att.filename}</span>
                              </a>
                            ))}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>

                  {/* Reply / Forward Action Bar */}
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setReplyMode('reply')}
                      className="ui-btn-outline px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Reply className="w-3.5 h-3.5" />
                      <span>Reply</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyMode('reply_all')}
                      className="ui-btn-outline px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <ReplyAll className="w-3.5 h-3.5" />
                      <span>Reply All</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyMode('forward')}
                      className="ui-btn-outline px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Forward className="w-3.5 h-3.5" />
                      <span>Forward</span>
                    </button>
                  </div>

                  {replyMode !== 'none' && (
                    <form onSubmit={handleInlineReplySubmit} className="mail-message-card rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>
                          {replyMode === 'reply'
                            ? 'Inline Reply'
                            : replyMode === 'reply_all'
                              ? 'Reply to All Participants'
                              : 'Forward Conversation'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setReplyMode('none')}
                          className="ui-text-muted cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>

                      {replyMode === 'forward' && (
                        <div className="space-y-1.5 relative">
                          <div className="flex flex-wrap gap-1.5">
                            {forwardToIds.map((r) => (
                              <span key={r.id} className="mail-chip px-2 py-0.5 rounded-md text-xs flex items-center gap-1">
                                <span>{r.full_name}</span>
                                <button
                                  type="button"
                                  onClick={() => setForwardToIds((prev) => prev.filter((x) => x.id !== r.id))}
                                  className="cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                          <input
                            type="text"
                            value={forwardSearch}
                            onChange={(e) => setForwardSearch(e.target.value)}
                            placeholder="Forward to user (search name or email)..."
                            className="ui-field w-full px-3 py-1.5 text-xs rounded-lg outline-none"
                          />
                          {forwardSearch.trim() && forwardSuggestions.length > 0 && (
                            <div className="mail-autocomplete rounded-xl max-h-40 overflow-y-auto">
                              {forwardSuggestions.map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => {
                                    setForwardToIds((prev) => [...prev, s]);
                                    setForwardSearch('');
                                  }}
                                  className="mail-autocomplete-item w-full px-3 py-2 text-left text-xs cursor-pointer flex items-center justify-between"
                                >
                                  <span>
                                    <span className="font-semibold">{s.full_name}</span> · {s.email}
                                  </span>
                                  <span className="ui-text-muted uppercase text-[10px]">{s.role}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <textarea
                        rows={4}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write your reply..."
                        className="ui-field w-full p-3 text-sm rounded-xl outline-none"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={replySending}
                          className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{replySending ? 'Sending...' : 'Send Reply'}</span>
                        </button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              {loading ? (
                <div className="p-8 text-xs ui-text-muted">Synchronizing {getMailFolderTitle(folder)}...</div>
              ) : threads.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <Inbox className="w-8 h-8 mx-auto ui-text-muted" />
                  <div className="text-sm font-semibold">No messages in {getMailFolderTitle(folder)}</div>
                  <p className="text-xs ui-text-muted">
                    Use Compose Mail to reach faculty, administrators, or peer collaborators.
                  </p>
                </div>
              ) : (
                threads.map((item) => {
                  const isUnread = item.has_unread;
                  const isStarred = item.any_starred;
                  const isImportant = item.any_important;
                  const checked = checkedIds.has(item.id);
                  const partyLine =
                    folder === 'sent' || folder === 'drafts'
                      ? `To: ${item.to.map((p) => p.name).join(', ') || item.broadcast_group || '(No recipient)'}`
                      : item.sender.name;

                  return (
                    <div
                      key={item.id}
                      onClick={() => openThread(item)}
                      className={`mail-row px-4 py-3 flex items-center gap-3 cursor-pointer ${
                        isUnread ? 'mail-row--unread' : ''
                      }`}
                    >
                      <button
                        type="button"
                        aria-label="Select conversation"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCheckedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.id)) next.delete(item.id);
                            else next.add(item.id);
                            return next;
                          });
                        }}
                        className={`p-1 rounded cursor-pointer ${checked ? 'ui-text-accent' : 'ui-text-muted'}`}
                      >
                        <CheckSquare className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        aria-label="Toggle star"
                        onClick={(e) => handleToggleFlag(e, item, 'is_starred')}
                        className={`p-1 cursor-pointer ${isStarred ? 'text-amber-400' : 'ui-text-muted'}`}
                      >
                        <Star className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        aria-label="Toggle important"
                        onClick={(e) => handleToggleFlag(e, item, 'is_important')}
                        className={`p-1 cursor-pointer ${isImportant ? 'ui-text-cyan' : 'ui-text-muted'}`}
                      >
                        <Bookmark className="w-4 h-4" />
                      </button>

                      <div className="w-40 sm:w-48 shrink-0 truncate text-xs">
                        <span className={isUnread ? 'font-bold' : 'font-medium'}>{partyLine}</span>
                        {item.message_count > 1 && (
                          <span className="ml-1.5 font-mono-tabular ui-text-muted">({item.message_count})</span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 flex items-center gap-2 text-xs truncate">
                        <span className={`truncate ${isUnread ? 'font-bold' : 'font-medium'}`}>
                          {item.is_draft && <span className="text-red-400 mr-1.5">[Draft]</span>}
                          {item.subject}
                        </span>
                        <span className="ui-text-muted truncate hidden sm:inline">
                          — {item.snippet}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono-tabular ui-text-muted">
                        {item.attachments.length > 0 && <Paperclip className="w-3.5 h-3.5" />}
                        <span>{formatMailTimestamp(item.created_at)}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>
      </div>

      {/* Gmail Compose Modal */}
      {composeOpen && (
        <div
          className="mail-compose-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          onClick={resetCompose}
        >
          <div
            className="mail-compose-dialog w-full max-w-2xl rounded-2xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 flex items-center justify-between border-b border-[var(--border-hairline)]">
              <h2 className="font-display text-sm font-bold">New Institutional Message</h2>
              <button type="button" onClick={resetCompose} className="ui-text-muted cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendCompose} className="p-5 space-y-3 overflow-y-auto">
              {broadcastOptions.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold mb-1 ui-text-muted">
                    Optional Cohort Broadcast (Staff / Admin)
                  </label>
                  <select
                    value={broadcastGroup}
                    onChange={(e) => setBroadcastGroup(e.target.value)}
                    className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
                  >
                    <option value="">Individual / Selected Recipients (Standard Gmail)</option>
                    {broadcastOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {!broadcastGroup && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold ui-text-muted">To</label>
                    <button
                      type="button"
                      onClick={() => setShowCcBcc((v) => !v)}
                      className="text-[11px] font-semibold ui-text-accent cursor-pointer"
                    >
                      {showCcBcc ? 'Hide Cc / Bcc' : 'Add Cc / Bcc'}
                    </button>
                  </div>

                  {toList.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {toList.map((r) => (
                        <span key={r.id} className="mail-chip px-2 py-0.5 rounded-md text-xs flex items-center gap-1">
                          <span>{r.full_name} &lt;{r.email}&gt;</span>
                          <button
                            type="button"
                            onClick={() => setToList((prev) => prev.filter((x) => x.id !== r.id))}
                            className="cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <input
                    type="text"
                    value={toSearch}
                    onChange={(e) => setToSearch(e.target.value)}
                    placeholder="Type name, email, or role (e.g., instructor, admin, student)..."
                    className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
                  />
                  {toSearch.trim() && toSuggestions.length > 0 && (
                    <div className="mail-autocomplete rounded-xl max-h-40 overflow-y-auto">
                      {toSuggestions.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            setToList((prev) => [...prev, s]);
                            setToSearch('');
                          }}
                          className="mail-autocomplete-item w-full px-3 py-2 text-left text-xs cursor-pointer flex items-center justify-between"
                        >
                          <span>
                            <span className="font-semibold">{s.full_name}</span> · {s.email}
                          </span>
                          <span className="ui-text-muted uppercase text-[10px]">{s.role}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {showCcBcc && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-semibold ui-text-muted">Cc</label>
                        {ccList.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {ccList.map((r) => (
                              <span key={r.id} className="mail-chip px-2 py-0.5 rounded-md text-[11px] flex items-center gap-1">
                                <span>{r.full_name}</span>
                                <button
                                  type="button"
                                  onClick={() => setCcList((prev) => prev.filter((x) => x.id !== r.id))}
                                  className="cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        <input
                          type="text"
                          value={ccSearch}
                          onChange={(e) => setCcSearch(e.target.value)}
                          placeholder="Add Cc recipient..."
                          className="ui-field w-full px-3 py-1.5 text-xs rounded-lg outline-none"
                        />
                        {ccSearch.trim() && ccSuggestions.length > 0 && (
                          <div className="mail-autocomplete rounded-xl max-h-32 overflow-y-auto">
                            {ccSuggestions.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => {
                                  setCcList((prev) => [...prev, s]);
                                  setCcSearch('');
                                }}
                                className="mail-autocomplete-item w-full px-3 py-1.5 text-left text-xs cursor-pointer"
                              >
                                {s.full_name} ({s.role})
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-semibold ui-text-muted">Bcc (Confidential)</label>
                        {bccList.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {bccList.map((r) => (
                              <span key={r.id} className="mail-chip px-2 py-0.5 rounded-md text-[11px] flex items-center gap-1">
                                <span>{r.full_name}</span>
                                <button
                                  type="button"
                                  onClick={() => setBccList((prev) => prev.filter((x) => x.id !== r.id))}
                                  className="cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        <input
                          type="text"
                          value={bccSearch}
                          onChange={(e) => setBccSearch(e.target.value)}
                          placeholder="Add Bcc recipient..."
                          className="ui-field w-full px-3 py-1.5 text-xs rounded-lg outline-none"
                        />
                        {bccSearch.trim() && bccSuggestions.length > 0 && (
                          <div className="mail-autocomplete rounded-xl max-h-32 overflow-y-auto">
                            {bccSuggestions.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => {
                                  setBccList((prev) => [...prev, s]);
                                  setBccSearch('');
                                }}
                                className="mail-autocomplete-item w-full px-3 py-1.5 text-left text-xs cursor-pointer"
                              >
                                {s.full_name} ({s.role})
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold mb-1 ui-text-muted">Subject</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Subject line..."
                  className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold mb-1 ui-text-muted">Message</label>
                <textarea
                  rows={7}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write your message..."
                  className="ui-field w-full p-3 text-sm rounded-xl outline-none"
                />
              </div>

              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {attachments.map((att, idx) => (
                    <span key={`${att.url}_${idx}`} className="mail-chip px-2.5 py-1 rounded-lg text-xs flex items-center gap-1.5">
                      <Paperclip className="w-3 h-3" />
                      <span>{att.filename}</span>
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                        className="cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)]">
                <div className="flex items-center gap-2">
                  <label className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>{uploading ? 'Uploading...' : 'Attach File'}</span>
                    <input type="file" onChange={handleUploadAttachment} className="hidden" />
                  </label>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={handleSaveDraft}
                    className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Save Draft
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={resetCompose}
                    className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Discard
                  </button>
                  <button
                    type="submit"
                    disabled={sending || uploading}
                    className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sending ? 'Sending...' : 'Send Email'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
