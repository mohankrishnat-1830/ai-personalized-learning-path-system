import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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
  UserCheck,
} from 'lucide-react';
import {
  claimCourseCertificate,
  enrollInCourse,
  fetchCourseDetail,
  recordVideoProgress,
} from '../../api/lmsApi';
import { extractApiError } from '../../api/client';
import type { CourseDetailData, Topic } from '../../types/lms';
import type { CodingProblem } from '../../types/platform';
import {
  ALLOWED_VIDEO_SPEEDS,
  clampVideoPlaybackRate,
  computeTopicStepState,
  extractYouTubeVideoId,
  formatDurationMinutes,
  isDirectVideoFile,
  normalizeCourseDifficulty,
  resolveCourseBannerStyle,
  toEmbedVideoUrl,
} from '../../utils/lms';
import { formatShortDate } from '../../utils/validation';
import { YouTubeLecturePlayer } from '../../components/YouTubeLecturePlayer';
import './CourseDetailPage.css';

export function CourseDetailPage() {
  const { courseId = '' } = useParams();
  const [detail, setDetail] = useState<CourseDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [claimingCert, setClaimingCert] = useState(false);

  // Coursera-style Syllabus Outline + Focused Module/Lesson View
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);

  const [activeVideoIds, setActiveVideoIds] = useState<Record<string, boolean>>({});
  const [videoSpeedById, setVideoSpeedById] = useState<Record<string, number>>({});
  const [watchPctByTopic, setWatchPctByTopic] = useState<Record<string, number>>({});
  const [openNotesIds, setOpenNotesIds] = useState<Record<string, boolean>>({});
  const [syncingTopicId, setSyncingTopicId] = useState<string | null>(null);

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
      if (data.modules && data.modules.length > 0) {
        const initExpanded: Record<string, boolean> = {};
        data.modules.forEach((m, idx) => {
          initExpanded[m.id] = idx === 0 || !m.is_completed;
        });
        setExpandedModules(initExpanded);
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to load course curriculum.'));
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadCourse();
  }, [loadCourse]);

  const handleEnroll = async () => {
    if (!courseId) return;
    setError(null);
    setEnrolling(true);
    try {
      await enrollInCourse(courseId);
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
        setStatusNotice('Lecture watch milestone reached (Max 1.5x enforced) — Topic Quiz is now unlocked.');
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

    const groups: Array<{
      id: string;
      title: string;
      description: string;
      order: number;
      topics: Topic[];
      moduleQuiz?: (typeof quizzes)[number] | null;
      moduleLabs?: CodingProblem[];
      isCompleted?: boolean;
    }> = modules
      .slice()
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((mod) => ({
        id: mod.id,
        title: mod.title,
        description: mod.description,
        order: mod.order ?? 0,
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
        title: modules.length > 0 ? 'Additional Topics & Labs' : 'Course Curriculum Modules',
        description: 'Ordered topics with video lectures, proctored quizzes, and hands-on coding/SQL labs.',
        order: modules.length + 1,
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
        <div className="surface-card rounded-2xl p-6 h-36 animate-pulse" />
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
    enrollment,
    progress,
  } = detail;

  const videoDoneIds = progress.video_completed_topic_ids || [];
  const quizDoneIds = progress.quiz_completed_topic_ids || [];
  const codingDoneIds = progress.coding_completed_topic_ids || [];
  const passedCodingSet = new Set(progress.passed_coding_problem_ids || []);
  const completedSet = new Set(progress.completed_topic_ids || []);

  const nextRecommendedTopic =
    orderedTopics.find((t) => !completedSet.has(t.id)) || orderedTopics[0] || null;

  const activeTopic = selectedTopicId
    ? orderedTopics.find((t) => t.id === selectedTopicId) || null
    : null;
  const activeTopicIdx = activeTopic
    ? orderedTopics.findIndex((t) => t.id === activeTopic.id)
    : -1;

  const openTopicWorkspace = (topicId: string) => {
    setSelectedTopicId(topicId);
    setOpenNotesIds((prev) => ({ ...prev, [topicId]: true }));
    window.setTimeout(() => {
      workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const toggleAllModules = (expand: boolean) => {
    const next: Record<string, boolean> = {};
    structuredGroups.forEach((g) => {
      next[g.id] = expand;
    });
    setExpandedModules(next);
  };

  const renderTopicWorkspace = (topic: Topic, index: number) => {
    const topicVideos = videos.filter((v) => v.topic_id === topic.id);
    const topicPdfs = pdfs.filter((p) => p.topic_id === topic.id);
    const topicQuizzes = quizzes.filter((q) => q.topic_id === topic.id && q.scope !== 'module');
    const topicLabs = coding_problems.filter(
      (cp) => cp.topic_id === topic.id && cp.scope !== 'module',
    );

    const stepState = computeTopicStepState({
      topicId: topic.id,
      hasVideos: topicVideos.length > 0,
      hasQuizzes: topicQuizzes.length > 0,
      hasCodingLabs: topicLabs.length > 0,
      videoCompletedIds: videoDoneIds,
      quizCompletedIds: quizDoneIds,
      codingCompletedIds: codingDoneIds,
      completedTopicIds: progress.completed_topic_ids || [],
    });

    const topicWatchPct = stepState.videoDone ? 100 : watchPctByTopic[topic.id] ?? 0;
    const hasNotes = Boolean(topic.study_notes?.trim() || topic.practical_example?.trim());
    const notesExpanded = Boolean(openNotesIds[topic.id]);
    const prevTopic = index > 0 ? orderedTopics[index - 1] : null;
    const nextTopic = index < orderedTopics.length - 1 ? orderedTopics[index + 1] : null;

    return (
      <div
        ref={workspaceRef}
        className="surface-card proctor-no-copy rounded-2xl p-5 sm:p-7 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => setSelectedTopicId(null)}
            className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Course Syllabus</span>
          </button>

          <div className="flex items-center gap-2">
            {prevTopic && (
              <button
                type="button"
                onClick={() => openTopicWorkspace(prevTopic.id)}
                className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
            )}
            {nextTopic && (
              <button
                type="button"
                onClick={() => openTopicWorkspace(nextTopic.id)}
                className="gradient-accent-btn px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Next Lesson</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium font-mono-tabular ui-text-muted flex flex-wrap items-center gap-2">
              <span>
                Lesson {String(index + 1).padStart(2, '0')} · {topic.difficulty} ·{' '}
                {formatDurationMinutes(topic.estimated_minutes)}
              </span>
              {topic.manager_name && (
                <span className="course-detail__meta-pill">Manager: {topic.manager_name}</span>
              )}
            </div>
            <h3 className="font-display text-xl font-bold">{topic.title}</h3>
            {topic.summary && (
              <p className="text-xs leading-relaxed ui-text-secondary">{topic.summary}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span
              className={`course-detail__step-badge ${
                stepState.videoDone ? 'course-detail__step-badge--done' : 'course-detail__step-badge--active'
              }`}
            >
              1. Video {stepState.videoDone ? '✓' : `${topicWatchPct}%`}
            </span>
            <span className="ui-text-muted text-xs">→</span>
            <span
              className={`course-detail__step-badge ${
                stepState.quizDone
                  ? 'course-detail__step-badge--done'
                  : stepState.quizUnlocked
                    ? 'course-detail__step-badge--active'
                    : 'course-detail__step-badge--locked'
              }`}
            >
              2. Quiz {stepState.quizDone ? '✓' : stepState.quizUnlocked ? 'Open' : 'Locked'}
            </span>
            <span className="ui-text-muted text-xs">→</span>
            <span
              className={`course-detail__step-badge ${
                stepState.codingDone
                  ? 'course-detail__step-badge--done'
                  : stepState.codingUnlocked
                    ? 'course-detail__step-badge--active'
                    : 'course-detail__step-badge--locked'
              }`}
            >
              3. Code / SQL Lab{' '}
              {stepState.codingDone ? '✓' : stepState.codingUnlocked ? 'Open' : 'Locked'}
            </span>
          </div>
        </div>

        {hasNotes && (
          <div className="course-detail__notes-box rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 ui-text-accent" />
                <span>Topic Study Notes &amp; Practical Example</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setOpenNotesIds((prev) => ({ ...prev, [topic.id]: !prev[topic.id] }))
                }
                className="text-xs font-semibold hover:underline cursor-pointer ui-text-accent"
              >
                {notesExpanded ? 'Hide Notes' : 'Read Study Notes'}
              </button>
            </div>
            {notesExpanded && (
              <div className="space-y-3 text-xs leading-relaxed">
                {topic.study_notes && (
                  <p className="ui-text-secondary whitespace-pre-line">{topic.study_notes}</p>
                )}
                {topic.practical_example && (
                  <pre className="course-detail__code-example rounded-lg p-3 overflow-x-auto text-[11px]">
                    <code>{topic.practical_example}</code>
                  </pre>
                )}
              </div>
            )}
          </div>
        )}

        <div className="course-detail__resources-grid pt-4 grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="space-y-2.5">
            <div className="text-xs font-semibold flex items-center justify-between gap-2 ui-text-muted">
              <span className="flex items-center gap-1.5">
                <PlayCircle className="w-3.5 h-3.5 ui-text-accent" />
                <span>Step 1 · Video Lectures ({topicVideos.length})</span>
              </span>
              <span className="font-mono-tabular text-[11px] ui-text-cyan">Max 1.5x Speed</span>
            </div>

            {topicVideos.length === 0 ? (
              <p className="text-xs ui-text-muted">No lecture video required for this topic.</p>
            ) : (
              topicVideos.map((vid) => {
                const embedUrl = toEmbedVideoUrl(vid.url);
                const ytVideoId = extractYouTubeVideoId(vid.url);
                const directFile = isDirectVideoFile(vid.url);
                const isPlayerOpen = Boolean(activeVideoIds[vid.id] ?? true);
                const currentSpeed = videoSpeedById[vid.id] ?? 1.0;

                return (
                  <div key={vid.id} className="surface-subtle p-3.5 rounded-xl space-y-2.5">
                    <div className="text-xs font-semibold">{vid.title}</div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono-tabular ui-text-muted">
                        {formatDurationMinutes(vid.duration_minutes)} · Watched {topicWatchPct}%
                      </span>
                      {embedUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setActiveVideoIds((prev) => ({
                              ...prev,
                              [vid.id]: !isPlayerOpen,
                            }))
                          }
                          className="text-xs font-semibold cursor-pointer hover:underline ui-text-accent"
                        >
                          {isPlayerOpen ? 'Hide Player' : 'Watch Lecture'}
                        </button>
                      )}
                    </div>

                    <div className="course-detail__progress-track w-full h-1.5 rounded-full overflow-hidden">
                      <div
                        className="course-detail__progress-fill h-full rounded-full transition-all"
                        style={{ width: `${topicWatchPct}%` }}
                      />
                    </div>

                    {isPlayerOpen && embedUrl && (
                      <div className="space-y-2.5 pt-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="ui-text-muted font-medium">
                            Playback Speed (Capped 1.5x):
                          </span>
                          <div className="flex items-center gap-1">
                            {ALLOWED_VIDEO_SPEEDS.map((spd) => (
                              <button
                                key={spd}
                                type="button"
                                onClick={() => applyPlaybackSpeed(vid.id, spd)}
                                className={`course-detail__speed-btn ${
                                  currentSpeed === spd ? 'course-detail__speed-btn--active' : ''
                                }`}
                              >
                                {spd}x
                              </button>
                            ))}
                          </div>
                        </div>

                        {directFile ? (
                          <video
                            ref={(el) => {
                              videoRefs.current[vid.id] = el;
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
                              setVideoSpeedById((prev) => ({ ...prev, [vid.id]: clamped }));
                            }}
                            onTimeUpdate={(e) => {
                              const v = e.currentTarget;
                              if (v.duration > 0) {
                                const pct = Math.min(100, Math.round((v.currentTime / v.duration) * 100));
                                syncTopicVideoWatch(topic.id, pct, v.playbackRate);
                              }
                            }}
                            onEnded={(e) => {
                              syncTopicVideoWatch(topic.id, 100, e.currentTarget.playbackRate, true);
                            }}
                            className="course-detail__media-frame w-full rounded-lg"
                          />
                        ) : ytVideoId ? (
                          <YouTubeLecturePlayer
                            videoId={ytVideoId}
                            title={vid.title}
                            playbackRate={currentSpeed}
                            initialWatchPct={topicWatchPct}
                            onSpeedClamped={(clamped) =>
                              setVideoSpeedById((prev) => ({ ...prev, [vid.id]: clamped }))
                            }
                            onProgress={(pct, rate, force) => {
                              void syncTopicVideoWatch(topic.id, pct, rate, force);
                            }}
                          />
                        ) : (
                          <div className="space-y-2">
                            <iframe
                              src={embedUrl}
                              title={vid.title}
                              className="course-detail__media-frame w-full aspect-video rounded-lg"
                              allowFullScreen
                            />
                            {enrollment && !stepState.videoDone && (
                              <button
                                type="button"
                                disabled={syncingTopicId === topic.id}
                                onClick={() => syncTopicVideoWatch(topic.id, 100, currentSpeed, true)}
                                className="ui-btn-outline w-full py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                              >
                                {syncingTopicId === topic.id
                                  ? 'Syncing Progress...'
                                  : 'Confirm Embedded Lecture Completed'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {topicPdfs.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="text-[11px] font-semibold flex items-center gap-1.5 ui-text-muted">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Study Materials ({topicPdfs.length})</span>
                </div>
                {topicPdfs.map((pdf) => (
                  <div
                    key={pdf.id}
                    className="surface-subtle p-2.5 rounded-xl flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-medium truncate">{pdf.title}</span>
                    <a
                      href={pdf.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ui-btn-outline px-2.5 py-1 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Open</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold flex items-center gap-1.5 ui-text-muted">
              <HelpCircle className="w-3.5 h-3.5 ui-text-accent" />
              <span>Step 2 · Topic Quiz ({topicQuizzes.length})</span>
            </div>
            {topicQuizzes.length === 0 ? (
              <p className="text-xs ui-text-muted">No quiz required for this topic.</p>
            ) : (
              topicQuizzes.map((qz) => (
                <div key={qz.id} className="surface-subtle p-3.5 rounded-xl space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold">{qz.title}</div>
                      <div className="text-[11px] font-mono-tabular ui-text-muted mt-0.5">
                        {qz.difficulty} · {qz.time_limit_minutes}m · Camera &amp; Mic Proctored
                      </div>
                    </div>
                    {stepState.quizDone && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                  </div>
                  {!enrollment ? (
                    <div className="text-[11px] ui-text-muted">Enroll above to take this quiz.</div>
                  ) : stepState.quizUnlocked ? (
                    <Link
                      to={`/student/quizzes/${qz.id}`}
                      className="gradient-accent-btn w-full py-2 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
                    >
                      <span>{stepState.quizDone ? 'Retake Topic Quiz' : 'Start Topic Quiz'}</span>
                    </Link>
                  ) : (
                    <div className="course-detail__locked-box rounded-lg px-3 py-2 text-[11px] flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>Watch at least 90% of Step 1 Lecture Video to unlock quiz.</span>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold flex items-center gap-1.5 ui-text-muted">
              <Code2 className="w-3.5 h-3.5 ui-text-cyan" />
              <span>Step 3 · Coding &amp; Database Lab ({topicLabs.length})</span>
            </div>
            {topicLabs.length === 0 ? (
              <p className="text-xs ui-text-muted">No coding or SQL lab attached to this topic.</p>
            ) : (
              topicLabs.map((lab) => (
                <div key={lab.id} className="surface-subtle p-3.5 rounded-xl space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold">{lab.title}</div>
                      <div className="text-[11px] font-mono-tabular ui-text-muted mt-0.5">
                        {lab.problem_mode === 'sql' ? 'SQL Database Query Lab' : 'Multi-Language Lab'} ·{' '}
                        {lab.difficulty}
                      </div>
                    </div>
                    {(passedCodingSet.has(lab.id) || stepState.codingDone) && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                  </div>
                  {!enrollment ? (
                    <div className="text-[11px] ui-text-muted">Enroll above to open this lab.</div>
                  ) : stepState.codingUnlocked ? (
                    <Link
                      to={`/student/coding-lab?courseId=${course.id}&topicId=${topic.id}&problemId=${lab.id}`}
                      className="ui-btn-primary w-full py-2 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>
                        {lab.problem_mode === 'sql' ? 'Launch SQL Query Terminal' : 'Open Proctored Coding Lab'}
                      </span>
                    </Link>
                  ) : (
                    <div className="course-detail__locked-box rounded-lg px-3 py-2 text-[11px] flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>Complete Step 1 Video &amp; Step 2 Quiz to unlock Coding Lab.</span>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/student/explore-courses"
          className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline mb-3 ui-text-muted"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Explore Courses</span>
        </Link>

        <section className="enterprise-hero-gradient rounded-2xl overflow-hidden">
          <div
            className="h-2.5 w-full"
            style={{
              background: resolveCourseBannerStyle(course.banner_theme, course.difficulty).gradient,
            }}
          />
          <div className="p-6 sm:p-7 space-y-4">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div className="space-y-2">
                <div className="text-xs font-medium ui-text-muted flex flex-wrap items-center gap-2">
                  <span>{course.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider surface-subtle ui-text-primary">
                    {normalizeCourseDifficulty(course.difficulty)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Instructor: {course.instructor}</span>
                {typeof course.duration_hours === 'number' && course.duration_hours > 0 && (
                  <span className="course-detail__meta-pill">
                    <Clock className="w-3.5 h-3.5" />
                    {course.duration_hours} hrs
                  </span>
                )}
                {course.manager_name && (
                  <span className="course-detail__meta-pill">
                    <UserCheck className="w-3.5 h-3.5" />
                    Managed by {course.manager_name}
                  </span>
                )}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
                {course.title}
              </h1>
              <p className="text-sm max-w-3xl leading-relaxed ui-text-secondary">
                {course.description}
              </p>

              {course.skills && course.skills.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {course.skills.map((skill) => (
                    <span key={skill} className="course-detail__skill-tag">
                      {skill}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 text-[11px] ui-text-muted pt-1">
                <span className="inline-flex items-center gap-1">
                  <Scale className="w-3.5 h-3.5 ui-text-accent" />
                  Copyright: {course.copyright_owner || 'CognifyPath Enterprise Learning Inc.'} ·{' '}
                  {course.license_type || 'Institutional Educational License'}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Gauge className="w-3.5 h-3.5 ui-text-cyan" />
                  Sequential Mastery: Lecture (Max 1.5x) → Proctored Quiz → Coding / SQL Lab
                </span>
              </div>
            </div>

            {!enrollment ? (
              <button
                type="button"
                disabled={enrolling}
                onClick={handleEnroll}
                className="gradient-accent-btn px-5 py-2.5 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0 self-start"
              >
                {enrolling ? 'Enrolling...' : 'Enroll in Course'}
              </button>
            ) : (
              <div className="flex flex-col sm:items-end gap-2 shrink-0">
                <div className="text-left md:text-right">
                  <div className="text-xs font-medium ui-text-muted">Course Completion</div>
                  <div className="font-mono-tabular text-2xl font-bold">{progress.completion_percentage}%</div>
                  <div className="text-xs font-mono-tabular ui-text-muted">
                    {completedSet.size}/{topics.length} topics · {formatDurationMinutes(progress.time_spent_minutes)}
                  </div>
                </div>
                {nextRecommendedTopic && (
                  <button
                    type="button"
                    onClick={() => openTopicWorkspace(nextRecommendedTopic.id)}
                    className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <PlayCircle className="w-3.5 h-3.5" />
                    <span>{completedSet.size > 0 ? 'Resume Next Lesson' : 'Start Module 1'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {enrollment && (
            <div className="course-detail__progress-track w-full h-2 rounded-full overflow-hidden">
              <div
                className="course-detail__progress-fill h-full rounded-full transition-all"
                style={{ width: `${Math.min(100, Math.max(0, progress.completion_percentage))}%` }}
              />
            </div>
          )}
          </div>
        </section>
      </div>

      {statusNotice && (
        <div
          role="status"
          className="ui-alert-success p-3.5 rounded-xl flex items-center justify-between gap-2.5 text-xs"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {statusNotice}
          </span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="underline font-semibold cursor-pointer"
          >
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

      {/* Active Focused Lesson Workspace (when student opens a topic from the Coursera-style syllabus) */}
      {activeTopic && activeTopicIdx >= 0 && renderTopicWorkspace(activeTopic, activeTopicIdx)}

      {/* Coursera-Style Structured Course Syllabus Outline (Modules -> Topics -> Quizzes -> Coding Labs) */}
      {structuredGroups.length === 0 || topics.length === 0 ? (
        <div className="surface-card rounded-2xl p-8 text-center">
          <div className="text-sm font-semibold">No curriculum topics published yet</div>
          <p className="text-xs mt-1 ui-text-muted">
            An administrator or manager can add modules, ordered topics, lecture videos, quizzes, and coding labs.
          </p>
        </div>
      ) : (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold ui-text-cyan flex items-center gap-1.5">
                <ListChecks className="w-3.5 h-3.5" />
                <span>Structured Course Syllabus</span>
              </div>
              <h2 className="font-display text-xl font-bold mt-0.5">
                Modules, Topics, Quizzes &amp; Coding Labs ({structuredGroups.length} Modules · {topics.length} Topics)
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

          <div className="space-y-4">
            {structuredGroups.map((group, groupIdx) => {
              const doneCount = group.topics.filter((t) => completedSet.has(t.id)).length;
              const isOpen = expandedModules[group.id] ?? groupIdx === 0;
              const totalMins = group.topics.reduce((acc, t) => acc + (t.estimated_minutes || 30), 0);
              const moduleQuizCount =
                group.topics.reduce(
                  (acc, t) => acc + quizzes.filter((q) => q.topic_id === t.id && q.scope !== 'module').length,
                  0,
                ) + (group.moduleQuiz ? 1 : 0);
              const moduleLabCount =
                group.topics.reduce(
                  (acc, t) =>
                    acc +
                    coding_problems.filter((cp) => cp.topic_id === t.id && cp.scope !== 'module').length,
                  0,
                ) + (group.moduleLabs?.length || 0);

              return (
                <div key={group.id} className="course-detail__module-card rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedModules((prev) => ({ ...prev, [group.id]: !isOpen }))
                    }
                    aria-expanded={isOpen}
                    className="course-detail__module-toggle w-full p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs font-semibold ui-text-cyan flex flex-wrap items-center gap-2">
                        <Layers className="w-3.5 h-3.5 shrink-0" />
                        <span>Module {groupIdx + 1}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {doneCount}/{group.topics.length} Topics Mastered
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular ui-text-muted">
                          {formatDurationMinutes(totalMins)}
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-bold">{group.title}</h3>
                      {group.description && (
                        <p className="text-xs ui-text-muted line-clamp-2">{group.description}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <span className="course-detail__meta-pill font-mono-tabular">
                        {group.topics.length} Topics · {moduleQuizCount} Quizzes · {moduleLabCount} Labs
                      </span>
                      {group.isCompleted && (
                        <span className="course-detail__step-badge course-detail__step-badge--done">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Completed</span>
                        </span>
                      )}
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 ui-text-muted" />
                      ) : (
                        <ChevronRight className="w-4 h-4 ui-text-muted" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="bg-[var(--surface-canvas)]/40">
                      {group.topics.map((topic, tIdx) => {
                        const topicVideos = videos.filter((v) => v.topic_id === topic.id);
                        const topicPdfs = pdfs.filter((p) => p.topic_id === topic.id);
                        const topicQuizzes = quizzes.filter(
                          (q) => q.topic_id === topic.id && q.scope !== 'module',
                        );
                        const topicLabs = coding_problems.filter(
                          (cp) => cp.topic_id === topic.id && cp.scope !== 'module',
                        );
                        const stepState = computeTopicStepState({
                          topicId: topic.id,
                          hasVideos: topicVideos.length > 0,
                          hasQuizzes: topicQuizzes.length > 0,
                          hasCodingLabs: topicLabs.length > 0,
                          videoCompletedIds: videoDoneIds,
                          quizCompletedIds: quizDoneIds,
                          codingCompletedIds: codingDoneIds,
                          completedTopicIds: progress.completed_topic_ids || [],
                        });
                        const isSelected = selectedTopicId === topic.id;
                        const isDone = completedSet.has(topic.id);

                        return (
                          <div
                            key={topic.id}
                            className={`course-detail__syllabus-row p-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                              isSelected ? 'course-detail__syllabus-row--active' : ''
                            }`}
                          >
                            <div className="space-y-2 min-w-0 flex-1">
                              <div className="flex items-center gap-2.5">
                                {isDone ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                ) : (
                                  <span className="w-5 h-5 rounded-full surface-subtle text-[11px] font-mono-tabular font-bold flex items-center justify-center shrink-0">
                                    {tIdx + 1}
                                  </span>
                                )}
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold truncate">{topic.title}</div>
                                  <div className="text-[11px] ui-text-muted flex flex-wrap items-center gap-2">
                                    <span>{topic.difficulty}</span>
                                    <span aria-hidden="true">·</span>
                                    <span>{formatDurationMinutes(topic.estimated_minutes)}</span>
                                    {topic.summary && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="truncate max-w-md">{topic.summary}</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Structured Coursera-style Item Breakdown: Video · Reading/Notes · Quiz · Coding Lab */}
                              <div className="flex flex-wrap items-center gap-2 pl-7">
                                <span
                                  className={`course-detail__step-badge ${
                                    stepState.videoDone
                                      ? 'course-detail__step-badge--done'
                                      : 'course-detail__step-badge--active'
                                  }`}
                                >
                                  <PlayCircle className="w-3 h-3" />
                                  <span>
                                    {topicVideos.length} Video{topicVideos.length === 1 ? '' : 's'}{' '}
                                    {stepState.videoDone ? '✓' : ''}
                                  </span>
                                </span>
                                <span className="course-detail__step-badge">
                                  <FileText className="w-3 h-3 ui-text-accent" />
                                  <span>
                                    Notes {topicPdfs.length > 0 ? `+ ${topicPdfs.length} PDF` : ''}
                                  </span>
                                </span>
                                {topicQuizzes.map((qz) => (
                                  <span
                                    key={qz.id}
                                    className={`course-detail__step-badge ${
                                      stepState.quizDone
                                        ? 'course-detail__step-badge--done'
                                        : stepState.quizUnlocked
                                          ? 'course-detail__step-badge--active'
                                          : 'course-detail__step-badge--locked'
                                    }`}
                                  >
                                    {stepState.quizUnlocked ? (
                                      <HelpCircle className="w-3 h-3" />
                                    ) : (
                                      <Lock className="w-3 h-3" />
                                    )}
                                    <span>
                                      Quiz: {qz.title} {stepState.quizDone ? '✓' : ''}
                                    </span>
                                  </span>
                                ))}
                                {topicLabs.map((lab) => (
                                  <span
                                    key={lab.id}
                                    className={`course-detail__step-badge ${
                                      stepState.codingDone
                                        ? 'course-detail__step-badge--done'
                                        : stepState.codingUnlocked
                                          ? 'course-detail__step-badge--active'
                                          : 'course-detail__step-badge--locked'
                                    }`}
                                  >
                                    {stepState.codingUnlocked ? (
                                      <Code2 className="w-3 h-3" />
                                    ) : (
                                      <Lock className="w-3 h-3" />
                                    )}
                                    <span>
                                      {lab.problem_mode === 'sql' ? 'SQL Lab' : 'Coding Lab'}: {lab.title}{' '}
                                      {stepState.codingDone ? '✓' : ''}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 lg:pl-0">
                              <button
                                type="button"
                                onClick={() => openTopicWorkspace(topic.id)}
                                className="gradient-accent-btn px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                              >
                                <PlayCircle className="w-3.5 h-3.5" />
                                <span>{isSelected ? 'Focused' : isDone ? 'Review Lesson' : 'Open Lesson'}</span>
                              </button>
                              {enrollment && stepState.quizUnlocked && topicQuizzes[0] && (
                                <Link
                                  to={`/student/quizzes/${topicQuizzes[0].id}`}
                                  className="ui-btn-outline px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap"
                                >
                                  Quiz
                                </Link>
                              )}
                              {enrollment && stepState.codingUnlocked && topicLabs[0] && (
                                <Link
                                  to={`/student/coding-lab?courseId=${course.id}&topicId=${topic.id}&problemId=${topicLabs[0].id}`}
                                  className="ui-btn-outline px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap"
                                >
                                  Lab
                                </Link>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {group.moduleQuiz && (
                        <div className="course-detail__syllabus-row p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--accent-soft)]/30">
                          <div className="flex items-center gap-3">
                            <Award className="w-4 h-4 ui-text-accent shrink-0" />
                            <div>
                              <div className="text-xs font-bold">
                                Module Checkpoint Assessment: {group.moduleQuiz.title}
                              </div>
                              <div className="text-[11px] ui-text-muted font-mono-tabular">
                                {group.moduleQuiz.time_limit_minutes}m · Passing{' '}
                                {group.moduleQuiz.passing_score ?? 60}% · Camera &amp; Mic Proctored
                              </div>
                            </div>
                          </div>
                          {enrollment && (
                            <Link
                              to={`/student/quizzes/${group.moduleQuiz.id}`}
                              className="gradient-accent-btn px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              Take Module Assessment
                            </Link>
                          )}
                        </div>
                      )}

                      {group.moduleLabs &&
                        group.moduleLabs.map((mLab) => (
                          <div
                            key={mLab.id}
                            className="course-detail__syllabus-row p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-cyan-500/5"
                          >
                            <div className="flex items-center gap-3">
                              <Code2 className="w-4 h-4 ui-text-cyan shrink-0" />
                              <div>
                                <div className="text-xs font-bold flex items-center gap-2">
                                  <span>Module Checkpoint Lab: {mLab.title}</span>
                                  {passedCodingSet.has(mLab.id) && (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  )}
                                </div>
                                <div className="text-[11px] ui-text-muted font-mono-tabular">
                                  {mLab.problem_mode === 'sql' ? 'SQL Lab' : 'Multi-Language Coding Lab'} ·{' '}
                                  {mLab.difficulty}
                                </div>
                              </div>
                            </div>
                            {enrollment && (
                              <Link
                                to={`/student/coding-lab?courseId=${course.id}&problemId=${mLab.id}`}
                                className="ui-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                              >
                                <Code2 className="w-3.5 h-3.5" />
                                <span>{passedCodingSet.has(mLab.id) ? 'Review Lab' : 'Open Checkpoint Lab'}</span>
                              </Link>
                            )}
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {enrollment && (completion_assignment || pending_course_interview || enrollment.status === 'completed') && (
        <section className="surface-card rounded-2xl p-6 space-y-4 border border-indigo-500/30 bg-indigo-500/5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold flex items-center gap-2">
                <Award className="w-5 h-5 ui-text-cyan" />
                <span>Auto-Assigned Course Completion Capstones</span>
              </h2>
              <p className="text-xs ui-text-muted mt-0.5">
                Completing all modules automatically assigns your Capstone Coding Lab, Mock Test, and AI Voice Interview.
              </p>
            </div>
            {completion_assignment?.status && (
              <span className="text-[11px] font-mono-tabular uppercase tracking-wider px-2.5 py-1 rounded-lg surface-subtle ui-text-secondary self-start sm:self-auto">
                Status: {completion_assignment.status}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="surface-subtle rounded-xl p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider ui-text-cyan">
                  1. Capstone Coding Lab
                </div>
                <div className="text-sm font-semibold mt-1">
                  {completion_assignment?.assigned_coding_problem_title || `${course.title} Capstone Lab`}
                </div>
              </div>
              {completion_assignment?.assigned_coding_problem_id ? (
                <Link
                  to={`/student/coding-lab?courseId=${course.id}&problemId=${completion_assignment.assigned_coding_problem_id}`}
                  className="ui-btn-primary px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Open Assigned Lab</span>
                </Link>
              ) : (
                <Link
                  to={`/student/coding-lab?courseId=${course.id}`}
                  className="ui-btn-outline px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Explore Course Labs</span>
                </Link>
              )}
            </div>

            <div className="surface-subtle rounded-xl p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider ui-text-accent">
                  2. Course Mock Test
                </div>
                <div className="text-sm font-semibold mt-1">
                  {completion_assignment?.assigned_mock_test_title || `${course.title} Completion Mock Test`}
                </div>
              </div>
              <Link
                to="/student/mock-tests"
                className="gradient-accent-btn px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Launch Assigned Mock Test</span>
              </Link>
            </div>

            <div className="surface-subtle rounded-xl p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  3. AI Voice Interview
                </div>
                <div className="text-sm font-semibold mt-1">
                  {course.title} Technical &amp; Conceptual Oral Defense
                </div>
              </div>
              <Link
                to={`/student/ai-interview?courseId=${course.id}`}
                className="ui-btn-outline px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Start AI Voice Interview</span>
              </Link>
            </div>
          </div>
        </section>
      )}

      {enrollment && completion_eligibility && (
        <section className="surface-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Award className="w-5 h-5 ui-text-accent" />
              <div>
                <h2 className="font-display text-lg font-bold">
                  Course Completion, Integrity &amp; Certificate Eligibility
                </h2>
                <p className="text-xs ui-text-muted">
                  Certificates require curriculum mastery and cleared AI proctoring verification.
                </p>
              </div>
            </div>
            {completion_eligibility.certificate ? (
              <div className="surface-subtle rounded-xl px-4 py-2.5 text-xs space-y-0.5">
                <div className="font-semibold ui-text-cyan">Verified Certificate Issued</div>
                <div className="font-mono-tabular">{completion_eligibility.certificate.credential_code}</div>
                <div className="ui-text-muted">
                  Issued {formatShortDate(completion_eligibility.certificate.issued_at)}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {pending_course_interview && (
                  <Link
                    to={`/student/ai-interview?courseId=${course.id}`}
                    className="ui-btn-outline px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>Start Course AI Interview</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                )}
                <button
                  type="button"
                  disabled={!completion_eligibility.eligible_for_certificate || claimingCert}
                  onClick={handleClaimCertificate}
                  className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>{claimingCert ? 'Issuing Certificate...' : 'Claim Verified Certificate'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {[
              { label: 'Modules & Topics Completed', ok: completion_eligibility.all_modules_completed },
              { label: 'Topic & Module Quizzes Verified', ok: completion_eligibility.quizzes_verified },
              { label: 'Coding & SQL Labs Verified', ok: completion_eligibility.labs_verified },
              { label: 'Proctoring Integrity Clear', ok: completion_eligibility.integrity_clear },
            ].map((chk) => (
              <div key={chk.label} className="surface-subtle rounded-xl p-3 flex items-center gap-2">
                {chk.ok ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <span className={chk.ok ? 'ui-text-primary' : 'ui-text-muted'}>{chk.label}</span>
              </div>
            ))}
          </div>

          {completion_eligibility.blocking_reasons.length > 0 && !completion_eligibility.certificate && (
            <div className="surface-subtle rounded-xl p-4 text-xs space-y-2">
              <div className="font-semibold text-amber-400">Pending Requirements</div>
              <ul className="list-disc pl-4 space-y-1 ui-text-secondary">
                {completion_eligibility.blocking_reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              {completion_eligibility.unresolved_proctoring_flags > 0 && (
                <Link
                  to="/student/proctoring-policy"
                  className="inline-flex items-center gap-1 text-xs font-semibold ui-text-accent hover:underline pt-1"
                >
                  <span>Review Flagged Sessions &amp; Submit Appeal</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
