import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import { AlertCircle, RefreshCw, ArrowUpRight, Users, BookOpen, ShieldAlert, Cpu, Eye } from 'lucide-react';
import { fetchAdminDashboard } from '../../api/dashboardApi';
import { fetchAdminAnalytics } from '../../api/aiApi';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import type { AdminDashboardData } from '../../types/auth';
import type { AdminAnalyticsData } from '../../types/platform';
import { formatDateTime, formatShortDate } from '../../utils/validation';
import './AdminDashboardPage.css';

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--surface-card)',
  borderColor: 'var(--border-hairline)',
  borderRadius: '10px',
  fontSize: '12px',
};

export function AdminDashboardPage() {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [telemetry, setTelemetry] = useState<AdminAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashRes, analyticsRes] = await Promise.all([
        fetchAdminDashboard(),
        fetchAdminAnalytics().catch(() => null),
      ]);
      setData(dashRes);
      setTelemetry(analyticsRes);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load admin metrics from Flask API.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="surface-card rounded-xl p-5 h-28 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="surface-card rounded-2xl p-8 max-w-xl">
        <div className="flex items-start gap-3 text-red-600 dark:text-red-400 mb-4">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-lg font-semibold">Admin Dashboard Unavailable</h2>
            <p className="text-sm mt-1 ui-text-muted">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const { admin, metrics, recent_students, recent_audit_logs } = data;

  const collectionChart = [
    { name: 'Students', count: metrics.total_students },
    { name: 'Courses', count: metrics.total_courses },
    { name: 'Enrollments', count: metrics.total_enrollments },
    { name: 'Quizzes', count: metrics.total_quizzes },
    { name: 'Coding', count: metrics.total_coding_problems },
    { name: 'Events', count: metrics.total_events },
  ];

  const activityTimeline = telemetry?.activity_timeline || [];
  const languageDistribution = telemetry?.language_distribution || [];

  const kpis = [
    {
      label: 'Total Students',
      value: metrics.total_students,
      meta: `${metrics.active_students} active · ${metrics.inactive_students} inactive`,
      icon: Users,
      toneClass: 'admin-dash__kpi-icon--cobalt',
    },
    {
      label: 'Total Courses',
      value: metrics.total_courses,
      meta: `${metrics.total_enrollments} active enrollments`,
      icon: BookOpen,
      toneClass: 'admin-dash__kpi-icon--teal',
    },
    {
      label: 'Assessments & Coding',
      value: metrics.total_quizzes + metrics.total_coding_problems + metrics.total_mock_tests,
      meta: `${metrics.total_quizzes} quizzes · ${metrics.total_coding_problems} coding & SQL labs`,
      icon: Cpu,
      toneClass: 'admin-dash__kpi-icon--indigo',
    },
    {
      label: 'Events & Interviews',
      value: metrics.total_events + metrics.total_interviews,
      meta: `${metrics.total_events} events · ${metrics.total_interviews} interviews`,
      icon: ShieldAlert,
      toneClass: 'admin-dash__kpi-icon--sky',
    },
  ];

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div>
          <div className="text-xs font-medium mb-1.5 ui-text-cyan">
            Enterprise Staff Portal ·{' '}
            {admin.role_label ||
              (admin.role === 'super_admin'
                ? 'Super Administrator'
                : admin.role === 'instructor'
                  ? 'Faculty Instructor'
                  : admin.role === 'content_manager'
                    ? 'Curriculum & Assessment Manager'
                    : 'Administrator')}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            Institutional Operations Overview
          </h1>
          <p className="text-sm mt-1.5 ui-text-secondary">
            Live telemetry graphs, 7-language coding metrics, proctoring activity, and audit logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {hasPermission('proctoring.view') && (
            <Link
              to="/admin/proctoring"
              className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Proctoring Console</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          )}
          {hasPermission('analytics.view') && (
            <Link
              to="/admin/analytics"
              className="ui-btn-outline px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span>Full Analytics Suite</span>
            </Link>
          )}
        </div>
      </section>

      <section aria-label="Admin KPI metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="surface-card surface-card-interactive rounded-xl p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="text-xs font-medium ui-text-muted">{item.label}</div>
                <span className={`admin-dash__kpi-icon ${item.toneClass}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div>
                <div className="font-mono-tabular text-2xl font-bold mb-1.5">{item.value}</div>
                <div className="text-xs ui-text-muted">{item.meta}</div>
              </div>
            </div>
          );
        })}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-6 surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold mb-1">7-Day Learner Activity Velocity</h2>
          <p className="text-xs mb-4 ui-text-muted">
            Daily quiz evaluations, coding submissions, and new course enrollments
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activityTimeline} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="quizAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="codeAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0d9488" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#0d9488" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Area type="monotone" dataKey="quizzes" name="Quizzes" stroke="#2563eb" fill="url(#quizAreaGrad)" strokeWidth={2} />
                <Area type="monotone" dataKey="coding" name="Coding & SQL" stroke="#0d9488" fill="url(#codeAreaGrad)" strokeWidth={2} />
                <Area type="monotone" dataKey="enrollments" name="Enrollments" stroke="#f59e0b" fillOpacity={0} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-6 surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold mb-1">MongoDB Collection Footprint</h2>
          <p className="text-xs mb-4 ui-text-muted">Live entity counts across institutional collections</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={collectionChart} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="adminCollectionGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1d4ed8" />
                    <stop offset="100%" stopColor="#0d9488" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" fill="url(#adminCollectionGrad)" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-6 surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold mb-1">7-Language Coding & SQL Adoption</h2>
          <p className="text-xs mb-4 ui-text-muted">
            Submissions across C, C++, Java, JavaScript, Python, React & SQL
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={languageDistribution} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="language" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="submissions" name="Submissions" fill="#2563eb" radius={[6, 6, 0, 0]} />
                <Bar dataKey="passed" name="Passed" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-6 surface-card rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-lg font-semibold">Recent Student Registrations</h2>
              <p className="text-xs mt-0.5 ui-text-muted">Newest accounts stored in MongoDB</p>
            </div>
            {hasPermission('students.manage') && (
              <Link to="/admin/students" className="text-xs font-semibold hover:underline ui-text-accent">
                View Directory
              </Link>
            )}
          </div>

          {recent_students.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="ui-table-head">
                    <th className="py-2 font-semibold">Student</th>
                    <th className="py-2 font-semibold">Status</th>
                    <th className="py-2 font-semibold text-right">Registered</th>
                  </tr>
                </thead>
                <tbody>
                  {recent_students.map((st) => (
                    <tr key={st.id} className="ui-row-divider">
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-sm">{st.full_name}</div>
                        <div className="ui-text-muted">{st.email}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className={st.is_active ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                          {st.is_active ? 'Active' : 'Deactivated'}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono-tabular ui-text-muted">
                        {formatShortDate(st.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs py-6 ui-text-muted">No students registered yet.</p>
          )}
        </section>
      </div>

      <section className="surface-card rounded-2xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-lg font-semibold">Recent Security Audit Trail</h2>
            <p className="text-xs mt-0.5 ui-text-muted">
              Authentication, RBAC delegation, ownership assignment, and administrative updates
            </p>
          </div>
          {(hasPermission('security.audit') || hasPermission('compliance.manage')) && (
            <Link to="/admin/security" className="text-xs font-semibold hover:underline ui-text-accent">
              Full Audit & Ownership Log
            </Link>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="ui-table-head">
                <th className="py-2 font-semibold">Action</th>
                <th className="py-2 font-semibold">Actor</th>
                <th className="py-2 font-semibold">Outcome</th>
                <th className="py-2 font-semibold text-right">Time</th>
              </tr>
            </thead>
            <tbody>
              {recent_audit_logs.map((log) => (
                <tr key={log._id} className="ui-row-divider">
                  <td className="py-2.5 pr-4 font-mono-tabular">{log.action}</td>
                  <td className="py-2.5 pr-4">{log.actor_email || 'System'}</td>
                  <td className="py-2.5 pr-4">{log.status}</td>
                  <td className="py-2.5 text-right font-mono-tabular ui-text-muted">
                    {formatDateTime(log.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
