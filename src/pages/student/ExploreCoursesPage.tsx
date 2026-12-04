import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Grid,
  LayoutList,
  Search,
  Sparkles,
} from 'lucide-react';
import { enrollInCourse, fetchCourseCategories, fetchCourses } from '../../api/lmsApi';
import { extractApiError } from '../../api/client';
import type { Course, CourseCategory } from '../../types/lms';
import { groupCoursesByDifficulty } from '../../utils/lms';
import { CourseCard } from '../../components/courses/CourseCard';
import './ExploreCoursesPage.css';

const DIFFICULTIES = ['all', 'Easy', 'Medium', 'Advanced'] as const;

export function ExploreCoursesPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [categories, setCategories] = useState<CourseCategory[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all');
  const [expandedTiers, setExpandedTiers] = useState<Record<string, boolean>>({});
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
          limit: 120,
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

  const difficultySections = useMemo(() => {
    const groups = groupCoursesByDifficulty(courses);
    if (selectedDifficulty !== 'all') {
      const target = selectedDifficulty.toLowerCase();
      return groups.filter((g) => g.tier === target);
    }
    return groups;
  }, [courses, selectedDifficulty]);

  const handleEnroll = async (course: Course) => {
    setError(null);
    setFeedback(null);
    setEnrollingId(course.id);
    try {
      await enrollInCourse(course.id);
      setCourses((prev) =>
        prev.map((item) =>
          item.id === course.id
            ? {
                ...item,
                is_enrolled: true,
                progress_percentage: 0,
                enrolled_count: (item.enrolled_count ?? 0) + 1,
              }
            : item,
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
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold ui-text-cyan">
            <Compass className="w-4 h-4" />
            <span>Structured Curriculum Catalog · Difficulty-Aligned Discovery</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            Explore Courses
          </h1>
          <p className="text-sm max-w-2xl ui-text-secondary">
            Courses are organized strictly by progression tier: Easy foundations, Medium applied engineering, and Advanced mastery tracks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/student/recommendations"
            className="ui-btn-outline px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 ui-text-accent" />
            <span>Recommended For You</span>
          </Link>
          <Link
            to="/student/my-learning"
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>My Learning</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      {error && (
        <div role="alert" className="ui-alert-error p-3.5 rounded-xl flex items-center gap-2.5 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div role="status" className="ui-alert-success p-3.5 rounded-xl flex items-center gap-2.5 text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <section className="surface-card rounded-2xl p-4 sm:p-5">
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
              placeholder="Search courses by title, skill, description, or instructor..."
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
                  className={`explore-courses__diff-tab px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'explore-courses__diff-tab--active' : ''
                  }`}
                >
                  {diff === 'all' ? 'All Tiers' : diff}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="surface-card rounded-2xl p-6 h-72 animate-pulse" />
          ))}
        </div>
      ) : courses.length === 0 ? (
        <div className="surface-card rounded-2xl p-10 text-center space-y-3">
          <div className="text-base font-semibold">No published courses match the current filter</div>
          <p className="text-xs max-w-md mx-auto ui-text-muted">
            Reset your search query or select All Tiers to view all published courses.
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
        <div className="space-y-10">
          {difficultySections.map((section) => {
            const isExpanded = Boolean(expandedTiers[section.tier]) || selectedDifficulty !== 'all';
            const useCarousel = !isExpanded && section.courses.length > 3;

            return (
              <section key={section.tier} className="space-y-4">
                <div className="explore-courses__section-header flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${section.badgeClass}`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: section.dotColor }}
                        />
                        {section.tier === 'easy'
                          ? 'Beginner / Easy'
                          : section.tier === 'medium'
                            ? 'Intermediate / Medium'
                            : 'Expert / Advanced'}
                      </span>
                      <span className="text-xs font-mono-tabular px-2.5 py-0.5 rounded-lg surface-subtle ui-text-secondary">
                        {section.courses.length} {section.courses.length === 1 ? 'course' : 'courses'}
                      </span>
                    </div>
                    <h2 className="font-display text-xl font-bold tracking-tight">{section.heading}</h2>
                    <p className="text-xs ui-text-muted">{section.description}</p>
                  </div>

                  {section.courses.length > 0 && selectedDifficulty === 'all' && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTiers((prev) => ({
                          ...prev,
                          [section.tier]: !isExpanded,
                        }))
                      }
                      className="ui-btn-outline px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                    >
                      {isExpanded ? <LayoutList className="w-3.5 h-3.5" /> : <Grid className="w-3.5 h-3.5" />}
                      <span>{isExpanded ? 'Compact View' : `View All (${section.courses.length})`}</span>
                    </button>
                  )}
                </div>

                {section.courses.length === 0 ? (
                  <div className="surface-card rounded-2xl p-6 text-xs ui-text-muted">
                    No {section.tier} courses available for the selected filters yet.
                  </div>
                ) : useCarousel ? (
                  <div className="explore-courses__carousel">
                    {section.courses.map((course) => (
                      <div key={course.id} className="explore-courses__carousel-item">
                        <CourseCard
                          course={course}
                          onEnroll={handleEnroll}
                          enrolling={enrollingId === course.id}
                          className="h-full"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                    {section.courses.map((course) => (
                      <CourseCard
                        key={course.id}
                        course={course}
                        onEnroll={handleEnroll}
                        enrolling={enrollingId === course.id}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
