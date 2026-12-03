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

