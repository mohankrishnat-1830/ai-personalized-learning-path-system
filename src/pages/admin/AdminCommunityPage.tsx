import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CalendarClock, Plus, Trash2, Users } from 'lucide-react';
import {
  createStudyGroup,
  deleteAdminCommunityPost,
  fetchCommunityPosts,
  fetchStudyGroups,
} from '../../api/communityApi';
import { extractApiError } from '../../api/client';
import type { CommunityPost, StudyGroup } from '../../types/platform';
import { formatDateTime } from '../../utils/validation';
import './AdminCommunityPage.css';

export function AdminCommunityPage() {
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [groups, setGroups] = useState<StudyGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newTopic, setNewTopic] = useState('Algorithms & System Design');
  const [newSchedule, setNewSchedule] = useState('Wed & Sat · 7:00 PM');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    Promise.all([fetchCommunityPosts(), fetchStudyGroups()])
      .then(([p, g]) => {
        setPosts(p);
        setGroups(g);
      })
      .catch((err) => setError(extractApiError(err, 'Unable to load study cohorts and feed.')))
      .finally(() => setLoading(false));
  }, []);

  const handleCreateCohort = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newName.trim().length < 3) return;
    setCreating(true);
    try {
      const created = await createStudyGroup({
        name: newName.trim(),
        topic: newTopic.trim(),
        schedule_summary: newSchedule.trim(),
        description: `Faculty-moderated cohort focused on ${newTopic.trim()}`,
      });
      setGroups((prev) => [created, ...prev]);
      setNewName('');
    } catch (err) {
      setError(extractApiError(err, 'Failed to create study cohort.'));
    } finally {
      setCreating(false);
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
            Structured Study Cohorts &amp; Moderation · {groups.length} Active Cohorts · {posts.length} Feed Items
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">Study Cohorts &amp; Moderation</h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Manage course-linked study groups, weekly cohort schedules synced to Calendar, and institutional feed safety.
          </p>
        </div>

        <Link
          to="/admin/calendar"
          className="ui-btn-outline px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
        >
          <CalendarClock className="w-4 h-4 ui-text-cyan" />
          <span>Academic Calendar</span>
        </Link>
      </section>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-red-700/60 bg-red-950/40 text-red-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-5 surface-card rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold">Launch Institutional Cohort</h2>
            <p className="text-xs ui-text-muted mt-0.5">
              Create structured peer study groups with #General, #Doubts, Resources, and Sessions.
            </p>
          </div>

          <form onSubmit={handleCreateCohort} className="space-y-3">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Cohort title (e.g., Operating Systems Deep Dive)"
              className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
            />
            <input
              type="text"
              value={newTopic}
              onChange={(e) => setNewTopic(e.target.value)}
              placeholder="Topic focus"
              className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
            />
            <input
              type="text"
              value={newSchedule}
              onChange={(e) => setNewSchedule(e.target.value)}
              placeholder="Schedule cadence"
              className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
            />
            <button
              type="submit"
              disabled={creating || newName.trim().length < 3}
              className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{creating ? 'Creating...' : 'Create Cohort'}</span>
            </button>
          </form>

          <div className="pt-3 border-t border-[var(--border-hairline)]">
            <h3 className="text-xs font-semibold ui-text-muted mb-3">Active Study Cohorts</h3>
            <div className="admin-community__list">
              {groups.map((g) => (
                <div key={g.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="text-sm font-semibold">{g.name}</div>
                  <div className="text-xs flex flex-wrap items-center gap-2 ui-text-muted">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {g.member_count} members
                    </span>
                    <span>· {g.topic}</span>
                    {g.schedule_summary && <span>· {g.schedule_summary}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="xl:col-span-7 surface-card rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Moderation Queue</h2>
          {posts.length > 0 ? (
            <div className="admin-community__list">
              {posts.map((p) => (
                <div key={p.id} className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">
                      {p.author_name} · {p.tag}
                    </div>
                    <p className="text-sm mt-1 ui-text-secondary">{p.content}</p>
                    <div className="text-[11px] font-mono-tabular mt-1 ui-text-muted">
                      {p.like_count} likes · {p.comment_count} comments · {formatDateTime(p.created_at)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteAdminCommunityPost(p.id);
                      setPosts((prev) => prev.filter((item) => item.id !== p.id));
                    }}
                    aria-label={`Remove post by ${p.author_name}`}
                    className="p-1.5 text-red-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs ui-text-muted">No flagged posts recorded.</p>
          )}
        </section>
      </div>
    </div>
  );
}
