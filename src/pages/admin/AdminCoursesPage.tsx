import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Layers,
  Pencil,
  Plus,
  Scale,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  createAdminCourse,
  fetchAdminCourses,
  fetchAdminManagers,
} from '../../api/dashboardApi';
import {
  assignAdminCourseManager,
  createAdminModule,
  createAdminQuiz,
  createAdminTopic,
  deleteAdminCourse,
  deleteAdminModule,
  fetchAdminCourseEnrollments,
  fetchAdminModules,
  fetchAdminQuizzes,
  fetchAdminTopicsAndResources,
  reorderAdminModules,
  updateAdminCourse,
  updateAdminModule,
  uploadCourseMedia,
} from '../../api/lmsApi';
import { createAdminCodingProblem, fetchCodingProblems } from '../../api/practiceApi';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import type { CourseItem, ManagerAccount } from '../../types/auth';
import type { CourseModule, Quiz, ResourceItem, Topic } from '../../types/lms';
import type { CodingProblem } from '../../types/platform';
import {
  COURSE_BANNER_THEMES,
  getDifficultyBadgeMeta,
  normalizeCourseDifficulty,
  resolveCourseBannerStyle,
} from '../../utils/lms';
import { CourseBanner } from '../../components/courses/CourseBanner';
import { formatShortDate } from '../../utils/validation';
import './AdminCoursesPage.css';

export function AdminCoursesPage() {
  const { user: currentUser, hasPermission } = useAuth();
  const canManageCourses = hasPermission('courses.manage') || hasPermission('curriculum.manage');
  const canAssignManager = hasPermission('managers.assign');
  const canManageTopics = hasPermission('topics.manage') || hasPermission('curriculum.manage');
  const canManageQuizzes = hasPermission('quizzes.manage') || hasPermission('assessments.manage');
  const canManageCoding = hasPermission('coding_lab.manage') || hasPermission('assessments.manage');

  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [managers, setManagers] = useState<ManagerAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Database Systems');
  const [difficulty, setDifficulty] = useState('Moderate');
  const [bannerTheme, setBannerTheme] = useState('indigo-moderate');
  const [durationHours, setDurationHours] = useState(12);
  const [skillsInput, setSkillsInput] = useState('SQL, Relational Modeling, Indexing');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [displayOrder, setDisplayOrder] = useState(1);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [description, setDescription] = useState('');
  const [managedBy, setManagedBy] = useState('');
  const [copyrightOwner, setCopyrightOwner] = useState('CognifyPath Enterprise Learning Inc.');
  const [licenseType, setLicenseType] = useState('Institutional Educational License');
  const [originalityAttested, setOriginalityAttested] = useState(true);
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editDifficulty, setEditDifficulty] = useState('Moderate');
  const [editBannerTheme, setEditBannerTheme] = useState('indigo-moderate');
  const [editDurationHours, setEditDurationHours] = useState(12);
  const [editSkillsInput, setEditSkillsInput] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCopyrightOwner, setEditCopyrightOwner] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

  // A-to-Z Studio Inline Checkpoint / Topic Quiz / Multi-Coding Question Builders
  const [inlineFormTarget, setInlineFormTarget] = useState<{
    kind: 'topic_quiz' | 'topic_lab' | 'module_quiz' | 'module_lab';
    id: string;
    moduleId?: string;
    label: string;
  } | null>(null);
  const [inlineTitle, setInlineTitle] = useState('');
  const [inlineDesc, setInlineDesc] = useState('');
  const [inlineDifficulty, setInlineDifficulty] = useState('Moderate');
  const [inlineLabMode, setInlineLabMode] = useState<'code' | 'sql'>('code');
  const [inlineInput, setInlineInput] = useState('4 5');
  const [inlineExpected, setInlineExpected] = useState('9');
  const [savingInline, setSavingInline] = useState(false);

  // A-to-Z Curriculum Studio State (Modules -> Topics -> Videos/PDFs -> Quizzes -> Coding Labs)
  const [modulesCourse, setModulesCourse] = useState<CourseItem | null>(null);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [studioTopics, setStudioTopics] = useState<Topic[]>([]);
  const [studioVideos, setStudioVideos] = useState<ResourceItem[]>([]);
  const [studioPdfs, setStudioPdfs] = useState<ResourceItem[]>([]);
  const [studioQuizzes, setStudioQuizzes] = useState<Quiz[]>([]);
  const [studioLabs, setStudioLabs] = useState<CodingProblem[]>([]);
  const [loadingModules, setLoadingModules] = useState(false);
  const [newModTitle, setNewModTitle] = useState('');
  const [newModDesc, setNewModDesc] = useState('');
  const [savingModule, setSavingModule] = useState(false);
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);
  const [editModTitle, setEditModTitle] = useState('');
  const [editModDesc, setEditModDesc] = useState('');
  const [quickTopicModuleId, setQuickTopicModuleId] = useState<string | null>(null);
  const [quickTopicTitle, setQuickTopicTitle] = useState('');
  const [quickTopicSummary, setQuickTopicSummary] = useState('');
  const [savingQuickTopic, setSavingQuickTopic] = useState(false);

  // Enrollments Drawer State
  const [enrollmentsCourse, setEnrollmentsCourse] = useState<CourseItem | null>(null);
  const [enrollments, setEnrollments] = useState<
    Array<{
      id: string;
      user_id: string;
      student_name: string;
      student_email: string;
      department?: string;
      progress_percentage: number;
      status: string;
      enrolled_at?: string | null;
    }>
  >([]);
  const [loadingEnrollments, setLoadingEnrollments] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [courseList, mgrList] = await Promise.all([
          fetchAdminCourses(),
          fetchAdminManagers().catch(() => []),
        ]);
        setCourses(courseList);
        setManagers(mgrList);
        if (mgrList.length > 0) {
          setManagedBy(mgrList[0].id);
        }
      } catch (err) {
        setError(extractApiError(err, 'Unable to load courses.'));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    if (title.trim().length < 3) {
      return setError('Course title must be at least 3 characters.');
    }
    if (!originalityAttested) {
      return setError('Please attest copyright & content originality before publishing.');
    }
    setCreating(true);
    try {
      const skills = skillsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const created = await createAdminCourse({
        title: title.trim(),
        category: category.trim() || 'Computer Science',
        difficulty,
        banner_theme: bannerTheme,
        duration_hours: durationHours,
        skills,
        banner_url: coverImageUrl.trim() || undefined,
        cover_image_url: coverImageUrl.trim() || undefined,
        display_order: displayOrder,
        description: description.trim(),
        managed_by: managedBy || undefined,
        copyright_owner: copyrightOwner.trim() || undefined,
        license_type: licenseType.trim() || undefined,
        originality_attested: originalityAttested,
      });
      setCourses((prev) => [created, ...prev]);
      setTitle('');
      setDescription('');
      setCoverImageUrl('');
      setStatusMessage(`Course "${created.title}" (${difficulty}) created with banner "${bannerTheme}".`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to create course.'));
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (course: CourseItem) => {
    const normalized = normalizeCourseDifficulty(course.difficulty);
    setEditingId(course._id);
    setEditTitle(course.title);
    setEditCategory(course.category);
    setEditDifficulty(normalized);
    setEditBannerTheme(course.banner_theme || resolveCourseBannerStyle(undefined, normalized).id);
    setEditDurationHours(course.duration_hours ?? 12);
    setEditSkillsInput((course.skills || []).join(', '));
    setEditDescription(course.description || '');
    setEditCopyrightOwner(course.copyright_owner || 'CognifyPath Enterprise Learning Inc.');
    setError(null);
    setStatusMessage(null);
  };

  const handleSaveEdit = async (courseId: string) => {
    if (editTitle.trim().length < 3) {
      return setError('Course title must be at least 3 characters.');
    }
    setError(null);
    setSavingId(courseId);
    try {
      const updated = await updateAdminCourse(courseId, {
        title: editTitle.trim(),
        category: editCategory.trim() || 'Computer Science',
        difficulty: editDifficulty,
        banner_theme: editBannerTheme,
        duration_hours: editDurationHours,
        skills: editSkillsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        description: editDescription.trim(),
        copyright_owner: editCopyrightOwner.trim() || undefined,
      });
      setCourses((prev) =>
        prev.map((c) =>
          c._id === courseId
            ? {
                ...c,
                title: updated.title,
                category: updated.category,
                difficulty: updated.difficulty,
                banner_theme: updated.banner_theme,
                duration_hours: updated.duration_hours,
                skills: updated.skills,
                description: updated.description,
                is_published: updated.is_published,
                copyright_owner: updated.copyright_owner,
              }
            : c,
        ),
      );
      setEditingId(null);
      setStatusMessage(`Updated "${updated.title}".`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to update course.'));
    } finally {
      setSavingId(null);
    }
  };

  const handleReassignManager = async (courseId: string, managerUserId: string) => {
    setError(null);
    setSavingId(courseId);
    try {
      const updated = await assignAdminCourseManager(courseId, managerUserId);
      setCourses((prev) =>
        prev.map((c) =>
          c._id === courseId
            ? {
                ...c,
                managed_by: updated.managed_by,
                manager_name: updated.manager_name,
                manager_email: updated.manager_email,
              }
            : c,
        ),
      );
      setStatusMessage(`Manager ownership updated for "${updated.title}".`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to reassign course manager.'));
    } finally {
      setSavingId(null);
    }
  };

  const handleTogglePublished = async (course: CourseItem) => {
    setError(null);
    setSavingId(course._id);
    try {
      const updated = await updateAdminCourse(course._id, {
        is_published: !course.is_published,
      });
      setCourses((prev) =>
        prev.map((c) =>
          c._id === course._id ? { ...c, is_published: updated.is_published } : c,
        ),
      );
      setStatusMessage(
        `"${course.title}" is now ${updated.is_published ? 'Published' : 'Draft'}.`,
      );
    } catch (err) {
      setError(extractApiError(err, 'Unable to change publish status.'));
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (course: CourseItem) => {
    setError(null);
    setSavingId(course._id);
    try {
      await deleteAdminCourse(course._id);
      setCourses((prev) => prev.filter((c) => c._id !== course._id));
      if (modulesCourse?._id === course._id) setModulesCourse(null);
      if (enrollmentsCourse?._id === course._id) setEnrollmentsCourse(null);
      setStatusMessage(`Deleted "${course.title}".`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete course.'));
    } finally {
      setSavingId(null);
    }
  };

  const openModulesManager = async (course: CourseItem) => {
    setModulesCourse(course);
    setEnrollmentsCourse(null);
    setQuickTopicModuleId(null);
    setLoadingModules(true);
    try {
      const [modList, topicBundle, quizList, labList] = await Promise.all([
        fetchAdminModules(course._id),
        fetchAdminTopicsAndResources(course._id).catch(() => ({ topics: [], videos: [], pdfs: [] })),
        fetchAdminQuizzes().catch(() => []),
        fetchCodingProblems().catch(() => []),
      ]);
      setModules(modList);
      setStudioTopics(topicBundle.topics);
      setStudioVideos(topicBundle.videos);
      setStudioPdfs(topicBundle.pdfs);
      setStudioQuizzes(quizList.filter((q) => q.course_id === course._id));
      const topicIds = new Set(topicBundle.topics.map((t) => t.id));
      setStudioLabs(
        labList.filter((l) => l.course_id === course._id || (l.topic_id && topicIds.has(l.topic_id))),
      );
    } catch (err) {
      setError(extractApiError(err, 'Unable to load course A-to-Z curriculum.'));
    } finally {
      setLoadingModules(false);
    }
  };

  const handleQuickCreateTopic = async (moduleId: string) => {
    if (!modulesCourse || quickTopicTitle.trim().length < 2) return;
    setSavingQuickTopic(true);
    setError(null);
    try {
      const created = await createAdminTopic({
        course_id: modulesCourse._id,
        module_id: moduleId,
        title: quickTopicTitle.trim(),
        summary: quickTopicSummary.trim() || 'Structured module topic.',
        difficulty: modulesCourse.difficulty || 'Intermediate',
        estimated_minutes: 35,
        originality_attested: true,
      });
      setStudioTopics((prev) => [...prev, created]);
      setQuickTopicTitle('');
      setQuickTopicSummary('');
      setQuickTopicModuleId(null);
      setStatusMessage(`Topic "${created.title}" added to module.`);
    } catch (err) {
      setError(extractApiError(err, 'Failed to add topic to module.'));
    } finally {
      setSavingQuickTopic(false);
    }
  };

  const openInlineCheckpointBuilder = (
    kind: 'topic_quiz' | 'topic_lab' | 'module_quiz' | 'module_lab',
    id: string,
    label: string,
    moduleId?: string,
  ) => {
    setInlineFormTarget({ kind, id, moduleId, label });
    setInlineTitle(
      kind === 'module_quiz'
        ? `${label} — Module Checkpoint Quiz`
        : kind === 'module_lab'
          ? `${label} — Module Checkpoint Lab`
          : kind === 'topic_quiz'
            ? `${label} Quiz`
            : `${label} Coding Challenge`,
    );
    setInlineDesc(
      kind.endsWith('quiz')
        ? `Assesses mastery of ${label}.`
        : `Solve the coding challenge for ${label} reading inputs from standard input.`,
    );
    setInlineDifficulty(normalizeCourseDifficulty(modulesCourse?.difficulty));
    setInlineLabMode('code');
    setInlineInput('4 5');
    setInlineExpected('9');
  };

  const handleSaveInlineCheckpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modulesCourse || !inlineFormTarget || inlineTitle.trim().length < 3) return;
    setSavingInline(true);
    setError(null);
    try {
      if (inlineFormTarget.kind === 'topic_quiz' || inlineFormTarget.kind === 'module_quiz') {
        const isModule = inlineFormTarget.kind === 'module_quiz';
        const createdQuiz = await createAdminQuiz({
          course_id: modulesCourse._id,
          module_id: isModule ? inlineFormTarget.id : inlineFormTarget.moduleId,
          topic_id: isModule ? undefined : inlineFormTarget.id,
          scope: isModule ? 'module' : 'topic',
          passing_score: 60,
          title: inlineTitle.trim(),
          description: inlineDesc.trim() || `Checkpoint quiz for ${inlineFormTarget.label}`,
          difficulty: inlineDifficulty,
          time_limit_minutes: isModule ? 20 : 12,
          originality_attested: true,
        });
        setStudioQuizzes((prev) => [...prev, createdQuiz]);
        setStatusMessage(`Added ${isModule ? 'Module Checkpoint' : 'Topic'} Quiz "${createdQuiz.title}".`);
      } else {
        const isModule = inlineFormTarget.kind === 'module_lab';
        const createdLab = await createAdminCodingProblem({
          title: inlineTitle.trim(),
          topic: inlineFormTarget.label,
          difficulty: inlineDifficulty,
          description:
            inlineDesc.trim().length >= 10
              ? inlineDesc.trim()
              : `Write a verified solution for ${inlineTitle.trim()} matching the expected output.`,
          constraints: 'Time limit: 3s · Isolated Sandbox',
          marks: isModule ? 100 : 50,
          course_id: modulesCourse._id,
          module_id: isModule ? inlineFormTarget.id : inlineFormTarget.moduleId,
          topic_id: isModule ? undefined : inlineFormTarget.id,
          scope: isModule ? 'module' : 'topic',
          problem_mode: inlineLabMode,
          test_cases: [
            {
              input: inlineInput,
              expected_output: inlineExpected,
              is_hidden: false,
            },
          ],
          originality_attested: true,
        });
        setStudioLabs((prev) => [...prev, createdLab]);
        setStatusMessage(
          `Added ${isModule ? 'Module Checkpoint' : 'Topic'} Coding Question "${createdLab.title}".`,
        );
      }
      setInlineFormTarget(null);
    } catch (err) {
      setError(extractApiError(err, 'Failed to create checkpoint item inside A-to-Z Studio.'));
    } finally {
      setSavingInline(false);
    }
  };

  const handleCreateModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modulesCourse || newModTitle.trim().length < 2) return;
    setSavingModule(true);
    try {
      const created = await createAdminModule({
        course_id: modulesCourse._id,
        title: newModTitle.trim(),
        description: newModDesc.trim(),
        order: modules.length + 1,
      });
      setModules((prev) => [...prev, created]);
      setNewModTitle('');
      setNewModDesc('');
      setStatusMessage(`Module "${created.title}" added.`);
    } catch (err) {
      setError(extractApiError(err, 'Failed to create module.'));
    } finally {
      setSavingModule(false);
    }
  };

  const handleSaveModuleEdit = async (moduleId: string) => {
    if (editModTitle.trim().length < 2) return;
    setSavingModule(true);
    try {
      const updated = await updateAdminModule(moduleId, {
        title: editModTitle.trim(),
        description: editModDesc.trim(),
      });
      setModules((prev) => prev.map((m) => (m.id === moduleId ? updated : m)));
      setEditingModuleId(null);
      setStatusMessage(`Module "${updated.title}" updated.`);
    } catch (err) {
      setError(extractApiError(err, 'Failed to update module.'));
    } finally {
      setSavingModule(false);
    }
  };

  const handleMoveModule = async (index: number, delta: -1 | 1) => {
    if (!modulesCourse) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= modules.length) return;
    const reordered = [...modules];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setModules(reordered);
    try {
      const synced = await reorderAdminModules(
        modulesCourse._id,
        reordered.map((m) => m.id),
      );
      setModules(synced);
    } catch (err) {
      setError(extractApiError(err, 'Failed to reorder modules.'));
    }
  };

  const handleDeleteModule = async (mod: CourseModule) => {
    try {
      await deleteAdminModule(mod.id);
      setModules((prev) => prev.filter((m) => m.id !== mod.id));
      setStatusMessage(`Removed module "${mod.title}".`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete module.'));
    }
  };

  const openEnrollmentsViewer = async (course: CourseItem) => {
    setEnrollmentsCourse(course);
    setModulesCourse(null);
    setLoadingEnrollments(true);
    try {
      const rows = await fetchAdminCourseEnrollments(course._id);
      setEnrollments(rows);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load course enrollments.'));
    } finally {
      setLoadingEnrollments(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            Curriculum Studio · Modules, Ownership &amp; Copyright Governance
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            Course Management
          </h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Manage courses, structured modules, skills, enrollments, managers, and copyright attestations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
          <span className="surface-subtle px-3 py-1.5 rounded-lg text-[11px] font-mono-tabular">
            Role: {currentUser?.role_label || currentUser?.role || 'Staff'}
          </span>
          {hasPermission('security.audit') && (
            <Link
              to="/admin/security"
              className="ui-btn-outline px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              RBAC Access
            </Link>
          )}
          <Link
            to="/admin/topics"
            className="ui-btn-outline px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            Manage Topics &amp; Videos
          </Link>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-red-800 bg-red-950/50 text-red-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Role-Based Admin Access Matrix Bar */}
      <div className="surface-card rounded-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <span className="font-semibold ui-text-secondary">
          Delegated Permissions ({currentUser?.role_label || currentUser?.role}):
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: 'Courses & Banners', ok: canManageCourses },
            { label: 'Modules & Topics', ok: canManageTopics },
            { label: 'Quizzes & Checkpoints', ok: canManageQuizzes },
            { label: 'Coding / SQL Labs', ok: canManageCoding },
            { label: 'Assign Owners', ok: canAssignManager },
          ].map((perm) => (
            <span
              key={perm.label}
              className={`px-2.5 py-1 rounded-lg font-medium border ${
                perm.ok
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-400'
                  : 'border-[var(--border-hairline)] ui-text-muted opacity-70'
              }`}
            >
              {perm.ok ? '✓ ' : '✕ '}
              {perm.label}
            </span>
          ))}
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-emerald-800 bg-emerald-950/50 text-emerald-200"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {canManageCourses && (
      <form onSubmit={handleCreate} className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold">Create Course, Banner &amp; Assign Ownership</div>
          <span className="text-[11px] ui-text-muted flex items-center gap-1">
            <Scale className="w-3.5 h-3.5" /> Copyright &amp; License Required
          </span>
        </div>

        {/* Live Course Banner Preview */}
        <div
          className="rounded-xl p-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-white/10 shadow-sm"
          style={{ background: resolveCourseBannerStyle(bannerTheme, difficulty).gradient }}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider opacity-90">
              <span>{category || 'Subject'}</span>
              <span>·</span>
              <span className="px-2 py-0.5 rounded-full bg-white/20 text-white">{difficulty}</span>
            </div>
            <div className="font-display text-lg font-bold truncate">
              {title.trim() || 'Course Banner Preview — Multi-Module Subject Track'}
            </div>
          </div>
          <div className="text-[11px] font-mono-tabular opacity-90 shrink-0">
            {durationHours}h · Banner: {resolveCourseBannerStyle(bannerTheme, difficulty).label}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <input
            type="text"
            aria-label="Course title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Course title (e.g., Distributed SQL Systems)"
            className="ui-field md:col-span-2 px-3.5 py-2 text-sm rounded-lg outline-none"
            required
          />
          <input
            type="text"
            aria-label="Course category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Subject / Category"
            className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none"
          />
          <select
            aria-label="Difficulty"
            value={difficulty}
            onChange={(e) => {
              const next = e.target.value;
              setDifficulty(next);
              setBannerTheme(resolveCourseBannerStyle(undefined, next).id);
            }}
            className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none"
          >
            <option value="Easy">Easy (Foundations)</option>
            <option value="Moderate">Moderate (Applied)</option>
            <option value="Advanced">Advanced (Mastery)</option>
          </select>
          <select
            aria-label="Course banner theme"
            value={bannerTheme}
            onChange={(e) => setBannerTheme(e.target.value)}
            className="ui-field px-3.5 py-2 text-xs rounded-lg outline-none"
          >
            {COURSE_BANNER_THEMES.map((b) => (
              <option key={b.id} value={b.id}>
                Banner: {b.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <input
            type="text"
            aria-label="Course skills"
            value={skillsInput}
            onChange={(e) => setSkillsInput(e.target.value)}
            placeholder="Skills covered (comma-separated)"
            className="ui-field px-3.5 py-2 text-xs rounded-lg outline-none"
          />
          <input
            type="number"
            min={1}
            max={200}
            aria-label="Duration hours"
            value={durationHours}
            onChange={(e) => setDurationHours(Math.max(1, Number(e.target.value) || 8))}
            placeholder="Duration (hours)"
            className="ui-field px-3.5 py-2 text-xs rounded-lg outline-none font-mono-tabular"
          />
          <input
            type="number"
            min={1}
            aria-label="Display order"
            value={displayOrder}
            onChange={(e) => setDisplayOrder(Math.max(1, Number(e.target.value) || 1))}
            placeholder="Display Order"
            className="ui-field px-3.5 py-2 text-xs rounded-lg outline-none font-mono-tabular"
          />
          <label className="ui-btn-outline px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer">
            <span>{uploadingCover ? 'Uploading Banner...' : 'Upload 16:9 Banner Image'}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setUploadingCover(true);
                try {
                  const res = await uploadCourseMedia(file, 'banner');
                  setCoverImageUrl(res.url);
                  setStatusMessage('Banner image uploaded and attached.');
                } catch (err) {
                  setError(extractApiError(err, 'Unable to upload banner image.'));
                } finally {
                  setUploadingCover(false);
                }
              }}
            />
          </label>
          <input
            type="text"
            aria-label="Cover image URL"
            value={coverImageUrl}
            onChange={(e) => setCoverImageUrl(e.target.value)}
            placeholder="Uploaded banner path or URL"
            className="ui-field px-3.5 py-2 text-xs rounded-lg outline-none"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <select
            aria-label="Course manager owner"
            value={managedBy}
            onChange={(e) => setManagedBy(e.target.value)}
            className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none"
          >
            <option value="">Assign Self as Manager</option>
            {managers.map((m) => (
              <option key={m.id} value={m.id}>
                Manager: {m.full_name} ({m.role})
              </option>
            ))}
          </select>
          <input
            type="text"
            aria-label="Copyright holder"
            value={copyrightOwner}
            onChange={(e) => setCopyrightOwner(e.target.value)}
            placeholder="Copyright holder"
            className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none"
          />
          <select
            aria-label="License type"
            value={licenseType}
            onChange={(e) => setLicenseType(e.target.value)}
            className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none"
          >
            <option value="Institutional Educational License">Institutional Educational License</option>
            <option value="Creative Commons CC-BY-NC 4.0">Creative Commons CC-BY-NC 4.0</option>
            <option value="Proprietary Enterprise Curriculum">Proprietary Enterprise Curriculum</option>
          </select>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <input
            type="text"
            aria-label="Course description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short curriculum description"
            className="ui-field flex-1 px-3.5 py-2 text-sm rounded-lg outline-none"
          />
          <label className="flex items-center gap-2 text-xs cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={originalityAttested}
              onChange={(e) => setOriginalityAttested(e.target.checked)}
              className="accent-blue-600"
            />
            <span>Attest Originality &amp; IP Rights</span>
          </label>
          <button
            type="submit"
            disabled={creating}
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{creating ? 'Creating...' : 'Create Course'}</span>
          </button>
        </div>
      </form>
      )}

      <div className="surface-card rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm ui-text-muted">Loading courses...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="text-xs ui-table-head">
                  <th className="py-3 px-4 font-semibold min-w-[200px]">Course &amp; Copyright</th>
                  <th className="py-3 px-3 font-semibold min-w-[130px]">Category · Level</th>
                  <th className="py-3 px-3 font-semibold min-w-[155px]">Managed By</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Status</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Created</th>
                  <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody>
                {courses.map((course) => {
                  const isEditing = editingId === course._id;
                  return (
                    <tr key={course._id} className="ui-row-divider">
                      <td className="py-3 px-5 align-top">
                        {isEditing ? (
                          <div className="space-y-2 max-w-md">
                            <input
                              type="text"
                              aria-label="Edit course title"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="ui-field w-full px-2.5 py-1.5 text-sm rounded-lg outline-none"
                            />
                            <input
                              type="text"
                              aria-label="Edit course skills"
                              value={editSkillsInput}
                              onChange={(e) => setEditSkillsInput(e.target.value)}
                              placeholder="Skills (comma-separated)"
                              className="ui-field w-full px-2.5 py-1.5 text-xs rounded-lg outline-none"
                            />
                            <input
                              type="text"
                              aria-label="Edit course description"
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              className="ui-field w-full px-2.5 py-1.5 text-xs rounded-lg outline-none"
                            />
                            <input
                              type="text"
                              aria-label="Edit copyright owner"
                              value={editCopyrightOwner}
                              onChange={(e) => setEditCopyrightOwner(e.target.value)}
                              className="ui-field w-full px-2.5 py-1.5 text-xs rounded-lg outline-none"
                            />
                          </div>
                        ) : (
                          <div className="flex items-start gap-3">
                            <div className="w-24 shrink-0">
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
                            </div>
                            <div className="min-w-0">
                              <div className="font-medium flex flex-wrap items-center gap-1.5">
                                <span>{course.title}</span>
                                <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded surface-subtle ui-text-muted">
                                  #{course.display_order ?? 1}
                                </span>
                                {typeof course.duration_hours === 'number' && course.duration_hours > 0 && (
                                  <span className="text-[11px] font-mono-tabular ui-text-muted">
                                    · {course.duration_hours}h
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] mt-0.5 font-mono-tabular ui-text-muted">
                                {course.modules_count ?? 0} modules · {course.topics_count ?? 0} topics ·{' '}
                                {course.enrolled_count ?? 0} enrolled
                              </div>
                              <div className="text-xs mt-0.5 ui-text-muted">
                                © {course.copyright_owner || 'CognifyPath Press'} ·{' '}
                                {course.license_type || 'Institutional License'}
                              </div>
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs align-top ui-text-muted">
                        {isEditing ? (
                          <div className="space-y-2">
                            <input
                              type="text"
                              aria-label="Edit course category"
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value)}
                              className="ui-field w-full px-2.5 py-1.5 text-xs rounded-lg outline-none"
                            />
                            <select
                              aria-label="Edit course difficulty"
                              value={editDifficulty}
                              onChange={(e) => {
                                const next = e.target.value;
                                setEditDifficulty(next);
                                setEditBannerTheme(resolveCourseBannerStyle(undefined, next).id);
                              }}
                              className="ui-field w-full px-2.5 py-1.5 text-xs rounded-lg outline-none"
                            >
                              <option value="Easy">Easy</option>
                              <option value="Moderate">Moderate</option>
                              <option value="Advanced">Advanced</option>
                            </select>
                            <select
                              aria-label="Edit course banner theme"
                              value={editBannerTheme}
                              onChange={(e) => setEditBannerTheme(e.target.value)}
                              className="ui-field w-full px-2.5 py-1.5 text-xs rounded-lg outline-none"
                            >
                              {COURSE_BANNER_THEMES.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min={1}
                              aria-label="Edit duration hours"
                              value={editDurationHours}
                              onChange={(e) =>
                                setEditDurationHours(Math.max(1, Number(e.target.value) || 8))
                              }
                              className="ui-field w-full px-2.5 py-1.5 text-xs rounded-lg outline-none font-mono-tabular"
                            />
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <div>{course.category}</div>
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${getDifficultyBadgeMeta(course.difficulty).badgeClass}`}
                            >
                              {getDifficultyBadgeMeta(course.difficulty).label}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs align-top">
                        {canAssignManager && managers.length > 0 ? (
                          <select
                            aria-label={`Assign manager for ${course.title}`}
                            value={course.managed_by || ''}
                            disabled={savingId === course._id}
                            onChange={(e) => handleReassignManager(course._id, e.target.value)}
                            className="ui-field px-2 py-1 rounded-lg text-xs outline-none cursor-pointer max-w-[155px]"
                          >
                            {!course.managed_by && <option value="">Unassigned</option>}
                            {managers.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.full_name} ({m.role})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium">
                            <UserCheck className="w-3.5 h-3.5 ui-text-cyan" />
                            {course.manager_name || course.instructor}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs align-top whitespace-nowrap">
                        <button
                          type="button"
                          disabled={savingId === course._id}
                          onClick={() => handleTogglePublished(course)}
                          className={`text-xs font-semibold hover:underline cursor-pointer ${
                            course.is_published ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {course.is_published ? 'Published' : 'Draft'}
                        </button>
                      </td>
                      <td className="py-3 px-3 text-xs font-mono-tabular align-top whitespace-nowrap ui-text-muted">
                        {formatShortDate(course.created_at)}
                      </td>
                      <td className="py-3 px-4 text-right align-top whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={savingId === course._id}
                              onClick={() => handleSaveEdit(course._id)}
                              className="gradient-accent-btn px-3 py-1 text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="ui-btn-outline px-3 py-1 text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <Link
                              to={`/admin/courses/${course._id}/builder`}
                              className="gradient-accent-btn px-2.5 py-1 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Layers className="w-3 h-3" />
                              <span>Course Builder</span>
                            </Link>
                            <button
                              type="button"
                              onClick={() => openModulesManager(course)}
                              className="ui-btn-outline px-2 py-1 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <span>Quick Studio</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEnrollmentsViewer(course)}
                              className="ui-btn-outline px-2 py-1 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Users className="w-3 h-3" />
                              <span>Learners</span>
                            </button>
                            <Link
                              to={`/admin/topics?course_id=${course._id}`}
                              className="ui-btn-outline px-2.5 py-1 text-xs font-semibold rounded-lg whitespace-nowrap"
                            >
                              Topics
                            </Link>
                            <button
                              type="button"
                              onClick={() => startEdit(course)}
                              disabled={!canManageCourses}
                              aria-label={`Edit ${course.title}`}
                              className="ui-btn-outline admin-courses__action-icon rounded-lg cursor-pointer disabled:opacity-40"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={savingId === course._id || !canManageCourses}
                              onClick={() => handleDelete(course)}
                              aria-label={`Delete ${course.title}`}
                              className="ui-btn-outline admin-courses__action-icon rounded-lg text-red-400 cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modulesCourse && (
        <section className="surface-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-[var(--border-hairline)]">
            <div>
              <div className="text-xs font-semibold ui-text-cyan">
                A-to-Z Curriculum &amp; RBAC Studio · Modules → Topics → Videos/PDFs → Quizzes → Coding Labs
              </div>
              <h2 className="font-display text-lg font-bold mt-0.5">{modulesCourse.title}</h2>
              <div className="text-[11px] ui-text-muted mt-1 flex flex-wrap items-center gap-2">
                <span>Owner: {modulesCourse.manager_name || modulesCourse.instructor}</span>
                <span aria-hidden="true">·</span>
                <span>{modules.length} Modules</span>
                <span aria-hidden="true">·</span>
                <span>{studioTopics.length} Topics</span>
                <span aria-hidden="true">·</span>
                <span>{studioQuizzes.length} Quizzes</span>
                <span aria-hidden="true">·</span>
                <span>{studioLabs.length} Coding/SQL Labs</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canManageTopics && (
                <Link
                  to={`/admin/topics?course_id=${modulesCourse._id}`}
                  className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold"
                >
                  Topics &amp; Media
                </Link>
              )}
              {canManageQuizzes && (
                <Link
                  to="/admin/quizzes"
                  className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold"
                >
                  Quizzes
                </Link>
              )}
              {canManageCoding && (
                <Link
                  to="/admin/coding-lab"
                  className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold"
                >
                  Coding Labs
                </Link>
              )}
              <button
                type="button"
                onClick={() => setModulesCourse(null)}
                className="ui-btn-outline p-1.5 rounded-lg cursor-pointer"
                aria-label="Close A-to-Z studio panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <form onSubmit={handleCreateModule} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={newModTitle}
              onChange={(e) => setNewModTitle(e.target.value)}
              placeholder="Module title (e.g., Module 1: Relational Foundations)"
              required
              className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
            />
            <input
              type="text"
              value={newModDesc}
              onChange={(e) => setNewModDesc(e.target.value)}
              placeholder="Module description"
              className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
            />
            <button
              type="submit"
              disabled={savingModule}
              className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{savingModule ? 'Adding...' : 'Add Module'}</span>
            </button>
          </form>

          {loadingModules ? (
            <div className="text-xs ui-text-muted">Loading A-to-Z course hierarchy...</div>
          ) : modules.length === 0 ? (
            <div className="text-xs ui-text-muted">
              No modules created yet for this course. Create Module 1 above to structure topics, quizzes, and coding labs.
            </div>
          ) : (
            <div className="space-y-3">
              {modules.map((mod, idx) => {
                const modTopics = studioTopics
                  .filter((t) => t.module_id === mod.id)
                  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
                const modQuiz = studioQuizzes.find((q) => q.module_id === mod.id && q.scope === 'module');
                return (
                  <div key={mod.id} className="surface-subtle rounded-xl p-4 space-y-3 text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      {editingModuleId === mod.id ? (
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={editModTitle}
                            onChange={(e) => setEditModTitle(e.target.value)}
                            className="ui-field px-2.5 py-1.5 rounded-lg outline-none"
                          />
                          <input
                            type="text"
                            value={editModDesc}
                            onChange={(e) => setEditModDesc(e.target.value)}
                            className="ui-field px-2.5 py-1.5 rounded-lg outline-none"
                          />
                        </div>
                      ) : (
                        <div className="min-w-0">
                          <div className="font-bold text-sm">
                            Module {idx + 1}: {mod.title}
                          </div>
                          {mod.description && (
                            <div className="ui-text-muted mt-0.5">{mod.description}</div>
                          )}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {editingModuleId === mod.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSaveModuleEdit(mod.id)}
                              className="gradient-accent-btn px-3 py-1 rounded-lg font-semibold cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingModuleId(null)}
                              className="ui-btn-outline px-3 py-1 rounded-lg font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            {canManageTopics && (
                              <button
                                type="button"
                                onClick={() =>
                                  setQuickTopicModuleId(quickTopicModuleId === mod.id ? null : mod.id)
                                }
                                className="ui-btn-outline px-2.5 py-1 rounded-lg font-semibold cursor-pointer inline-flex items-center gap-1"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Add Topic</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveModule(idx, -1)}
                              className="ui-btn-outline p-1.5 rounded-lg cursor-pointer disabled:opacity-40"
                              aria-label="Move module up"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === modules.length - 1}
                              onClick={() => handleMoveModule(idx, 1)}
                              className="ui-btn-outline p-1.5 rounded-lg cursor-pointer disabled:opacity-40"
                              aria-label="Move module down"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingModuleId(mod.id);
                                setEditModTitle(mod.title);
                                setEditModDesc(mod.description || '');
                              }}
                              className="ui-btn-outline p-1.5 rounded-lg cursor-pointer"
                              aria-label="Edit module"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteModule(mod)}
                              className="ui-btn-outline p-1.5 rounded-lg text-red-400 cursor-pointer"
                              aria-label="Delete module"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {quickTopicModuleId === mod.id && (
                      <div className="p-3 rounded-lg bg-[var(--surface-card)] border border-[var(--border-hairline)] grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={quickTopicTitle}
                          onChange={(e) => setQuickTopicTitle(e.target.value)}
                          placeholder="New topic title"
                          className="ui-field px-2.5 py-1.5 rounded-lg outline-none"
                        />
                        <input
                          type="text"
                          value={quickTopicSummary}
                          onChange={(e) => setQuickTopicSummary(e.target.value)}
                          placeholder="Brief summary"
                          className="ui-field px-2.5 py-1.5 rounded-lg outline-none"
                        />
                        <button
                          type="button"
                          disabled={savingQuickTopic || quickTopicTitle.trim().length < 2}
                          onClick={() => handleQuickCreateTopic(mod.id)}
                          className="gradient-accent-btn px-3 py-1.5 rounded-lg font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {savingQuickTopic ? 'Saving...' : 'Create Topic in Module'}
                        </button>
                      </div>
                    )}

                    {/* Nested Topics -> Videos/PDFs -> Quizzes -> Multiple Coding Labs */}
                    <div className="pl-3 border-l-2 border-[var(--border-strong)] space-y-2">
                      {modTopics.length === 0 ? (
                        <div className="ui-text-muted italic">
                          No topics assigned to this module yet.
                        </div>
                      ) : (
                        modTopics.map((t, tIdx) => {
                          const tVids = studioVideos.filter((v) => v.topic_id === t.id).length;
                          const tPdfs = studioPdfs.filter((p) => p.topic_id === t.id).length;
                          const tQuizzes = studioQuizzes.filter((q) => q.topic_id === t.id && q.scope !== 'module');
                          const tLabs = studioLabs.filter((l) => l.topic_id === t.id && l.scope !== 'module');
                          return (
                            <div
                              key={t.id}
                              className="p-2.5 rounded-lg bg-[var(--surface-card)] border border-[var(--border-hairline)] space-y-2"
                            >
                              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                                <div>
                                  <div className="font-semibold">
                                    {tIdx + 1}. {t.title}
                                    <span className="ml-2 font-mono-tabular text-[11px] ui-text-muted">
                                      ({normalizeCourseDifficulty(t.difficulty)} · {t.estimated_minutes}m)
                                    </span>
                                  </div>
                                  <div className="text-[11px] ui-text-muted mt-0.5 flex flex-wrap items-center gap-2">
                                    <span>{tVids} Video(s)</span>
                                    <span>·</span>
                                    <span>{tPdfs} PDF(s)</span>
                                    <span>·</span>
                                    <span>{tQuizzes.length} Quiz(zes)</span>
                                    <span>·</span>
                                    <span>{tLabs.length} Coding/SQL Question(s)</span>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {canManageTopics && (
                                    <Link
                                      to={`/admin/topics?course_id=${modulesCourse._id}`}
                                      className="ui-btn-outline px-2.5 py-1 rounded-md text-[11px] font-semibold"
                                    >
                                      Media
                                    </Link>
                                  )}
                                  {canManageQuizzes && (
                                    <button
                                      type="button"
                                      onClick={() => openInlineCheckpointBuilder('topic_quiz', t.id, t.title, mod.id)}
                                      className="ui-btn-outline px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer"
                                    >
                                      + Topic Quiz
                                    </button>
                                  )}
                                  {canManageCoding && (
                                    <button
                                      type="button"
                                      onClick={() => openInlineCheckpointBuilder('topic_lab', t.id, t.title, mod.id)}
                                      className="ui-btn-primary px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer"
                                    >
                                      + Coding Question
                                    </button>
                                  )}
                                </div>
                              </div>
                              {(tQuizzes.length > 0 || tLabs.length > 0) && (
                                <div className="flex flex-wrap gap-1.5 text-[11px]">
                                  {tQuizzes.map((qz) => (
                                    <span key={qz.id} className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">
                                      Quiz: {qz.title}
                                    </span>
                                  ))}
                                  {tLabs.map((lb) => (
                                    <span key={lb.id} className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300">
                                      Code ({lb.problem_mode === 'sql' ? 'SQL' : 'Multi-Lang'}): {lb.title}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}

                      {/* Module Checkpoints Strip: Quiz + Module Coding Lab Checkpoints */}
                      {(() => {
                        const modCheckpointLabs = studioLabs.filter(
                          (l) => l.module_id === mod.id && (l.scope === 'module' || !l.topic_id),
                        );
                        return (
                          <div className="p-3 rounded-lg bg-[var(--accent-soft)]/30 border border-[var(--border-hairline)] space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-[11px] uppercase tracking-wider ui-text-accent">
                                Module {idx + 1} Checkpoints (Quiz + Coding Lab)
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {canManageQuizzes && (
                                  <button
                                    type="button"
                                    onClick={() => openInlineCheckpointBuilder('module_quiz', mod.id, mod.title)}
                                    className="ui-btn-outline px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer"
                                  >
                                    + Module Checkpoint Quiz
                                  </button>
                                )}
                                {canManageCoding && (
                                  <button
                                    type="button"
                                    onClick={() => openInlineCheckpointBuilder('module_lab', mod.id, mod.title)}
                                    className="ui-btn-primary px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer"
                                  >
                                    + Module Checkpoint Lab
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2 text-[11px]">
                              {modQuiz ? (
                                <span className="px-2.5 py-1 rounded bg-[var(--surface-card)] border border-[var(--border-hairline)] font-medium">
                                  Checkpoint Quiz: {modQuiz.title} ({modQuiz.passing_score ?? 60}% pass)
                                </span>
                              ) : (
                                <span className="ui-text-muted">No module checkpoint quiz yet.</span>
                              )}
                              {modCheckpointLabs.map((ml) => (
                                <span
                                  key={ml.id}
                                  className="px-2.5 py-1 rounded bg-[var(--surface-card)] border border-[var(--border-hairline)] font-medium ui-text-cyan"
                                >
                                  Checkpoint Lab: {ml.title} ({ml.marks ?? 100} pts)
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })()}

                      {inlineFormTarget &&
                        (inlineFormTarget.id === mod.id || inlineFormTarget.moduleId === mod.id) && (
                          <form
                            onSubmit={handleSaveInlineCheckpoint}
                            className="p-3.5 rounded-xl bg-[var(--surface-card)] border border-indigo-500/40 space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs font-semibold ui-text-cyan">
                              <span>
                                Add {inlineFormTarget.kind.replace('_', ' ')} for "{inlineFormTarget.label}"
                              </span>
                              <button
                                type="button"
                                onClick={() => setInlineFormTarget(null)}
                                className="ui-btn-outline px-2 py-0.5 rounded text-[11px] cursor-pointer"
                              >
                                Close
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                type="text"
                                required
                                value={inlineTitle}
                                onChange={(e) => setInlineTitle(e.target.value)}
                                placeholder="Title"
                                className="ui-field sm:col-span-2 px-2.5 py-1.5 rounded-lg outline-none text-xs"
                              />
                              <select
                                value={inlineDifficulty}
                                onChange={(e) => setInlineDifficulty(e.target.value)}
                                className="ui-field px-2.5 py-1.5 rounded-lg outline-none text-xs"
                              >
                                <option value="Easy">Easy</option>
                                <option value="Moderate">Moderate</option>
                                <option value="Advanced">Advanced</option>
                              </select>
                            </div>
                            <input
                              type="text"
                              value={inlineDesc}
                              onChange={(e) => setInlineDesc(e.target.value)}
                              placeholder="Problem statement or quiz description"
                              className="ui-field w-full px-2.5 py-1.5 rounded-lg outline-none text-xs"
                            />
                            {inlineFormTarget.kind.endsWith('lab') && (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <select
                                  value={inlineLabMode}
                                  onChange={(e) => setInlineLabMode(e.target.value as 'code' | 'sql')}
                                  className="ui-field px-2.5 py-1.5 rounded-lg outline-none text-xs"
                                >
                                  <option value="code">Multi-Language Code</option>
                                  <option value="sql">SQL Query Lab</option>
                                </select>
                                <input
                                  type="text"
                                  value={inlineInput}
                                  onChange={(e) => setInlineInput(e.target.value)}
                                  placeholder="Sample stdin input"
                                  className="ui-field px-2.5 py-1.5 rounded-lg outline-none text-xs font-mono-tabular"
                                />
                                <input
                                  type="text"
                                  value={inlineExpected}
                                  onChange={(e) => setInlineExpected(e.target.value)}
                                  placeholder="Expected stdout"
                                  className="ui-field px-2.5 py-1.5 rounded-lg outline-none text-xs font-mono-tabular"
                                />
                              </div>
                            )}
                            <div className="flex justify-end">
                              <button
                                type="submit"
                                disabled={savingInline}
                                className="gradient-accent-btn px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                {savingInline ? 'Saving...' : 'Save to Course'}
                              </button>
                            </div>
                          </form>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {enrollmentsCourse && (
        <section className="surface-card rounded-2xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-semibold ui-text-accent">Enrolled Students</div>
              <h2 className="font-display text-lg font-bold">{enrollmentsCourse.title}</h2>
            </div>
            <button
              type="button"
              onClick={() => setEnrollmentsCourse(null)}
              className="ui-btn-outline p-1.5 rounded-lg cursor-pointer"
              aria-label="Close enrollments panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {loadingEnrollments ? (
            <div className="text-xs ui-text-muted">Loading course enrollments...</div>
          ) : enrollments.length === 0 ? (
            <div className="text-xs ui-text-muted">No students enrolled in this course yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="ui-table-head">
                    <th className="py-2.5 pr-4 font-semibold">Student</th>
                    <th className="py-2.5 pr-4 font-semibold">Department</th>
                    <th className="py-2.5 pr-4 font-semibold">Status</th>
                    <th className="py-2.5 font-semibold text-right">Progress</th>
                  </tr>
                </thead>
                <tbody>
                  {enrollments.map((enr) => (
                    <tr key={enr.id} className="ui-row-divider">
                      <td className="py-2.5 pr-4">
                        <div className="font-semibold">{enr.student_name}</div>
                        <div className="ui-text-muted">{enr.student_email}</div>
                      </td>
                      <td className="py-2.5 pr-4 ui-text-muted">{enr.department || 'Scholar'}</td>
                      <td className="py-2.5 pr-4 capitalize">{enr.status}</td>
                      <td className="py-2.5 text-right font-mono-tabular font-semibold">
                        {enr.progress_percentage}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
