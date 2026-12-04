import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  Lock,
  Mic,
  PlayCircle,
  Sparkles,
} from 'lucide-react';
import {
  fetchLearningProgress,
  fetchQuizResults,
  fetchTopicPerformance,
} from '../../api/lmsApi';
import { extractApiError } from '../../api/client';
import type {
  ProgressHistoryItem,
  QuizResultHistoryItem,
  TopicPerformanceItem,
} from '../../types/lms';
import {
  classifyTopicMastery,
  formatDurationMinutes,
  getDifficultyBadgeMeta,
  normalizeDifficultyTier,
} from '../../utils/lms';
import { formatDateTime, formatShortDate } from '../../utils/validation';
import { CourseBanner } from '../../components/courses/CourseBanner';
import './MyLearningPage.css';

type FilterTab = 'all' | 'easy' | 'medium' | 'advanced' | 'completed';

export function MyLearningPage() {
  const [items, setItems] = useState<ProgressHistoryItem[]>([]);
  const [quizResults, setQuizResults] = useState<QuizResultHistoryItem[]>([]);
  const [topicPerf, setTopicPerf] = useState<TopicPerformanceItem[]>([]);
  const [tab, setTab] = useState<FilterTab>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [progressList, resultsList, topicList] = await Promise.all([
        fetchLearningProgress(),
        fetchQuizResults(),
        fetchTopicPerformance(),
      ]);
      setItems(progressList);
      setQuizResults(resultsList);
      setTopicPerf(topicList);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load learning progress from MongoDB.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const sortOrder = (list: ProgressHistoryItem[]) =>
    [...list].sort((a, b) => {
      const tierRank = { easy: 1, medium: 2, advanced: 3 };
      const ra = tierRank[normalizeDifficultyTier(a.difficulty)];
      const rb = tierRank[normalizeDifficultyTier(b.difficulty)];
      if (ra !== rb) return ra - rb;
      const oa = a.display_order ?? 9999;
      const ob = b.display_order ?? 9999;
      if (oa !== ob) return oa - ob;
      return (a.title || '').localeCompare(b.title || '');
    });

  const ongoingItems = useMemo(
    () => sortOrder(items.filter((i) => i.status !== 'completed' && i.progress_percentage < 100)),
    [items],
  );
  const completedItems = useMemo(
    () => sortOrder(items.filter((i) => i.status === 'completed' || i.progress_percentage >= 100)),
    [items],
  );
  const easyItems = useMemo(
    () => sortOrder(items.filter((i) => normalizeDifficultyTier(i.difficulty) === 'easy')),
    [items],
  );
  const mediumItems = useMemo(
    () => sortOrder(items.filter((i) => normalizeDifficultyTier(i.difficulty) === 'medium')),
    [items],
  );
  const advancedItems = useMemo(
    () => sortOrder(items.filter((i) => normalizeDifficultyTier(i.difficulty) === 'advanced')),
    [items],
  );

  const visibleItems =
    tab === 'easy'
      ? easyItems
      : tab === 'medium'
        ? mediumItems
        : tab === 'advanced'
          ? advancedItems
          : tab === 'completed'
            ? completedItems
            : sortOrder(items);

  // Pending Assessments broken out by Mock Quiz, Mock Coding, AI Interview
  const pendingAssessments = useMemo(() => {
    const mockQuizzes: Array<{ course: ProgressHistoryItem; status: string; url: string }> = [];
    const mockCodings: Array<{ course: ProgressHistoryItem; status: string; url: string }> = [];
    const aiInterviews: Array<{ course: ProgressHistoryItem; status: string; url: string }> = [];

    for (const item of items) {
      const stages = item.final_assessment_stages || [];
      for (const st of stages) {
        if (st.status === 'skipped' || st.status === 'completed') continue;
        if (st.key === 'final_mock_quiz') {
          mockQuizzes.push({ course: item, status: st.status, url: st.action_url || '/student/mock-tests' });
        } else if (st.key === 'final_mock_coding') {
          mockCodings.push({
            course: item,
            status: st.status,
            url: st.action_url || `/student/coding-lab?courseId=${item.course_id}`,
          });
        } else if (st.key === 'ai_interview') {
          aiInterviews.push({
            course: item,
            status: st.status,
            url: st.action_url || `/student/ai-interview?courseId=${item.course_id}`,
          });
        }
      }
    }
    return { mockQuizzes, mockCodings, aiInterviews };
  }, [items]);

  const earnedCertificates = useMemo(
    () =>
      items
        .filter((i) => Boolean(i.certificate))
        .map((i) => ({ courseTitle: i.title, courseId: i.course_id, cert: i.certificate! })),
    [items],
  );

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">My Learning</h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Resume active lessons, track difficulty progression, finish pending assessments, and manage certificates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/student/recommendations"
            className="ui-btn-outline px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 ui-text-accent" />
            <span>AI Recommendations</span>
          </Link>
          <Link
            to="/student/explore-courses"
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>Explore Catalog</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      {error && (
        <div role="alert" className="ui-alert-error p-3.5 rounded-xl flex items-center gap-2.5 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Continue Learning Section */}
      {!loading && ongoingItems.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold">Continue Learning</h2>
              <p className="text-xs ui-text-muted">Jump directly back to your next incomplete topic or activity</p>
            </div>
            <span className="text-xs font-mono-tabular ui-text-muted">{ongoingItems.length} active</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {ongoingItems.slice(0, 4).map((item) => {
              const diffMeta = getDifficultyBadgeMeta(item.difficulty);
              return (
                <article
                  key={`resume-${item.course_id}`}
                  className="surface-card surface-card-interactive rounded-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-12"
                >
                  <div className="sm:col-span-5">
                    <CourseBanner
                      title={item.title}
                      category={item.category}
                      difficulty={item.difficulty}
                      bannerUrl={item.banner_url || item.cover_image_url}
                      thumbnailUrl={item.thumbnail_url}
                      bannerTheme={item.banner_theme}
                      showOverlayMeta={false}
                      className="h-full min-h-[140px]"
                    />
                  </div>
                  <div className="sm:col-span-7 p-5 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${diffMeta.badgeClass}`}>
                          {diffMeta.label}
                        </span>
                        <span className="font-mono-tabular text-sm font-bold text-emerald-400">
                          {item.progress_percentage}%
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold leading-snug">{item.title}</h3>
                      <div className="text-xs space-y-0.5 ui-text-secondary">
                        <div className="truncate">
                          <span className="ui-text-muted">Module:</span> {item.current_module_title || 'Core Curriculum'}
                        </div>
                        {item.current_topic_title && (
                          <div className="truncate">
                            <span className="ui-text-muted">Current Topic:</span> {item.current_topic_title}
                          </div>
                        )}
                        {item.next_activity_title && (
                          <div className="truncate ui-text-cyan">
                            <span className="ui-text-muted">Next:</span> {item.next_activity_title}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <div className="my-learning__progress-track w-full h-1.5 rounded-full overflow-hidden">
                        <div
                          className="my-learning__progress-fill h-full rounded-full transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, item.progress_percentage))}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono-tabular ui-text-muted">
                          {item.completed_topics_count}/{item.total_topics_count} topics
                        </span>
                        <Link
                          to={`/student/courses/${item.course_id}?learn=1${item.current_topic_id ? `&topicId=${item.current_topic_id}` : ''}`}
                          className="gradient-accent-btn px-3.5 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          <span>Resume Learning</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Enrolled Courses by Difficulty & Completion */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold">Enrolled Courses</h2>
          <div className="flex flex-wrap items-center gap-1 surface-subtle p-1 rounded-lg">
            {(
              [
                { id: 'all', label: `All (${items.length})` },
                { id: 'easy', label: `Easy (${easyItems.length})` },
                { id: 'medium', label: `Medium (${mediumItems.length})` },
                { id: 'advanced', label: `Advanced (${advancedItems.length})` },
                { id: 'completed', label: `Completed (${completedItems.length})` },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setTab(btn.id)}
                className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                  tab === btn.id ? 'surface-card ui-text-primary' : 'ui-text-muted'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5" aria-busy="true">
            {[1, 2, 3].map((n) => (
              <div key={n} className="surface-card rounded-2xl p-6 h-60 animate-pulse" />
            ))}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="surface-card rounded-2xl p-8 text-center space-y-3">
            <div className="text-sm font-semibold">No courses in this view yet</div>
            <p className="text-xs max-w-md mx-auto ui-text-muted">
              Explore courses to enroll and begin completing modules, quizzes, and coding labs.
            </p>
            <Link
              to="/student/explore-courses"
              className="gradient-accent-btn inline-block px-4 py-2 text-xs font-semibold rounded-lg"
            >
              Browse Courses
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {visibleItems.map((item) => {
              const isDone = item.status === 'completed' || item.progress_percentage >= 100;
              const diffMeta = getDifficultyBadgeMeta(item.difficulty);
              return (
                <article
                  key={item.course_id}
                  className="surface-card surface-card-interactive rounded-2xl overflow-hidden flex flex-col justify-between group"
                >
                  <div>
                    <Link to={`/student/courses/${item.course_id}`} className="block">
                      <CourseBanner
                        title={item.title}
                        category={item.category}
                        difficulty={item.difficulty}
                        bannerUrl={item.banner_url || item.cover_image_url}
                        thumbnailUrl={item.thumbnail_url}
                        bannerTheme={item.banner_theme}
                        variant="card"
                      />
                    </Link>

                    <div className="p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${diffMeta.badgeClass}`}>
                          {diffMeta.label}
                        </span>
                        <span className={`text-[11px] font-semibold ${isDone ? 'text-emerald-400' : 'ui-text-cyan'}`}>
                          {isDone ? 'Completed' : 'In Progress'}
                        </span>
                      </div>

                      <div>
                        <div className="text-xs font-medium ui-text-muted">
                          {item.current_module_title || item.category}
                        </div>
                        {item.current_topic_title && (
                          <div className="text-xs ui-text-secondary truncate mt-0.5">
                            Topic: {item.current_topic_title}
                          </div>
                        )}
                        {item.next_activity_title && !isDone && (
                          <div className="text-[11px] ui-text-cyan truncate mt-0.5">
                            Next: {item.next_activity_title}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-mono-tabular">
                          <span className="ui-text-muted">
                            {item.completed_topics_count}/{item.total_topics_count} topics
                          </span>
                          <span className="font-bold">{item.progress_percentage}%</span>
                        </div>
                        <div className="my-learning__progress-track w-full h-1.5 rounded-full overflow-hidden">
                          <div
                            className="my-learning__progress-fill h-full rounded-full transition-all"
                            style={{ width: `${Math.min(100, Math.max(0, item.progress_percentage))}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="my-learning__card-footer px-5 py-3.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono-tabular ui-text-muted">
                      {formatDurationMinutes(item.time_spent_minutes)} logged
                    </span>
                    <Link
                      to={`/student/courses/${item.course_id}?learn=1`}
                      className="gradient-accent-btn px-3.5 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {isDone ? <CheckCircle2 className="w-3.5 h-3.5" /> : <PlayCircle className="w-3.5 h-3.5" />}
                      <span>{isDone ? 'Review & Certificate' : 'Resume Learning'}</span>
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Pending Assessments: Mock Quiz · Mock Coding · AI Interview */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold">Pending Final Assessments</h2>
          <p className="text-xs ui-text-muted">
            Staged graduation pipeline across enrolled courses: Final Mock Quiz → Mock Coding → AI Interview
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              title: 'Mock Quiz',
              icon: ClipboardCheck,
              items: pendingAssessments.mockQuizzes,
              emptyText: 'No pending Mock Quizzes.',
              cta: 'Open Mock Quiz',
            },
            {
              title: 'Mock Coding Assessment',
              icon: Code2,
              items: pendingAssessments.mockCodings,
              emptyText: 'No pending Coding Assessments.',
              cta: 'Open Coding Lab',
            },
            {
              title: 'AI Interview',
              icon: Mic,
              items: pendingAssessments.aiInterviews,
              emptyText: 'No pending AI Interviews.',
              cta: 'Start AI Interview',
            },
          ].map((col) => {
            const Icon = col.icon;
            return (
              <div key={col.title} className="surface-card rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <Icon className="w-4 h-4 ui-text-accent" />
                    <span>{col.title}</span>
                  </div>
                  <span className="text-xs font-mono-tabular px-2 py-0.5 rounded surface-subtle">
                    {col.items.length}
                  </span>
                </div>
                {col.items.length === 0 ? (
                  <p className="text-xs ui-text-muted py-2">{col.emptyText}</p>
                ) : (
                  <div className="space-y-2.5">
                    {col.items.map((entry) => (
                      <div key={`${col.title}-${entry.course.course_id}`} className="surface-subtle rounded-xl p-3 space-y-2">
                        <div className="text-xs font-semibold truncate">{entry.course.title}</div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono-tabular ui-text-muted flex items-center gap-1">
                            {entry.status === 'locked' && <Lock className="w-3 h-3" />}
                            {entry.status === 'available' ? 'Unlocked & Ready' : 'Locked until prior step'}
                          </span>
                          {entry.status === 'available' ? (
                            <Link
                              to={entry.url}
                              className="gradient-accent-btn px-2.5 py-1 rounded-md text-[11px] font-semibold"
                            >
                              {col.cta}
                            </Link>
                          ) : (
                            <Link
                              to={`/student/courses/${entry.course.course_id}?learn=1`}
                              className="text-[11px] font-semibold ui-text-accent hover:underline"
                            >
                              Continue Course
                            </Link>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Certificates Section */}
      <section className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 ui-text-cyan" />
            <div>
              <h2 className="font-display text-lg font-bold">Certificates</h2>
              <p className="text-xs ui-text-muted">Verified credentials earned upon completing all mandatory assessments</p>
            </div>
          </div>
          <Link to="/student/portfolio" className="text-xs font-semibold ui-text-accent hover:underline">
            View Portfolio
          </Link>
        </div>

        {earnedCertificates.length === 0 ? (
          <div className="surface-subtle rounded-xl p-4 text-xs ui-text-muted flex items-center gap-2">
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Complete a course&apos;s modules, checkpoints, and final assessment stages to earn your verified certificate.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {earnedCertificates.map((entry) => (
              <div key={entry.cert.credential_code} className="surface-subtle rounded-xl p-4 space-y-2">
                <div className="text-xs font-bold ui-text-cyan">{entry.cert.credential_code}</div>
                <div className="text-sm font-semibold">{entry.cert.title || entry.courseTitle}</div>
                <div className="text-[11px] ui-text-muted">Issued {formatShortDate(entry.cert.issued_at)}</div>
                <Link
                  to={`/student/courses/${entry.courseId}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold ui-text-accent hover:underline"
                >
                  <span>View Course Record</span>
                  <ArrowUpRight className="w-3 h-3" />
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold mb-1">Recent Quiz Results</h2>
          <p className="text-xs mb-4 ui-text-muted">
            Verified quiz scores excluding any admin-invalidated attempts
          </p>
          {quizResults.length === 0 ? (
            <p className="text-xs py-4 ui-text-muted">
              No quiz attempts submitted yet. Open any enrolled course topic to start a quiz.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="text-xs ui-table-head">
                    <th className="py-2.5 pr-4 font-semibold">Quiz</th>
                    <th className="py-2.5 pr-4 font-semibold">Score</th>
                    <th className="py-2.5 pr-4 font-semibold">Accuracy</th>
                    <th className="py-2.5 font-semibold text-right">Submitted</th>
                  </tr>
                </thead>
                <tbody>
                  {quizResults.map((res) => (
                    <tr key={res.id} className="ui-row-divider">
                      <td className="py-3 pr-4">
                        <div className="font-medium">{res.quiz_title}</div>
                        {res.topic_title && (
                          <div className="text-xs ui-text-muted">{res.topic_title}</div>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        {res.score}/{res.total_marks}
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular font-semibold">{res.accuracy}%</td>
                      <td className="py-3 text-right text-xs font-mono-tabular ui-text-muted">
                        {formatDateTime(res.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="xl:col-span-5 surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold mb-1">Topic Mastery Signal</h2>
          <p className="text-xs mb-4 ui-text-muted">
            Aggregated accuracy per topic in topic_performance
          </p>
          {topicPerf.length === 0 ? (
            <p className="text-xs py-4 ui-text-muted">
              Complete topic quizzes to populate topic-level accuracy metrics.
            </p>
          ) : (
            <div className="divide-y">
              {topicPerf.map((tp) => {
                const band = classifyTopicMastery(tp.accuracy);
                return (
                  <div key={tp.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium">{tp.topic_title}</div>
                      <div className="text-xs font-mono-tabular ui-text-muted">
                        {tp.correct_answers}/{tp.total_questions} correct · {tp.attempts} attempt(s)
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono-tabular">{tp.accuracy}%</div>
                      <div
                        className={`text-xs font-medium ${
                          band === 'Needs Revision'
                            ? 'text-red-400'
                            : band === 'Developing'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                        }`}
                      >
                        {band}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
