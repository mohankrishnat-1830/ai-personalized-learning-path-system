import React, { useEffect, useMemo, useState } from 'react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  PieChart,
  Pie,
  Cell,
  ReferenceLine,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import { AlertCircle, Award, Clock, Code2, RefreshCw, ShieldCheck } from 'lucide-react';
import { fetchStudentAnalytics } from '../../api/aiApi';
import { extractApiError } from '../../api/client';
import type { StudentAnalyticsData } from '../../types/platform';
import { formatDurationMinutes, classifyTopicMastery } from '../../utils/lms';
import { buildChronologicalAssessmentSeries } from '../../utils/analytics';
import './StudentAnalyticsPage.css';

const VERDICT_COLORS = ['#0d9488', '#d97706'];
const INTEGRITY_COLORS = ['#10b981', '#d97706', '#ef4444'];
const TOOLTIP_STYLE = {
  backgroundColor: 'var(--surface-card)',
  borderColor: 'var(--border-hairline)',
  borderRadius: '10px',
  fontSize: '12px',
};

export function StudentAnalyticsPage() {
  const [data, setData] = useState<StudentAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewFilter, setViewFilter] = useState<'all' | 'assessments' | 'mastery'>('all');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchStudentAnalytics());
    } catch (err) {
      setError(extractApiError(err, 'Unable to load student analytics.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const timelineSeries = useMemo(
    () => (data ? buildChronologicalAssessmentSeries(data.quiz_trend, data.mock_trend) : []),
    [data],
  );

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="surface-card rounded-xl p-5 h-28 animate-pulse" />
          ))}
        </div>
        <div className="surface-card rounded-2xl p-6 h-72 animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="surface-card rounded-2xl p-8 max-w-xl">
        <div className="flex items-start gap-3 text-red-600 dark:text-red-400 mb-4">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-lg font-semibold">Analytics Unavailable</h2>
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

  const { summary, topic_performance, competency_radar = [], coding_verdict_mix = [], proctoring_summary } = data;

  const kpis = [
    {
      label: 'Total Study Time',
      value: formatDurationMinutes(summary.total_study_minutes),
      meta: 'Tracked syllabus engagement',
      icon: Clock,
      toneClass: 'student-analytics__kpi-icon--cobalt',
    },
    {
      label: 'Assessments Taken',
      value: `${summary.quizzes_completed + summary.mock_tests_completed}`,
      meta: `${summary.quizzes_completed} quizzes · ${summary.mock_tests_completed} mocks`,
      icon: Award,
      toneClass: 'student-analytics__kpi-icon--indigo',
    },
    {
      label: 'Coding Pass Rate',
      value: `${summary.coding_pass_rate}%`,
      meta: `${summary.coding_passed} of ${summary.coding_submissions} runs`,
      icon: Code2,
      toneClass: 'student-analytics__kpi-icon--teal',
    },
    {
      label: 'Predicted Readiness',
      value: summary.predicted_readiness !== null ? `${summary.predicted_readiness}%` : '--',
      meta:
        summary.avg_interview_score > 0
          ? `Interview avg ${summary.avg_interview_score}%`
          : 'Complete an AI interview for oral score',
      icon: ShieldCheck,
      toneClass: 'student-analytics__kpi-icon--sky',
    },
  ];

  const topicChart = [...topic_performance]
    .sort((a, b) => a.accuracy - b.accuracy)
    .map((t) => ({
      topic: t.topic_title.length > 22 ? `${t.topic_title.slice(0, 21)}…` : t.topic_title,
      accuracy: t.accuracy,
    }));

  const integrityPie = proctoring_summary
    ? [
        { name: 'Clean Sessions', value: proctoring_summary.clean_sessions },
        { name: 'Flagged', value: proctoring_summary.flagged_sessions },
        { name: 'Terminated', value: proctoring_summary.terminated_sessions },
      ].filter((d) => d.value > 0)
    : [];

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="text-xs font-medium mb-1.5 ui-text-cyan">
            Performance Telemetry · Live MongoDB Aggregations
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Student Performance Analytics</h1>
          <p className="text-sm mt-1.5 max-w-2xl ui-text-secondary">
            Multi-dimensional competency radar, chronological assessment progression, topic mastery bars, and coding integrity mix.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(
            [
              { id: 'all', label: 'All Views' },
              { id: 'assessments', label: 'Assessment Curves' },
              { id: 'mastery', label: 'Mastery & Integrity' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewFilter(tab.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap transition-colors ${
                viewFilter === tab.id ? 'gradient-accent-btn' : 'student-analytics__tab'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="surface-card surface-card-interactive rounded-xl p-5">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="text-xs font-medium ui-text-muted">{item.label}</div>
                <span className={`student-analytics__kpi-icon ${item.toneClass}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="font-mono-tabular text-2xl font-bold mb-1">{item.value}</div>
              <div className="text-xs ui-text-muted">{item.meta}</div>
            </div>
          );
        })}
      </section>

      {(viewFilter === 'all' || viewFilter === 'assessments') && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <section className="xl:col-span-5 surface-card rounded-2xl p-6">
            <h2 className="font-display text-lg font-semibold mb-1">Competency Pillar Radar</h2>
            <p className="text-xs mb-4 ui-text-muted">
              Your performance across 6 academic dimensions vs 75% cohort benchmark
            </p>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={competency_radar} outerRadius="72%">
                  <PolarGrid stroke="var(--border-hairline)" />
                  <PolarAngleAxis dataKey="pillar" tick={{ fontSize: 10, fill: '#64748b' }} />
                  <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 9, fill: '#64748b' }} />
                  <Radar name="Benchmark" dataKey="benchmark" stroke="#0d9488" fill="#0d9488" fillOpacity={0.14} />
                  <Radar name="Your Score" dataKey="score" stroke="#1d4ed8" fill="#1d4ed8" fillOpacity={0.34} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="xl:col-span-7 surface-card rounded-2xl p-6">
            <h2 className="font-display text-lg font-semibold mb-1">Chronological Assessment Curve</h2>
            <p className="text-xs mb-4 ui-text-muted">
              Time-ordered quiz & mock test scores against the 75% mastery benchmark
            </p>
            {timelineSeries.length > 0 ? (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timelineSeries} margin={{ top: 14, right: 20, left: -12, bottom: 8 }}>
                    <defs>
                      <linearGradient id="studentAccuracyArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.42} />
                        <stop offset="95%" stopColor="#0d9488" stopOpacity={0.04} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <ReferenceLine
                      y={75}
                      stroke="#0d9488"
                      strokeDasharray="4 4"
                      label={{ value: 'Target 75%', position: 'insideTopRight', fontSize: 10, fill: '#0d9488' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="accuracy"
                      name="Score %"
                      stroke="#1d4ed8"
                      strokeWidth={2.5}
                      fill="url(#studentAccuracyArea)"
                      dot={{ r: 4, fill: '#1d4ed8' }}
                      animationDuration={350}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-xs py-16 text-center ui-text-muted">
                Submit quizzes or mock tests to visualize chronological accuracy curves.
              </p>
            )}
          </section>
        </div>
      )}

      {(viewFilter === 'all' || viewFilter === 'mastery') && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <section className="xl:col-span-7 surface-card rounded-2xl p-6">
            <h2 className="font-display text-lg font-semibold mb-1">Topic Mastery Ranking</h2>
            <p className="text-xs mb-4 ui-text-muted">
              Topics sorted from lowest accuracy to highest for focused revision
            </p>
            {topicChart.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topicChart} layout="vertical" margin={{ top: 6, right: 18, left: 8, bottom: 0 }}>
                    <defs>
                      <linearGradient id="topicMasteryBar" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#1d4ed8" />
                        <stop offset="100%" stopColor="#0d9488" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis type="category" dataKey="topic" width={145} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="accuracy" name="Accuracy %" fill="url(#topicMasteryBar)" radius={[0, 8, 8, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-xs py-12 text-center ui-text-muted">
                Complete topic quizzes to populate topic mastery analytics.
              </p>
            )}
          </section>

          <section className="xl:col-span-5 surface-card rounded-2xl p-6 flex flex-col justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold mb-1">Coding Verdicts & Proctoring</h2>
              <p className="text-xs mb-4 ui-text-muted">
                Test case pass share & proctored exam integrity summary
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-center ui-text-secondary">Coding Submissions</div>
                {coding_verdict_mix.some((d) => d.value > 0) ? (
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={coding_verdict_mix}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={34}
                          outerRadius={56}
                          paddingAngle={4}
                          animationDuration={350}
                        >
                          {coding_verdict_mix.map((entry, idx) => (
                            <Cell key={entry.name} fill={VERDICT_COLORS[idx % VERDICT_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="h-44 flex items-center justify-center text-xs ui-text-muted">
                    No code runs yet
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-center ui-text-secondary">Proctored Integrity</div>
                {integrityPie.length > 0 ? (
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={integrityPie}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={34}
                          outerRadius={56}
                          paddingAngle={4}
                          animationDuration={350}
                        >
                          {integrityPie.map((entry, idx) => (
                            <Cell key={entry.name} fill={INTEGRITY_COLORS[idx % INTEGRITY_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="h-44 flex flex-col items-center justify-center text-center px-2">
                    <span className="font-mono-tabular text-xl font-bold text-emerald-600 dark:text-emerald-400">
                      100%
                    </span>
                    <span className="text-[11px] mt-1 ui-text-muted">
                      Zero integrity incidents recorded
                    </span>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      <section className="surface-card rounded-2xl p-6">
        <h2 className="font-display text-lg font-semibold mb-4">Topic Mastery Ledger</h2>
        {topic_performance.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="text-xs ui-table-head">
                  <th className="py-2.5 font-semibold">Topic</th>
                  <th className="py-2.5 font-semibold">Classification</th>
                  <th className="py-2.5 font-semibold">Attempts</th>
                  <th className="py-2.5 font-semibold text-right">Accuracy</th>
                </tr>
              </thead>
              <tbody>
                {topic_performance.map((t) => (
                  <tr key={t._id} className="ui-row-divider">
                    <td className="py-3 pr-4 font-medium">{t.topic_title}</td>
                    <td className="py-3 pr-4 text-xs ui-text-secondary">
                      {classifyTopicMastery(t.accuracy)}
                    </td>
                    <td className="py-3 pr-4 font-mono-tabular text-xs">{t.attempts}</td>
                    <td className="py-3 text-right font-mono-tabular font-semibold">{t.accuracy}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs ui-text-muted">No topic records yet.</p>
        )}
      </section>
    </div>
  );
}
