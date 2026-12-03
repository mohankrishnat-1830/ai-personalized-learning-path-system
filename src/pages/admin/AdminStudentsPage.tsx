import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BellRing,
  BookOpen,
  Brain,
  CheckCircle2,
  KeyRound,
  LayoutGrid,
  List,
  LockOpen,
  Mail,
  Mic,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  UserCheck,
  UserX,
} from 'lucide-react';
import {
  fetchAdminStudents,
  fetchStudent360Overview,
  performStudent360Action,
  toggleStudentActiveStatus,
  updateStudentProfileByStaff,
} from '../../api/dashboardApi';
import { extractApiError } from '../../api/client';
import type { AdminStudentDirectoryItem, Student360Overview } from '../../types/platform';
import { StudentAvatar } from '../../components/common/StudentAvatar';
import { formatDateTime, formatShortDate } from '../../utils/validation';
import './AdminStudentsPage.css';

type DirectoryView = 'cards' | 'table';
type DossierTab = 'overview' | 'profile' | 'courses' | 'assessments' | 'proctoring' | 'actions';

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--surface-card)',
  borderColor: 'var(--border-hairline)',
  color: 'var(--text-primary)',
  borderRadius: '10px',
  fontSize: '12px',
};

export function AdminStudentsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [students, setStudents] = useState<AdminStudentDirectoryItem[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [viewMode, setViewMode] = useState<DirectoryView>('cards');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Student 360° A-to-Z Dossier State
  const [dossier, setDossier] = useState<Student360Overview | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [dossierTab, setDossierTab] = useState<DossierTab>('overview');
  const [actionBusy, setActionBusy] = useState<string | null>(null);

  // Profile Edit Form State
  const [editFullName, setEditFullName] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editSemester, setEditSemester] = useState('');
  const [editCollege, setEditCollege] = useState('');
  const [editHeadline, setEditHeadline] = useState('');
  const [editSkills, setEditSkills] = useState('');
  const [editStreak, setEditStreak] = useState(0);
  const [editActive, setEditActive] = useState(true);
  const [editVerified, setEditVerified] = useState(true);

  // Action Forms State
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [certTitle, setCertTitle] = useState('Certificate of Mastery in Applied Engineering');
  const [interviewTitle, setInterviewTitle] = useState('Technical Readiness Verification');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminStudents({ page, limit: 15, search, status: statusFilter });
      setStudents(res.students);
      setTotalPages(res.meta.total_pages);
      setTotal(res.meta.total);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load student directory.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const syncEditForm = (ov: Student360Overview) => {
    const st = ov.student;
    setEditFullName(st.full_name || '');
    setEditDepartment(st.department || 'MCA');
    setEditSemester(st.semester || 'Semester 1');
    setEditCollege(st.college || '');
    setEditHeadline(st.headline || '');
    setEditSkills((st.skills || []).join(', '));
    setEditStreak(st.learning_streak || 0);
    setEditActive(Boolean(st.is_active));
    setEditVerified(Boolean(st.is_verified));
    setSelectedCourseId(ov.available_courses[0]?.id || '');
  };

  const openStudent360 = useCallback(async (studentId: string, initialTab: DossierTab = 'overview') => {
    setDossierLoading(true);
    setDossierTab(initialTab);
    setError(null);
    setNotice(null);
    try {
      const ov = await fetchStudent360Overview(studentId);
      setDossier(ov);
      syncEditForm(ov);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load Student 360 dossier.'));
    } finally {
      setDossierLoading(false);
    }
  }, []);

  useEffect(() => {
    const sid = searchParams.get('studentId');
    if (sid) {
      openStudent360(sid);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, openStudent360, setSearchParams]);

  const handleToggle = async (e: React.MouseEvent, student: AdminStudentDirectoryItem) => {
    e.stopPropagation();
    setTogglingId(student.id);
    try {
      const updated = await toggleStudentActiveStatus(student.id, !student.is_active);
      setStudents((prev) => prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
      if (dossier && dossier.student.id === updated.id) {
        setDossier({ ...dossier, student: updated });
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to update student account status.'));
    } finally {
      setTogglingId(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossier) return;
    setActionBusy('save_profile');
    setError(null);
    try {
      await updateStudentProfileByStaff(dossier.student.id, {
        full_name: editFullName.trim(),
        department: editDepartment.trim(),
        semester: editSemester.trim(),
        college: editCollege.trim(),
        headline: editHeadline.trim(),
        skills: editSkills,
        learning_streak: Number(editStreak) || 0,
        is_active: editActive,
        is_verified: editVerified,
      });
      await Promise.all([openStudent360(dossier.student.id, 'profile'), loadStudents()]);
      setNotice('Student profile & governance attributes updated.');
    } catch (err) {
      setError(extractApiError(err, 'Could not update student profile.'));
    } finally {
      setActionBusy(null);
    }
  };

  const runAction = async (
    action: Parameters<typeof performStudent360Action>[1]['action'],
    extra?: Omit<Parameters<typeof performStudent360Action>[1], 'action'>,
    successMsg?: string,
  ) => {
    if (!dossier) return;
    setActionBusy(action);
    setError(null);
    try {
      await performStudent360Action(dossier.student.id, { action, ...(extra || {}) });
      await Promise.all([openStudent360(dossier.student.id, dossierTab), loadStudents()]);
      if (successMsg) setNotice(successMsg);
    } catch (err) {
      setError(extractApiError(err, `Action ${action} failed.`));
    } finally {
      setActionBusy(null);
    }
  };

  // Render A-to-Z Student 360 Dossier View
  if (dossier || dossierLoading) {
    if (dossierLoading && !dossier) {
      return (
        <div className="surface-card rounded-2xl p-10 text-center space-y-2">
          <RefreshCw className="w-5 h-5 animate-spin mx-auto ui-text-accent" />
          <div className="text-sm font-semibold">Loading Student 360° A-to-Z Dossier...</div>
        </div>
      );
    }

    if (dossier) {
      const st = dossier.student;
      const pred = dossier.ml_intelligence.prediction;
      const weakTopics = dossier.ml_intelligence.weak_topics || [];
      const radarData = dossier.analytics_series.domain_radar || [];
      const quizTrend = dossier.analytics_series.quiz_trend || [];

      return (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setDossier(null);
                setNotice(null);
              }}
              className="ui-btn-outline px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Student Directory</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  navigate(`/admin/mail?compose=1&to=${encodeURIComponent(st.email)}&subject=${encodeURIComponent(`Academic Advisory · ${st.full_name}`)}`)
                }
                className="ui-btn-outline px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5 ui-text-accent" />
                <span>Mail Student</span>
              </button>
              <button
                type="button"
                disabled={actionBusy === 'recompute_ml'}
                onClick={() => runAction('recompute_ml', undefined, 'ML readiness prediction refreshed.')}
                className="ui-btn-outline px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Brain className="w-3.5 h-3.5 ui-text-cyan" />
                <span>{actionBusy === 'recompute_ml' ? 'Computing...' : 'Recompute ML'}</span>
              </button>
              {dossier.kpis.locked_sessions > 0 && (
                <button
                  type="button"
                  disabled={actionBusy === 'clear_proctoring_locks'}
                  onClick={() =>
                    runAction('clear_proctoring_locks', undefined, 'Proctoring locks cleared and retakes unlocked.')
                  }
                  className="gradient-accent-btn px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <LockOpen className="w-3.5 h-3.5" />
                  <span>Unlock Assessments ({dossier.kpis.locked_sessions})</span>
                </button>
              )}
            </div>
          </div>

          {error && (
            <div role="alert" className="p-3.5 rounded-xl text-xs border border-red-700/60 bg-red-950/40 text-red-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="p-3.5 rounded-xl text-xs border border-emerald-700/60 bg-emerald-950/30 text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {/* Student 360 Hero Profile Card */}
          <section className="enterprise-hero-gradient rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <StudentAvatar name={st.full_name} avatarUrl={st.avatar_url} size="lg" />
              <div className="space-y-1">
                <div className="text-xs font-semibold ui-text-cyan">
                  Student 360° Management Record · {st.department || 'MCA'} · {st.semester || 'Semester 1'}
                </div>
                <h1 className="font-display text-2xl font-bold">{st.full_name}</h1>
                <div className="text-xs ui-text-secondary">
                  {st.email} · Streak {st.learning_streak || 0}d ·{' '}
                  <span className={st.is_active ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                    {st.is_active ? 'Account Active' : 'Deactivated'}
                  </span>
                </div>
                {st.skills && st.skills.length > 0 && (
                  <div className="text-[11px] ui-text-muted pt-1">
                    Skills: {st.skills.join(' · ')}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="surface-subtle rounded-xl px-4 py-2.5">
                <div className="text-[11px] ui-text-muted">Avg Progress</div>
                <div className="font-mono-tabular text-lg font-bold">{dossier.kpis.avg_progress}%</div>
              </div>
              <div className="surface-subtle rounded-xl px-4 py-2.5">
                <div className="text-[11px] ui-text-muted">ML Readiness</div>
                <div className="font-mono-tabular text-lg font-bold ui-text-accent">
                  {pred?.predicted_exam_score ?? 0}%
                </div>
              </div>
              <div className="surface-subtle rounded-xl px-4 py-2.5">
                <div className="text-[11px] ui-text-muted">Integrity</div>
                <div className="font-mono-tabular text-lg font-bold ui-text-cyan">
                  {dossier.kpis.avg_integrity_score}%
                </div>
              </div>
              <div className="surface-subtle rounded-xl px-4 py-2.5">
                <div className="text-[11px] ui-text-muted">Violations</div>
                <div className="font-mono-tabular text-lg font-bold text-amber-400">
                  {dossier.kpis.violations_count}
                </div>
              </div>
            </div>
          </section>

          {/* A-to-Z Dossier Tab Switcher */}
          <div className="flex flex-wrap items-center gap-4 border-b border-[var(--border-hairline)] px-1">
            {(
              [
                { id: 'overview', label: 'Overview & Analytics' },
                { id: 'profile', label: 'Profile & Governance' },
                { id: 'courses', label: `Courses (${dossier.enrollments.length})` },
                { id: 'assessments', label: 'Quizzes, Labs & Interviews' },
                { id: 'proctoring', label: `Proctoring & Violations (${dossier.proctoring_violations.length})` },
                { id: 'actions', label: 'Actions, Certificates & Audit' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDossierTab(tab.id)}
                className={`admin-students__dossier-tab py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  dossierTab === tab.id ? 'admin-students__dossier-tab--active' : ''
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab 1: Overview & Recharts Analytics */}
          {dossierTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="surface-card rounded-xl p-4">
                  <div className="text-xs ui-text-muted">Quiz Accuracy</div>
                  <div className="font-mono-tabular text-xl font-bold mt-1">{dossier.kpis.avg_quiz_accuracy}%</div>
                </div>
                <div className="surface-card rounded-xl p-4">
                  <div className="text-xs ui-text-muted">Coding Lab Pass</div>
                  <div className="font-mono-tabular text-xl font-bold mt-1">{dossier.kpis.avg_coding_pass}%</div>
                </div>
                <div className="surface-card rounded-xl p-4">
                  <div className="text-xs ui-text-muted">AI Interview Avg</div>
                  <div className="font-mono-tabular text-xl font-bold mt-1">{dossier.kpis.avg_interview_score}%</div>
                </div>
                <div className="surface-card rounded-xl p-4">
                  <div className="text-xs ui-text-muted">Total Study Logged</div>
                  <div className="font-mono-tabular text-xl font-bold mt-1">{dossier.kpis.total_study_minutes} min</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 surface-card rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-base font-bold">6-Axis Student Competency Radar</h2>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <RadarChart data={radarData} outerRadius="68%">
                        <PolarGrid stroke="var(--border-hairline)" />
                        <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11, fill: '#9ca3af' }} />
                        <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 9, fill: '#71717a' }} />
                        <Radar name="Student" dataKey="score" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.35} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                      </RadarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-6 surface-card rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-base font-bold">Quiz Accuracy Trajectory</h2>
                  {quizTrend.length > 0 ? (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={quizTrend}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                          <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#9ca3af' }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#9ca3af' }} />
                          <Tooltip contentStyle={TOOLTIP_STYLE} />
                          <Area type="monotone" dataKey="accuracy" stroke="#10b981" fill="#10b981" fillOpacity={0.25} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="text-xs ui-text-muted py-12 text-center">No quiz attempts recorded yet.</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="surface-card rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-base font-bold">ML Predictive Intelligence</h2>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="surface-subtle rounded-xl p-3">
                      <div className="ui-text-muted">Dropout Risk</div>
                      <div className="font-bold text-sm mt-0.5">{pred?.dropout_risk || 'Low'}</div>
                    </div>
                    <div className="surface-subtle rounded-xl p-3">
                      <div className="ui-text-muted">Learner Persona Cluster</div>
                      <div className="font-bold text-sm mt-0.5">{pred?.learner_cluster || 'Balanced'}</div>
                    </div>
                  </div>
                  {pred?.cluster_recommendation && (
                    <p className="text-xs ui-text-secondary">{pred.cluster_recommendation}</p>
                  )}
                </div>

                <div className="surface-card rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-base font-bold">Detected Weak Topics</h2>
                  {weakTopics.length > 0 ? (
                    <div className="space-y-2">
                      {weakTopics.map((wt, i) => (
                        <div key={wt.id || i} className="surface-subtle rounded-xl p-3 flex items-center justify-between text-xs">
                          <div>
                            <div className="font-semibold">{wt.topic_title}</div>
                            <div className="ui-text-muted">{wt.action_plan}</div>
                          </div>
                          <span className="font-mono-tabular font-bold text-amber-400">{wt.accuracy}%</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs ui-text-muted">No weak topics detected across curriculum evaluations.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Profile & Governance Edit */}
          {dossierTab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="surface-card rounded-2xl p-6 space-y-4 max-w-3xl">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">Edit Student Profile &amp; Governance</h2>
                <button
                  type="button"
                  disabled={actionBusy === 'revoke_sessions'}
                  onClick={() => runAction('revoke_sessions', undefined, 'All active login JWT sessions revoked.')}
                  className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-amber-400 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Revoke Active Sessions ({dossier.kpis.active_login_sessions})</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1 ui-text-secondary">Full Name</label>
                  <input
                    type="text"
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 ui-text-secondary">Department</label>
                  <input
                    type="text"
                    value={editDepartment}
                    onChange={(e) => setEditDepartment(e.target.value)}
                    className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 ui-text-secondary">Semester</label>
                  <input
                    type="text"
                    value={editSemester}
                    onChange={(e) => setEditSemester(e.target.value)}
                    className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 ui-text-secondary">College / Campus</label>
                  <input
                    type="text"
                    value={editCollege}
                    onChange={(e) => setEditCollege(e.target.value)}
                    className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 ui-text-secondary">Headline</label>
                  <input
                    type="text"
                    value={editHeadline}
                    onChange={(e) => setEditHeadline(e.target.value)}
                    className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 ui-text-secondary">Learning Streak (days)</label>
                  <input
                    type="number"
                    min={0}
                    value={editStreak}
                    onChange={(e) => setEditStreak(Number(e.target.value))}
                    className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1 ui-text-secondary">Skills (comma separated)</label>
                <input
                  type="text"
                  value={editSkills}
                  onChange={(e) => setEditSkills(e.target.value)}
                  className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-6 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={editActive} onChange={(e) => setEditActive(e.target.checked)} />
                  <span>Account Active</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={editVerified} onChange={(e) => setEditVerified(e.target.checked)} />
                  <span>Identity Verified</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={actionBusy === 'save_profile'}
                className="gradient-accent-btn px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{actionBusy === 'save_profile' ? 'Saving...' : 'Save Student Governance Changes'}</span>
              </button>
            </form>
          )}

          {/* Tab 3: Courses & Enrollments */}
          {dossierTab === 'courses' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 surface-card rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold">Active Course Enrollments</h2>
                {dossier.enrollments.length > 0 ? (
                  <div className="space-y-3">
                    {dossier.enrollments.map((enr) => (
                      <div key={enr.enrollment_id} className="surface-subtle rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 flex-1 min-w-0">
                          <div className="text-sm font-semibold truncate">{enr.title}</div>
                          <div className="text-xs ui-text-muted">
                            {enr.category} · {enr.difficulty} · {enr.progress_percentage}% complete ({enr.time_spent_minutes}m)
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            runAction('unenroll_course', { course_id: enr.course_id }, `Removed enrollment from ${enr.title}.`)
                          }
                          className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold text-red-400 cursor-pointer shrink-0"
                        >
                          Revoke Access
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs ui-text-muted">No active course enrollments.</p>
                )}
              </div>

              <div className="lg:col-span-4 surface-card rounded-2xl p-5 space-y-3 h-fit">
                <h2 className="font-display text-base font-bold">Grant Course Enrollment</h2>
                {dossier.available_courses.length > 0 ? (
                  <>
                    <select
                      value={selectedCourseId}
                      onChange={(e) => setSelectedCourseId(e.target.value)}
                      className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                    >
                      {dossier.available_courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} ({c.difficulty})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!selectedCourseId || actionBusy === 'enroll_course'}
                      onClick={() =>
                        runAction('enroll_course', { course_id: selectedCourseId }, 'Student enrolled and notified.')
                      }
                      className="gradient-accent-btn w-full px-4 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Enroll Student</span>
                    </button>
                  </>
                ) : (
                  <p className="text-xs ui-text-muted">Student is already enrolled in all published courses.</p>
                )}
              </div>
            </div>
          )}

          {/* Tab 4: Quizzes, Labs, Mocks & Interviews */}
          {dossierTab === 'assessments' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="surface-card rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold">Quiz Submissions ({dossier.quiz_results.length})</h2>
                {dossier.quiz_results.length > 0 ? (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {dossier.quiz_results.map((q, i) => (
                      <div key={String(q._id || i)} className="surface-subtle rounded-xl p-3 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-semibold">{String(q.quiz_title || 'Quiz')}</div>
                          <div className="ui-text-muted">{formatShortDate(String(q.created_at || ''))}</div>
                        </div>
                        <span className="font-mono-tabular font-bold ui-text-accent">{String(q.accuracy ?? 0)}%</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs ui-text-muted">No quiz submissions recorded.</p>
                )}
              </div>

              <div className="surface-card rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold">Coding &amp; SQL Lab Runs ({dossier.coding_submissions.length})</h2>
                {dossier.coding_submissions.length > 0 ? (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {dossier.coding_submissions.map((c, i) => (
                      <div key={String(c._id || i)} className="surface-subtle rounded-xl p-3 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-semibold">{String(c.problem_title || 'Problem')}</div>
                          <div className="ui-text-muted">
                            {String(c.language || '').toUpperCase()} · {formatShortDate(String(c.created_at || ''))}
                          </div>
                        </div>
                        <span className={`font-mono-tabular font-bold ${c.passed_all ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {String(c.pass_percentage ?? 0)}%
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs ui-text-muted">No coding submissions recorded.</p>
                )}
              </div>

              <div className="surface-card rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold">Mock Tests ({dossier.mock_attempts.length})</h2>
                {dossier.mock_attempts.length > 0 ? (
                  <div className="space-y-2">
                    {dossier.mock_attempts.map((m, i) => (
                      <div key={String(m._id || i)} className="surface-subtle rounded-xl p-3 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-semibold">{String(m.mock_test_title || 'Mock Test')}</div>
                          <div className="ui-text-muted">{formatShortDate(String(m.created_at || ''))}</div>
                        </div>
                        <span className="font-mono-tabular font-bold">{String(m.accuracy ?? 0)}%</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs ui-text-muted">No mock test attempts recorded.</p>
                )}
              </div>

              <div className="surface-card rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold">AI Interviews ({dossier.interviews.length})</h2>
                {dossier.interviews.length > 0 ? (
                  <div className="space-y-2">
                    {dossier.interviews.map((iv, i) => (
                      <div key={String(iv._id || i)} className="surface-subtle rounded-xl p-3 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-semibold">{String(iv.category || 'Technical')} · {String(iv.role_focus || '')}</div>
                          <div className="ui-text-muted">{String(iv.status || '')} · {formatShortDate(String(iv.created_at || ''))}</div>
                        </div>
                        <span className="font-mono-tabular font-bold ui-text-cyan">{String(iv.average_score ?? 0)}%</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs ui-text-muted">No AI interview sessions yet.</p>
                )}
              </div>
            </div>
          )}

          {/* Tab 5: Proctoring Sessions & Violations Log */}
          {dossierTab === 'proctoring' && (
            <div className="space-y-6">
              <div className="surface-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-bold">Exam Integrity &amp; Proctoring Violations</h2>
                  <p className="text-xs ui-text-muted">
                    {dossier.proctoring_sessions.length} monitored session(s) · {dossier.proctoring_violations.length} event log(s)
                  </p>
                </div>
                <button
                  type="button"
                  disabled={actionBusy === 'clear_proctoring_locks'}
                  onClick={() =>
                    runAction('clear_proctoring_locks', undefined, 'Cleared all active proctoring locks for this student.')
                  }
                  className="ui-btn-outline px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <LockOpen className="w-3.5 h-3.5" />
                  <span>Clear Proctoring Locks</span>
                </button>
              </div>

              <div className="surface-card rounded-2xl p-5 overflow-x-auto">
                {dossier.proctoring_violations.length > 0 ? (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="ui-table-head">
                        <th className="py-2 pr-3 font-semibold">Violation Type</th>
                        <th className="py-2 pr-3 font-semibold">Assessment ID</th>
                        <th className="py-2 pr-3 font-semibold">Details</th>
                        <th className="py-2 pr-3 font-semibold">Severity</th>
                        <th className="py-2 font-semibold text-right">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dossier.proctoring_violations.map((pv) => (
                        <tr key={pv.id} className="ui-row-divider">
                          <td className="py-2.5 pr-3 font-mono-tabular font-semibold text-amber-400">
                            {pv.violation_type}
                          </td>
                          <td className="py-2.5 pr-3 font-mono-tabular ui-text-muted">
                            {pv.assessment_id || pv.session_id || '—'}
                          </td>
                          <td className="py-2.5 pr-3 ui-text-secondary">{pv.details}</td>
                          <td className="py-2.5 pr-3 uppercase font-mono-tabular">{pv.severity || 'medium'}</td>
                          <td className="py-2.5 text-right font-mono-tabular ui-text-muted">
                            {formatDateTime(pv.timestamp)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="text-xs ui-text-muted py-4">Clean record: zero proctoring violations logged.</p>
                )}
              </div>
            </div>
          )}

          {/* Tab 6: Direct Staff Actions, Certificates, Notes & Audit */}
          {dossierTab === 'actions' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="surface-card rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <Award className="w-4 h-4 ui-text-cyan" />
                  <span>Issue Verified Certificate</span>
                </h2>
                <input
                  type="text"
                  value={certTitle}
                  onChange={(e) => setCertTitle(e.target.value)}
                  className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
                />
                <button
                  type="button"
                  disabled={actionBusy === 'issue_certificate'}
                  onClick={() => runAction('issue_certificate', { title: certTitle }, 'Certificate issued to student.')}
                  className="gradient-accent-btn w-full px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Award Certificate
                </button>
                {dossier.certificates.length > 0 && (
                  <div className="pt-2 space-y-1.5 text-xs">
                    <div className="font-semibold ui-text-muted">Awarded Credentials</div>
                    {dossier.certificates.map((ct, i) => (
                      <div key={String(ct._id || i)} className="surface-subtle rounded-lg p-2">
                        <div className="font-semibold">{String(ct.title)}</div>
                        <div className="font-mono-tabular text-[11px] ui-text-muted">{String(ct.credential_code)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="surface-card rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <Mic className="w-4 h-4 ui-text-accent" />
                  <span>Assign AI Voice Interview</span>
                </h2>
                <input
                  type="text"
                  value={interviewTitle}
                  onChange={(e) => setInterviewTitle(e.target.value)}
                  className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
                />
                <button
                  type="button"
                  disabled={actionBusy === 'trigger_ai_interview'}
                  onClick={() =>
                    runAction('trigger_ai_interview', { course_title: interviewTitle }, 'AI Voice Interview queued for student.')
                  }
                  className="gradient-accent-btn w-full px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Queue AI Interview Trigger
                </button>

                <div className="pt-3 border-t border-[var(--border-hairline)] space-y-1.5 text-xs">
                  <div className="font-semibold ui-text-muted">Study Notes &amp; Schedules</div>
                  <div className="ui-text-secondary">
                    {dossier.notes.length} study note(s) · {dossier.schedules.length} planner block(s)
                  </div>
                </div>
              </div>

              <div className="surface-card rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <BellRing className="w-4 h-4 text-amber-400" />
                  <span>Send Direct Alert</span>
                </h2>
                <input
                  type="text"
                  value={notifTitle}
                  onChange={(e) => setNotifTitle(e.target.value)}
                  placeholder="Alert title..."
                  className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
                />
                <textarea
                  rows={3}
                  value={notifMessage}
                  onChange={(e) => setNotifMessage(e.target.value)}
                  placeholder="Direct advisory notice..."
                  className="ui-field w-full p-2.5 text-xs rounded-lg outline-none"
                />
                <button
                  type="button"
                  disabled={actionBusy === 'send_notification' || !notifTitle.trim() || !notifMessage.trim()}
                  onClick={() => {
                    runAction(
                      'send_notification',
                      { title: notifTitle.trim(), message: notifMessage.trim() },
                      'Direct notification pushed.',
                    );
                    setNotifTitle('');
                    setNotifMessage('');
                  }}
                  className="gradient-accent-btn w-full px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Push Notification
                </button>
              </div>
            </div>
          )}
        </div>
      );
    }
  }

  return (
    <div className="space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            Student 360° Directory &amp; Faculty Control · {total} Enrolled Accounts
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            Students A-to-Z Management
          </h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Click any student card or row to open full academic analytics, curriculum enrollments, proctoring logs, ML predictions, and governance controls.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg surface-subtle self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`admin-students__tab px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer ${
              viewMode === 'cards' ? 'admin-students__tab--active' : ''
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Cards</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`admin-students__tab px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer ${
              viewMode === 'table' ? 'admin-students__tab--active' : ''
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>Table</span>
          </button>
        </div>
      </section>

      <div className="surface-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ui-text-muted pointer-events-none" />
          <input
            type="search"
            aria-label="Search students"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search by name, email, or department..."
            className="ui-field w-full pl-9 pr-3.5 py-2 text-sm rounded-lg outline-none"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg surface-subtle">
          {(['all', 'active', 'inactive'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setPage(1);
                setStatusFilter(tab);
              }}
              className={`admin-students__tab px-3 py-1.5 text-xs font-semibold rounded-md capitalize cursor-pointer whitespace-nowrap ${
                statusFilter === tab ? 'admin-students__tab--active' : ''
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-red-700/60 bg-red-950/40 text-red-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="surface-card rounded-2xl p-8 text-sm ui-text-muted">Loading student roster...</div>
      ) : students.length === 0 ? (
        <div className="surface-card rounded-2xl p-8 text-center text-sm ui-text-muted">
          No matching student accounts found.
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {students.map((st) => {
            const sum = st.summary;
            return (
              <div
                key={st.id}
                onClick={() => openStudent360(st.id)}
                className="admin-students__card rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <StudentAvatar name={st.full_name} avatarUrl={st.avatar_url} size="md" />
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">{st.full_name}</div>
                      <div className="text-xs ui-text-muted truncate">{st.email}</div>
                      <div className="text-[11px] ui-text-secondary mt-0.5">
                        {st.department || 'MCA'} · {st.semester || 'Semester 1'}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-semibold shrink-0 ${
                      st.is_active ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {st.is_active ? 'Active' : 'Locked'}
                  </span>
                </div>

                {sum && (
                  <div className="space-y-2.5">
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="ui-text-muted">Course Progress ({sum.enrolled_courses})</span>
                        <span className="font-mono-tabular font-semibold">{sum.avg_progress}%</span>
                      </div>
                      <div className="admin-students__progress-track w-full h-1.5 rounded-full overflow-hidden">
                        <div
                          className="admin-students__progress-fill h-full rounded-full"
                          style={{ width: `${Math.min(100, Math.max(0, sum.avg_progress))}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                      <div className="surface-subtle rounded-lg py-1.5 px-2">
                        <div className="ui-text-muted">Quiz Avg</div>
                        <div className="font-mono-tabular font-bold">{sum.avg_quiz_accuracy}%</div>
                      </div>
                      <div className="surface-subtle rounded-lg py-1.5 px-2">
                        <div className="ui-text-muted">ML Ready</div>
                        <div className="font-mono-tabular font-bold ui-text-accent">{sum.predicted_readiness}%</div>
                      </div>
                      <div className="surface-subtle rounded-lg py-1.5 px-2">
                        <div className="ui-text-muted">Violations</div>
                        <div
                          className={`font-mono-tabular font-bold ${
                            sum.violations_count > 0 ? 'text-amber-400' : 'ui-text-cyan'
                          }`}
                        >
                          {sum.violations_count}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                  <span className="text-[11px] font-semibold ui-text-accent">Open A-to-Z Dossier →</span>
                  <button
                    type="button"
                    disabled={togglingId === st.id}
                    onClick={(e) => handleToggle(e, st)}
                    className="ui-btn-outline px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    {st.is_active ? <UserX className="w-3 h-3 text-red-400" /> : <UserCheck className="w-3 h-3 text-emerald-400" />}
                    <span>{st.is_active ? 'Deactivate' : 'Activate'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="surface-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="text-xs ui-table-head">
                  <th className="py-3 px-5 font-semibold">Student</th>
                  <th className="py-3 px-4 font-semibold">Department · Semester</th>
                  <th className="py-3 px-4 font-semibold">Readiness · Progress</th>
                  <th className="py-3 px-4 font-semibold">Violations</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-5 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {students.map((st) => (
                  <tr
                    key={st.id}
                    onClick={() => openStudent360(st.id)}
                    className="ui-row-divider cursor-pointer hover:bg-[var(--surface-subtle)]"
                  >
                    <td className="py-3 px-5">
                      <div className="font-semibold">{st.full_name}</div>
                      <div className="text-xs ui-text-muted">{st.email}</div>
                    </td>
                    <td className="py-3 px-4 text-xs ui-text-secondary">
                      {st.department || 'MCA'} · {st.semester || 'Semester 1'}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono-tabular">
                      {st.summary ? `${st.summary.predicted_readiness}% ML · ${st.summary.avg_progress}%` : '—'}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono-tabular">
                      {st.summary && st.summary.violations_count > 0 ? (
                        <span className="text-amber-400 inline-flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          {st.summary.violations_count}
                        </span>
                      ) : (
                        '0'
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span className={st.is_active ? 'text-emerald-400' : 'text-red-400'}>
                        {st.is_active ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        disabled={togglingId === st.id}
                        onClick={(e) => handleToggle(e, st)}
                        className="ui-btn-outline px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        {st.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {totalPages > 1 && (
        <div className="surface-card rounded-2xl px-5 py-3 flex items-center justify-between text-xs">
          <span className="ui-text-muted">
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="ui-btn-outline px-3 py-1.5 rounded-lg disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="ui-btn-outline px-3 py-1.5 rounded-lg disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
