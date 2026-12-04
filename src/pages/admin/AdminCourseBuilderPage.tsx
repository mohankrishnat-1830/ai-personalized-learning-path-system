import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Award,
  BookOpen,
  CheckCircle2,
  Code2,
  Eye,
  FileText,
  GripVertical,
  HelpCircle,
  Layers,
  Plus,
  Save,
  Settings2,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import {
  addAdminQuizQuestion,
  createAdminModule,
  createAdminQuiz,
  createAdminTopic,
  deleteAdminModule,
  deleteAdminTopic,
  fetchCourseDetail,
  reorderAdminModules,
  reorderAdminTopicActivities,
  reorderAdminTopics,
  updateAdminCourse,
  updateAdminModule,
  updateAdminTopic,
  uploadCourseBanner,
} from '../../api/lmsApi';
import { createAdminCodingProblem } from '../../api/practiceApi';
import { extractApiError } from '../../api/client';
import type {
  CourseDetailData,
  CourseModule,
  FinalAssessmentConfig,
  ModuleCheckpointConfig,
  Topic,
  TopicActivity,
  TopicActivityType,
} from '../../types/lms';
import { COURSE_BANNER_THEMES, getDifficultyBadgeMeta } from '../../utils/lms';
import { CourseBanner } from '../../components/courses/CourseBanner';
import './AdminCourseBuilderPage.css';

type SelectionTarget =
  | { kind: 'course' }
  | { kind: 'module'; moduleId: string }
  | { kind: 'topic'; topicId: string; moduleId?: string }
  | { kind: 'final' };

const DEFAULT_FINAL_CFG: FinalAssessmentConfig = {
  mock_quiz: {
    enabled: true,
    question_count: 10,
    passing_score: 60,
    time_limit_minutes: 20,
    difficulty_distribution: { easy: 30, medium: 50, advanced: 20 },
    topic_distribution: 'balanced',
  },
  mock_coding: {
    enabled: true,
    problem_count: 1,
    passing_score: 60,
    problem_ids: [],
  },
  ai_interview: {
    enabled: true,
    question_count: 3,
    passing_score: 60,
  },
  certificate_enabled: true,
};

export function AdminCourseBuilderPage() {
  const { courseId = '' } = useParams();
  const [detail, setDetail] = useState<CourseDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [selection, setSelection] = useState<SelectionTarget>({ kind: 'course' });

  // Course fields
  const [cTitle, setCTitle] = useState('');
  const [cShortDesc, setCShortDesc] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cCategory, setCCategory] = useState('');
  const [cDifficulty, setCDifficulty] = useState('Medium');
  const [cDisplayOrder, setCDisplayOrder] = useState(1);
  const [cDuration, setCDuration] = useState(8);
  const [cBannerTheme, setCBannerTheme] = useState('indigo-moderate');
  const [cBannerUrl, setCBannerUrl] = useState('');
  const [cThumbUrl, setCThumbUrl] = useState('');
  const [cSkills, setCSkills] = useState('');
  const [cObjectives, setCObjectives] = useState('');
  const [cPrerequisites, setCPrerequisites] = useState('');
  const [cStatus, setCStatus] = useState<'published' | 'draft'>('draft');
  const [finalCfg, setFinalCfg] = useState<FinalAssessmentConfig>(DEFAULT_FINAL_CFG);
  const [uploadingKind, setUploadingKind] = useState<'banner' | 'thumbnail' | null>(null);

  // Module editor fields
  const [mTitle, setMTitle] = useState('');
  const [mDesc, setMDesc] = useState('');
  const [mOrder, setMOrder] = useState(1);
  const [mMandatory, setMMandatory] = useState(true);
  const [mCheckpoint, setMCheckpoint] = useState<ModuleCheckpointConfig>({
    mode: 'none',
    mandatory: false,
    passing_score: 60,
  });

  // Topic editor fields
  const [tTitle, setTTitle] = useState('');
  const [tSummary, setTSummary] = useState('');
  const [tNotes, setTNotes] = useState('');
  const [tExample, setTExample] = useState('');
  const [tDiff, setTDiff] = useState('Medium');
  const [tMinutes, setTMinutes] = useState(30);
  const [tOrder, setTOrder] = useState(1);
  const [tMandatory, setTMandatory] = useState(true);
  const [tActivities, setTActivities] = useState<TopicActivity[]>([]);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [dragActIdx, setDragActIdx] = useState<number | null>(null);

  // Quick inline creation for Module/Topic/Quiz/Coding Lab
  const [newModuleTitle, setNewModuleTitle] = useState('');
  const [newTopicByModule, setNewTopicByModule] = useState<Record<string, string>>({});
  const [inlineQuizModal, setInlineQuizModal] = useState<{ topicId?: string; moduleId?: string } | null>(null);
  const [qTitle, setQTitle] = useState('');
  const [qPrompt, setQPrompt] = useState('');
  const [qOptA, setQOptA] = useState('');
  const [qOptB, setQOptB] = useState('');
  const [qOptC, setQOptC] = useState('');
  const [qCorrect, setQCorrect] = useState(0);

  const [inlineLabModal, setInlineLabModal] = useState<{ topicId?: string; moduleId?: string } | null>(null);
  const [lTitle, setLTitle] = useState('');
  const [lDesc, setLDesc] = useState('');
  const [lIn, setLIn] = useState('5');
  const [lOut, setLOut] = useState('10');

  const hydrateCourseForm = (data: CourseDetailData) => {
    const c = data.course;
    setCTitle(c.title || '');
    setCShortDesc(c.short_description || '');
    setCDesc(c.description || '');
    setCCategory(c.category || 'Computer Science');
    setCDifficulty(c.difficulty || 'Medium');
    setCDisplayOrder(c.display_order ?? 1);
    setCDuration(c.duration_hours ?? 8);
    setCBannerTheme(c.banner_theme || 'indigo-moderate');
    setCBannerUrl(c.banner_url || c.cover_image_url || '');
    setCThumbUrl(c.thumbnail_url || '');
    setCSkills((c.skills || []).join(', '));
    setCObjectives((c.learning_objectives || []).join('\n'));
    setCPrerequisites((c.prerequisites || []).join('\n'));
    setCStatus(c.is_published ? 'published' : 'draft');
    if (c.final_assessment_config) {
      setFinalCfg(c.final_assessment_config);
    }
  };

  const loadCourse = useCallback(async () => {
    if (!courseId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCourseDetail(courseId);
      setDetail(data);
      hydrateCourseForm(data);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load course for builder.'));
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadCourse();
  }, [loadCourse]);

  const selectModule = (mod: CourseModule) => {
    setSelection({ kind: 'module', moduleId: mod.id });
    setMTitle(mod.title || '');
    setMDesc(mod.description || '');
    setMOrder(mod.order || 1);
    setMMandatory(mod.is_mandatory !== false);
    setMCheckpoint(
      mod.checkpoint_config || {
        mode: 'none',
        mandatory: false,
        passing_score: 60,
        quiz_id: mod.module_quiz?.id || null,
        coding_problem_ids: (mod.module_coding_labs || []).map((l) => l.id),
      },
    );
  };

  const selectTopic = (topic: Topic) => {
    setSelection({ kind: 'topic', topicId: topic.id, moduleId: topic.module_id || undefined });
    setTTitle(topic.title || '');
    setTSummary(topic.summary || '');
    setTNotes(topic.study_notes || '');
    setTExample(topic.practical_example || '');
    setTDiff(topic.difficulty || 'Medium');
    setTMinutes(topic.estimated_minutes || 30);
    setTOrder(topic.order || 1);
    setTMandatory(topic.is_mandatory !== false);
    const acts = (topic.activities || []).slice().sort((a, b) => a.order - b.order);
    setTActivities(acts);
    setSelectedActivityId(acts[0]?.id || null);
  };

  const handleSaveCourse = async (targetStatus?: 'draft' | 'published') => {
    if (!courseId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const nextStatus = targetStatus || cStatus;
    try {
      const updated = await updateAdminCourse(courseId, {
        title: cTitle.trim(),
        short_description: cShortDesc.trim(),
        description: cDesc.trim(),
        category: cCategory.trim(),
        difficulty: cDifficulty,
        display_order: cDisplayOrder,
        duration_hours: cDuration,
        banner_theme: cBannerTheme,
        banner_url: cBannerUrl.trim(),
        cover_image_url: cBannerUrl.trim(),
        thumbnail_url: cThumbUrl.trim() || cBannerUrl.trim(),
        skills: cSkills.split(',').map((s) => s.trim()).filter(Boolean),
        learning_objectives: cObjectives.split('\n').map((s) => s.trim()).filter(Boolean),
        prerequisites: cPrerequisites.split('\n').map((s) => s.trim()).filter(Boolean),
        status: nextStatus,
        is_published: nextStatus === 'published',
        final_assessment_config: finalCfg,
      });
      setCStatus(updated.is_published ? 'published' : 'draft');
      setNotice(
        nextStatus === 'published'
          ? 'Course published and live for students.'
          : 'Course saved as draft.',
      );
      await loadCourse();
    } catch (err) {
      setError(extractApiError(err, 'Failed to save course settings.'));
    } finally {
      setSaving(false);
    }
  };

  const handleImageUpload = async (file: File | undefined, kind: 'banner' | 'thumbnail') => {
    if (!file || !courseId) return;
    setUploadingKind(kind);
    setError(null);
    try {
      const res = await uploadCourseBanner(courseId, file, kind);
      if (kind === 'banner') {
        setCBannerUrl(res.url);
        if (!cThumbUrl) setCThumbUrl(res.url);
      } else {
        setCThumbUrl(res.url);
      }
      setNotice(`${kind === 'banner' ? '16:9 Banner' : 'Thumbnail'} uploaded and saved.`);
      await loadCourse();
    } catch (err) {
      setError(extractApiError(err, `Unable to upload ${kind} image.`));
    } finally {
      setUploadingKind(null);
    }
  };

  const handleAddModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId || newModuleTitle.trim().length < 2) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createAdminModule({
        course_id: courseId,
        title: newModuleTitle.trim(),
        description: '',
        is_mandatory: true,
      });
      setNewModuleTitle('');
      setNotice(`Module "${created.title}" added.`);
      await loadCourse();
      selectModule(created);
    } catch (err) {
      setError(extractApiError(err, 'Unable to add module.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveModule = async () => {
    if (selection.kind !== 'module') return;
    setSaving(true);
    setError(null);
    try {
      await updateAdminModule(selection.moduleId, {
        title: mTitle.trim(),
        description: mDesc.trim(),
        order: mOrder,
        is_mandatory: mMandatory,
        checkpoint_config: mCheckpoint,
      });
      setNotice('Module & checkpoint configuration saved.');
      await loadCourse();
    } catch (err) {
      setError(extractApiError(err, 'Unable to update module.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteModule = async (modId: string) => {
    setSaving(true);
    try {
      await deleteAdminModule(modId);
      setSelection({ kind: 'course' });
      setNotice('Module deleted.');
      await loadCourse();
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete module.'));
    } finally {
      setSaving(false);
    }
  };

  const handleMoveModule = async (idx: number, delta: -1 | 1) => {
    const mods = detail?.modules || [];
    const target = idx + delta;
    if (target < 0 || target >= mods.length) return;
    const ids = mods.map((m) => m.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    await reorderAdminModules(courseId, ids);
    await loadCourse();
  };

  const handleAddTopic = async (moduleId: string) => {
    const title = (newTopicByModule[moduleId] || '').trim();
    if (title.length < 2) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createAdminTopic({
        course_id: courseId,
        module_id: moduleId,
        title,
        summary: '',
        difficulty: cDifficulty,
        estimated_minutes: 30,
        is_mandatory: true,
        activities: [
          {
            id: `act_read_${Date.now()}`,
            type: 'reading',
            title: `${title} — Study Guide`,
            order: 1,
            mandatory: true,
            content: '',
            duration_minutes: 15,
            passing_score: 60,
            max_retries: 3,
          },
        ],
      });
      setNewTopicByModule((prev) => ({ ...prev, [moduleId]: '' }));
      setNotice(`Topic "${created.title}" added.`);
      await loadCourse();
      selectTopic(created);
    } catch (err) {
      setError(extractApiError(err, 'Unable to add topic.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTopic = async () => {
    if (selection.kind !== 'topic') return;
    setSaving(true);
    setError(null);
    try {
      const orderedActs = tActivities.map((a, idx) => ({ ...a, order: idx + 1 }));
      await updateAdminTopic(selection.topicId, {
        title: tTitle.trim(),
        summary: tSummary.trim(),
        study_notes: tNotes.trim(),
        practical_example: tExample.trim(),
        difficulty: tDiff,
        estimated_minutes: tMinutes,
        order: tOrder,
        is_mandatory: tMandatory,
        activities: orderedActs,
      });
      setNotice('Topic & activities saved.');
      await loadCourse();
    } catch (err) {
      setError(extractApiError(err, 'Unable to save topic.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTopic = async (topicId: string) => {
    setSaving(true);
    try {
      await deleteAdminTopic(topicId);
      setSelection({ kind: 'course' });
      setNotice('Topic deleted.');
      await loadCourse();
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete topic.'));
    } finally {
      setSaving(false);
    }
  };

  const handleMoveTopic = async (modTopics: Topic[], idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= modTopics.length) return;
    const ids = modTopics.map((t) => t.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    await reorderAdminTopics(ids);
    await loadCourse();
  };

  const addTopicActivity = (type: TopicActivityType) => {
    const labels: Record<TopicActivityType, string> = {
      reading: 'Reading Material',
      video: 'Video Lesson',
      pdf: 'PDF Workbook',
      quiz: 'Topic Quiz',
      coding_lab: 'Coding Lab',
      practice: 'Practice Exercise',
      resource: 'Additional Resource',
    };
    const id = `act_${type}_${Date.now().toString(36)}`;
    const next: TopicActivity = {
      id,
      type,
      title: labels[type],
      order: tActivities.length + 1,
      mandatory: type !== 'resource' && type !== 'practice',
      content: '',
      url: '',
      duration_minutes: 15,
      passing_score: 60,
      max_retries: 3,
      quiz_id: type === 'quiz' ? detail?.quizzes[0]?.id || null : null,
      coding_problem_id: type === 'coding_lab' ? detail?.coding_problems?.[0]?.id || null : null,
    };
    setTActivities((prev) => [...prev, next]);
    setSelectedActivityId(id);
  };

  const updateActivityField = (id: string, patch: Partial<TopicActivity>) => {
    setTActivities((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  };

  const removeActivity = (id: string) => {
    setTActivities((prev) => prev.filter((a) => a.id !== id).map((a, idx) => ({ ...a, order: idx + 1 })));
    if (selectedActivityId === id) setSelectedActivityId(null);
  };

  const reorderActivitiesList = async (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || toIdx >= tActivities.length) return;
    const next = [...tActivities];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    const renumbered = next.map((a, idx) => ({ ...a, order: idx + 1 }));
    setTActivities(renumbered);
    if (selection.kind === 'topic') {
      try {
        await reorderAdminTopicActivities(
          selection.topicId,
          renumbered.map((a) => a.id),
        );
      } catch {
        // Local order still preserved until Save Topic
      }
    }
  };

  const handleCreateInlineQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineQuizModal || qTitle.trim().length < 3 || qPrompt.trim().length < 4) return;
    setSaving(true);
    try {
      const created = await createAdminQuiz({
        course_id: courseId,
        module_id: inlineQuizModal.moduleId,
        topic_id: inlineQuizModal.topicId,
        scope: inlineQuizModal.topicId ? 'topic' : 'module',
        title: qTitle.trim(),
        description: 'Created in Course Builder',
        difficulty: cDifficulty,
        time_limit_minutes: 15,
        passing_score: 60,
        originality_attested: true,
      });
      await addAdminQuizQuestion(created.id, {
        prompt: qPrompt.trim(),
        options: [qOptA || 'Option A', qOptB || 'Option B', qOptC || 'Option C'].filter(Boolean),
        correct_option_index: qCorrect,
        explanation: 'Verified quiz explanation.',
        marks: 1,
      });
      if (inlineQuizModal.topicId && selection.kind === 'topic') {
        const aid = `act_quiz_${Date.now().toString(36)}`;
        setTActivities((prev) => [
          ...prev,
          {
            id: aid,
            type: 'quiz',
            title: created.title,
            order: prev.length + 1,
            mandatory: true,
            quiz_id: created.id,
            passing_score: 60,
            max_retries: 3,
          },
        ]);
      } else if (inlineQuizModal.moduleId && selection.kind === 'module') {
        setMCheckpoint((prev) => ({
          ...prev,
          mode: prev.mode === 'coding_lab' ? 'both' : 'quiz',
          mandatory: true,
          quiz_id: created.id,
        }));
      }
      setInlineQuizModal(null);
      setQTitle('');
      setQPrompt('');
      setNotice(`Quiz "${created.title}" created and linked.`);
      await loadCourse();
    } catch (err) {
      setError(extractApiError(err, 'Unable to create quiz.'));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateInlineLab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineLabModal || lTitle.trim().length < 3 || lDesc.trim().length < 10) return;
    setSaving(true);
    try {
      const created = await createAdminCodingProblem({
        title: lTitle.trim(),
        description: lDesc.trim(),
        topic: tTitle || cCategory,
        difficulty: cDifficulty,
        problem_mode: 'code',
        course_id: courseId,
        module_id: inlineLabModal.moduleId,
        topic_id: inlineLabModal.topicId,
        scope: inlineLabModal.topicId ? 'topic' : 'module',
        supported_languages: ['python', 'javascript'],
        test_cases: [{ input: lIn, expected_output: lOut, is_hidden: false }],
      });
      if (inlineLabModal.topicId && selection.kind === 'topic') {
        const aid = `act_lab_${Date.now().toString(36)}`;
        setTActivities((prev) => [
          ...prev,
          {
            id: aid,
            type: 'coding_lab',
            title: created.title,
            order: prev.length + 1,
            mandatory: true,
            coding_problem_id: created.id,
            passing_score: 100,
            max_retries: 5,
          },
        ]);
      } else if (inlineLabModal.moduleId && selection.kind === 'module') {
        setMCheckpoint((prev) => ({
          ...prev,
          mode: prev.mode === 'quiz' ? 'both' : 'coding_lab',
          mandatory: true,
          coding_problem_ids: [...(prev.coding_problem_ids || []), created.id],
        }));
      }
      setInlineLabModal(null);
      setLTitle('');
      setLDesc('');
      setNotice(`Coding lab "${created.title}" created and linked.`);
      await loadCourse();
    } catch (err) {
      setError(extractApiError(err, 'Unable to create coding lab.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="surface-card rounded-2xl p-8 h-64 animate-pulse" aria-busy="true" />;
  }

  if (!detail) {
    return (
      <div className="surface-card rounded-2xl p-8 space-y-3">
        <div className="text-red-400 text-sm">{error || 'Course not found.'}</div>
        <Link to="/admin/courses" className="text-xs font-semibold ui-text-accent hover:underline">
          Back to Courses
        </Link>
      </div>
    );
  }

  const modules = (detail.modules || []).filter((m) => !m.id.startsWith('core-'));
  const topics = detail.topics || [];
  const selectedActivity = tActivities.find((a) => a.id === selectedActivityId) || null;
  const diffMeta = getDifficultyBadgeMeta(cDifficulty);

  return (
    <div className="space-y-5">
      {/* Top Studio Action Bar */}
      <header className="surface-card rounded-2xl p-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/admin/courses"
            className="ui-btn-outline p-2 rounded-lg shrink-0"
            aria-label="Back to courses"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold ui-text-cyan">Course Builder Studio</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${diffMeta.badgeClass}`}>
                {diffMeta.label}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                  cStatus === 'published'
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                {cStatus}
              </span>
            </div>
            <h1 className="font-display text-lg sm:text-xl font-bold truncate">{cTitle || detail.course.title}</h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPreviewOpen((p) => !p)}
            className="ui-btn-outline px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{previewOpen ? 'Exit Preview' : 'Preview Student View'}</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveCourse('draft')}
            className="ui-btn-outline px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Draft</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveCourse('published')}
            className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Publish'}</span>
          </button>
        </div>
      </header>

      {error && (
        <div role="alert" className="ui-alert-error p-3 rounded-xl text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="ui-alert-success p-3 rounded-xl text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Live Student Experience Preview Drawer */}
      {previewOpen && (
        <section className="surface-card rounded-2xl p-6 space-y-4 border border-violet-500/40">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider ui-text-cyan">
              Student Experience Preview
            </span>
            <Link
              to={`/student/courses/${courseId}`}
              className="text-xs font-semibold ui-text-accent hover:underline"
            >
              Open Live Student Page
            </Link>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            <div className="lg:col-span-6">
              <CourseBanner
                title={cTitle}
                category={cCategory}
                difficulty={cDifficulty}
                bannerUrl={cBannerUrl}
                thumbnailUrl={cThumbUrl}
                bannerTheme={cBannerTheme}
                durationHours={cDuration}
                modulesCount={modules.length}
                topicsCount={topics.length}
                variant="hero"
              />
            </div>
            <div className="lg:col-span-6 space-y-2 text-xs">
              <h3 className="font-display text-lg font-bold">{cTitle}</h3>
              <p className="ui-text-secondary">{cShortDesc || cDesc}</p>
              <div className="font-mono-tabular ui-text-muted">
                {modules.length} Modules · {topics.length} Topics · Display Order #{cDisplayOrder}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* THREE-PANEL COURSE BUILDER */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANEL: COURSE STRUCTURE */}
        <aside className="lg:col-span-3 builder-panel p-4 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider ui-text-muted">
              Course Structure
            </span>
            <span className="text-[11px] font-mono-tabular ui-text-cyan">
              {modules.length}M · {topics.length}T
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSelection({ kind: 'course' })}
            className={`builder-tree-item w-full text-left px-3 py-2 text-xs flex items-center gap-2 cursor-pointer ${
              selection.kind === 'course' ? 'builder-tree-item--active' : ''
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 ui-text-accent shrink-0" />
            <span className="truncate">Course Overview &amp; Banner</span>
          </button>

          <div className="space-y-2.5 max-h-[54vh] overflow-y-auto pr-1">
            {modules.map((mod, mIdx) => {
              const modTopics = topics
                .filter((t) => t.module_id === mod.id)
                .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
              return (
                <div key={mod.id} className="surface-subtle rounded-xl p-2.5 space-y-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => selectModule(mod)}
                      className={`builder-tree-item flex-1 text-left px-2 py-1.5 text-xs flex items-center gap-1.5 min-w-0 cursor-pointer ${
                        selection.kind === 'module' && selection.moduleId === mod.id
                          ? 'builder-tree-item--active'
                          : ''
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5 ui-text-cyan shrink-0" />
                      <span className="truncate font-semibold">
                        M{mIdx + 1}: {mod.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveModule(mIdx, -1)}
                      className="p-1 ui-text-muted hover:ui-text-primary cursor-pointer"
                      aria-label="Move module up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveModule(mIdx, 1)}
                      className="p-1 ui-text-muted hover:ui-text-primary cursor-pointer"
                      aria-label="Move module down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="pl-3 space-y-1">
                    {modTopics.map((topic, tIdx) => (
                      <div key={topic.id} className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => selectTopic(topic)}
                          className={`builder-tree-item flex-1 text-left px-2 py-1 text-[11px] flex items-center justify-between gap-1 min-w-0 cursor-pointer ${
                            selection.kind === 'topic' && selection.topicId === topic.id
                              ? 'builder-tree-item--active'
                              : 'ui-text-secondary'
                          }`}
                        >
                          <span className="truncate">
                            {tIdx + 1}. {topic.title}
                          </span>
                          <span className="text-[10px] font-mono-tabular ui-text-muted shrink-0">
                            {(topic.activities || []).length}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveTopic(modTopics, tIdx, -1)}
                          className="p-0.5 ui-text-muted cursor-pointer"
                          aria-label="Move topic up"
                        >
                          <ArrowUp className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveTopic(modTopics, tIdx, 1)}
                          className="p-0.5 ui-text-muted cursor-pointer"
                          aria-label="Move topic down"
                        >
                          <ArrowDown className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    ))}

                    <div className="flex items-center gap-1 pt-1">
                      <input
                        type="text"
                        value={newTopicByModule[mod.id] || ''}
                        onChange={(e) =>
                          setNewTopicByModule((prev) => ({ ...prev, [mod.id]: e.target.value }))
                        }
                        placeholder="+ Add topic..."
                        className="ui-field flex-1 px-2 py-1 text-[11px] rounded-md outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddTopic(mod.id)}
                        className="ui-btn-outline px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleAddModule} className="flex items-center gap-1.5 pt-1 border-t border-[var(--border-hairline)]">
            <input
              type="text"
              value={newModuleTitle}
              onChange={(e) => setNewModuleTitle(e.target.value)}
              placeholder="New module title..."
              className="ui-field flex-1 px-2.5 py-1.5 text-xs rounded-lg outline-none"
            />
            <button
              type="submit"
              disabled={saving || newModuleTitle.trim().length < 2}
              className="gradient-accent-btn px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>

          <button
            type="button"
            onClick={() => setSelection({ kind: 'final' })}
            className={`builder-tree-item w-full text-left px-3 py-2 text-xs flex items-center gap-2 cursor-pointer ${
              selection.kind === 'final' ? 'builder-tree-item--active' : ''
            }`}
          >
            <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">Final Course Assessments</span>
          </button>
        </aside>

        {/* CENTER PANEL: CONTENT EDITOR */}
        <main className="lg:col-span-6 builder-panel p-5 sm:p-6 space-y-5">
          {selection.kind === 'course' && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-bold">Course Metadata &amp; Banner Studio</h2>

              <CourseBanner
                title={cTitle || 'Course Banner'}
                category={cCategory}
                difficulty={cDifficulty}
                bannerUrl={cBannerUrl}
                thumbnailUrl={cThumbUrl}
                bannerTheme={cBannerTheme}
                durationHours={cDuration}
                modulesCount={modules.length}
                topicsCount={topics.length}
                variant="hero"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="surface-subtle rounded-xl p-3.5 flex items-center justify-between gap-2 cursor-pointer">
                  <div className="text-xs">
                    <div className="font-semibold">Upload 16:9 Banner Image</div>
                    <div className="text-[11px] ui-text-muted">PNG, JPG, WEBP (Max 5 MB)</div>
                  </div>
                  <span className="ui-btn-outline px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingKind === 'banner' ? 'Uploading...' : 'Upload'}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => handleImageUpload(e.target.files?.[0], 'banner')}
                  />
                </label>

                <label className="surface-subtle rounded-xl p-3.5 flex items-center justify-between gap-2 cursor-pointer">
                  <div className="text-xs">
                    <div className="font-semibold">Upload Course Thumbnail</div>
                    <div className="text-[11px] ui-text-muted">Sidebar &amp; compact cards</div>
                  </div>
                  <span className="ui-btn-outline px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingKind === 'thumbnail' ? 'Uploading...' : 'Upload'}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => handleImageUpload(e.target.files?.[0], 'thumbnail')}
                  />
                </label>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Course Title</label>
                  <input
                    type="text"
                    value={cTitle}
                    onChange={(e) => setCTitle(e.target.value)}
                    className="ui-field w-full px-3 py-2 rounded-lg outline-none text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Category</label>
                    <input
                      type="text"
                      value={cCategory}
                      onChange={(e) => setCCategory(e.target.value)}
                      className="ui-field w-full px-3 py-2 rounded-lg outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Fallback Banner Gradient</label>
                    <select
                      value={cBannerTheme}
                      onChange={(e) => setCBannerTheme(e.target.value)}
                      className="ui-field w-full px-3 py-2 rounded-lg outline-none"
                    >
                      {COURSE_BANNER_THEMES.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Short Description (Cards &amp; Banner)</label>
                  <input
                    type="text"
                    value={cShortDesc}
                    onChange={(e) => setCShortDesc(e.target.value)}
                    className="ui-field w-full px-3 py-2 rounded-lg outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Full Course Description</label>
                  <textarea
                    rows={3}
                    value={cDesc}
                    onChange={(e) => setCDesc(e.target.value)}
                    className="ui-field w-full px-3 py-2 rounded-lg outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Learning Objectives (one per line)</label>
                  <textarea
                    rows={3}
                    value={cObjectives}
                    onChange={(e) => setCObjectives(e.target.value)}
                    placeholder="Understand core syntax&#10;Build production modules"
                    className="ui-field w-full px-3 py-2 rounded-lg outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Prerequisites (one per line)</label>
                    <textarea
                      rows={2}
                      value={cPrerequisites}
                      onChange={(e) => setCPrerequisites(e.target.value)}
                      className="ui-field w-full px-3 py-2 rounded-lg outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Skills (comma-separated)</label>
                    <textarea
                      rows={2}
                      value={cSkills}
                      onChange={(e) => setCSkills(e.target.value)}
                      className="ui-field w-full px-3 py-2 rounded-lg outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {selection.kind === 'module' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">Module &amp; Checkpoint Editor</h2>
                <button
                  type="button"
                  onClick={() => handleDeleteModule(selection.moduleId)}
                  className="ui-btn-outline px-2.5 py-1.5 rounded-lg text-xs text-red-400 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Module
                </button>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Module Title</label>
                  <input
                    type="text"
                    value={mTitle}
                    onChange={(e) => setMTitle(e.target.value)}
                    className="ui-field w-full px-3 py-2 rounded-lg outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Module Description</label>
                  <textarea
                    rows={3}
                    value={mDesc}
                    onChange={(e) => setMDesc(e.target.value)}
                    className="ui-field w-full px-3 py-2 rounded-lg outline-none"
                  />
                </div>

                <div className="surface-subtle rounded-xl p-4 space-y-3">
                  <div className="font-semibold text-sm flex items-center gap-2">
                    <Award className="w-4 h-4 ui-text-accent" />
                    <span>Module Checkpoint Configuration</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Checkpoint Mode</label>
                      <select
                        value={mCheckpoint.mode}
                        onChange={(e) =>
                          setMCheckpoint((prev) => ({
                            ...prev,
                            mode: e.target.value as ModuleCheckpointConfig['mode'],
                            mandatory: e.target.value !== 'none',
                          }))
                        }
                        className="ui-field w-full px-3 py-2 rounded-lg outline-none"
                      >
                        <option value="none">No Checkpoint</option>
                        <option value="quiz">Quiz Only</option>
                        <option value="coding_lab">Coding Lab Only</option>
                        <option value="both">Both Quiz &amp; Coding Lab</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Passing Percentage (%)</label>
                      <input
                        type="number"
                        min={30}
                        max={100}
                        value={mCheckpoint.passing_score}
                        onChange={(e) =>
                          setMCheckpoint((prev) => ({
                            ...prev,
                            passing_score: Math.max(30, Math.min(100, Number(e.target.value) || 60)),
                          }))
                        }
                        className="ui-field w-full px-3 py-2 rounded-lg outline-none font-mono-tabular"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setInlineQuizModal({ moduleId: selection.moduleId })}
                      className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      + Create Module Quiz
                    </button>
                    <button
                      type="button"
                      onClick={() => setInlineLabModal({ moduleId: selection.moduleId })}
                      className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      + Create Module Coding Lab
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveModule}
                  className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Save Module Changes
                </button>
              </div>
            </div>
          )}

          {selection.kind === 'topic' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">Topic &amp; Activities Editor</h2>
                <button
                  type="button"
                  onClick={() => handleDeleteTopic(selection.topicId)}
                  className="ui-btn-outline px-2.5 py-1.5 rounded-lg text-xs text-red-400 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Topic
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Topic Title</label>
                  <input
                    type="text"
                    value={tTitle}
                    onChange={(e) => setTTitle(e.target.value)}
                    className="ui-field w-full px-3 py-2 rounded-lg outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Summary</label>
                  <input
                    type="text"
                    value={tSummary}
                    onChange={(e) => setTSummary(e.target.value)}
                    className="ui-field w-full px-3 py-2 rounded-lg outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Study Notes</label>
                  <textarea
                    rows={3}
                    value={tNotes}
                    onChange={(e) => setTNotes(e.target.value)}
                    className="ui-field w-full px-3 py-2 rounded-lg outline-none"
                  />
                </div>

                {/* Flexible Topic Activities Builder with Drag-and-Drop Reorder */}
                <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-sm">Topic Learning Activities (Drag to Reorder)</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { type: 'reading', label: '+ Reading', icon: BookOpen },
                          { type: 'video', label: '+ Video', icon: Video },
                          { type: 'pdf', label: '+ PDF', icon: FileText },
                          { type: 'quiz', label: '+ Quiz', icon: HelpCircle },
                          { type: 'coding_lab', label: '+ Lab', icon: Code2 },
                          { type: 'practice', label: '+ Practice', icon: Plus },
                          { type: 'resource', label: '+ Resource', icon: Plus },
                        ] as const
                      ).map((btn) => (
                        <button
                          key={btn.type}
                          type="button"
                          onClick={() => addTopicActivity(btn.type)}
                          className="ui-btn-outline px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer"
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setInlineQuizModal({ topicId: selection.topicId, moduleId: selection.moduleId })
                      }
                      className="text-[11px] font-semibold ui-text-accent hover:underline cursor-pointer"
                    >
                      + Create New Quiz &amp; Attach
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setInlineLabModal({ topicId: selection.topicId, moduleId: selection.moduleId })
                      }
                      className="text-[11px] font-semibold ui-text-cyan hover:underline cursor-pointer"
                    >
                      + Create New Coding Lab &amp; Attach
                    </button>
                  </div>

                  <div className="space-y-2">
                    {tActivities.map((act, idx) => (
                      <div
                        key={act.id}
                        draggable
                        onDragStart={() => setDragActIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragActIdx !== null) {
                            void reorderActivitiesList(dragActIdx, idx);
                            setDragActIdx(null);
                          }
                        }}
                        onClick={() => setSelectedActivityId(act.id)}
                        className={`builder-activity-card p-3 space-y-2 cursor-pointer ${
                          selectedActivityId === act.id ? 'border-indigo-500/70' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <GripVertical className="w-3.5 h-3.5 ui-text-muted shrink-0" />
                            <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 text-[10px] font-bold uppercase">
                              {act.type}
                            </span>
                            <input
                              type="text"
                              value={act.title}
                              onChange={(e) => updateActivityField(act.id, { title: e.target.value })}
                              className="ui-field px-2 py-1 rounded text-xs font-semibold flex-1 min-w-0 outline-none"
                            />
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                act.mandatory
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : 'bg-amber-500/15 text-amber-300'
                              }`}
                            >
                              {act.mandatory ? 'Mandatory' : 'Optional'}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void reorderActivitiesList(idx, idx - 1);
                              }}
                              className="p-1 ui-text-muted cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void reorderActivitiesList(idx, idx + 1);
                              }}
                              className="p-1 ui-text-muted cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeActivity(act.id);
                              }}
                              className="p-1 text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {(act.type === 'video' || act.type === 'pdf' || act.type === 'resource') && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={act.url || ''}
                              onChange={(e) => updateActivityField(act.id, { url: e.target.value })}
                              placeholder="Resource / YouTube / PDF URL"
                              className="ui-field px-2.5 py-1.5 rounded text-xs outline-none"
                            />
                            <input
                              type="text"
                              value={act.concept_tag || ''}
                              onChange={(e) => updateActivityField(act.id, { concept_tag: e.target.value })}
                              placeholder="Concept tag (e.g. Function Parameters)"
                              className="ui-field px-2.5 py-1.5 rounded text-xs outline-none"
                            />
                          </div>
                        )}
                        {(act.type === 'reading' || act.type === 'practice') && (
                          <textarea
                            rows={2}
                            value={act.content || ''}
                            onChange={(e) => updateActivityField(act.id, { content: e.target.value })}
                            placeholder="Reading / practice content..."
                            className="ui-field w-full px-2.5 py-1.5 rounded text-xs outline-none"
                          />
                        )}
                        {act.type === 'quiz' && (
                          <select
                            value={act.quiz_id || ''}
                            onChange={(e) => updateActivityField(act.id, { quiz_id: e.target.value || null })}
                            className="ui-field w-full px-2.5 py-1.5 rounded text-xs outline-none"
                          >
                            <option value="">Select linked Quiz...</option>
                            {detail.quizzes.map((qz) => (
                              <option key={qz.id} value={qz.id}>
                                {qz.title}
                              </option>
                            ))}
                          </select>
                        )}
                        {act.type === 'coding_lab' && (
                          <select
                            value={act.coding_problem_id || ''}
                            onChange={(e) =>
                              updateActivityField(act.id, { coding_problem_id: e.target.value || null })
                            }
                            className="ui-field w-full px-2.5 py-1.5 rounded text-xs outline-none"
                          >
                            <option value="">Select linked Coding Lab...</option>
                            {(detail.coding_problems || []).map((cp) => (
                              <option key={cp.id} value={cp.id}>
                                {cp.title}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveTopic}
                  className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Save Topic &amp; Activities
                </button>
              </div>
            </div>
          )}

          {selection.kind === 'final' && (
            <div className="space-y-4 text-xs">
              <h2 className="font-display text-lg font-bold">Final Course Assessment Pipeline</h2>
              <p className="ui-text-muted">
                Stages trigger in strict sequence after all mandatory modules &amp; checkpoints finish. Disabled stages are automatically skipped.
              </p>

              {/* 1. Final Mock Quiz */}
              <div className="surface-subtle rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">1. Final Mock Quiz</span>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={finalCfg.mock_quiz.enabled}
                      onChange={(e) =>
                        setFinalCfg((p) => ({
                          ...p,
                          mock_quiz: { ...p.mock_quiz, enabled: e.target.checked },
                        }))
                      }
                    />
                    <span>Enabled</span>
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block mb-1 ui-text-muted">Questions</label>
                    <input
                      type="number"
                      min={3}
                      max={50}
                      value={finalCfg.mock_quiz.question_count}
                      onChange={(e) =>
                        setFinalCfg((p) => ({
                          ...p,
                          mock_quiz: { ...p.mock_quiz, question_count: Number(e.target.value) || 10 },
                        }))
                      }
                      className="ui-field w-full px-2.5 py-1.5 rounded-lg font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 ui-text-muted">Time Limit (m)</label>
                    <input
                      type="number"
                      min={5}
                      max={180}
                      value={finalCfg.mock_quiz.time_limit_minutes}
                      onChange={(e) =>
                        setFinalCfg((p) => ({
                          ...p,
                          mock_quiz: { ...p.mock_quiz, time_limit_minutes: Number(e.target.value) || 20 },
                        }))
                      }
                      className="ui-field w-full px-2.5 py-1.5 rounded-lg font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 ui-text-muted">Passing %</label>
                    <input
                      type="number"
                      min={30}
                      max={100}
                      value={finalCfg.mock_quiz.passing_score}
                      onChange={(e) =>
                        setFinalCfg((p) => ({
                          ...p,
                          mock_quiz: { ...p.mock_quiz, passing_score: Number(e.target.value) || 60 },
                        }))
                      }
                      className="ui-field w-full px-2.5 py-1.5 rounded-lg font-mono-tabular"
                    />
                  </div>
                </div>
              </div>

              {/* 2. Final Mock Coding */}
              <div className="surface-subtle rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">2. Final Mock Coding Assessment</span>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={finalCfg.mock_coding.enabled}
                      onChange={(e) =>
                        setFinalCfg((p) => ({
                          ...p,
                          mock_coding: { ...p.mock_coding, enabled: e.target.checked },
                        }))
                      }
                    />
                    <span>Enabled</span>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block mb-1 ui-text-muted">Coding Problems Count</label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={finalCfg.mock_coding.problem_count}
                      onChange={(e) =>
                        setFinalCfg((p) => ({
                          ...p,
                          mock_coding: { ...p.mock_coding, problem_count: Number(e.target.value) || 1 },
                        }))
                      }
                      className="ui-field w-full px-2.5 py-1.5 rounded-lg font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 ui-text-muted">Passing %</label>
                    <input
                      type="number"
                      min={30}
                      max={100}
                      value={finalCfg.mock_coding.passing_score}
                      onChange={(e) =>
                        setFinalCfg((p) => ({
                          ...p,
                          mock_coding: { ...p.mock_coding, passing_score: Number(e.target.value) || 60 },
                        }))
                      }
                      className="ui-field w-full px-2.5 py-1.5 rounded-lg font-mono-tabular"
                    />
                  </div>
                </div>
              </div>

              {/* 3. AI Interview & Certificate */}
              <div className="surface-subtle rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">3. AI Interview &amp; 5. Certificate</span>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={finalCfg.ai_interview.enabled}
                      onChange={(e) =>
                        setFinalCfg((p) => ({
                          ...p,
                          ai_interview: { ...p.ai_interview, enabled: e.target.checked },
                        }))
                      }
                    />
                    <span>AI Interview Enabled</span>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block mb-1 ui-text-muted">Interview Questions</label>
                    <input
                      type="number"
                      min={2}
                      max={8}
                      value={finalCfg.ai_interview.question_count}
                      onChange={(e) =>
                        setFinalCfg((p) => ({
                          ...p,
                          ai_interview: { ...p.ai_interview, question_count: Number(e.target.value) || 3 },
                        }))
                      }
                      className="ui-field w-full px-2.5 py-1.5 rounded-lg font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 ui-text-muted">Passing %</label>
                    <input
                      type="number"
                      min={30}
                      max={100}
                      value={finalCfg.ai_interview.passing_score}
                      onChange={(e) =>
                        setFinalCfg((p) => ({
                          ...p,
                          ai_interview: { ...p.ai_interview, passing_score: Number(e.target.value) || 60 },
                        }))
                      }
                      className="ui-field w-full px-2.5 py-1.5 rounded-lg font-mono-tabular"
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveCourse()}
                className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Save Final Assessment Settings
              </button>
            </div>
          )}

          {/* Inline Create Quiz Modal */}
          {inlineQuizModal && (
            <form onSubmit={handleCreateInlineQuiz} className="surface-subtle rounded-xl p-4 space-y-2.5 border border-indigo-500/40 text-xs">
              <div className="font-bold">Quick Create Quiz</div>
              <input
                type="text"
                required
                value={qTitle}
                onChange={(e) => setQTitle(e.target.value)}
                placeholder="Quiz title"
                className="ui-field w-full px-2.5 py-1.5 rounded"
              />
              <input
                type="text"
                required
                value={qPrompt}
                onChange={(e) => setQPrompt(e.target.value)}
                placeholder="First question prompt"
                className="ui-field w-full px-2.5 py-1.5 rounded"
              />
              <div className="grid grid-cols-3 gap-2">
                <input type="text" value={qOptA} onChange={(e) => setQOptA(e.target.value)} placeholder="Option A" className="ui-field px-2 py-1 rounded" />
                <input type="text" value={qOptB} onChange={(e) => setQOptB(e.target.value)} placeholder="Option B" className="ui-field px-2 py-1 rounded" />
                <input type="text" value={qOptC} onChange={(e) => setQOptC(e.target.value)} placeholder="Option C" className="ui-field px-2 py-1 rounded" />
              </div>
              <div className="flex items-center gap-2">
                <select value={qCorrect} onChange={(e) => setQCorrect(Number(e.target.value))} className="ui-field px-2 py-1 rounded">
                  <option value={0}>Correct: A</option>
                  <option value={1}>Correct: B</option>
                  <option value={2}>Correct: C</option>
                </select>
                <button type="submit" className="gradient-accent-btn px-3 py-1.5 rounded font-semibold cursor-pointer">
                  Create &amp; Link
                </button>
                <button type="button" onClick={() => setInlineQuizModal(null)} className="ui-btn-outline px-3 py-1.5 rounded cursor-pointer">
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Inline Create Coding Lab Modal */}
          {inlineLabModal && (
            <form onSubmit={handleCreateInlineLab} className="surface-subtle rounded-xl p-4 space-y-2.5 border border-cyan-500/40 text-xs">
              <div className="font-bold">Quick Create Coding Lab</div>
              <input
                type="text"
                required
                value={lTitle}
                onChange={(e) => setLTitle(e.target.value)}
                placeholder="Problem title"
                className="ui-field w-full px-2.5 py-1.5 rounded"
              />
              <textarea
                rows={2}
                required
                value={lDesc}
                onChange={(e) => setLDesc(e.target.value)}
                placeholder="Problem statement (min 10 chars)"
                className="ui-field w-full px-2.5 py-1.5 rounded"
              />
              <div className="grid grid-cols-2 gap-2">
                <input type="text" value={lIn} onChange={(e) => setLIn(e.target.value)} placeholder="Sample stdin" className="ui-field px-2 py-1 rounded" />
                <input type="text" value={lOut} onChange={(e) => setLOut(e.target.value)} placeholder="Expected stdout" className="ui-field px-2 py-1 rounded" />
              </div>
              <div className="flex items-center gap-2">
                <button type="submit" className="gradient-accent-btn px-3 py-1.5 rounded font-semibold cursor-pointer">
                  Create &amp; Link
                </button>
                <button type="button" onClick={() => setInlineLabModal(null)} className="ui-btn-outline px-3 py-1.5 rounded cursor-pointer">
                  Cancel
                </button>
              </div>
            </form>
          )}
        </main>

        {/* RIGHT PANEL: CONFIGURATION */}
        <aside className="lg:col-span-3 builder-panel p-4 sm:p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2 font-bold uppercase tracking-wider ui-text-muted">
            <Settings2 className="w-4 h-4 ui-text-accent" />
            <span>Configuration</span>
          </div>

          {selection.kind === 'course' && (
            <div className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Difficulty Tier</label>
                <select
                  value={cDifficulty}
                  onChange={(e) => setCDifficulty(e.target.value)}
                  className="ui-field w-full px-3 py-2 rounded-lg outline-none"
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Advanced">Advanced</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Display Order (within tier)</label>
                <input
                  type="number"
                  min={1}
                  value={cDisplayOrder}
                  onChange={(e) => setCDisplayOrder(Math.max(1, Number(e.target.value) || 1))}
                  className="ui-field w-full px-3 py-2 rounded-lg outline-none font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Estimated Duration (hours)</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={cDuration}
                  onChange={(e) => setCDuration(Math.max(1, Number(e.target.value) || 8))}
                  className="ui-field w-full px-3 py-2 rounded-lg outline-none font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Publication Status</label>
                <select
                  value={cStatus}
                  onChange={(e) => setCStatus(e.target.value as 'published' | 'draft')}
                  className="ui-field w-full px-3 py-2 rounded-lg outline-none"
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </div>
            </div>
          )}

          {selection.kind === 'module' && (
            <div className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Module Order</label>
                <input
                  type="number"
                  min={1}
                  value={mOrder}
                  onChange={(e) => setMOrder(Math.max(1, Number(e.target.value) || 1))}
                  className="ui-field w-full px-3 py-2 rounded-lg font-mono-tabular"
                />
              </div>
              <label className="flex items-center justify-between surface-subtle rounded-lg p-3 cursor-pointer">
                <span className="font-semibold">Mandatory Module</span>
                <input
                  type="checkbox"
                  checked={mMandatory}
                  onChange={(e) => setMMandatory(e.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between surface-subtle rounded-lg p-3 cursor-pointer">
                <span className="font-semibold">Checkpoint Mandatory</span>
                <input
                  type="checkbox"
                  checked={mCheckpoint.mandatory}
                  onChange={(e) => setMCheckpoint((p) => ({ ...p, mandatory: e.target.checked }))}
                />
              </label>
            </div>
          )}

          {selection.kind === 'topic' && (
            <div className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Topic Difficulty</label>
                <select
                  value={tDiff}
                  onChange={(e) => setTDiff(e.target.value)}
                  className="ui-field w-full px-3 py-2 rounded-lg"
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Advanced">Advanced</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Display Order</label>
                  <input
                    type="number"
                    min={1}
                    value={tOrder}
                    onChange={(e) => setTOrder(Math.max(1, Number(e.target.value) || 1))}
                    className="ui-field w-full px-2.5 py-1.5 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Est. Minutes</label>
                  <input
                    type="number"
                    min={5}
                    value={tMinutes}
                    onChange={(e) => setTMinutes(Math.max(5, Number(e.target.value) || 30))}
                    className="ui-field w-full px-2.5 py-1.5 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <label className="flex items-center justify-between surface-subtle rounded-lg p-3 cursor-pointer">
                <span className="font-semibold">Mandatory Topic</span>
                <input
                  type="checkbox"
                  checked={tMandatory}
                  onChange={(e) => setTMandatory(e.target.checked)}
                />
              </label>

              {selectedActivity && (
                <div className="surface-subtle rounded-xl p-3 space-y-2.5 border-t border-[var(--border-hairline)]">
                  <div className="font-bold ui-text-cyan">Selected Activity Settings</div>
                  <div className="font-semibold truncate">{selectedActivity.title}</div>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Mandatory Activity</span>
                    <input
                      type="checkbox"
                      checked={selectedActivity.mandatory}
                      onChange={(e) =>
                        updateActivityField(selectedActivity.id, { mandatory: e.target.checked })
                      }
                    />
                  </label>
                  <div>
                    <label className="block mb-1 ui-text-muted">Passing %</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={selectedActivity.passing_score ?? 60}
                      onChange={(e) =>
                        updateActivityField(selectedActivity.id, {
                          passing_score: Number(e.target.value) || 60,
                        })
                      }
                      className="ui-field w-full px-2.5 py-1.5 rounded font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 ui-text-muted">Max Retries</label>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={selectedActivity.max_retries ?? 3}
                      onChange={(e) =>
                        updateActivityField(selectedActivity.id, {
                          max_retries: Number(e.target.value) || 0,
                        })
                      }
                      className="ui-field w-full px-2.5 py-1.5 rounded font-mono-tabular"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {selection.kind === 'final' && (
            <div className="space-y-2.5 ui-text-secondary">
              <div className="font-semibold ui-text-primary">Completion Criteria</div>
              <p>1. All mandatory modules &amp; checkpoints completed.</p>
              <p>2. Configured Final Mock Quiz passed.</p>
              <p>3. Configured Final Mock Coding passed.</p>
              <p>4. Configured AI Interview passed.</p>
              <p>5. Certificate issued automatically upon verification.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
