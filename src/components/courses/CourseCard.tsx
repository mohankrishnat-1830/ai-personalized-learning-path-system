import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, BookOpen, Clock, Layers, Star, Users } from 'lucide-react';
import type { Course } from '../../types/lms';
import { getDifficultyBadgeMeta } from '../../utils/lms';
import { CourseBanner } from './CourseBanner';
import './CourseCard.css';

interface CourseCardProps {
  course: Course;
  onEnroll?: (course: Course) => void;
  enrolling?: boolean;
  className?: string;
}

export function CourseCard({ course, onEnroll, enrolling = false, className = '' }: CourseCardProps) {
  const diffMeta = getDifficultyBadgeMeta(course.difficulty);
  const modulesCount = course.modules_count ?? 0;
  const topicsCount = course.topics_count ?? 0;
  const durationHours = course.duration_hours ?? 0;
  const enrolledCount = course.enrolled_count ?? 0;
  const hasGenuineRating =
    typeof course.rating === 'number' &&
    typeof course.rating_count === 'number' &&
    course.rating_count > 0;

  return (
    <article
      className={`course-card surface-card surface-card-interactive group ${className}`}
    >
      <div>
        <Link to={`/student/courses/${course.id}`} className="block">
          <CourseBanner
            title={course.title}
            category={course.category}
            difficulty={course.difficulty}
            bannerUrl={course.banner_url || course.cover_image_url}
            thumbnailUrl={course.thumbnail_url}
            bannerTheme={course.banner_theme}
            durationHours={durationHours}
            rating={course.rating}
            ratingCount={course.rating_count}
            variant="card"
          />
        </Link>

        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold uppercase tracking-wider ui-text-cyan truncate">
              {course.category || 'Computer Science'}
            </span>
            <span className={`px-2 py-0.5 rounded-full font-bold uppercase tracking-wider shrink-0 ${diffMeta.badgeClass}`}>
              {diffMeta.label}
            </span>
          </div>

          <div>
            <Link to={`/student/courses/${course.id}`} className="hover:underline">
              <h3 className="font-display text-base sm:text-lg font-bold leading-snug line-clamp-2">
                {course.title}
              </h3>
            </Link>
            <p className="text-xs mt-1.5 leading-relaxed line-clamp-2 ui-text-secondary">
              {course.short_description ||
                course.description ||
                'Structured syllabus modules, interactive lessons, quizzes, and coding labs.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-tabular ui-text-muted">
            <span className="inline-flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 ui-text-accent" />
              {modulesCount} {modulesCount === 1 ? 'module' : 'modules'}
            </span>
            <span className="inline-flex items-center gap-1">
              <BookOpen className="w-3.5 h-3.5" />
              {topicsCount} topics
            </span>
            {durationHours > 0 && (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {durationHours}h
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5" />
              {enrolledCount}
            </span>
            {hasGenuineRating && (
              <span className="inline-flex items-center gap-1 text-amber-400">
                <Star className="w-3.5 h-3.5 fill-amber-400" />
                {course.rating!.toFixed(1)}
              </span>
            )}
          </div>

          {course.is_enrolled && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                <span className="ui-text-muted">Progress</span>
                <span className="font-bold text-emerald-400">{course.progress_percentage ?? 0}%</span>
              </div>
              <div className="course-card__progress-track w-full h-1.5 rounded-full overflow-hidden">
                <div
                  className="course-card__progress-fill h-full rounded-full transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, course.progress_percentage ?? 0))}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="course-card__footer px-5 py-3.5 flex items-center justify-between gap-3">
        <Link
          to={`/student/courses/${course.id}`}
          className="text-xs font-semibold ui-text-secondary hover:underline whitespace-nowrap"
        >
          View Details
        </Link>

        {course.is_enrolled ? (
          <Link
            to={`/student/courses/${course.id}?learn=1`}
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Continue Learning</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        ) : onEnroll ? (
          <button
            type="button"
            disabled={enrolling}
            onClick={() => onEnroll(course)}
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {enrolling ? 'Enrolling...' : 'Enroll Now'}
          </button>
        ) : (
          <Link
            to={`/student/courses/${course.id}`}
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Open Course</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    </article>
  );
}
