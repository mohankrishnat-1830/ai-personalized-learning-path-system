import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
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
  ArrowUpRight,
  BookOpenCheck,
  Brain,
  Code2,
  Flame,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Target,
  TrendingUp,
  Sparkles,
} from 'lucide-react';
import { fetchStudentDashboard } from '../../api/dashboardApi';
import { extractApiError } from '../../api/client';
import type { StudentDashboardData } from '../../types/auth';
import { formatDateTime, formatShortDate } from '../../utils/validation';
import { getDifficultyBadgeMeta } from '../../utils/lms';
import { CourseBanner } from '../../components/courses/CourseBanner';
import './StudentDashboardPage.css';

const DONUT_COLORS = ['#3b82f6', '#10b981', '#6366f1', '#f59e0b'];
const TOOLTIP_STYLE = {
  backgroundColor: 'var(--surface-card)',
  borderColor: 'var(--border-hairline)',
  color: 'var(--text-primary)',
  borderRadius: '10px',
  fontSize: '12px',
};

type CourseFilterTab = 'all' | 'ongoing' | 'completed';

export function StudentDashboardPage() {
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [courseTab, setCourseTab] = useState<CourseFilterTab>('all');

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchStudentDashboard();
      setData(res);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load student dashboard from API.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="surface-card rounded-2xl p-6 h-28 animate-pulse" />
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
        <div className="flex items-start gap-3 text-red-400 mb-4">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-lg font-semibold">Dashboard Unavailable</h2>
            <p className="text-sm mt-1 ui-text-muted">
              {error || 'No dashboard payload returned.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer gradient-accent-btn"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry Connection</span>
        </button>
      </div>
    );
  }

  const {
    profile,
    summary,
    enrolled_courses,
    ongoing_courses,
    completed_courses,
    skill_analytics = [],
    activity_timeline = [],
    ml_insights,
    pending_course_interview,
    weak_topics = [],
    notifications,
    upcoming_events,
    recent_activities,
  } = data;

  const ongoingList =
    ongoing_courses ||
    enrolled_courses.filter((c) => c.status !== 'completed' && c.progress_percentage < 100);
  const completedList =
    completed_courses ||
    enrolled_courses.filter((c) => c.status === 'completed' || c.progress_percentage >= 100);

  const visibleCourses =
    courseTab === 'ongoing'
      ? ongoingList
      : courseTab === 'completed'
        ? completedList
        : enrolled_courses;

  const courseBarData = enrolled_courses.map((c) => ({
    name: c.title.length > 20 ? `${c.title.slice(0, 20)}…` : c.title,
    progress: c.progress_percentage,
  }));

  const engagementMix = [
    { name: 'Coding Runs', value: Math.max(0, summary.coding_submissions) },
    { name: 'Mock Tests', value: Math.max(0, summary.mock_tests_taken) },
    { name: 'AI Interviews', value: Math.max(0, summary.interview_sessions) },
    { name: 'Courses', value: Math.max(0, summary.enrolled_courses) },
  ].filter((item) => item.value > 0);

  const sortedSkills = [...skill_analytics].sort((a, b) => b.accuracy - a.accuracy);
  const strongestSkills = sortedSkills.filter((s) => s.accuracy >= 65).slice(0, 4);
  const radarData = skill_analytics.slice(0, 6).map((item) => {
    const clean = item.subject.split(',')[0].trim();
    return {
      subject: clean.length > 16 ? `${clean.slice(0, 15).trimEnd()}…` : clean,
      accuracy: item.accuracy,
      attempts: item.attempts,
    };
  });

  const predictedExamScore =
    typeof ml_insights?.predicted_exam_score === 'number'
      ? ml_insights.predicted_exam_score
      : null;
  const dropoutRisk =
    typeof ml_insights?.dropout_risk === 'string' ? ml_insights.dropout_risk : null;

  const kpis = [
    {
      label: 'Overall Learning Progress',
      value: `${summary.overall_progress}%`,
      meta: `${completedList.length} completed · ${ongoingList.length} ongoing`,
      icon: TrendingUp,
      toneClass: 'student-dash__kpi-icon--cobalt',
    },
    {
      label: 'Quiz & Assessment Accuracy',
      value: summary.quiz_accuracy === null ? 'No attempts' : `${summary.quiz_accuracy}%`,
      meta: `${summary.mock_tests_taken} mock tests · ${summary.coding_submissions} code runs`,
      icon: Target,
      toneClass: 'student-dash__kpi-icon--indigo',
    },
    {
      label: 'Coding Pass Rate',
      value:
        typeof summary.coding_pass_rate === 'number'
          ? `${summary.coding_pass_rate}%`
          : `${summary.coding_submissions} runs`,
      meta: `${summary.total_study_minutes ?? 0} total study minutes logged`,
      icon: Code2,
      toneClass: 'student-dash__kpi-icon--teal',
    },
    {
      label: 'Learning Streak',
      value: `${summary.learning_streak} days`,
      meta: `${summary.interview_sessions} AI interview session(s)`,
      icon: Flame,
      toneClass: 'student-dash__kpi-icon--sky',
    },
  ];

  return (
    <div className="space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div>
          <div className="text-xs font-medium mb-1.5 ui-text-muted flex flex-wrap items-center gap-2">
            <span>{profile.department || 'Computer Science'}</span>
            <span aria-hidden="true">·</span>
            <span>{profile.semester || 'Active Track'}</span>
            {profile.college && (
              <>
                <span aria-hidden="true">·</span>
                <span>{profile.college}</span>
              </>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            Welcome back, {profile.full_name}
          </h1>
          <p className="text-sm mt-1.5 max-w-2xl ui-text-secondary">
            {profile.headline || 'Track course mastery, proctored assessments, coding labs, and ML readiness.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/student/recommendations"
            className="ui-btn-outline px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 ui-text-accent" />
            <span>AI Recommendations</span>
          </Link>
          <Link
            to="/student/explore-courses"
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Explore Courses</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            to="/student/coding-lab"
            className="ui-btn-outline px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Coding Lab</span>
          </Link>
        </div>
      </section>

      {!profile.proctoring_policy_accepted && (
        <section className="student-dash__banner-warn rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-bold">Exam Integrity &amp; AI Monitoring Policy Pending</div>
              <p className="text-xs ui-text-secondary mt-0.5">
                Review and accept the AI camera &amp; microphone proctoring policy before entering topic quizzes, mock tests, coding labs, or AI interviews.
              </p>
            </div>
          </div>
          <Link
            to="/student/proctoring-policy"
            className="ui-btn-outline px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Review &amp; Accept Policy
          </Link>
        </section>
      )}

      {pending_course_interview && (
        <section className="student-dash__banner-alert rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <BookOpenCheck className="w-5 h-5 ui-text-accent shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-bold">
                Course Completion AI Interview Unlocked: {pending_course_interview.course_title}
              </div>
              <p className="text-xs ui-text-secondary mt-0.5">
                Complete your proctored technical interview grounded in this course&apos;s skills to finalize readiness evaluation.
              </p>
            </div>
          </div>
          <Link
            to={`/student/ai-interview?courseId=${pending_course_interview.course_id}`}
            className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Start Course Interview</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </section>
      )}

      <section aria-label="Academic KPI summary" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="surface-card surface-card-interactive rounded-xl p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="text-xs font-medium ui-text-muted">{item.label}</div>
                <span className={`student-dash__kpi-icon ${item.toneClass}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div>
                <div className="font-mono-tabular text-2xl font-bold mb-1">{item.value}</div>
                <div className="text-xs ui-text-muted">{item.meta}</div>
              </div>
            </div>
          );
        })}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 surface-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold">Learning Activity &amp; Score Trend</h2>
              <p className="text-xs mt-0.5 ui-text-muted">
                7-day study intensity across quizzes, coding labs, and mock tests
              </p>
            </div>
            <Link to="/student/analytics" className="text-xs font-semibold hover:underline ui-text-accent">
              Full Analytics
            </Link>
          </div>

          {activity_timeline.length > 0 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={activity_timeline} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dashQuizScoreFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="dashCodeScoreFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Area
                    type="monotone"
                    dataKey="quiz_score"
                    name="Quiz Avg %"
                    stroke="#3b82f6"
                    strokeWidth={2}
                    fill="url(#dashQuizScoreFill)"
                  />
                  <Area
                    type="monotone"
                    dataKey="coding_score"
                    name="Coding Pass %"
                    stroke="#10b981"
                    strokeWidth={2}
                    fill="url(#dashCodeScoreFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-xs py-8 ui-text-muted">
              Complete quizzes or coding exercises to populate your 7-day learning trajectory.
            </p>
          )}
        </section>

        <section className="xl:col-span-5 surface-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold">Subject &amp; Skill Radar</h2>
              <p className="text-xs mt-0.5 ui-text-muted">Accuracy across verified curriculum subjects</p>
            </div>
            <span className="text-xs font-mono-tabular ui-text-muted">
              {skill_analytics.length} topics
            </span>
          </div>

          {radarData.length >= 3 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData} outerRadius="68%">
                  <PolarGrid stroke="var(--border-hairline)" />
                  <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} />
                  <PolarRadiusAxis
                    angle={45}
                    domain={[0, 100]}
                    tickCount={3}
                    tick={{ fontSize: 9, fill: 'var(--text-muted)' }}
                  />
                  <Radar
                    name="Accuracy %"
                    dataKey="accuracy"
                    stroke="#3b82f6"
                    fill="#3b82f6"
                    fillOpacity={0.32}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          ) : skill_analytics.length > 0 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={radarData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                  <XAxis dataKey="subject" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="accuracy" name="Accuracy %" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-xs py-8 ui-text-muted">
              Submit topic quizzes to build your subject-level competency radar.
            </p>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 surface-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold">Courses &amp; Completion Tracking</h2>
              <p className="text-xs mt-0.5 ui-text-muted">Switch between ongoing and completed enrollments</p>
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${enrolled_courses.length})` },
                  { id: 'ongoing', label: `Ongoing (${ongoingList.length})` },
                  { id: 'completed', label: `Completed (${completedList.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCourseTab(tab.id)}
                  className={`student-dash__tab-btn ${
                    courseTab === tab.id ? 'student-dash__tab-btn--active' : ''
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {enrolled_courses.length > 0 && (
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={courseBarData} margin={{ top: 4, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="progress" name="Completion %" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {visibleCourses.length > 0 ? (
            <div className="space-y-3">
              {visibleCourses.map((course) => {
                const diffMeta = getDifficultyBadgeMeta(course.difficulty);
                return (
                  <div
                    key={course.enrollment_id}
                    className="surface-subtle rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
                  >
                    <div className="w-full sm:w-32 shrink-0">
                      <CourseBanner
                        title={course.title}
                        category={course.category}
                        difficulty={course.difficulty}
                        bannerUrl={course.banner_url || course.cover_image_url}
                        thumbnailUrl={course.thumbnail_url}
                        bannerTheme={course.banner_theme}
                        variant="compact"
                        showOverlayMeta={false}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to={`/student/courses/${course.course_id}`}
                          className="text-sm font-semibold hover:underline truncate"
                        >
                          {course.title}
                        </Link>
                        <span className="font-mono-tabular text-xs font-bold shrink-0">
                          {course.progress_percentage}%
                        </span>
                      </div>
                      <div className="student-dash__progress-track w-full h-1.5 rounded-full overflow-hidden">
                        <div
                          className="student-dash__progress-fill h-full rounded-full"
                          style={{ width: `${Math.min(100, Math.max(0, course.progress_percentage))}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] ui-text-muted">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${diffMeta.badgeClass}`}>
                          {diffMeta.label}
                        </span>
                        <span>{course.category}</span>
                        <span>·</span>
                        <span>{course.status === 'completed' ? 'Completed' : 'In Progress'}</span>
                      </div>
                    </div>
                    <Link
                      to={`/student/courses/${course.course_id}?learn=1`}
                      className="gradient-accent-btn px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      {course.progress_percentage >= 100 ? 'Certificate & Review' : 'Continue'}
                    </Link>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-8 text-center space-y-3">
              <div className="text-sm font-semibold">
                {courseTab === 'completed'
                  ? 'No completed courses yet'
                  : courseTab === 'ongoing'
                    ? 'No ongoing courses in progress'
                    : 'No course enrollments recorded yet'}
              </div>
              <Link
                to="/student/explore-courses"
                className="gradient-accent-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg"
              >
                <span>Browse Course Catalog</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
        </section>

        <section className="xl:col-span-5 space-y-6">
          <div className="surface-card rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Brain className="w-4 h-4 ui-text-accent" />
                <h2 className="font-display text-lg font-semibold">ML Insights &amp; Strengths</h2>
              </div>
              <Link to="/student/ai-learning-path" className="text-xs font-semibold hover:underline ui-text-accent">
                AI Roadmap
              </Link>
            </div>

            {predictedExamScore !== null && (
              <div className="surface-subtle rounded-xl p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] ui-text-muted">Predicted Exam Readiness</div>
                  <div className="font-mono-tabular text-xl font-bold">{predictedExamScore}%</div>
                </div>
                {dropoutRisk && (
                  <div className="text-right">
                    <div className="text-[11px] ui-text-muted">Dropout Risk</div>
                    <div
                      className={`text-xs font-bold ${
                        dropoutRisk === 'High'
                          ? 'text-red-400'
                          : dropoutRisk === 'Medium'
                            ? 'text-amber-400'
                            : 'ui-text-cyan'
                      }`}
                    >
                      {dropoutRisk}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="surface-subtle rounded-xl p-3.5 space-y-2">
                <div className="font-semibold ui-text-cyan">Strongest Topics</div>
                {strongestSkills.length > 0 ? (
                  <ul className="space-y-1 ui-text-secondary">
                    {strongestSkills.map((sk) => (
                      <li key={sk.subject} className="flex items-center justify-between gap-2">
                        <span className="truncate">{sk.subject}</span>
                        <span className="font-mono-tabular font-semibold">{sk.accuracy}%</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="ui-text-muted">Complete quizzes to highlight top strengths.</p>
                )}
              </div>
              <div className="surface-subtle rounded-xl p-3.5 space-y-2">
                <div className="font-semibold text-amber-400">Focus Needed</div>
                {weak_topics.length > 0 ? (
                  <ul className="space-y-1 ui-text-secondary">
                    {weak_topics.slice(0, 4).map((wt, idx) => (
                      <li key={String(wt.id || wt._id || idx)} className="flex items-center justify-between gap-2">
                        <span className="truncate">{String(wt.topic_title || 'Topic')}</span>
                        <span className="font-mono-tabular font-semibold">{String(wt.accuracy ?? 0)}%</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="ui-text-muted">No weak topics flagged.</p>
                )}
              </div>
            </div>
          </div>

          <div className="surface-card rounded-2xl p-6">
            <div className="flex items-center justify-between mb-1">
              <h2 className="font-display text-lg font-semibold">Learning Activity Mix</h2>
              <Link to="/student/proctoring-policy" className="text-xs font-semibold hover:underline inline-flex items-center gap-1 ui-text-cyan">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Exam Integrity</span>
              </Link>
            </div>
            <p className="text-xs mb-3 ui-text-muted">
              Distribution across coding runs, mocks, interviews, and courses
            </p>
            {engagementMix.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-3">
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={engagementMix}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={38}
                        outerRadius={60}
                        paddingAngle={4}
                        animationDuration={350}
                      >
                        {engagementMix.map((entry, idx) => (
                          <Cell key={entry.name} fill={DONUT_COLORS[idx % DONUT_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2">
                  {engagementMix.map((item, idx) => (
                    <div key={item.name} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 ui-text-secondary">
                        <span className={`student-dash__swatch student-dash__swatch--${idx % 4}`} />
                        <span>{item.name}</span>
                      </span>
                      <span className="font-mono-tabular font-semibold">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs py-4 ui-text-muted">
                Start a course, quiz, or coding problem to populate your activity distribution.
              </p>
            )}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-5 surface-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold">Notifications &amp; Events</h2>
              <p className="text-xs mt-0.5 ui-text-muted">Recent alerts, reminders, and workspace schedule</p>
            </div>
            <div className="flex items-center gap-2 shrink-0 text-xs">
              <Link to="/student/notifications" className="font-semibold hover:underline ui-text-accent">
                All Alerts
              </Link>
              <span aria-hidden="true" className="ui-text-muted">·</span>
              <Link to="/student/settings?tab=notifications" className="font-semibold hover:underline ui-text-cyan">
                Preferences
              </Link>
            </div>
          </div>
          {notifications.length > 0 ? (
            <div className="divide-y">
              {notifications.slice(0, 3).map((note) => (
                <div key={note._id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{note.title}</span>
                    <span className="text-[11px] font-mono-tabular ui-text-muted">
                      {formatShortDate(note.created_at)}
                    </span>
                  </div>
                  <p className="text-xs mt-0.5 ui-text-secondary">{note.message}</p>
                </div>
              ))}
            </div>
          ) : null}
          {upcoming_events.length > 0 ? (
            <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
              <div className="flex items-center justify-between text-[11px] font-semibold ui-text-muted">
                <span>Upcoming Events</span>
                <Link to="/student/calendar" className="hover:underline ui-text-accent">
                  Open Calendar
                </Link>
              </div>
              {upcoming_events.slice(0, 3).map((ev) => (
                <div key={ev._id} className="text-xs flex items-center justify-between gap-2">
                  <span className="font-medium truncate">{ev.title}</span>
                  <span className="font-mono-tabular ui-text-muted shrink-0">
                    {formatShortDate(ev.start_date)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            notifications.length === 0 && (
              <p className="text-xs py-2 ui-text-muted">No notifications or events scheduled.</p>
            )
          )}
          <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-2 text-xs">
            <Link to="/student/mail" className="ui-btn-outline px-3 py-1.5 rounded-lg font-semibold">
              Open Mail
            </Link>
            <Link to="/student/calendar" className="ui-btn-outline px-3 py-1.5 rounded-lg font-semibold">
              Calendar
            </Link>
            <Link to="/student/notes" className="ui-btn-outline px-3 py-1.5 rounded-lg font-semibold">
              Notes
            </Link>
          </div>
        </section>

        <section className="xl:col-span-7 surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold mb-1">Recent Account Activity</h2>
          <p className="text-xs mb-4 ui-text-muted">
            Verified security &amp; session logs stored in MongoDB audit_logs
          </p>
          {recent_activities.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="ui-table-head">
                    <th className="py-2 font-semibold">Event</th>
                    <th className="py-2 font-semibold">Status</th>
                    <th className="py-2 font-semibold text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {recent_activities.map((act) => (
                    <tr key={act._id} className="ui-row-divider">
                      <td className="py-2.5 pr-4 font-mono-tabular">{act.action}</td>
                      <td className="py-2.5 pr-4">{act.status}</td>
                      <td className="py-2.5 text-right font-mono-tabular ui-text-muted">
                        {formatDateTime(act.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs ui-text-muted">No recorded events yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}
