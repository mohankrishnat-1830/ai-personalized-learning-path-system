import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Clock,
  Code2,
  ExternalLink,
  FileText,
  Gauge,
  HelpCircle,
  Layers,
  ListChecks,
  Lock,
  PlayCircle,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  claimCourseCertificate,
  enrollInCourse,
  fetchCourseDetail,
  recordActivityProgress,
  recordVideoProgress,
  submitCourseFeedback,
} from '../../api/lmsApi';
import { extractApiError } from '../../api/client';
import type { CourseDetailData, Topic, TopicActivity } from '../../types/lms';
import type { CodingProblem } from '../../types/platform';
import {
  ALLOWED_VIDEO_SPEEDS,
  clampVideoPlaybackRate,
  computeTopicStepState,
  extractYouTubeVideoId,
  formatDurationMinutes,
  getDifficultyBadgeMeta,
  isDirectVideoFile,
  toEmbedVideoUrl,
} from '../../utils/lms';
import { formatShortDate } from '../../utils/validation';
import { YouTubeLecturePlayer } from '../../components/YouTubeLecturePlayer';
import { CourseBanner } from '../../components/courses/CourseBanner';
import './CourseDetailPage.css';

type ActivityVisualStatus = 'completed' | 'in_progress' | 'available' | 'locked' | 'optional' | 'failed';

export function CourseDetailPage() {
  const { courseId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [detail, setDetail] = useState<CourseDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [claimingCert, setClaimingCert] = useState(false);

  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [learningMode, setLearningMode] = useState<boolean>(
    searchParams.get('learn') === '1' || Boolean(searchParams.get('topicId')),
  );

  const [activeVideoIds, setActiveVideoIds] = useState<Record<string, boolean>>({});
  const [videoSpeedById, setVideoSpeedById] = useState<Record<string, number>>({});
  const [watchPctByTopic, setWatchPctByTopic] = useState<Record<string, number>>({});
  const [syncingTopicId, setSyncingTopicId] = useState<string | null>(null);
  const [savingActivityId, setSavingActivityId] = useState<string | null>(null);

  const [myRating, setMyRating] = useState<number>(5);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const syncedThresholdRef = useRef<Record<string, number>>({});
  const workspaceRef = useRef<HTMLDivElement | null>(null);

  const loadCourse = useCallback(async () => {
    if (!courseId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCourseDetail(courseId);
      setDetail(data);
      if (data.progress?.video_watch_progress) {
        setWatchPctByTopic(data.progress.video_watch_progress);
      }
      if (data.course.my_rating) {
        setMyRating(data.course.my_rating);
      }
      if (data.modules && data.modules.length > 0) {
        const initExpanded: Record<string, boolean> = {};
        data.modules.forEach((m, idx) => {
          initExpanded[m.id] = idx === 0 || (!m.is_completed && !m.is_locked);
        });
        setExpandedModules(initExpanded);
      }
      const paramTopic = searchParams.get('topicId');
      if (paramTopic && data.topics.some((t) => t.id === paramTopic)) {
        setSelectedTopicId(paramTopic);
        setLearningMode(true);
      } else if (searchParams.get('learn') === '1' && data.topics.length > 0) {
        const doneSet = new Set(data.progress?.completed_topic_ids || []);
        const nextT = data.topics.find((t) => !doneSet.has(t.id)) || data.topics[0];
        setSelectedTopicId(nextT.id);
        setLearningMode(true);
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to load course curriculum.'));
    } finally {
      setLoading(false);
    }
  }, [courseId, searchParams]);

  useEffect(() => {
    loadCourse();
  }, [loadCourse]);

  const handleEnroll = async () => {
    if (!courseId) return;
    setError(null);
    setEnrolling(true);
    try {
      await enrollInCourse(courseId);
      setStatusNotice('Successfully enrolled! Start Module 1 whenever you are ready.');
      await loadCourse();
    } catch (err) {
      setError(extractApiError(err, 'Unable to enroll in course.'));
    } finally {
      setEnrolling(false);
    }
  };

  const handleClaimCertificate = async () => {
    if (!courseId) return;
    setError(null);
    setStatusNotice(null);
    setClaimingCert(true);
    try {
      const cert = await claimCourseCertificate(courseId);
      setStatusNotice(`Verified course certificate issued: ${cert.credential_code}`);
      await loadCourse();
    } catch (err) {
      setError(extractApiError(err, 'Unable to claim course certificate yet.'));
    } finally {
      setClaimingCert(false);
    }
  };

  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId) return;
    setSubmittingRating(true);
    setError(null);
    try {
      const res = await submitCourseFeedback(courseId, { rating: myRating, comment: ratingComment });
      setStatusNotice('Thank you! Your course rating has been saved.');
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              course: {
                ...prev.course,
                rating: res.rating,
                rating_count: res.rating_count,
                my_rating: res.my_rating,
              },
            }
          : null,
      );
      setRatingComment('');
    } catch (err) {
      setError(extractApiError(err, 'Unable to submit course feedback.'));
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleCompleteActivity = async (topicId: string, activityId: string, label: string) => {
    if (!courseId || !detail?.enrollment) return;
    setSavingActivityId(activityId);
    setError(null);
    try {
      const res = await recordActivityProgress({
        course_id: courseId,
        topic_id: topicId,
        activity_id: activityId,
        status: 'completed',
        minutes_spent: 5,
      });
      setStatusNotice(`Completed: ${label}`);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              progress: {
                ...prev.progress,
                completion_percentage: res.completion_percentage,
                completed_topic_ids: res.completed_topic_ids,
                completed_activity_ids: res.completed_activity_ids,
                activity_status_map: res.activity_status_map,
              },
            }
          : null,
      );
      await loadCourse();
    } catch (err) {
      setError(extractApiError(err, 'Unable to save activity progress.'));
    } finally {
      setSavingActivityId(null);
    }
  };

  const syncTopicVideoWatch = async (
    topicId: string,
    pct: number,
    rate: number,
    forceComplete = false,
  ) => {
    const clampedRate = clampVideoPlaybackRate(rate);
    const targetPct = forceComplete ? 100 : Math.min(100, Math.max(0, Math.round(pct)));
    setWatchPctByTopic((prev) => ({
      ...prev,
      [topicId]: Math.max(prev[topicId] ?? 0, targetPct),
    }));

    if (!courseId || !detail?.enrollment) return;

    const prevSynced = syncedThresholdRef.current[topicId] ?? 0;
    if (!forceComplete && targetPct < 90 && targetPct - prevSynced < 5) {
      return;
    }
    if (prevSynced >= 100 && !forceComplete) return;
    syncedThresholdRef.current[topicId] = targetPct;

    setSyncingTopicId(topicId);
    try {
      const res = await recordVideoProgress({
        course_id: courseId,
        topic_id: topicId,
        watch_percentage: targetPct,
        playback_rate: clampedRate,
        minutes_spent: targetPct >= 90 ? 10 : 2,
        completed: targetPct >= 90,
      });
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              progress: {
                ...prev.progress,
                completion_percentage: res.completion_percentage,
                completed_topic_ids: res.completed_topic_ids,
                video_completed_topic_ids: res.video_completed_topic_ids,
                quiz_completed_topic_ids: res.quiz_completed_topic_ids,
                coding_completed_topic_ids: res.coding_completed_topic_ids,
              },
            }
          : null,
      );
      if (res.video_completed) {
        setStatusNotice('Lecture watch milestone reached (Max 1.5x enforced) — subsequent activities unlocked.');
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to sync lecture progress.'));
    } finally {
      setSyncingTopicId(null);
    }
  };

  const applyPlaybackSpeed = (vidId: string, desiredRate: number) => {
    const safeRate = clampVideoPlaybackRate(desiredRate);
    setVideoSpeedById((prev) => ({ ...prev, [vidId]: safeRate }));
    const el = videoRefs.current[vidId];
    if (el && el.playbackRate !== safeRate) {
      el.playbackRate = safeRate;
    }
  };

  const structuredGroups = useMemo(() => {
    if (!detail) return [];
    const { modules = [], topics, quizzes, progress } = detail;
    const completedSet = new Set(progress.completed_topic_ids || []);
    const moduleIds = new Set(modules.map((m) => m.id));
    const unassignedTopics = topics.filter((t) => !t.module_id || !moduleIds.has(t.module_id));

    const groups = modules
      .slice()
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((mod) => ({
        id: mod.id,
        title: mod.title,
        description: mod.description,
        order: mod.order ?? 0,
        isLocked: Boolean(mod.is_locked),
        isMandatory: mod.is_mandatory !== false,
        checkpointConfig: mod.checkpoint_config,
        checkpointStatus: mod.checkpoint_status,
        topics: topics
          .filter((t) => t.module_id === mod.id)
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
        moduleQuiz:
          mod.module_quiz ||
          quizzes.find((q) => q.scope === 'module' && q.module_id === mod.id) ||
          null,
        moduleLabs:
          mod.module_coding_labs ||
          (detail.coding_problems || []).filter(
            (cp) => cp.module_id === mod.id && (cp.scope === 'module' || !cp.topic_id),
          ),
        isCompleted: mod.is_completed,
      }));

    if (unassignedTopics.length > 0) {
      groups.push({
        id: 'core-curriculum',
        title: modules.length > 0 ? 'Additional Topics & Labs' : 'Module 1: Core Curriculum',
        description: 'Ordered topics with learning materials, quizzes, and hands-on coding/SQL labs.',
        order: modules.length + 1,
        isLocked: false,
        isMandatory: true,
        checkpointConfig: { mode: 'none', mandatory: false, passing_score: 60 },
        checkpointStatus: {
          mode: 'none',
          mandatory: false,
          passing_score: 60,
          unlocked: true,
          quiz_passed: true,
          coding_passed: true,
          passed: true,
        },
        topics: unassignedTopics.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
        moduleQuiz: null,
        moduleLabs: [],
        isCompleted: unassignedTopics.every((t) => completedSet.has(t.id)),
      });
    }
    return groups;
  }, [detail]);

  const orderedTopics = useMemo(
    () => structuredGroups.flatMap((g) => g.topics),
    [structuredGroups],
  );

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="surface-card rounded-2xl p-6 h-56 animate-pulse" />
        <div className="surface-card rounded-2xl p-6 h-72 animate-pulse" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="surface-card rounded-2xl p-8 max-w-xl space-y-4">
        <div className="flex items-start gap-2.5 text-red-400 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{error || 'Course not found.'}</span>
        </div>
        <Link
          to="/student/explore-courses"
          className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ui-text-accent"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Course Catalog</span>
        </Link>
      </div>
    );
  }

  const {
    course,
    topics,
    videos,
    pdfs,
    quizzes,
    coding_problems = [],
    pending_course_interview,
    completion_assignment,
    completion_eligibility,
    final_assessment_stages = [],
    enrollment,
    progress,
  } = detail;

  const diffMeta = getDifficultyBadgeMeta(course.difficulty);
  const videoDoneIds = progress.video_completed_topic_ids || [];
  const quizDoneIds = progress.quiz_completed_topic_ids || [];
  const codingDoneIds = progress.coding_completed_topic_ids || [];
  const readingDoneIds = progress.reading_completed_topic_ids || [];
  const completedActivitySet = new Set(progress.completed_activity_ids || []);
  const activityStatusMap = progress.activity_status_map || {};
  const passedCodingSet = new Set(progress.passed_coding_problem_ids || []);
  const completedSet = new Set(progress.completed_topic_ids || []);

  const nextRecommendedTopic =
    orderedTopics.find((t) => !completedSet.has(t.id)) || orderedTopics[0] || null;

  const activeTopic = selectedTopicId
    ? orderedTopics.find((t) => t.id === selectedTopicId) || nextRecommendedTopic
    : nextRecommendedTopic;
  const activeTopicIdx = activeTopic
    ? orderedTopics.findIndex((t) => t.id === activeTopic.id)
    : -1;

  const openLearningWorkspace = (topicId?: string) => {
    const targetId = topicId || nextRecommendedTopic?.id || null;
    if (targetId) {
      setSelectedTopicId(targetId);
      setSearchParams({ learn: '1', topicId: targetId });
    }
    setLearningMode(true);
    window.setTimeout(() => {
      workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const exitLearningWorkspace = () => {
    setLearningMode(false);
    setSearchParams({});
  };

  const toggleAllModules = (expand: boolean) => {
    const next: Record<string, boolean> = {};
    structuredGroups.forEach((g) => {
      next[g.id] = expand;
    });
    setExpandedModules(next);
  };

  const getUnifiedTopicActivities = (topic: Topic): TopicActivity[] => {
    if (topic.activities && topic.activities.length > 0) {
      return topic.activities.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }
    const items: TopicActivity[] = [];
    let ord = 1;
    if (topic.study_notes?.trim() || topic.practical_example?.trim()) {
      items.push({
        id: `reading_${topic.id}`,
        type: 'reading',
        title: 'Study Notes & Practical Example',
        order: ord++,
        mandatory: true,
        content: topic.study_notes,
        duration_minutes: 15,
      });
    }
    videos
      .filter((v) => v.topic_id === topic.id)
      .forEach((v) => {
        items.push({
          id: `video_${v.id}`,
          type: 'video',
          title: v.title,
          order: ord++,
          mandatory: true,
          url: v.url,
          duration_minutes: v.duration_minutes,
          resource_id: v.id,
        });
      });
    pdfs
      .filter((p) => p.topic_id === topic.id)
      .forEach((p) => {
        items.push({
          id: `pdf_${p.id}`,
          type: 'pdf',
          title: p.title,
          order: ord++,
          mandatory: false,
          url: p.url,
          duration_minutes: p.duration_minutes,
          resource_id: p.id,
        });
      });
    quizzes
      .filter((q) => q.topic_id === topic.id && q.scope !== 'module')
      .forEach((q) => {
        items.push({
          id: `quiz_${q.id}`,
          type: 'quiz',
          title: q.title,
          order: ord++,
          mandatory: true,
          quiz_id: q.id,
          duration_minutes: q.time_limit_minutes,
          passing_score: q.passing_score ?? 60,
        });
      });
    coding_problems
      .filter((cp) => cp.topic_id === topic.id && cp.scope !== 'module')
      .forEach((cp) => {
        items.push({
          id: `lab_${cp.id}`,
          type: 'coding_lab',
          title: cp.title,
          order: ord++,
          mandatory: true,
          coding_problem_id: cp.id,
          duration_minutes: 30,
        });
      });
    return items;
  };

  const resolveActivityStatus = (
    topic: Topic,
    act: TopicActivity,
    prevMandatoryDone: boolean,
  ): ActivityVisualStatus => {
    if (activityStatusMap[act.id] === 'failed') return 'failed';
    const isCompleted =
      completedActivitySet.has(act.id) ||
      (act.type === 'video' && (videoDoneIds.includes(topic.id) || completedSet.has(topic.id))) ||
      (act.type === 'reading' && (readingDoneIds.includes(topic.id) || completedSet.has(topic.id))) ||
      (act.type === 'quiz' && (quizDoneIds.includes(topic.id) || completedSet.has(topic.id))) ||
      (act.type === 'coding_lab' &&
        ((act.coding_problem_id && passedCodingSet.has(act.coding_problem_id)) ||
          codingDoneIds.includes(topic.id) ||
          completedSet.has(topic.id)));
    if (isCompleted) return 'completed';
    if (!act.mandatory) return 'optional';
    if (!prevMandatoryDone) return 'locked';
    if (activityStatusMap[act.id] === 'in_progress') return 'in_progress';
    return 'available';
  };

  const renderStatusPill = (status: ActivityVisualStatus) => {
    switch (status) {
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
            <CheckCircle2 className="w-3 h-3" /> Completed
          </span>
        );
      case 'in_progress':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/35">
            <CircleDot className="w-3 h-3" /> In Progress
          </span>
        );
      case 'available':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/35">
            Available
          </span>
        );
      case 'locked':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold surface-subtle ui-text-muted">
            <Lock className="w-3 h-3" /> Locked
          </span>
        );
      case 'optional':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30">
            Optional
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-400 border border-red-500/35">
            <XCircle className="w-3 h-3" /> Failed
          </span>
        );
    }
  };

  const renderLearningInterface = () => {
    if (!activeTopic) return null;
    const activities = getUnifiedTopicActivities(activeTopic);
    const topicWatchPct = videoDoneIds.includes(activeTopic.id)
      ? 100
      : watchPctByTopic[activeTopic.id] ?? 0;
    const prevTopic = activeTopicIdx > 0 ? orderedTopics[activeTopicIdx - 1] : null;
    const nextTopic =
      activeTopicIdx >= 0 && activeTopicIdx < orderedTopics.length - 1
        ? orderedTopics[activeTopicIdx + 1]
        : null;

    const currentGroup = structuredGroups.find((g) =>
      g.topics.some((t) => t.id === activeTopic.id),
    );
    let prevMandatoryDone = !currentGroup?.isLocked;

    return (
      <div ref={workspaceRef} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT SIDEBAR */}
        <aside className="lg:col-span-4 xl:col-span-3 surface-card rounded-2xl overflow-hidden lg:sticky lg:top-20">
          <div className="p-4 space-y-3 border-b border-[var(--border-hairline)]">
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
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${diffMeta.badgeClass}`}>
                  {diffMeta.label}
                </span>
                <span className="font-mono-tabular text-xs font-bold text-emerald-400">
                  {progress.completion_percentage}%
                </span>
              </div>
              <h2 className="font-display text-sm font-bold leading-snug">{course.title}</h2>
            </div>

            <div className="course-detail__progress-track w-full h-1.5 rounded-full overflow-hidden">
              <div
                className="course-detail__progress-fill h-full rounded-full transition-all"
                style={{ width: `${Math.min(100, Math.max(0, progress.completion_percentage))}%` }}
              />
            </div>

            <button
              type="button"
              onClick={exitLearningWorkspace}
              className="ui-btn-outline w-full py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Course Overview</span>
            </button>
          </div>

          <div className="max-h-[60vh] overflow-y-auto divide-y">
            {structuredGroups.map((group, gIdx) => (
              <div key={group.id} className="p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-bold">
                  <span className="truncate">
                    Module {gIdx + 1}: {group.title}
                  </span>
                  {group.isLocked ? (
                    <Lock className="w-3.5 h-3.5 ui-text-muted shrink-0" />
                  ) : group.isCompleted ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : null}
                </div>
                <div className="space-y-1">
                  {group.topics.map((t) => {
                    const isActive = t.id === activeTopic.id;
                    const isDone = completedSet.has(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={group.isLocked}
                        onClick={() => openLearningWorkspace(t.id)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors ${
                          group.isLocked
                            ? 'opacity-50 cursor-not-allowed'
                            : isActive
                              ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold cursor-pointer'
                              : 'hover:bg-[var(--surface-subtle)] ui-text-secondary cursor-pointer'
                        }`}
                      >
                        <span className="truncate">{t.title}</span>
                        {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                      </button>
                    );
                  })}
                  {group.checkpointConfig && group.checkpointConfig.mode !== 'none' && (
                    <div className="px-2.5 py-1.5 rounded-lg surface-subtle text-[11px] flex items-center justify-between gap-2">
                      <span className="truncate font-semibold">Module Checkpoint</span>
                      {group.checkpointStatus?.passed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <Award className="w-3.5 h-3.5 ui-text-accent shrink-0" />
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* MAIN CONTENT AREA */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-5">
          <div className="surface-card rounded-2xl p-5 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
              <div className="space-y-1">
                <div className="text-xs font-mono-tabular ui-text-muted flex flex-wrap items-center gap-2">
                  <span>Lesson {String(activeTopicIdx + 1).padStart(2, '0')}</span>
                  <span>·</span>
                  <span>{activeTopic.difficulty}</span>
                  <span>·</span>
                  <span>{formatDurationMinutes(activeTopic.estimated_minutes)}</span>
                  {activeTopic.is_mandatory === false && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 text-[10px] font-bold">
                      Optional Topic
                    </span>
                  )}
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold">{activeTopic.title}</h2>
                {activeTopic.summary && (
                  <p className="text-xs sm:text-sm ui-text-secondary leading-relaxed">
                    {activeTopic.summary}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                {prevTopic && (
                  <button
                    type="button"
                    onClick={() => openLearningWorkspace(prevTopic.id)}
                    className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Previous</span>
                  </button>
                )}
                {nextTopic && (
                  <button
                    type="button"
                    onClick={() => openLearningWorkspace(nextTopic.id)}
                    className="gradient-accent-btn px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Next</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {currentGroup?.isLocked && (
              <div className="ui-alert-warning rounded-xl p-4 text-xs flex items-center gap-2.5">
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  This module is locked. Satisfy all mandatory topics and the checkpoint in the previous module to unlock it.
                </span>
              </div>
            )}

            {/* Topic Activities Stream */}
            <div className="space-y-4">
              {activities.length === 0 ? (
                <div className="surface-subtle rounded-xl p-5 text-xs ui-text-muted">
                  No structured learning activities added to this topic yet.
                </div>
              ) : (
                activities.map((act) => {
                  const status = resolveActivityStatus(activeTopic, act, prevMandatoryDone);
                  if (act.mandatory && status !== 'completed') {
                    prevMandatoryDone = false;
                  }
                  const isLocked = status === 'locked';

                  if (act.type === 'reading') {
                    const bodyText = act.content || activeTopic.study_notes || '';
                    return (
                      <div key={act.id} className="course-detail__notes-box rounded-xl p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm font-bold">
                            <BookOpen className="w-4 h-4 ui-text-accent" />
                            <span>{act.title}</span>
                          </div>
                          {renderStatusPill(status)}
                        </div>
                        {act.instructions && (
                          <p className="text-xs ui-text-muted">{act.instructions}</p>
                        )}
                        {bodyText && (
                          <div className="text-xs sm:text-sm leading-relaxed ui-text-secondary whitespace-pre-line">
                            {bodyText}
                          </div>
                        )}
                        {activeTopic.practical_example && (
                          <pre className="course-detail__code-example rounded-lg p-3.5 overflow-x-auto text-xs">
                            <code>{activeTopic.practical_example}</code>
                          </pre>
                        )}
                        {enrollment && !isLocked && status !== 'completed' && (
                          <button
                            type="button"
                            disabled={savingActivityId === act.id}
                            onClick={() => handleCompleteActivity(activeTopic.id, act.id, act.title)}
                            className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            {savingActivityId === act.id ? 'Saving...' : 'Mark Reading Completed'}
                          </button>
                        )}
                      </div>
                    );
                  }

                  if (act.type === 'video' && act.url) {
                    const embedUrl = toEmbedVideoUrl(act.url);
                    const ytVideoId = extractYouTubeVideoId(act.url);
                    const directFile = isDirectVideoFile(act.url);
                    const isPlayerOpen = Boolean(activeVideoIds[act.id] ?? true);
                    const currentSpeed = videoSpeedById[act.id] ?? 1.0;

                    return (
                      <div key={act.id} className="surface-subtle rounded-xl p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm font-bold">
                            <PlayCircle className="w-4 h-4 ui-text-accent" />
                            <span>{act.title}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-mono-tabular ui-text-muted">
                              {formatDurationMinutes(act.duration_minutes)} · {topicWatchPct}%
                            </span>
                            {renderStatusPill(status)}
                          </div>
                        </div>

                        {isLocked ? (
                          <div className="course-detail__locked-box rounded-lg px-3.5 py-2.5 text-xs flex items-center gap-2">
                            <Lock className="w-3.5 h-3.5" />
                            <span>Complete the previous mandatory activity to unlock this video.</span>
                          </div>
                        ) : (
                          embedUrl && (
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <span className="ui-text-muted">Playback Speed (Max 1.5x):</span>
                                <div className="flex items-center gap-1">
                                  {ALLOWED_VIDEO_SPEEDS.map((spd) => (
                                    <button
                                      key={spd}
                                      type="button"
                                      onClick={() => applyPlaybackSpeed(act.id, spd)}
                                      className={`course-detail__speed-btn ${
                                        currentSpeed === spd ? 'course-detail__speed-btn--active' : ''
                                      }`}
                                    >
                                      {spd}x
                                    </button>
                                  ))}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveVideoIds((prev) => ({
                                        ...prev,
                                        [act.id]: !isPlayerOpen,
                                      }))
                                    }
                                    className="ml-2 text-xs font-semibold ui-text-accent hover:underline cursor-pointer"
                                  >
                                    {isPlayerOpen ? 'Hide' : 'Show'}
                                  </button>
                                </div>
                              </div>

                              {isPlayerOpen &&
                                (directFile ? (
                                  <video
                                    ref={(el) => {
                                      videoRefs.current[act.id] = el;
                                    }}
                                    src={embedUrl}
                                    controls
                                    controlsList="nodownload"
                                    onLoadedMetadata={(e) => {
                                      e.currentTarget.playbackRate = currentSpeed;
                                    }}
                                    onRateChange={(e) => {
                                      const clamped = clampVideoPlaybackRate(e.currentTarget.playbackRate);
                                      if (e.currentTarget.playbackRate !== clamped) {
                                        e.currentTarget.playbackRate = clamped;
                                      }
                                      setVideoSpeedById((prev) => ({ ...prev, [act.id]: clamped }));
                                    }}
                                    onTimeUpdate={(e) => {
                                      const v = e.currentTarget;
                                      if (v.duration > 0) {
                                        const pct = Math.min(100, Math.round((v.currentTime / v.duration) * 100));
                                        syncTopicVideoWatch(activeTopic.id, pct, v.playbackRate);
                                      }
                                    }}
                                    onEnded={(e) => {
                                      syncTopicVideoWatch(activeTopic.id, 100, e.currentTarget.playbackRate, true);
                                    }}
                                    className="course-detail__media-frame w-full rounded-lg"
                                  />
                                ) : ytVideoId ? (
                                  <YouTubeLecturePlayer
                                    videoId={ytVideoId}
                                    title={act.title}
                                    playbackRate={currentSpeed}
                                    initialWatchPct={topicWatchPct}
                                    onSpeedClamped={(clamped) =>
                                      setVideoSpeedById((prev) => ({ ...prev, [act.id]: clamped }))
                                    }
                                    onProgress={(pct, rate, force) => {
                                      void syncTopicVideoWatch(activeTopic.id, pct, rate, force);
                                    }}
                                  />
                                ) : (
                                  <div className="space-y-2">
                                    <iframe
                                      src={embedUrl}
                                      title={act.title}
                                      className="course-detail__media-frame w-full aspect-video rounded-lg"
                                      allowFullScreen
                                    />
                                    {enrollment && status !== 'completed' && (
                                      <button
                                        type="button"
                                        disabled={syncingTopicId === activeTopic.id}
                                        onClick={() =>
                                          syncTopicVideoWatch(activeTopic.id, 100, currentSpeed, true)
                                        }
                                        className="ui-btn-outline w-full py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                                      >
                                        {syncingTopicId === activeTopic.id
                                          ? 'Syncing Progress...'
                                          : 'Mark Video Lecture Completed'}
                                      </button>
                                    )}
                                  </div>
                                ))}
                            </div>
                          )
                        )}
                      </div>
                    );
                  }

                  if (act.type === 'pdf' || act.type === 'resource' || act.type === 'practice') {
                    return (
                      <div key={act.id} className="surface-subtle rounded-xl p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm font-bold">
                            <FileText className="w-4 h-4 ui-text-cyan" />
                            <span>{act.title}</span>
                          </div>
                          {renderStatusPill(status)}
                        </div>
                        {act.instructions && <p className="text-xs ui-text-secondary">{act.instructions}</p>}
                        {act.content && <p className="text-xs ui-text-secondary whitespace-pre-line">{act.content}</p>}
                        <div className="flex flex-wrap items-center gap-2">
                          {act.url && (
                            <a
                              href={act.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <span>Open {act.type === 'pdf' ? 'PDF Document' : 'Resource'}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {enrollment && !isLocked && status !== 'completed' && (
                            <button
                              type="button"
                              disabled={savingActivityId === act.id}
                              onClick={() => handleCompleteActivity(activeTopic.id, act.id, act.title)}
                              className="gradient-accent-btn px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                            >
                              {savingActivityId === act.id ? 'Saving...' : 'Mark Completed'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  }

                  if (act.type === 'quiz') {
                    const linkedQuiz = quizzes.find((q) => q.id === act.quiz_id) || quizzes.find((q) => q.topic_id === activeTopic.id);
                    const targetQuizId = act.quiz_id || linkedQuiz?.id;
                    return (
                      <div key={act.id} className="surface-subtle rounded-xl p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm font-bold">
                            <HelpCircle className="w-4 h-4 ui-text-accent" />
                            <span>{act.title}</span>
                          </div>
                          {renderStatusPill(status)}
                        </div>
                        <div className="text-xs ui-text-muted">
                          Passing target: {act.passing_score ?? linkedQuiz?.passing_score ?? 60}% · Proctored Assessment
                        </div>
                        {!enrollment ? (
                          <div className="text-xs ui-text-muted">Enroll in the course to attempt this quiz.</div>
                        ) : isLocked ? (
                          <div className="course-detail__locked-box rounded-lg px-3 py-2 text-xs flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5" />
                            <span>Complete prior mandatory activities to unlock this quiz.</span>
                          </div>
                        ) : targetQuizId ? (
                          <Link
                            to={`/student/quizzes/${targetQuizId}`}
                            className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <span>{status === 'completed' ? 'Retake Quiz' : 'Start Quiz'}</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </Link>
                        ) : null}
                      </div>
                    );
                  }

                  if (act.type === 'coding_lab') {
                    const linkedLab =
                      coding_problems.find((cp) => cp.id === act.coding_problem_id) ||
                      coding_problems.find((cp) => cp.topic_id === activeTopic.id);
                    const targetLabId = act.coding_problem_id || linkedLab?.id;
                    return (
                      <div key={act.id} className="surface-subtle rounded-xl p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm font-bold">
                            <Code2 className="w-4 h-4 ui-text-cyan" />
                            <span>{act.title}</span>
                          </div>
                          {renderStatusPill(status)}
                        </div>
                        <div className="text-xs ui-text-muted">
                          {linkedLab?.problem_mode === 'sql' ? 'SQL Query Lab' : 'Interactive Coding Lab'} · Auto-graded with test cases
                        </div>
                        {!enrollment ? (
                          <div className="text-xs ui-text-muted">Enroll in the course to launch this coding lab.</div>
                        ) : isLocked ? (
                          <div className="course-detail__locked-box rounded-lg px-3 py-2 text-xs flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5" />
                            <span>Complete prior mandatory activities to unlock this coding lab.</span>
                          </div>
                        ) : targetLabId ? (
                          <Link
                            to={`/student/coding-lab?courseId=${course.id}&topicId=${activeTopic.id}&problemId=${targetLabId}`}
                            className="ui-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <Code2 className="w-3.5 h-3.5" />
                            <span>{status === 'completed' ? 'Review Solution' : 'Launch Coding Lab'}</span>
                          </Link>
                        ) : null}
                      </div>
                    );
                  }
                  return null;
                })
              )}
            </div>
          </div>

          {/* Module Checkpoint Status Panel */}
          {currentGroup && currentGroup.checkpointConfig && currentGroup.checkpointConfig.mode !== 'none' && (
            <div className="surface-card rounded-2xl p-5 space-y-3 border border-violet-500/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="w-5 h-5 ui-text-accent" />
                  <div>
                    <h3 className="font-display text-base font-bold">
                      Module Checkpoint: {currentGroup.title}
                    </h3>
                    <p className="text-xs ui-text-muted">
                      Mode: {currentGroup.checkpointConfig.mode.replace('_', ' ').toUpperCase()} · Passing:{' '}
                      {currentGroup.checkpointConfig.passing_score}% ·{' '}
                      {currentGroup.checkpointConfig.mandatory ? 'Mandatory to unlock next module' : 'Optional'}
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                    currentGroup.checkpointStatus?.passed
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : currentGroup.checkpointStatus?.unlocked
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'surface-subtle ui-text-muted'
                  }`}
                >
                  {currentGroup.checkpointStatus?.passed
                    ? 'Checkpoint Passed'
                    : currentGroup.checkpointStatus?.unlocked
                      ? 'Ready to Attempt'
                      : 'Complete Module Topics First'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {currentGroup.moduleQuiz && enrollment && currentGroup.checkpointStatus?.unlocked && (
                  <Link
                    to={`/student/quizzes/${currentGroup.moduleQuiz.id}`}
                    className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>Take Checkpoint Quiz</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                )}
                {currentGroup.moduleLabs &&
                  enrollment &&
                  currentGroup.checkpointStatus?.unlocked &&
                  currentGroup.moduleLabs.map((mLab) => (
                    <Link
                      key={mLab.id}
                      to={`/student/coding-lab?courseId=${course.id}&problemId=${mLab.id}`}
                      className="ui-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Checkpoint Lab: {mLab.title}</span>
                    </Link>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/student/explore-courses"
          className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ui-text-muted"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Course Discovery</span>
        </Link>

        {enrollment && orderedTopics.length > 0 && (
          <button
            type="button"
            onClick={() => (learningMode ? exitLearningWorkspace() : openLearningWorkspace())}
            className="ui-btn-outline px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
          >
            {learningMode ? 'View Course Overview' : 'Open Learning Workspace'}
          </button>
        )}
      </div>

      {statusNotice && (
        <div role="status" className="ui-alert-success p-3.5 rounded-xl flex items-center justify-between gap-2.5 text-xs">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {statusNotice}
          </span>
          <button type="button" onClick={() => setStatusNotice(null)} className="underline font-semibold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="ui-alert-error p-3.5 rounded-xl flex items-center gap-2.5 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* COURSE DETAILS OVERVIEW OR LEARNING WORKSPACE */}
      {learningMode && enrollment ? (
        renderLearningInterface()
      ) : (
        <>
          {/* 1. Large 16:9 Course Banner Hero */}
          <section className="surface-card rounded-2xl overflow-hidden">
            <div className="grid grid-cols-1 xl:grid-cols-12">
              <div className="xl:col-span-7">
                <CourseBanner
                  title={course.title}
                  category={course.category}
                  difficulty={course.difficulty}
                  bannerUrl={course.banner_url || course.cover_image_url}
                  thumbnailUrl={course.thumbnail_url}
                  bannerTheme={course.banner_theme}
                  durationHours={course.duration_hours}
                  modulesCount={course.modules_count ?? structuredGroups.length}
                  topicsCount={course.topics_count ?? topics.length}
                  enrolledCount={course.enrolled_count ?? 0}
                  rating={course.rating}
                  ratingCount={course.rating_count}
                  instructor={course.instructor}
                  variant="hero"
                  className="h-full"
                />
              </div>

              <div className="xl:col-span-5 p-6 sm:p-7 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${diffMeta.badgeClass}`}>
                      {diffMeta.label}
                    </span>
                    <span className="course-detail__meta-pill">{course.category}</span>
                    {course.manager_name && (
                      <span className="course-detail__meta-pill">
                        <UserCheck className="w-3.5 h-3.5" />
                        {course.manager_name}
                      </span>
                    )}
                  </div>

                  <h1 className="font-display text-2xl font-bold leading-snug">{course.title}</h1>
                  <p className="text-xs sm:text-sm leading-relaxed ui-text-secondary">
                    {course.description || 'Structured curriculum with modules, quizzes, coding labs, and final assessment.'}
                  </p>

                  <div className="grid grid-cols-3 gap-2.5 pt-1 text-center">
                    <div className="surface-subtle rounded-xl p-2.5">
                      <div className="font-mono-tabular text-base font-bold">
                        {course.modules_count ?? structuredGroups.length}
                      </div>
                      <div className="text-[11px] ui-text-muted">Modules</div>
                    </div>
                    <div className="surface-subtle rounded-xl p-2.5">
                      <div className="font-mono-tabular text-base font-bold">
                        {course.topics_count ?? topics.length}
                      </div>
                      <div className="text-[11px] ui-text-muted">Topics</div>
                    </div>
                    <div className="surface-subtle rounded-xl p-2.5">
                      <div className="font-mono-tabular text-base font-bold">
                        {course.duration_hours || 8}h
                      </div>
                      <div className="text-[11px] ui-text-muted">Est. Time</div>
                    </div>
                  </div>
                </div>

                {!enrollment ? (
                  <button
                    type="button"
                    disabled={enrolling}
                    onClick={handleEnroll}
                    className="gradient-accent-btn w-full py-3 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    {enrolling ? 'Enrolling...' : 'Enroll Now'}
                  </button>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs font-mono-tabular">
                      <span className="ui-text-muted">
                        Progress ({completedSet.size}/{topics.length} topics)
                      </span>
                      <span className="font-bold text-emerald-400">{progress.completion_percentage}%</span>
                    </div>
                    <div className="course-detail__progress-track w-full h-2 rounded-full overflow-hidden">
                      <div
                        className="course-detail__progress-fill h-full rounded-full transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, progress.completion_percentage))}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => openLearningWorkspace(nextRecommendedTopic?.id)}
                      className="gradient-accent-btn w-full py-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <PlayCircle className="w-4 h-4" />
                      <span>{completedSet.size > 0 ? 'Continue Learning' : 'Start Course'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Learning Objectives, Prerequisites, Skills & Assessment Info */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="surface-card rounded-2xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <Sparkles className="w-4 h-4 ui-text-accent" />
                <span>Learning Objectives</span>
              </h2>
              {course.learning_objectives && course.learning_objectives.length > 0 ? (
                <ul className="space-y-2 text-xs ui-text-secondary">
                  {course.learning_objectives.map((obj) => (
                    <li key={obj} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{obj}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs ui-text-muted">
                  Master core concepts, apply knowledge through interactive labs, and pass module &amp; final assessments.
                </p>
              )}
            </div>

            <div className="surface-card rounded-2xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <Layers className="w-4 h-4 ui-text-cyan" />
                <span>Prerequisites &amp; Skills</span>
              </h2>
              {course.prerequisites && course.prerequisites.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider ui-text-muted">
                    Prerequisites
                  </div>
                  <ul className="list-disc pl-4 text-xs ui-text-secondary space-y-1">
                    {course.prerequisites.map((pr) => (
                      <li key={pr}>{pr}</li>
                    ))}
                  </ul>
                </div>
              )}
              {course.skills && course.skills.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider ui-text-muted">
                    Skills You&apos;ll Learn
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {course.skills.map((skill) => (
                      <span key={skill} className="course-detail__skill-tag">
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="surface-card rounded-2xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <Gauge className="w-4 h-4 ui-text-accent" />
                <span>Assessment Information</span>
              </h2>
              <div className="text-xs space-y-2 ui-text-secondary">
                <p>
                  Includes {quizzes.length} quiz assessment(s), {coding_problems.length} hands-on lab(s), module checkpoints, and final capstone evaluation.
                </p>
                <div className="text-[11px] ui-text-muted flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5" />
                  <span>{course.copyright_owner || 'CognifyPath Academic Press'}</span>
                </div>
              </div>
            </div>
          </section>

          {/* Expandable Curriculum Accordion */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold ui-text-cyan flex items-center gap-1.5">
                  <ListChecks className="w-3.5 h-3.5" />
                  <span>Course Curriculum</span>
                </div>
                <h2 className="font-display text-xl font-bold mt-0.5">
                  {structuredGroups.length} Modules · {topics.length} Topics
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleAllModules(true)}
                  className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Expand All
                </button>
                <button
                  type="button"
                  onClick={() => toggleAllModules(false)}
                  className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Collapse All
                </button>
              </div>
            </div>

            {structuredGroups.length === 0 || topics.length === 0 ? (
              <div className="surface-card rounded-2xl p-8 text-center text-xs ui-text-muted">
                No curriculum topics published yet.
              </div>
            ) : (
              <div className="space-y-4">
                {structuredGroups.map((group, groupIdx) => {
                  const isOpen = expandedModules[group.id] ?? groupIdx === 0;
                  const doneCount = group.topics.filter((t) => completedSet.has(t.id)).length;
                  return (
                    <div key={group.id} className="course-detail__module-card rounded-2xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setExpandedModules((prev) => ({ ...prev, [group.id]: !isOpen }))}
                        aria-expanded={isOpen}
                        className="course-detail__module-toggle w-full p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="space-y-1">
                          <div className="text-xs font-semibold ui-text-cyan flex items-center gap-2">
                            <span>Module {groupIdx + 1}</span>
                            <span>·</span>
                            <span>{group.topics.length} Topics</span>
                            {enrollment && (
                              <>
                                <span>·</span>
                                <span>
                                  {doneCount}/{group.topics.length} completed
                                </span>
                              </>
                            )}
                          </div>
                          <h3 className="font-display text-lg font-bold">{group.title}</h3>
                          {group.description && (
                            <p className="text-xs ui-text-muted">{group.description}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {group.isLocked && <Lock className="w-4 h-4 ui-text-muted" />}
                          {group.isCompleted && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                          {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </div>
                      </button>

                      {isOpen && (
                        <div className="divide-y">
                          {group.topics.map((topic, tIdx) => {
                            const acts = getUnifiedTopicActivities(topic);
                            const isDone = completedSet.has(topic.id);
                            return (
                              <div
                                key={topic.id}
                                className="course-detail__syllabus-row p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              >
                                <div className="space-y-1 min-w-0">
                                  <div className="flex items-center gap-2.5">
                                    {isDone ? (
                                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                    ) : (
                                      <span className="w-5 h-5 rounded-full surface-subtle text-[11px] font-mono-tabular font-bold flex items-center justify-center shrink-0">
                                        {tIdx + 1}
                                      </span>
                                    )}
                                    <span className="text-sm font-semibold truncate">{topic.title}</span>
                                  </div>
                                  <div className="text-[11px] ui-text-muted pl-7 flex flex-wrap items-center gap-2">
                                    <span>{formatDurationMinutes(topic.estimated_minutes)}</span>
                                    <span>·</span>
                                    <span>{acts.length} learning activity(ies)</span>
                                  </div>
                                </div>

                                {enrollment && !group.isLocked && (
                                  <button
                                    type="button"
                                    onClick={() => openLearningWorkspace(topic.id)}
                                    className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-center cursor-pointer"
                                  >
                                    <PlayCircle className="w-3.5 h-3.5 ui-text-accent" />
                                    <span>{isDone ? 'Review' : 'Open Lesson'}</span>
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* PART 9: STAGED FINAL COURSE ASSESSMENT PIPELINE */}
      {enrollment && (final_assessment_stages.length > 0 || completion_assignment || pending_course_interview) && (
        <section className="surface-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold flex items-center gap-2">
                <Award className="w-5 h-5 ui-text-cyan" />
                <span>Final Course Assessment Pipeline</span>
              </h2>
              <p className="text-xs ui-text-muted mt-0.5">
                Sequential progression: 1. Final Mock Quiz → 2. Final Mock Coding → 3. AI Interview → 4. Completion → 5. Certificate
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5">
            {final_assessment_stages.map((stage) => {
              const isCert = stage.key === 'certificate';
              return (
                <div key={stage.key} className="surface-subtle rounded-xl p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular">
                      <span className="font-bold ui-text-cyan">Stage {stage.order}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          stage.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : stage.status === 'available'
                              ? 'bg-indigo-500/15 text-indigo-300'
                              : stage.status === 'skipped'
                                ? 'surface-card ui-text-muted'
                                : 'surface-card ui-text-muted'
                        }`}
                      >
                        {stage.status}
                      </span>
                    </div>
                    <div className="text-sm font-bold leading-snug">{stage.title}</div>
                    {typeof stage.best_score === 'number' && (
                      <div className="text-[11px] font-mono-tabular ui-text-secondary">
                        Best Score: {stage.best_score}%
                      </div>
                    )}
                    {stage.credential_code && (
                      <div className="text-[11px] font-mono-tabular ui-text-cyan">
                        {stage.credential_code}
                      </div>
                    )}
                  </div>

                  {stage.status === 'skipped' ? (
                    <div className="text-[11px] ui-text-muted">Not configured — auto-skipped</div>
                  ) : isCert && stage.status === 'available' ? (
                    <button
                      type="button"
                      disabled={claimingCert}
                      onClick={handleClaimCertificate}
                      className="gradient-accent-btn w-full py-2 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      {claimingCert ? 'Issuing...' : 'Claim Certificate'}
                    </button>
                  ) : stage.status === 'available' && stage.action_url && stage.key !== 'final_completion' ? (
                    <Link
                      to={stage.action_url}
                      className="gradient-accent-btn w-full py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1"
                    >
                      <span>Start Stage</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  ) : stage.status === 'completed' ? (
                    <div className="text-xs font-semibold text-emerald-400 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                    </div>
                  ) : (
                    <div className="text-[11px] ui-text-muted inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Unlocks sequentially
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Certificate Eligibility Diagnostics & Genuine Feedback */}
      {enrollment && completion_eligibility && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <section className="xl:col-span-8 surface-card rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 ui-text-accent" />
                <div>
                  <h2 className="font-display text-base font-bold">
                    Completion, Integrity &amp; Certificate Eligibility
                  </h2>
                  <p className="text-xs ui-text-muted">
                    Verified certification requires curriculum completion and clean proctoring integrity.
                  </p>
                </div>
              </div>
              {completion_eligibility.certificate ? (
                <div className="surface-subtle rounded-xl px-4 py-2 text-xs">
                  <span className="font-bold ui-text-cyan">{completion_eligibility.certificate.credential_code}</span>{' '}
                  · {formatShortDate(completion_eligibility.certificate.issued_at)}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!completion_eligibility.eligible_for_certificate || claimingCert}
                  onClick={handleClaimCertificate}
                  className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>{claimingCert ? 'Issuing...' : 'Claim Verified Certificate'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {[
                { label: 'Modules & Topics', ok: completion_eligibility.all_modules_completed },
                { label: 'Quizzes Verified', ok: completion_eligibility.quizzes_verified },
                { label: 'Labs Verified', ok: completion_eligibility.labs_verified },
                { label: 'Integrity Clear', ok: completion_eligibility.integrity_clear },
              ].map((chk) => (
                <div key={chk.label} className="surface-subtle rounded-xl p-3 flex items-center gap-2">
                  {chk.ok ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                  <span>{chk.label}</span>
                </div>
              ))}
            </div>

            {completion_eligibility.blocking_reasons.length > 0 && !completion_eligibility.certificate && (
              <ul className="list-disc pl-5 text-xs ui-text-secondary space-y-1">
                {completion_eligibility.blocking_reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
          </section>

          <section className="xl:col-span-4 surface-card rounded-2xl p-6 space-y-3">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-400" />
              <span>Rate This Course</span>
            </h2>
            <form onSubmit={handleSubmitRating} className="space-y-3">
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setMyRating(star)}
                    className="p-1 cursor-pointer"
                    aria-label={`Rate ${star} stars`}
                  >
                    <Star
                      className={`w-5 h-5 ${
                        star <= myRating ? 'fill-amber-400 text-amber-400' : 'ui-text-muted'
                      }`}
                    />
                  </button>
                ))}
                <span className="text-xs font-mono-tabular ui-text-muted ml-2">{myRating}/5</span>
              </div>
              <textarea
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                rows={2}
                placeholder="Optional feedback on curriculum clarity..."
                className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
              />
              <button
                type="submit"
                disabled={submittingRating}
                className="ui-btn-outline w-full py-2 rounded-lg text-xs font-semibold cursor-pointer"
              >
                {submittingRating ? 'Saving...' : 'Submit Genuine Rating'}
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
