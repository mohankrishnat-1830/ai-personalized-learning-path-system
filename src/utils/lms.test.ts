import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyTopicMastery,
  clampVideoPlaybackRate,
  computeCompletionPercentage,
  computeTopicStepState,
  extractYouTubeVideoId,
  filterCourses,
  formatCountdown,
  formatDurationMinutes,
  getDifficultyBadgeMeta,
  getYouTubeThumbnailUrl,
  groupAndSortCoursesBySubject,
  groupCoursesByDifficulty,
  isDirectVideoFile,
  normalizeCourseDifficulty,
  normalizeDifficultyTier,
  resolveCourseBannerStyle,
  summarizeQuizNavigator,
  toEmbedVideoUrl,
} from './lms';
import type { Course } from '../types/lms';

test('computeCompletionPercentage calculates single-decimal percentages safely', () => {
  assert.equal(computeCompletionPercentage(0, 3), 0);
  assert.equal(computeCompletionPercentage(1, 3), 33.3);
  assert.equal(computeCompletionPercentage(3, 3), 100);
  assert.equal(computeCompletionPercentage(5, 3), 100);
  assert.equal(computeCompletionPercentage(1, 0), 0);
});

test('formatDurationMinutes formats minutes and hours cleanly', () => {
  assert.equal(formatDurationMinutes(0), '0m');
  assert.equal(formatDurationMinutes(35), '35m');
  assert.equal(formatDurationMinutes(60), '1h');
  assert.equal(formatDurationMinutes(95), '1h 35m');
});

test('formatCountdown formats mm:ss countdown timers', () => {
  assert.equal(formatCountdown(0), '00:00');
  assert.equal(formatCountdown(65), '01:05');
  assert.equal(formatCountdown(900), '15:00');
});

test('toEmbedVideoUrl and isDirectVideoFile normalize YouTube and local upload URLs', () => {
  assert.equal(
    toEmbedVideoUrl('https://www.youtube.com/watch?v=oBt53YbR9Kk'),
    'https://www.youtube.com/embed/oBt53YbR9Kk',
  );
  assert.equal(
    toEmbedVideoUrl('https://youtu.be/XB4MIexjvY0'),
    'https://www.youtube.com/embed/XB4MIexjvY0',
  );
  assert.equal(toEmbedVideoUrl('/api/v1/uploads/lecture.mp4'), '/api/v1/uploads/lecture.mp4');
  assert.equal(toEmbedVideoUrl('javascript:alert(1)'), null);
  assert.equal(isDirectVideoFile('/api/v1/uploads/demo.mp4?v=1'), true);
  assert.equal(isDirectVideoFile('https://www.youtube.com/embed/oBt53YbR9Kk'), false);
});

test('filterCourses applies search, category, and difficulty predicates', () => {
  const sample: Course[] = [
    {
      id: '1',
      title: 'Design & Analysis of Algorithms',
      slug: 'daa',
      description: 'Asymptotic notation and dynamic programming',
      category: 'Core Computer Science',
      difficulty: 'Intermediate',
      instructor: 'Dr. Priya Nair',
      is_published: true,
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      id: '2',
      title: 'NoSQL Architecture',
      slug: 'nosql',
      description: 'MongoDB document modeling',
      category: 'Database Systems',
      difficulty: 'Beginner',
      instructor: 'Meera Kulkarni',
      is_published: true,
      created_at: '2026-01-01T00:00:00Z',
    },
  ];

  assert.equal(filterCourses(sample, { search: 'mongodb' }).length, 1);
  assert.equal(filterCourses(sample, { category: 'Core Computer Science' })[0].id, '1');
  assert.equal(filterCourses(sample, { difficulty: 'Beginner' })[0].id, '2');
  assert.equal(filterCourses(sample, { category: 'Database Systems', difficulty: 'Advanced' }).length, 0);
});

test('classifyTopicMastery maps accuracy thresholds cleanly', () => {
  assert.equal(classifyTopicMastery(45), 'Needs Revision');
  assert.equal(classifyTopicMastery(72), 'Developing');
  assert.equal(classifyTopicMastery(85), 'Strong');
});

test('clampVideoPlaybackRate strictly caps playback at 1.5x', () => {
  assert.equal(clampVideoPlaybackRate(1.0), 1.0);
  assert.equal(clampVideoPlaybackRate(1.5), 1.5);
  assert.equal(clampVideoPlaybackRate(2.0), 1.5);
  assert.equal(clampVideoPlaybackRate(0.2), 0.5);
});

test('computeTopicStepState enforces Video -> Quiz -> Coding Lab progression', () => {
  const lockedAll = computeTopicStepState({
    topicId: 't1',
    hasVideos: true,
    hasQuizzes: true,
    hasCodingLabs: true,
  });
  assert.equal(lockedAll.quizUnlocked, false);
  assert.equal(lockedAll.codingUnlocked, false);

  const afterVideo = computeTopicStepState({
    topicId: 't1',
    hasVideos: true,
    hasQuizzes: true,
    hasCodingLabs: true,
    videoCompletedIds: ['t1'],
  });
  assert.equal(afterVideo.quizUnlocked, true);
  assert.equal(afterVideo.codingUnlocked, false);

  const afterQuiz = computeTopicStepState({
    topicId: 't1',
    hasVideos: true,
    hasQuizzes: true,
    hasCodingLabs: true,
    videoCompletedIds: ['t1'],
    quizCompletedIds: ['t1'],
  });
  assert.equal(afterQuiz.codingUnlocked, true);
  assert.equal(afterQuiz.overallDone, false);
});

test('summarizeQuizNavigator tallies attended, not attended, marked for review, and marks', () => {
  const summary = summarizeQuizNavigator(
    [
      { id: 'q1', marks: 2 },
      { id: 'q2', marks: 3 },
      { id: 'q3', marks: 5 },
    ],
    { q1: 0, q3: 2 },
    { q2: true, q3: true },
  );
  assert.equal(summary.totalQuestions, 3);
  assert.equal(summary.attendedCount, 2);
  assert.equal(summary.notAttendedCount, 1);
  assert.equal(summary.markedForReviewCount, 2);
  assert.equal(summary.attendedAndReviewedCount, 1);
  assert.equal(summary.totalMarks, 10);
});

test('extractYouTubeVideoId and toEmbedVideoUrl parse standard, short, embed, shorts, and live URLs', () => {
  assert.equal(extractYouTubeVideoId('https://youtu.be/RJ733wzbNoA?si=6F5rZHzx8684jBdq'), 'RJ733wzbNoA');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=oBt53YbR9Kk&t=12s'), 'oBt53YbR9Kk');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/shorts/abc123XYZ'), 'abc123XYZ');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/live/live9876'), 'live9876');
  assert.equal(
    toEmbedVideoUrl('https://youtu.be/RJ733wzbNoA?si=6F5rZHzx8684jBdq'),
    'https://www.youtube.com/embed/RJ733wzbNoA',
  );
  assert.equal(
    toEmbedVideoUrl('https://www.youtube.com/shorts/abc123XYZ'),
    'https://www.youtube.com/embed/abc123XYZ',
  );
  assert.equal(extractYouTubeVideoId('/api/v1/uploads/demo_lecture.mp4'), null);
});

test('normalizeCourseDifficulty and resolveCourseBannerStyle support Easy/Moderate/Advanced and legacy values', () => {
  assert.equal(normalizeCourseDifficulty('Beginner'), 'Easy');
  assert.equal(normalizeCourseDifficulty('easy'), 'Easy');
  assert.equal(normalizeCourseDifficulty('Intermediate'), 'Moderate');
  assert.equal(normalizeCourseDifficulty('Moderate'), 'Moderate');
  assert.equal(normalizeCourseDifficulty('Advanced'), 'Advanced');

  assert.equal(resolveCourseBannerStyle(undefined, 'Easy').id, 'emerald-easy');
  assert.equal(resolveCourseBannerStyle(undefined, 'Moderate').id, 'indigo-moderate');
  assert.equal(resolveCourseBannerStyle(undefined, 'Advanced').id, 'rose-advanced');
  assert.equal(resolveCourseBannerStyle('ocean-slate', 'Easy').id, 'ocean-slate');
});

test('groupAndSortCoursesBySubject groups by subject and orders Easy -> Moderate -> Advanced', () => {
  const sample: Course[] = [
    {
      id: 'c3',
      title: 'Distributed SQL',
      slug: 'dist-sql',
      category: 'Databases',
      difficulty: 'Advanced',
      description: 'Sharding',
      instructor: 'Prof. A',
      duration_hours: 10,
      is_published: true,
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      id: 'c1',
      title: 'Intro to SQL',
      slug: 'intro-sql',
      category: 'Databases',
      difficulty: 'Beginner',
      description: 'Basics',
      instructor: 'Prof. A',
      duration_hours: 6,
      is_published: true,
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      id: 'c2',
      title: 'Indexing & Joins',
      slug: 'idx-joins',
      category: 'Databases',
      difficulty: 'Moderate',
      description: 'Joins',
      instructor: 'Prof. A',
      duration_hours: 8,
      is_published: true,
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      id: 'a1',
      title: 'Dynamic Programming',
      slug: 'dp',
      category: 'Algorithms',
      difficulty: 'Advanced',
      description: 'DP',
      instructor: 'Prof. B',
      duration_hours: 12,
      is_published: true,
      created_at: '2026-01-01T00:00:00Z',
    },
  ];

  const grouped = groupAndSortCoursesBySubject(sample);
  assert.deepEqual(
    grouped.map((g) => g.subject),
    ['Algorithms', 'Databases'],
  );
  assert.deepEqual(
    grouped[1].courses.map((c) => c.id),
    ['c1', 'c2', 'c3'],
  );
});

test('groupCoursesByDifficulty arranges strictly Easy -> Medium -> Advanced by display_order and maps badge colors', () => {
  assert.equal(normalizeDifficultyTier('Beginner'), 'easy');
  assert.equal(normalizeDifficultyTier('Intermediate'), 'medium');
  assert.equal(normalizeDifficultyTier('Hard'), 'advanced');
  assert.equal(getDifficultyBadgeMeta('Easy').badgeClass, 'diff-badge--easy');
  assert.equal(getDifficultyBadgeMeta('Moderate').badgeClass, 'diff-badge--medium');
  assert.equal(getDifficultyBadgeMeta('Advanced').badgeClass, 'diff-badge--advanced');
  assert.equal(
    getYouTubeThumbnailUrl('https://www.youtube.com/watch?v=oBt53YbR9Kk'),
    'https://img.youtube.com/vi/oBt53YbR9Kk/hqdefault.jpg',
  );

  const sample: Course[] = [
    { id: 'a1', title: 'Adv', slug: 'a', description: '', category: 'CS', difficulty: 'Advanced', instructor: 'X', display_order: 1, is_published: true, created_at: '' },
    { id: 'e2', title: 'Easy 2', slug: 'e2', description: '', category: 'CS', difficulty: 'Easy', instructor: 'X', display_order: 2, is_published: true, created_at: '' },
    { id: 'e1', title: 'Easy 1', slug: 'e1', description: '', category: 'CS', difficulty: 'Beginner', instructor: 'X', display_order: 1, is_published: true, created_at: '' },
    { id: 'm1', title: 'Med 1', slug: 'm1', description: '', category: 'CS', difficulty: 'Moderate', instructor: 'X', display_order: 1, is_published: true, created_at: '' },
  ];
  const sections = groupCoursesByDifficulty(sample);
  assert.deepEqual(sections.map((s) => s.tier), ['easy', 'medium', 'advanced']);
  assert.deepEqual(sections[0].courses.map((c) => c.id), ['e1', 'e2']);
  assert.deepEqual(sections[1].courses.map((c) => c.id), ['m1']);
  assert.deepEqual(sections[2].courses.map((c) => c.id), ['a1']);
});
