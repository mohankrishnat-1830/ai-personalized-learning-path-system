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
} from '../../api/lmsApi';
import { fetchCodingProblems } from '../../api/practiceApi';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import type { CourseItem, ManagerAccount } from '../../types/auth';
import type { CourseModule, Quiz, ResourceItem, Topic } from '../../types/lms';
import type { CodingProblem } from '../../types/platform';
import { formatShortDate } from '../../utils/validation';
import './AdminCoursesPage.css';

export function AdminCoursesPage() {
  const { user: currentUser, hasPermission } = useAuth();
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
  const [difficulty, setDifficulty] = useState('Intermediate');
  const [durationHours, setDurationHours] = useState(12);
  const [skillsInput, setSkillsInput] = useState('SQL, Relational Modeling, Indexing');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [description, setDescription] = useState('');
  const [managedBy, setManagedBy] = useState('');
  const [copyrightOwner, setCopyrightOwner] = useState('CognifyPath Enterprise Learning Inc.');
  const [licenseType, setLicenseType] = useState('Institutional Educational License');
  const [originalityAttested, setOriginalityAttested] = useState(true);
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editDifficulty, setEditDifficulty] = useState('Intermediate');
  const [editDurationHours, setEditDurationHours] = useState(12);
  const [editSkillsInput, setEditSkillsInput] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCopyrightOwner, setEditCopyrightOwner] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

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
        duration_hours: durationHours,
        skills,
        cover_image_url: coverImageUrl.trim() || undefined,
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
      setStatusMessage(`Course "${created.title}" created & assigned.`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to create course.'));
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (course: CourseItem) => {
    setEditingId(course._id);
    setEditTitle(course.title);
    setEditCategory(course.category);
    setEditDifficulty(course.difficulty);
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

      {statusMessage && (
        <div
          role="status"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-emerald-800 bg-emerald-950/50 text-emerald-200"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      <form onSubmit={handleCreate} className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold">Create Course &amp; Assign Ownership</div>
          <span className="text-[11px] ui-text-muted flex items-center gap-1">
            <Scale className="w-3.5 h-3.5" /> Copyright &amp; License Required
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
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
            placeholder="Category"
            className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none"
          />
          <select
            aria-label="Difficulty"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none"
          >
            <option value="Beginner">Beginner</option>
            <option value="Intermediate">Intermediate</option>
            <option value="Advanced">Advanced</option>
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
            type="url"
            aria-label="Cover image URL"
            value={coverImageUrl}
            onChange={(e) => setCoverImageUrl(e.target.value)}
            placeholder="Optional cover image URL"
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
                          <div>
                            <div className="font-medium">
                              {course.title}
                              {typeof course.duration_hours === 'number' && course.duration_hours > 0 && (
                                <span className="ml-2 text-[11px] font-mono-tabular ui-text-muted">
                                  · {course.duration_hours}h
                                </span>
                              )}
                            </div>
                            <div className="text-xs mt-0.5 ui-text-muted">
                              © {course.copyright_owner || 'CognifyPath Press'} ·{' '}
                              {course.license_type || 'Institutional License'}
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
                              onChange={(e) => setEditDifficulty(e.target.value)}
                              className="ui-field w-full px-2.5 py-1.5 text-xs rounded-lg outline-none"
                            >
                              <option value="Beginner">Beginner</option>
                              <option value="Intermediate">Intermediate</option>
                              <option value="Advanced">Advanced</option>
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
                          <span>
                            {course.category} · {course.difficulty}
                          </span>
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
                            <button
                              type="button"
                              onClick={() => openModulesManager(course)}
                              className="gradient-accent-btn px-2.5 py-1 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Layers className="w-3 h-3" />
                              <span>A–Z Studio</span>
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
                              aria-label={`Edit ${course.title}`}
                              className="ui-btn-outline admin-courses__action-icon rounded-lg cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={savingId === course._id}
                              onClick={() => handleDelete(course)}
                              aria-label={`Delete ${course.title}`}
                              className="ui-btn-outline admin-courses__action-icon rounded-lg text-red-400 cursor-pointer"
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

                    {/* Nested Topics -> Videos/PDFs -> Quizzes -> Coding Labs */}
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
                          const tLabs = studioLabs.filter((l) => l.topic_id === t.id);
                          return (
                            <div
                              key={t.id}
                              className="p-2.5 rounded-lg bg-[var(--surface-card)] border border-[var(--border-hairline)] flex flex-col md:flex-row md:items-center justify-between gap-2"
                            >
                              <div>
                                <div className="font-semibold">
                                  {tIdx + 1}. {t.title}
                                  <span className="ml-2 font-mono-tabular text-[11px] ui-text-muted">
                                    ({t.difficulty} · {t.estimated_minutes}m)
                                  </span>
                                </div>
                                <div className="text-[11px] ui-text-muted mt-0.5 flex flex-wrap items-center gap-2">
                                  <span>{tVids} Video(s)</span>
                                  <span>·</span>
                                  <span>{tPdfs} PDF(s)</span>
                                  <span>·</span>
                                  <span>{tQuizzes.length} Quiz(zes)</span>
                                  <span>·</span>
                                  <span>{tLabs.length} Coding/SQL Lab(s)</span>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {canManageTopics && (
                                  <Link
                                    to={`/admin/topics?course_id=${modulesCourse._id}`}
                                    className="ui-btn-outline px-2.5 py-1 rounded-md text-[11px] font-semibold"
                                  >
                                    Manage Media
                                  </Link>
                                )}
                                {canManageQuizzes && (
                                  <Link
                                    to="/admin/quizzes"
                                    className="ui-btn-outline px-2.5 py-1 rounded-md text-[11px] font-semibold"
                                  >
                                    Manage Quiz
                                  </Link>
                                )}
                                {canManageCoding && (
                                  <Link
                                    to="/admin/coding-lab"
                                    className="ui-btn-outline px-2.5 py-1 rounded-md text-[11px] font-semibold"
                                  >
                                    Manage Lab
                                  </Link>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                      {modQuiz && (
                        <div className="p-2.5 rounded-lg bg-[var(--accent-soft)]/35 border border-[var(--border-hairline)] flex items-center justify-between gap-2">
                          <span className="font-semibold">
                            Module Assessment: {modQuiz.title} ({modQuiz.passing_score ?? 60}% pass)
                          </span>
                          {canManageQuizzes && (
                            <Link to="/admin/quizzes" className="text-[11px] font-semibold ui-text-accent hover:underline">
                              Edit in Quiz Bank
                            </Link>
                          )}
                        </div>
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
