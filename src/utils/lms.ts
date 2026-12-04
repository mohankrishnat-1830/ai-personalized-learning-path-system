import type { Course } from '../types/lms';

export function computeCompletionPercentage(completedCount: number, totalCount: number): number {
  if (totalCount <= 0 || completedCount <= 0) return 0;
  const pct = (Math.min(completedCount, totalCount) / totalCount) * 100;
  return Math.round(pct * 10) / 10;
}

export function formatDurationMinutes(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return '0m';
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isDirectVideoFile(url: string): boolean {
  const clean = url.trim().toLowerCase().split('?')[0];
  return clean.endsWith('.mp4') || clean.endsWith('.webm') || clean.endsWith('.ogg');
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const parts = parsed.pathname.split('/').filter(Boolean);

    if (host.includes('youtube.com')) {
      if (parsed.pathname.startsWith('/embed/') && parts[1]) {
        return parts[1];
      }
      if ((parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
        return parts[1];
      }
      const vParam = parsed.searchParams.get('v');
      if (vParam) return vParam;
    }

    if (host === 'youtu.be' && parts[0]) {
      return parts[0];
    }
    return null;
  } catch {
    return null;
  }
}

export function toEmbedVideoUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.startsWith('/')) {
      return trimmed;
    }
    const ytId = extractYouTubeVideoId(trimmed);
    if (ytId) {
      return `https://www.youtube.com/embed/${ytId}`;
    }
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? trimmed : null;
  } catch {
    return null;
  }
}

export type CourseDifficultyLevel = 'Easy' | 'Moderate' | 'Advanced';

export const COURSE_DIFFICULTY_RANK: Record<CourseDifficultyLevel, number> = {
  Easy: 1,
  Moderate: 2,
  Advanced: 3,
};

export function normalizeCourseDifficulty(raw?: string | null): CourseDifficultyLevel {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'easy' || val === 'beginner') return 'Easy';
  if (val === 'advanced' || val === 'hard') return 'Advanced';
  return 'Moderate';
}

export const COURSE_BANNER_THEMES: ReadonlyArray<{
  id: string;
  label: string;
  difficultyDefault: CourseDifficultyLevel;
  gradient: string;
  badgeText: string;
}> = [
  {
    id: 'emerald-easy',
    label: 'Emerald Foundations (Easy)',
    difficultyDefault: 'Easy',
    gradient: 'linear-gradient(135deg, #065f46 0%, #0d9488 55%, #14b8a6 100%)',
    badgeText: '#a7f3d0',
  },
  {
    id: 'indigo-moderate',
    label: 'Indigo Applied (Moderate)',
    difficultyDefault: 'Moderate',
    gradient: 'linear-gradient(135deg, #312e81 0%, #4338ca 52%, #2563eb 100%)',
    badgeText: '#c7d2fe',
  },
  {
    id: 'rose-advanced',
    label: 'Crimson Mastery (Advanced)',
    difficultyDefault: 'Advanced',
    gradient: 'linear-gradient(135deg, #881337 0%, #be123c 52%, #ea580c 100%)',
    badgeText: '#fecdd3',
  },
  {
    id: 'ocean-slate',
    label: 'Midnight Sapphire',
    difficultyDefault: 'Moderate',
    gradient: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 55%, #0284c7 100%)',
    badgeText: '#bae6fd',
  },
  {
    id: 'sunset-amber',
    label: 'Amber Architecture',
    difficultyDefault: 'Advanced',
    gradient: 'linear-gradient(135deg, #78350f 0%, #d97706 55%, #dc2626 100%)',
    badgeText: '#fde68a',
  },
];

export function resolveCourseBannerStyle(bannerTheme?: string | null, difficulty?: string | null): {
  id: string;
  label: string;
  gradient: string;
} {
  const found = COURSE_BANNER_THEMES.find((b) => b.id === bannerTheme);
  if (found) return found;
  const level = normalizeCourseDifficulty(difficulty);
  return COURSE_BANNER_THEMES.find((b) => b.difficultyDefault === level) || COURSE_BANNER_THEMES[1];
}

export type DifficultyTier = 'easy' | 'medium' | 'advanced';

export function normalizeDifficultyTier(raw?: string | null): DifficultyTier {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'easy' || val === 'beginner') return 'easy';
  if (val === 'advanced' || val === 'hard') return 'advanced';
  return 'medium';
}

export function getDifficultyDisplayLabel(raw?: string | null): 'Easy' | 'Medium' | 'Advanced' {
  const tier = normalizeDifficultyTier(raw);
  if (tier === 'easy') return 'Easy';
  if (tier === 'advanced') return 'Advanced';
  return 'Medium';
}

export function getDifficultyBadgeMeta(raw?: string | null): {
  tier: DifficultyTier;
  label: 'Easy' | 'Medium' | 'Advanced';
  badgeClass: string;
  dotColor: string;
} {
  const tier = normalizeDifficultyTier(raw);
  if (tier === 'easy') {
    return { tier, label: 'Easy', badgeClass: 'diff-badge--easy', dotColor: '#10b981' };
  }
  if (tier === 'advanced') {
    return { tier, label: 'Advanced', badgeClass: 'diff-badge--advanced', dotColor: '#8b5cf6' };
  }
  return { tier, label: 'Medium', badgeClass: 'diff-badge--medium', dotColor: '#f59e0b' };
}

export function groupCoursesByDifficulty(courses: Course[]): Array<{
  tier: DifficultyTier;
  heading: string;
  description: string;
  badgeClass: string;
  dotColor: string;
  courses: Course[];
}> {
  const sortTier = (list: Course[]) =>
    [...list].sort((a, b) => {
      const oa = typeof a.display_order === 'number' ? a.display_order : 9999;
      const ob = typeof b.display_order === 'number' ? b.display_order : 9999;
      if (oa !== ob) return oa - ob;
      return (a.title || '').localeCompare(b.title || '');
    });

  return [
    {
      tier: 'easy',
      heading: 'EASY COURSES',
      description: 'Foundational tracks introducing core syntax, intuition, and guided hands-on labs.',
      badgeClass: 'diff-badge--easy',
      dotColor: '#10b981',
      courses: sortTier(courses.filter((c) => normalizeDifficultyTier(c.difficulty) === 'easy')),
    },
    {
      tier: 'medium',
      heading: 'MEDIUM COURSES',
      description: 'Applied engineering curricula covering problem solving, system modeling, and real-world workflows.',
      badgeClass: 'diff-badge--medium',
      dotColor: '#f59e0b',
      courses: sortTier(courses.filter((c) => normalizeDifficultyTier(c.difficulty) === 'medium')),
    },
    {
      tier: 'advanced',
      heading: 'ADVANCED COURSES',
      description: 'Mastery-level architecture, optimization, and capstone assessments for industry readiness.',
      badgeClass: 'diff-badge--advanced',
      dotColor: '#8b5cf6',
      courses: sortTier(courses.filter((c) => normalizeDifficultyTier(c.difficulty) === 'advanced')),
    },
  ];
}

export function getYouTubeThumbnailUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const id = extractYouTubeVideoId(rawUrl);
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
}

export function groupAndSortCoursesBySubject(
  courses: Course[],
): Array<{ subject: string; courses: Course[] }> {
  const buckets = new Map<string, Course[]>();
  for (const c of courses) {
    const subject = (c.category || 'General Computer Science').trim();
    const arr = buckets.get(subject) || [];
    arr.push(c);
    buckets.set(subject, arr);
  }
  return Array.from(buckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([subject, list]) => ({
      subject,
      courses: [...list].sort((a, b) => {
        const ra = COURSE_DIFFICULTY_RANK[normalizeCourseDifficulty(a.difficulty)];
        const rb = COURSE_DIFFICULTY_RANK[normalizeCourseDifficulty(b.difficulty)];
        if (ra !== rb) return ra - rb;
        return a.title.localeCompare(b.title);
      }),
    }));
}

export function filterCourses(
  courses: Course[],
  options: { search?: string; category?: string; difficulty?: string },
): Course[] {
  const query = (options.search || '').trim().toLowerCase();
  const category = (options.category || 'all').trim();
  const difficulty = (options.difficulty || 'all').trim();

  return courses.filter((course) => {
    if (category && category.toLowerCase() !== 'all' && course.category !== category) {
      return false;
    }
    if (difficulty && difficulty.toLowerCase() !== 'all' && course.difficulty !== difficulty) {
      return false;
    }
    if (!query) return true;
    return (
      course.title.toLowerCase().includes(query) ||
      course.description.toLowerCase().includes(query) ||
      course.instructor.toLowerCase().includes(query)
    );
  });
}

export function classifyTopicMastery(accuracy: number): 'Needs Revision' | 'Developing' | 'Strong' {
  if (accuracy < 60) return 'Needs Revision';
  if (accuracy < 80) return 'Developing';
  return 'Strong';
}

export const MAX_VIDEO_PLAYBACK_SPEED = 1.5;
export const ALLOWED_VIDEO_SPEEDS = [0.75, 1.0, 1.25, 1.5] as const;

export function clampVideoPlaybackRate(rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) return 1.0;
  return Math.min(MAX_VIDEO_PLAYBACK_SPEED, Math.max(0.5, Number(rate.toFixed(2))));
}

export interface TopicStepState {
  hasVideos: boolean;
  hasQuizzes: boolean;
  hasCodingLabs: boolean;
  videoDone: boolean;
  quizDone: boolean;
  codingDone: boolean;
  quizUnlocked: boolean;
  codingUnlocked: boolean;
  overallDone: boolean;
}

export function computeTopicStepState(params: {
  topicId: string;
  hasVideos: boolean;
  hasQuizzes: boolean;
  hasCodingLabs: boolean;
  videoCompletedIds?: string[];
  quizCompletedIds?: string[];
  codingCompletedIds?: string[];
  completedTopicIds?: string[];
}): TopicStepState {
  const {
    topicId,
    hasVideos,
    hasQuizzes,
    hasCodingLabs,
    videoCompletedIds = [],
    quizCompletedIds = [],
    codingCompletedIds = [],
    completedTopicIds = [],
  } = params;
  const legacyCompleted = completedTopicIds.includes(topicId);
  const videoDone = legacyCompleted || videoCompletedIds.includes(topicId);
  const quizDone = legacyCompleted || quizCompletedIds.includes(topicId);
  const codingDone = legacyCompleted || codingCompletedIds.includes(topicId);
  const quizUnlocked = !hasVideos || videoDone;
  const codingUnlocked = (!hasVideos || videoDone) && (!hasQuizzes || quizDone);
  const overallDone =
    legacyCompleted ||
    ((!hasVideos || videoDone) && (!hasQuizzes || quizDone) && (!hasCodingLabs || codingDone));

  return {
    hasVideos,
    hasQuizzes,
    hasCodingLabs,
    videoDone,
    quizDone,
    codingDone,
    quizUnlocked,
    codingUnlocked,
    overallDone,
  };
}

export interface QuizNavigatorSummary {
  totalQuestions: number;
  attendedCount: number;
  notAttendedCount: number;
  markedForReviewCount: number;
  attendedAndReviewedCount: number;
  totalMarks: number;
}

export function summarizeQuizNavigator(
  questions: Array<{ id: string; marks?: number }>,
  answers: Record<string, number>,
  markedForReview: Record<string, boolean>,
): QuizNavigatorSummary {
  let attendedCount = 0;
  let markedForReviewCount = 0;
  let attendedAndReviewedCount = 0;
  let totalMarks = 0;

  for (const q of questions) {
    totalMarks += Number(q.marks ?? 1) || 1;
    const isAttended = typeof answers[q.id] === 'number' && answers[q.id] >= 0;
    const isReviewed = Boolean(markedForReview[q.id]);
    if (isAttended) attendedCount += 1;
    if (isReviewed) markedForReviewCount += 1;
    if (isAttended && isReviewed) attendedAndReviewedCount += 1;
  }

  return {
    totalQuestions: questions.length,
    attendedCount,
    notAttendedCount: Math.max(0, questions.length - attendedCount),
    markedForReviewCount,
    attendedAndReviewedCount,
    totalMarks,
  };
}

