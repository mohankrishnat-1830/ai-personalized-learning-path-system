import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowUpRight, CheckCircle2, Clock, Layers, Search } from 'lucide-react';
import { enrollInCourse, fetchCourseCategories, fetchCourses } from '../../api/lmsApi';
import { extractApiError } from '../../api/client';
import type { Course, CourseCategory } from '../../types/lms';
import {
  groupAndSortCoursesBySubject,
  normalizeCourseDifficulty,
  resolveCourseBannerStyle,
} from '../../utils/lms';
import './ExploreCoursesPage.css';

const DIFFICULTIES = ['all', 'Easy', 'Moderate', 'Advanced'];

export function ExploreCoursesPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [categories, setCategories] = useState<CourseCategory[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState('all');
  const [brokenCoverIds, setBrokenCoverIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [enrollingId, setEnrollingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [coursesRes, catRes] = await Promise.all([
        fetchCourses({
          search: search.trim() || undefined,
          category: selectedCategory !== 'all' ? selectedCategory : undefined,
          difficulty: selectedDifficulty !== 'all' ? selectedDifficulty : undefined,
          limit: 60,
        }),
        fetchCourseCategories(),
      ]);
      setCourses(coursesRes.courses);
      setCategories(catRes);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load course catalog from MongoDB.'));
    } finally {
      setLoading(false);
    }
  }, [search, selectedCategory, selectedDifficulty]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const subjectGroups = useMemo(() => groupAndSortCoursesBySubject(courses), [courses]);

  const handleEnroll = async (course: Course) => {
    setError(null);
    setFeedback(null);
    setEnrollingId(course.id);
    try {
      await enrollInCourse(course.id);
      setCourses((prev) =>
        prev.map((item) =>
          item.id === course.id ? { ...item, is_enrolled: true, progress_percentage: 0 } : item,
        ),
      );
      setFeedback(`Enrolled in "${course.title}". Added to My Learning.`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to enroll in course.'));
    } finally {
      setEnrollingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-balance">Explore Courses</h1>
          <p className="text-sm mt-1 ui-text-muted">
            Browse structured curriculum tracks, skills covered, duration, and instructor details.
          </p>
        </div>
        <Link
          to="/student/my-learning"
          className="ui-btn-outline px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          Go to My Learning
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

      {feedback && (
        <div
          role="status"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-emerald-800 bg-emerald-950/50 text-emerald-200"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <section className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-col xl:flex-row gap-3">
          <div className="flex-1 relative min-w-0">
            <label htmlFor="course-search-input" className="sr-only">
              Search courses
            </label>
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ui-text-muted" />
            <input
              id="course-search-input"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title, skill, syllabus topic, or instructor..."
              className="ui-field w-full pl-10 pr-3.5 py-2 text-sm rounded-lg outline-none"
            />
          </div>

          <div className="w-full xl:w-56 shrink-0">
            <label htmlFor="category-filter" className="sr-only">
              Filter by category
            </label>
            <select
              id="category-filter"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.slug} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg surface-subtle shrink-0 overflow-x-auto">
            {DIFFICULTIES.map((diff) => {
              const active = selectedDifficulty === diff;
              return (
                <button
                  key={diff}
                  type="button"
                  onClick={() => setSelectedDifficulty(diff)}
                  className={`explore-courses__diff-tab px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'explore-courses__diff-tab--active' : ''
                  }`}
                >
                  {diff === 'all' ? 'All' : diff}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="surface-card rounded-2xl p-6 h-56 animate-pulse" />
          ))}
        </div>
      ) : courses.length === 0 ? (
        <div className="surface-card rounded-2xl p-10 text-center space-y-3">
          <div className="text-base font-semibold">No courses match the current filter</div>
          <p className="text-xs max-w-md mx-auto ui-text-muted">
            Reset your search query or select All Categories to view the full published catalog.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSelectedCategory('all');
              setSelectedDifficulty('all');
            }}
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {subjectGroups.map(({ subject, courses: subjectCourses }) => (
            <section key={subject} className="space-y-4">
              <div className="explore-courses__subject-header flex flex-wrap items-center justify-between gap-3 pb-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-300">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold tracking-tight">{subject}</h2>
                    <p className="text-[11px] ui-text-muted">
                      Ordered progression path: Easy → Moderate → Advanced
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono-tabular px-2.5 py-1 rounded-lg surface-subtle ui-text-secondary">
                  {subjectCourses.length} {subjectCourses.length === 1 ? 'course' : 'courses'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {subjectCourses.map((course) => {
                  const modulesCount = course.modules_count ?? 0;
                  const topicsCount = course.topics_count ?? 0;
                  const quizzesCount = course.quizzes_count ?? 0;
                  const labsCount = course.coding_labs_count ?? 0;
                  const hasCover = Boolean(course.cover_image_url) && !brokenCoverIds[course.id];
                  const difficultyLabel = normalizeCourseDifficulty(course.difficulty);
                  const banner = resolveCourseBannerStyle(course.banner_theme, course.difficulty);
                  const diffBadgeClass =
                    difficultyLabel === 'Easy'
                      ? 'bg-emerald-950/75 text-emerald-200 border-emerald-400/40'
                      : difficultyLabel === 'Advanced'
                      ? 'bg-rose-950/75 text-rose-200 border-rose-400/40'
                      : 'bg-indigo-950/75 text-indigo-200 border-indigo-400/40';

                  return (
                    <article
                      key={course.id}
                      className="surface-card surface-card-interactive rounded-2xl overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <div
                          className="relative h-28 px-5 py-3.5 flex flex-col justify-between text-white overflow-hidden"
                          style={{ background: banner.gradient }}
                        >
                          {hasCover && (
                            <img
                              src={course.cover_image_url}
                              alt={course.title}
                              onError={() =>
                                setBrokenCoverIds((prev) => ({ ...prev, [course.id]: true }))
                              }
                              className="absolute inset-0 w-full h-full object-cover opacity-35"
                            />
                          )}
                          <div className="relative z-10 flex items-center justify-between gap-2">
                            <span
                              className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border backdrop-blur-sm ${diffBadgeClass}`}
                            >
                              {difficultyLabel}
                            </span>
                            {typeof course.duration_hours === 'number' && course.duration_hours > 0 && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular px-2 py-0.5 rounded-md bg-black/35 backdrop-blur-sm">
                                <Clock className="w-3 h-3" />
                                {course.duration_hours}h
                              </span>
                            )}
                          </div>
                          <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] font-medium text-white/90">
                            <span className="truncate">{course.category}</span>
                            <span className="opacity-85 shrink-0">{banner.label.split(' ')[0]} Track</span>
                          </div>
                        </div>

                        <div className="p-5 space-y-3">
                          <div>
                            <h3 className="font-display text-lg font-semibold leading-snug">{course.title}</h3>
                            <p className="text-xs mt-1.5 leading-relaxed line-clamp-3 ui-text-secondary">
                              {course.description || 'Structured syllabus topics, resources, and assessments.'}
                            </p>
                          </div>

                          {course.skills && course.skills.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {course.skills.slice(0, 4).map((skill) => (
                                <span
                                  key={skill}
                                  className="px-2 py-0.5 rounded text-[11px] font-medium surface-subtle ui-text-secondary"
                                >
                                  {skill}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="explore-courses__meta-divider text-xs font-mono-tabular pt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <span>Instructor: {course.instructor}</span>
                            {modulesCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{modulesCount} modules</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{topicsCount} topics</span>
                            <span aria-hidden="true">·</span>
                            <span>{quizzesCount} quizzes</span>
                            {labsCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{labsCount} labs</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="px-5 pb-5 pt-1 flex items-center justify-between gap-3">
                        {course.is_enrolled ? (
                          <>
                            <span className="text-xs font-semibold font-mono-tabular text-emerald-400">
                              Enrolled · {course.progress_percentage ?? 0}%
                            </span>
                            <Link
                              to={`/student/courses/${course.id}`}
                              className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <span>Open Course</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </Link>
                          </>
                        ) : (
                          <>
                            <Link
                              to={`/student/courses/${course.id}`}
                              className="text-xs font-semibold hover:underline whitespace-nowrap ui-text-secondary"
                            >
                              Preview Syllabus
                            </Link>
                            <button
                              type="button"
                              disabled={enrollingId === course.id}
                              onClick={() => handleEnroll(course)}
                              className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                            >
                              {enrollingId === course.id ? 'Enrolling...' : 'Enroll Now'}
                            </button>
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
