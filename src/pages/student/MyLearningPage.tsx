import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowUpRight, CheckCircle2 } from 'lucide-react';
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
  COURSE_DIFFICULTY_RANK,
  classifyTopicMastery,
  formatDurationMinutes,
  normalizeCourseDifficulty,
  resolveCourseBannerStyle,
} from '../../utils/lms';
import { formatDateTime } from '../../utils/validation';
import './MyLearningPage.css';

export function MyLearningPage() {
  const [items, setItems] = useState<ProgressHistoryItem[]>([]);
  const [quizResults, setQuizResults] = useState<QuizResultHistoryItem[]>([]);
  const [topicPerf, setTopicPerf] = useState<TopicPerformanceItem[]>([]);
  const [tab, setTab] = useState<'all' | 'ongoing' | 'completed'>('all');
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

  const sortEnrolledOrderWise = (list: ProgressHistoryItem[]) =>
    [...list].sort((a, b) => {
      const catCmp = (a.category || '').localeCompare(b.category || '');
      if (catCmp !== 0) return catCmp;
      const diffA = COURSE_DIFFICULTY_RANK[normalizeCourseDifficulty(a.difficulty)];
      const diffB = COURSE_DIFFICULTY_RANK[normalizeCourseDifficulty(b.difficulty)];
      if (diffA !== diffB) return diffA - diffB;
      return (a.title || '').localeCompare(b.title || '');
    });

  const ongoingItems = sortEnrolledOrderWise(
    items.filter((i) => i.status !== 'completed' && i.progress_percentage < 100),
  );
  const completedItems = sortEnrolledOrderWise(
    items.filter((i) => i.status === 'completed' || i.progress_percentage >= 100),
  );
  const visibleItems =
    tab === 'ongoing'
      ? ongoingItems
      : tab === 'completed'
      ? completedItems
      : sortEnrolledOrderWise(items);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-balance">My Learning</h1>
          <p className="text-sm mt-1 ui-text-muted">
            Separate ongoing enrollments and completed courses with topic-wise quiz performance.
          </p>
        </div>
        <Link
          to="/student/explore-courses"
          className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          Explore Catalog
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-red-800 bg-red-950/50 text-red-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold">Enrolled Courses</h2>
          <div className="flex items-center gap-1.5 surface-subtle p-1 rounded-lg">
            {(
              [
                { id: 'all', label: `All (${items.length})` },
                { id: 'ongoing', label: `Ongoing (${ongoingItems.length})` },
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5" aria-busy="true">
            {[1, 2].map((n) => (
              <div key={n} className="surface-card rounded-2xl p-6 h-44 animate-pulse" />
            ))}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="surface-card rounded-2xl p-8 text-center space-y-3">
            <div className="text-sm font-semibold">
              {tab === 'completed'
                ? 'No completed courses recorded yet'
                : 'You have not enrolled in any active courses yet'}
            </div>
            <p className="text-xs max-w-md mx-auto ui-text-muted">
              Visit Explore Courses to enroll in a course and begin completing syllabus topics and quizzes.
            </p>
            <Link
              to="/student/explore-courses"
              className="gradient-accent-btn inline-block px-4 py-2 text-xs font-semibold rounded-lg"
            >
              Browse Courses
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {visibleItems.map((item) => {
              const isDone = item.status === 'completed' || item.progress_percentage >= 100;
              const diffLabel = normalizeCourseDifficulty(item.difficulty);
              const banner = resolveCourseBannerStyle(item.banner_theme, item.difficulty);
              return (
                <article
                  key={item.course_id}
                  className="surface-card surface-card-interactive rounded-2xl overflow-hidden flex flex-col justify-between"
                >
                  <div className="h-2 w-full" style={{ background: banner.gradient }} />
                  <div className="p-6 space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="text-xs font-medium mb-1 ui-text-muted flex flex-wrap items-center gap-1.5">
                          <span>{item.category}</span>
                          <span>·</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider surface-subtle ui-text-secondary">
                            {diffLabel}
                          </span>
                          <span>·</span>
                          <span className={isDone ? 'text-emerald-400 font-semibold' : ''}>
                            {isDone ? 'Completed' : 'In Progress'}
                          </span>
                        </div>
                        <h3 className="font-display text-lg font-semibold">{item.title}</h3>
                      </div>
                      <span className="font-mono-tabular text-lg font-bold shrink-0">
                        {item.progress_percentage}%
                      </span>
                    </div>

                    <div>
                      <div className="my-learning__progress-track w-full h-2 rounded-full overflow-hidden">
                        <div
                          className="my-learning__progress-fill h-full rounded-full transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, item.progress_percentage))}%` }}
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs font-mono-tabular ui-text-muted">
                        <span>
                          {item.completed_topics_count} of {item.total_topics_count} topics complete
                        </span>
                        <span>Time logged: {formatDurationMinutes(item.time_spent_minutes)}</span>
                      </div>
                    </div>

                    <div className="my-learning__card-footer pt-2 flex items-center justify-between">
                      <span className="text-xs font-mono-tabular ui-text-muted">
                        Updated {formatDateTime(item.updated_at)}
                      </span>
                      <Link
                        to={`/student/courses/${item.course_id}`}
                        className="gradient-accent-btn px-3.5 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        {isDone ? <CheckCircle2 className="w-3.5 h-3.5" /> : null}
                        <span>{isDone ? 'Certificate & Review' : 'Continue'}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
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
