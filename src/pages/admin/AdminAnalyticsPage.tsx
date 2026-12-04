import React, { useEffect, useState } from 'react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  ComposedChart,
  Line,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import { AlertCircle, BookOpen, CheckCircle2, Code2, RefreshCw, Users } from 'lucide-react';
import { fetchAdminAnalytics } from '../../api/aiApi';
import { extractApiError } from '../../api/client';
import type { AdminAnalyticsData } from '../../types/platform';
import './AdminAnalyticsPage.css';

const PROCTOR_COLORS = ['#10b981', '#d97706', '#1d4ed8', '#ef4444'];
const TOOLTIP_STYLE = {
  backgroundColor: 'var(--surface-card)',
  borderColor: 'var(--border-hairline)',
  borderRadius: '10px',
  fontSize: '12px',
};

export function AdminAnalyticsPage() {
  const [data, setData] = useState<AdminAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchAdminAnalytics());
    } catch (err) {
      setError(extractApiError(err, 'Unable to load institutional analytics.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return <div className="surface-card rounded-2xl p-6 h-72 animate-pulse" aria-busy="true" />;
  }

  if (error || !data) {
    return (
      <div className="surface-card rounded-2xl p-8 max-w-xl">
        <div className="flex items-start gap-3 text-red-600 dark:text-red-400 mb-4">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <div>
            <h2 className="font-display text-lg font-semibold">Analytics Unavailable</h2>
            <p className="text-xs mt-1">{error}</p>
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

  const {
    kpis,
    course_summary,
    module_performance = [],
    topic_performance_breakdown = [],
    final_assessment_performance,
    course_breakdown,
    institutional_weak_topics,
    proctoring_breakdown = [],
    institutional_radar = [],
    assessment_mix = [],
    activity_timeline = [],
    language_distribution = [],
    manager_workload = [],
  } = data;

  const courseChart = course_breakdown.map((c) => ({
    name: c.title.length > 20 ? `${c.title.slice(0, 19)}…` : c.title,
    enrollments: c.enrollments,
    completed: c.completed || 0,
  }));

  const weakChart = institutional_weak_topics.map((w) => ({
    topic: w.topic_title.length > 22 ? `${w.topic_title.slice(0, 21)}…` : w.topic_title,
    accuracy: w.avg_accuracy,
    learners: w.affected_learners,
  }));

  const activeProctorSlices = proctoring_breakdown.filter((p) => p.count > 0);

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="text-xs font-medium mb-1 ui-text-cyan">
            Institutional Telemetry · Cohort & Exam Integrity Diagnostics
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Institutional Analytics</h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Cross-cohort competency radar, course participation, assessment channel mix, and proctoring integrity rates.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="ui-btn-outline px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer shrink-0 whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Data</span>
        </button>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="surface-card surface-card-interactive rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs ui-text-muted">Active Learners</span>
            <Users className="w-4 h-4 admin-analytics__kpi-icon--cobalt" />
          </div>
          <div className="font-mono-tabular text-2xl font-bold">
            {kpis.active_students}/{kpis.total_students}
          </div>
          <div className="text-xs mt-1 ui-text-muted">Verified active cohort accounts</div>
        </div>
        <div className="surface-card surface-card-interactive rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs ui-text-muted">Course Enrollments</span>
            <BookOpen className="w-4 h-4 admin-analytics__kpi-icon--teal" />
          </div>
          <div className="font-mono-tabular text-2xl font-bold">{kpis.total_enrollments}</div>
          <div className="text-xs mt-1 ui-text-muted">{kpis.completed_enrollments} completed tracks</div>
        </div>
        <div className="surface-card surface-card-interactive rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs ui-text-muted">Avg Quiz / Mock Accuracy</span>
            <CheckCircle2 className="w-4 h-4 admin-analytics__kpi-icon--indigo" />
          </div>
          <div className="font-mono-tabular text-2xl font-bold">
            {kpis.avg_quiz_accuracy}% / {kpis.avg_mock_accuracy}%
          </div>
          <div className="text-xs mt-1 ui-text-muted">Institution-wide assessment averages</div>
        </div>
        <div className="surface-card surface-card-interactive rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs ui-text-muted">Coding Pass Rate</span>
            <Code2 className="w-4 h-4 admin-analytics__kpi-icon--sky" />
          </div>
          <div className="font-mono-tabular text-2xl font-bold">{kpis.coding_pass_rate}%</div>
          <div className="text-xs mt-1 ui-text-muted">{kpis.coding_submissions} total submissions</div>
        </div>
      </section>

      {course_summary && (
        <section className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="surface-card rounded-xl p-4">
              <div className="text-[11px] ui-text-muted">Total Courses</div>
              <div className="font-mono-tabular text-xl font-bold mt-1">{course_summary.total_courses}</div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-[11px] ui-text-muted">Published / Draft</div>
              <div className="font-mono-tabular text-xl font-bold mt-1">
                {course_summary.published_courses} / {course_summary.draft_courses}
              </div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-[11px] text-emerald-400 font-semibold">Easy Courses</div>
              <div className="font-mono-tabular text-xl font-bold mt-1">{course_summary.by_difficulty.easy}</div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-[11px] text-amber-400 font-semibold">Medium Courses</div>
              <div className="font-mono-tabular text-xl font-bold mt-1">{course_summary.by_difficulty.medium}</div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-[11px] text-violet-400 font-semibold">Advanced Courses</div>
              <div className="font-mono-tabular text-xl font-bold mt-1">{course_summary.by_difficulty.advanced}</div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-[11px] ui-text-muted">Completion Rate</div>
              <div className="font-mono-tabular text-xl font-bold mt-1">{course_summary.completion_rate}%</div>
            </div>
          </div>

          {final_assessment_performance && (
            <div className="surface-card rounded-2xl p-5 grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="ui-text-muted">Final Mock Quiz Avg</div>
                <div className="font-mono-tabular text-lg font-bold mt-0.5">
                  {final_assessment_performance.mock_quiz_avg_accuracy}% ({final_assessment_performance.mock_quiz_attempts} runs)
                </div>
              </div>
              <div>
                <div className="ui-text-muted">Coding Pass Rate</div>
                <div className="font-mono-tabular text-lg font-bold mt-0.5">
                  {final_assessment_performance.coding_pass_rate}% ({final_assessment_performance.coding_attempts} runs)
                </div>
              </div>
              <div>
                <div className="ui-text-muted">AI Interview Avg</div>
                <div className="font-mono-tabular text-lg font-bold mt-0.5">
                  {final_assessment_performance.interview_avg_score}% ({final_assessment_performance.interview_completed}/{final_assessment_performance.interview_sessions})
                </div>
              </div>
              <div>
                <div className="ui-text-muted">Certificates Issued</div>
                <div className="font-mono-tabular text-lg font-bold mt-0.5">
                  {final_assessment_performance.certificates_issued}
                </div>
              </div>
            </div>
          )}

          {(module_performance.length > 0 || topic_performance_breakdown.length > 0) && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <div className="surface-card rounded-2xl p-5">
                <h2 className="font-display text-base font-bold mb-3">Module Performance (MongoDB)</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="ui-table-head">
                        <th className="py-2 pr-3">Module</th>
                        <th className="py-2 pr-3">Course</th>
                        <th className="py-2 pr-3">Quiz Avg</th>
                        <th className="py-2 text-right">Completion</th>
                      </tr>
                    </thead>
                    <tbody>
                      {module_performance.slice(0, 8).map((mp) => (
                        <tr key={mp.module_id} className="ui-row-divider">
                          <td className="py-2 pr-3 font-medium">{mp.title}</td>
                          <td className="py-2 pr-3 ui-text-muted">{mp.course_title}</td>
                          <td className="py-2 pr-3 font-mono-tabular">{mp.avg_quiz_accuracy}%</td>
                          <td className="py-2 text-right font-mono-tabular">{mp.completion_rate}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="surface-card rounded-2xl p-5">
                <h2 className="font-display text-base font-bold mb-3">Topic Performance (MongoDB)</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="ui-table-head">
                        <th className="py-2 pr-3">Topic</th>
                        <th className="py-2 pr-3">Attempts</th>
                        <th className="py-2 pr-3">Learners</th>
                        <th className="py-2 text-right">Avg Accuracy</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topic_performance_breakdown.slice(0, 8).map((tp) => (
                        <tr key={tp.topic_id} className="ui-row-divider">
                          <td className="py-2 pr-3 font-medium">{tp.topic_title}</td>
                          <td className="py-2 pr-3 font-mono-tabular">{tp.attempts}</td>
                          <td className="py-2 pr-3 font-mono-tabular">{tp.learners}</td>
                          <td className="py-2 text-right font-mono-tabular font-semibold">{tp.avg_accuracy}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-5 surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold mb-1">Institutional Health Radar</h2>
          <p className="text-xs mb-4 ui-text-muted">Actual cohort performance vs institutional benchmarks</p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={institutional_radar} outerRadius="72%">
                <PolarGrid stroke="var(--border-hairline)" />
                <PolarAngleAxis dataKey="pillar" tick={{ fontSize: 10, fill: '#64748b' }} />
                <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 9, fill: '#64748b' }} />
                <Radar name="Target" dataKey="target" stroke="#0d9488" fill="#0d9488" fillOpacity={0.14} />
                <Radar name="Cohort Actual" dataKey="score" stroke="#1d4ed8" fill="#1d4ed8" fillOpacity={0.34} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-7 surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold mb-1">Assessment Channel Performance</h2>
          <p className="text-xs mb-4 ui-text-muted">
            Submission volume vs average mastery score across assessment modes
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={assessment_mix} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="adminAssessGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1d4ed8" />
                    <stop offset="100%" stopColor="#0d9488" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="channel" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar yAxisId="left" dataKey="attempts" name="Attempts" fill="url(#adminAssessGrad)" radius={[8, 8, 0, 0]} />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="avg_score"
                  name="Avg Score %"
                  stroke="#d97706"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold mb-1">Enrollments & Completions by Course</h2>
          <p className="text-xs mb-4 ui-text-muted">Student participation across published curriculum</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={courseChart} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="enrollments" name="Enrolled" fill="#1d4ed8" radius={[6, 6, 0, 0]} />
                <Bar dataKey="completed" name="Completed" fill="#0d9488" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-5 surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold mb-1">Proctoring Integrity Distribution</h2>
          <p className="text-xs mb-4 ui-text-muted">Clean vs flagged & terminated proctored sessions</p>
          {activeProctorSlices.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-3">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activeProctorSlices}
                      dataKey="count"
                      nameKey="status"
                      innerRadius={42}
                      outerRadius={68}
                      paddingAngle={4}
                      animationDuration={350}
                    >
                      {activeProctorSlices.map((entry, idx) => (
                        <Cell key={entry.status} fill={PROCTOR_COLORS[idx % PROCTOR_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2">
                {proctoring_breakdown.map((row, idx) => (
                  <div key={row.status} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 ui-text-secondary">
                      <span className={`admin-analytics__swatch admin-analytics__swatch--${idx % 4}`} />
                      <span>{row.status}</span>
                    </span>
                    <span className="font-mono-tabular font-semibold">{row.count}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="h-52 flex flex-col items-center justify-center text-center">
              <div className="font-mono-tabular text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                100% Clean
              </div>
              <p className="text-xs mt-1 ui-text-muted">No proctored assessment incidents recorded yet.</p>
            </div>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-6 surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold mb-1">7-Day Institutional Activity Velocity</h2>
          <p className="text-xs mb-4 ui-text-muted">Daily quiz attempts, coding/SQL submissions, and mock test sessions</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activity_timeline} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="adminActQuiz" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="adminActCode" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0d9488" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#0d9488" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Area type="monotone" dataKey="quizzes" name="Quizzes" stroke="#1d4ed8" fill="url(#adminActQuiz)" strokeWidth={2} />
                <Area type="monotone" dataKey="coding" name="Coding & SQL" stroke="#0d9488" fill="url(#adminActCode)" strokeWidth={2} />
                <Area type="monotone" dataKey="mocks" name="Mocks" stroke="#d97706" fill="none" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-6 surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold mb-1">7-Language Coding & SQL Pass Analytics</h2>
          <p className="text-xs mb-4 ui-text-muted">Submission volume vs passed runs across C, C++, Java, JS, Python, React & SQL</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={language_distribution} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="language" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="submissions" name="Submissions" fill="#1d4ed8" radius={[6, 6, 0, 0]} />
                <Bar dataKey="passed" name="Passed All" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="surface-card rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-lg font-semibold">Manager Ownership & Content Governance Workload</h2>
            <p className="text-xs mt-0.5 ui-text-muted">
              Split responsibility matrix showing who manages courses, quizzes, and coding/SQL labs
            </p>
          </div>
          <span className="font-mono-tabular text-xs ui-text-muted">
            {manager_workload.length} Assigned Staff Owners
          </span>
        </div>
        {manager_workload.length > 0 ? (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={manager_workload} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="manager_name" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="courses" name="Courses" stackId="a" fill="#1d4ed8" radius={[0, 0, 0, 0]} />
                <Bar dataKey="quizzes" name="Quizzes" stackId="a" fill="#0d9488" radius={[0, 0, 0, 0]} />
                <Bar dataKey="coding_labs" name="Coding & SQL Labs" stackId="a" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-xs py-6 ui-text-muted">No manager ownership records available yet.</p>
        )}
      </section>

      <section className="surface-card rounded-2xl p-6">
        <h2 className="font-display text-lg font-semibold mb-1">Cohort Weak-Topic Signals</h2>
        <p className="text-xs mb-4 ui-text-muted">
          Lowest average accuracy topics requiring faculty reinforcement
        </p>
        {institutional_weak_topics.length > 0 ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-center">
            <div className="xl:col-span-6 h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weakChart} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis type="category" dataKey="topic" width={140} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="accuracy" name="Avg Accuracy %" fill="#d97706" radius={[0, 8, 8, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="xl:col-span-6 overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="text-xs ui-table-head">
                    <th className="py-2 font-semibold">Topic</th>
                    <th className="py-2 font-semibold">Learners Flagged</th>
                    <th className="py-2 font-semibold text-right">Avg Accuracy</th>
                  </tr>
                </thead>
                <tbody>
                  {institutional_weak_topics.map((w) => (
                    <tr key={w.topic_title} className="ui-row-divider">
                      <td className="py-2.5 pr-3 font-medium">{w.topic_title}</td>
                      <td className="py-2.5 pr-3 font-mono-tabular text-xs">{w.affected_learners}</td>
                      <td className="py-2.5 text-right font-mono-tabular font-semibold">{w.avg_accuracy}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <p className="text-xs py-6 ui-text-muted">No cohort weak topics flagged yet.</p>
        )}
      </section>
    </div>
  );
}
