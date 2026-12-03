import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Bookmark,
  CalendarClock,
  CheckCircle2,
  Code2,
  ExternalLink,
  Hash,
  HelpCircle,
  Plus,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import {
  createGroupResource,
  createGroupSession,
  createStudyGroup,
  deleteGroupResource,
  fetchGroupMembers,
  fetchGroupMessages,
  fetchGroupResources,
  fetchGroupSessions,
  fetchStudyGroups,
  sendGroupMessage,
  toggleJoinStudyGroup,
} from '../../api/communityApi';
import { extractApiError } from '../../api/client';
import type {
  ChatMessage,
  GroupChannel,
  GroupResource,
  GroupSession,
  StudyGroup,
  StudyGroupMember,
} from '../../types/platform';
import { formatDateTime } from '../../utils/validation';
import './StudyGroupsPage.css';

const CHANNEL_TABS: Array<{
  id: GroupChannel;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'general', label: 'General', icon: Hash },
  { id: 'doubts', label: 'Doubts & Q&A', icon: HelpCircle },
  { id: 'resources', label: 'Pinned Resources', icon: Bookmark },
  { id: 'sessions', label: 'Study Sessions', icon: CalendarClock },
];

export function StudyGroupsPage() {
  const [groups, setGroups] = useState<StudyGroup[]>([]);
  const [selected, setSelected] = useState<StudyGroup | null>(null);
  const [channel, setChannel] = useState<GroupChannel>('general');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [members, setMembers] = useState<StudyGroupMember[]>([]);
  const [resources, setResources] = useState<GroupResource[]>([]);
  const [sessions, setSessions] = useState<GroupSession[]>([]);

  const [msgText, setMsgText] = useState('');
  const [msgKind, setMsgKind] = useState<'text' | 'code' | 'note'>('text');

  // New Cohort Form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('Algorithms & DP');
  const [courseTitle, setCourseTitle] = useState('');
  const [difficulty, setDifficulty] = useState('Intermediate');
  const [scheduleSummary, setScheduleSummary] = useState('Wed & Sat · 6:30 PM');
  const [description, setDescription] = useState('');

  // Pinned Resource Form
  const [resTitle, setResTitle] = useState('');
  const [resKind, setResKind] = useState<'note' | 'code' | 'link'>('note');
  const [resContent, setResContent] = useState('');
  const [resUrl, setResUrl] = useState('');

  // Scheduled Session Form
  const [sessTitle, setSessTitle] = useState('');
  const [sessDate, setSessDate] = useState(new Date().toISOString().slice(0, 10));
  const [sessTime, setSessTime] = useState('07:00 PM');
  const [sessAgenda, setSessAgenda] = useState('');

  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadGroups = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchStudyGroups();
      setGroups(list);
      setSelected((prev) => {
        if (prev) return list.find((g) => g.id === prev.id) || list[0] || null;
        return list[0] || null;
      });
    } catch (err) {
      setError(extractApiError(err, 'Unable to load study cohorts.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  const loadSelectedDetails = useCallback(async (groupId: string, activeChannel: GroupChannel) => {
    try {
      const [mbrs, resList, sessList] = await Promise.all([
        fetchGroupMembers(groupId).catch(() => []),
        fetchGroupResources(groupId).catch(() => []),
        fetchGroupSessions(groupId).catch(() => []),
      ]);
      setMembers(mbrs);
      setResources(resList);
      setSessions(sessList);

      if (activeChannel === 'general' || activeChannel === 'doubts') {
        const msgs = await fetchGroupMessages(groupId, activeChannel).catch(() => []);
        setMessages(msgs);
      }
    } catch {
      // Non-blocking partial load
    }
  }, []);

  useEffect(() => {
    if (!selected) return;
    loadSelectedDetails(selected.id, channel);
  }, [selected?.id, channel, loadSelectedDetails]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 3) return;
    setCreating(true);
    setError(null);
    try {
      const grp = await createStudyGroup({
        name: name.trim(),
        topic: topic.trim(),
        course_title: courseTitle.trim() || topic.trim(),
        difficulty,
        schedule_summary: scheduleSummary.trim(),
        description: description.trim(),
      });
      setGroups((prev) => [grp, ...prev]);
      setSelected(grp);
      setShowCreateForm(false);
      setName('');
      setDescription('');
      setCourseTitle('');
      setNotice('Study cohort launched.');
    } catch (err) {
      setError(extractApiError(err, 'Could not create study cohort.'));
    } finally {
      setCreating(false);
    }
  };

  const handleToggleJoin = async (groupId: string) => {
    try {
      const res = await toggleJoinStudyGroup(groupId);
      setGroups((prev) =>
        prev.map((g) => (g.id === groupId ? { ...g, is_member: res.joined, member_count: res.member_count } : g)),
      );
      if (selected?.id === groupId) {
        setSelected((prev) => (prev ? { ...prev, is_member: res.joined, member_count: res.member_count } : null));
        fetchGroupMembers(groupId).then(setMembers).catch(() => undefined);
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to update cohort membership.'));
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !msgText.trim()) return;
    try {
      const targetChannel: GroupChannel = channel === 'doubts' ? 'doubts' : 'general';
      const sent = await sendGroupMessage(selected.id, msgText.trim(), {
        channel: targetChannel,
        message_type: msgKind,
      });
      setMessages((prev) => [...prev, sent]);
      setMsgText('');
    } catch (err) {
      setError(extractApiError(err, 'Failed to post channel message.'));
    }
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || resTitle.trim().length < 2) return;
    try {
      const created = await createGroupResource(selected.id, {
        title: resTitle.trim(),
        kind: resKind,
        content: resContent.trim(),
        url: resUrl.trim(),
      });
      setResources((prev) => [created, ...prev]);
      setResTitle('');
      setResContent('');
      setResUrl('');
      setNotice('Pinned study resource added to cohort.');
    } catch (err) {
      setError(extractApiError(err, 'Could not pin resource.'));
    }
  };

  const handleDeleteResource = async (resourceId: string) => {
    if (!selected) return;
    try {
      await deleteGroupResource(selected.id, resourceId);
      setResources((prev) => prev.filter((r) => (r.id || r._id) !== resourceId));
    } catch (err) {
      setError(extractApiError(err, 'Unable to remove resource.'));
    }
  };

  const handleScheduleSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || sessTitle.trim().length < 3) return;
    try {
      const created = await createGroupSession(selected.id, {
        title: sessTitle.trim(),
        scheduled_date: sessDate,
        time_label: sessTime.trim() || '07:00 PM',
        agenda: sessAgenda.trim(),
      });
      setSessions((prev) => [...prev, created]);
      setSessTitle('');
      setSessAgenda('');
      setNotice('Cohort session scheduled and synced to Calendar.');
    } catch (err) {
      setError(extractApiError(err, 'Unable to schedule session.'));
    }
  };

  if (loading) {
    return <div className="surface-card rounded-2xl p-6 h-72 animate-pulse" aria-busy="true" />;
  }

  return (
    <div className="space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1 ui-text-cyan">
            Structured Learning Cohorts · Topic Channels, Pinned Snippets &amp; Calendar Sync
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Study Cohorts &amp; Peer Labs</h1>
          <p className="text-sm mt-1 max-w-2xl ui-text-secondary">
            Collaborate inside course-linked cohorts featuring #General, #Doubts Q&amp;A, pinned study notes, and live study sessions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="gradient-accent-btn px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>{showCreateForm ? 'Close Form' : 'New Study Cohort'}</span>
        </button>
      </section>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl text-xs border border-red-700/60 bg-red-950/40 text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl text-xs border border-emerald-700/60 bg-emerald-950/30 text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {showCreateForm && (
        <form onSubmit={handleCreateGroup} className="surface-card rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Cohort Name (e.g., DBMS Indexing Mastery)"
            className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
          />
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Core Topic"
            className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
          />
          <input
            type="text"
            value={courseTitle}
            onChange={(e) => setCourseTitle(e.target.value)}
            placeholder="Linked Course Title"
            className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
          />
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
          >
            <option value="Beginner">Beginner</option>
            <option value="Intermediate">Intermediate</option>
            <option value="Advanced">Advanced</option>
          </select>
          <input
            type="text"
            value={scheduleSummary}
            onChange={(e) => setScheduleSummary(e.target.value)}
            placeholder="Weekly Cadence (e.g., Tue & Thu 7PM)"
            className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
          />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Cohort focus & peer rules"
            className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
          />
          <div className="md:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={creating || name.trim().length < 3}
              className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
            >
              {creating ? 'Creating Cohort...' : 'Launch Cohort'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left Cohort Navigator */}
        <aside className="xl:col-span-3 space-y-3">
          <div className="text-xs font-semibold ui-text-muted px-1">
            Available Cohorts ({groups.length})
          </div>
          {groups.map((g) => (
            <div
              key={g.id}
              onClick={() => setSelected(g)}
              className={`study-groups__cohort-btn rounded-xl p-3.5 space-y-2 cursor-pointer ${
                selected?.id === g.id ? 'study-groups__cohort-btn--selected' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{g.name}</div>
                  <div className="text-[11px] ui-text-muted truncate">
                    {g.course_title || g.topic} · {g.difficulty || 'Intermediate'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleJoin(g.id);
                  }}
                  className={`study-groups__join-btn px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer shrink-0 ${
                    g.is_member ? 'study-groups__join-btn--joined' : ''
                  }`}
                >
                  {g.is_member ? 'Joined' : 'Join'}
                </button>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular ui-text-secondary">
                <span>{g.schedule_summary || 'Weekly sessions'}</span>
                <span>{g.member_count} members</span>
              </div>
            </div>
          ))}
        </aside>

        {/* Center Channel Workspace */}
        <section className="xl:col-span-6 surface-card rounded-2xl p-5 flex flex-col gap-4">
          {selected ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold">{selected.name}</h2>
                  <p className="text-xs ui-text-secondary mt-0.5">
                    {selected.description || selected.course_title || selected.topic}
                  </p>
                </div>
                <Link
                  to="/student/calendar"
                  className="ui-btn-outline px-3 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1"
                >
                  <CalendarClock className="w-3.5 h-3.5 ui-text-cyan" />
                  <span>View Calendar</span>
                </Link>
              </div>

              {/* Channel Tabs */}
              <div className="flex flex-wrap items-center gap-4 border-b border-[var(--border-hairline)]">
                {CHANNEL_TABS.map((t) => {
                  const Icon = t.icon;
                  const active = channel === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setChannel(t.id)}
                      className={`study-groups__channel-tab py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                        active ? 'study-groups__channel-tab--active' : ''
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {(channel === 'general' || channel === 'doubts') && (
                <>
                  <div className="study-groups__messages rounded-xl p-4 h-80 overflow-y-auto space-y-3">
                    {messages.length > 0 ? (
                      messages.map((m) => (
                        <div key={m.id} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold ui-text-primary">{m.sender_name}</span>
                            <span className="font-mono-tabular ui-text-muted">{formatDateTime(m.created_at)}</span>
                          </div>
                          {m.message_type === 'code' ? (
                            <pre className="study-groups__code-block rounded-lg p-2.5 text-xs overflow-x-auto">
                              {m.text}
                            </pre>
                          ) : (
                            <p className="text-xs ui-text-secondary whitespace-pre-wrap">{m.text}</p>
                          )}
                        </div>
                      ))
                    ) : (
                      <p className="text-xs ui-text-muted text-center py-12">
                        No posts in #{channel} yet. Share a question, hint, or architectural insight below.
                      </p>
                    )}
                  </div>

                  <form onSubmit={handleSendMessage} className="space-y-2">
                    <div className="flex items-center gap-2 text-[11px]">
                      {(['text', 'code', 'note'] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setMsgKind(k)}
                          className={`px-2.5 py-1 rounded-md font-semibold capitalize cursor-pointer ${
                            msgKind === k ? 'ui-btn-primary' : 'ui-btn-outline'
                          }`}
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={msgText}
                        onChange={(e) => setMsgText(e.target.value)}
                        placeholder={
                          channel === 'doubts'
                            ? `Ask a conceptual doubt in ${selected.name}...`
                            : `Message #${channel} in ${selected.name}...`
                        }
                        className="ui-field flex-1 px-3.5 py-2 text-xs rounded-lg outline-none"
                      />
                      <button
                        type="submit"
                        className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Post</span>
                      </button>
                    </div>
                  </form>
                </>
              )}

              {channel === 'resources' && (
                <div className="space-y-4">
                  <form onSubmit={handleAddResource} className="surface-subtle rounded-xl p-4 space-y-2.5">
                    <div className="text-xs font-semibold">Pin Study Note, Code Snippet, or Reference Link</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        required
                        value={resTitle}
                        onChange={(e) => setResTitle(e.target.value)}
                        placeholder="Resource Title"
                        className="ui-field sm:col-span-2 px-3 py-1.5 text-xs rounded-lg outline-none"
                      />
                      <select
                        value={resKind}
                        onChange={(e) => setResKind(e.target.value as 'note' | 'code' | 'link')}
                        className="ui-field px-3 py-1.5 text-xs rounded-lg outline-none"
                      >
                        <option value="note">Revision Note</option>
                        <option value="code">Code Snippet</option>
                        <option value="link">Reference URL</option>
                      </select>
                    </div>
                    {resKind === 'link' ? (
                      <input
                        type="url"
                        value={resUrl}
                        onChange={(e) => setResUrl(e.target.value)}
                        placeholder="https://..."
                        className="ui-field w-full px-3 py-1.5 text-xs rounded-lg outline-none"
                      />
                    ) : (
                      <textarea
                        rows={2}
                        value={resContent}
                        onChange={(e) => setResContent(e.target.value)}
                        placeholder={resKind === 'code' ? 'Paste clean template or query...' : 'Concise summary notes...'}
                        className="ui-field w-full p-2.5 text-xs rounded-lg outline-none"
                      />
                    )}
                    <button
                      type="submit"
                      className="gradient-accent-btn px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Pin to Cohort
                    </button>
                  </form>

                  <div className="space-y-2.5 max-h-72 overflow-y-auto">
                    {resources.length > 0 ? (
                      resources.map((r) => {
                        const rid = r.id || r._id || '';
                        return (
                          <div key={rid} className="surface-subtle rounded-xl p-3.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-xs font-semibold flex items-center gap-1.5">
                                {r.kind === 'code' ? (
                                  <Code2 className="w-3.5 h-3.5 ui-text-cyan" />
                                ) : r.kind === 'link' ? (
                                  <ExternalLink className="w-3.5 h-3.5 ui-text-accent" />
                                ) : (
                                  <Bookmark className="w-3.5 h-3.5 text-amber-400" />
                                )}
                                <span>{r.title}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteResource(rid)}
                                className="text-red-400 cursor-pointer"
                                title="Remove pinned resource"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {r.content && (
                              <pre className="text-xs ui-text-secondary whitespace-pre-wrap font-sans">
                                {r.content}
                              </pre>
                            )}
                            {r.url && (
                              <a
                                href={r.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs ui-text-accent hover:underline"
                              >
                                {r.url}
                              </a>
                            )}
                            <div className="text-[10px] ui-text-muted">Pinned by {r.author_name}</div>
                          </div>
                        );
                      })
                    ) : (
                      <p className="text-xs ui-text-muted text-center py-6">No pinned resources yet.</p>
                    )}
                  </div>
                </div>
              )}

              {channel === 'sessions' && (
                <div className="space-y-4">
                  <form onSubmit={handleScheduleSession} className="surface-subtle rounded-xl p-4 space-y-2.5">
                    <div className="text-xs font-semibold">Schedule Study Session (Auto-Syncs to Calendar)</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        required
                        value={sessTitle}
                        onChange={(e) => setSessTitle(e.target.value)}
                        placeholder="Session Title"
                        className="ui-field px-3 py-1.5 text-xs rounded-lg outline-none"
                      />
                      <input
                        type="date"
                        required
                        value={sessDate}
                        onChange={(e) => setSessDate(e.target.value)}
                        className="ui-field px-3 py-1.5 text-xs rounded-lg outline-none"
                      />
                      <input
                        type="text"
                        value={sessTime}
                        onChange={(e) => setSessTime(e.target.value)}
                        placeholder="07:00 PM"
                        className="ui-field px-3 py-1.5 text-xs rounded-lg outline-none"
                      />
                    </div>
                    <input
                      type="text"
                      value={sessAgenda}
                      onChange={(e) => setSessAgenda(e.target.value)}
                      placeholder="Session agenda / problems to solve together"
                      className="ui-field w-full px-3 py-1.5 text-xs rounded-lg outline-none"
                    />
                    <button
                      type="submit"
                      className="gradient-accent-btn px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Schedule &amp; Notify Members
                    </button>
                  </form>

                  <div className="space-y-2.5 max-h-72 overflow-y-auto">
                    {sessions.length > 0 ? (
                      sessions.map((s) => (
                        <div key={s.id || s._id} className="surface-subtle rounded-xl p-3.5 space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold">{s.title}</span>
                            <span className="font-mono-tabular ui-text-cyan">
                              {s.scheduled_date} · {s.time_label}
                            </span>
                          </div>
                          {s.agenda && <p className="text-xs ui-text-secondary">{s.agenda}</p>}
                          <div className="text-[10px] ui-text-muted">Hosted by {s.host_name}</div>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs ui-text-muted text-center py-6">No upcoming cohort sessions scheduled.</p>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="text-xs ui-text-muted">Select or create a study cohort to begin.</p>
          )}
        </section>

        {/* Right Goals & Roster Panel */}
        <aside className="xl:col-span-3 space-y-4">
          {selected && (
            <>
              <div className="surface-card rounded-2xl p-4 space-y-2.5">
                <div className="text-xs font-semibold ui-text-cyan">Cohort Learning Goals</div>
                <ul className="space-y-2 text-xs ui-text-secondary">
                  {(selected.goals || []).map((g, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 ui-text-cyan shrink-0 mt-0.5" />
                      <span>{g}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="surface-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 ui-text-accent" />
                    <span>Member Roster</span>
                  </span>
                  <span className="font-mono-tabular ui-text-muted">{members.length}</span>
                </div>
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={
                            m.is_online ? 'study-groups__online-dot shrink-0' : 'study-groups__offline-dot shrink-0'
                          }
                        />
                        <span className="truncate font-medium">{m.full_name}</span>
                      </div>
                      <span className="text-[10px] ui-text-muted shrink-0">{m.role}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
