import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, FileText, Pencil, PlayCircle, Plus, Save, Scale, Trash2, UserCheck, X } from 'lucide-react';
import { fetchAdminCourses, fetchAdminManagers } from '../../api/dashboardApi';
import {
  createAdminResourceUrl,
  createAdminTopic,
  deleteAdminResource,
  deleteAdminTopic,
  fetchAdminModules,
  fetchAdminTopicsAndResources,
  updateAdminTopic,
  uploadAdminResourceFile,
} from '../../api/lmsApi';
import { extractApiError } from '../../api/client';
import type { CourseItem, ManagerAccount } from '../../types/auth';
import type { CourseModule, ResourceItem, Topic } from '../../types/lms';
import './AdminTopicsPage.css';

export function AdminTopicsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCourseId = searchParams.get('course_id') || '';

  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [managers, setManagers] = useState<ManagerAccount[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState(initialCourseId);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [videos, setVideos] = useState<ResourceItem[]>([]);
  const [pdfs, setPdfs] = useState<ResourceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [topicModuleId, setTopicModuleId] = useState('');
  const [topicTitle, setTopicTitle] = useState('');
  const [topicSummary, setTopicSummary] = useState('');
  const [topicStudyNotes, setTopicStudyNotes] = useState('');
  const [topicPracticalExample, setTopicPracticalExample] = useState('');
  const [topicDifficulty, setTopicDifficulty] = useState('Intermediate');
  const [topicMinutes, setTopicMinutes] = useState(30);
  const [topicManagerId, setTopicManagerId] = useState('');
  const [topicCopyright, setTopicCopyright] = useState('CognifyPath Enterprise Learning Inc.');
  const [creatingTopic, setCreatingTopic] = useState(false);

  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [editModuleId, setEditModuleId] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editStudyNotes, setEditStudyNotes] = useState('');
  const [editPracticalExample, setEditPracticalExample] = useState('');
  const [editDifficulty, setEditDifficulty] = useState('Intermediate');
  const [editMinutes, setEditMinutes] = useState(30);
  const [editOrder, setEditOrder] = useState(1);
  const [savingTopicEdit, setSavingTopicEdit] = useState(false);

  const [resourceType, setResourceType] = useState<'video' | 'pdf'>('video');
  const [resourceTopicId, setResourceTopicId] = useState('');
  const [resourceTitle, setResourceTitle] = useState('');
  const [resourceMode, setResourceMode] = useState<'url' | 'file'>('url');
  const [resourceUrl, setResourceUrl] = useState('');
  const [resourceFile, setResourceFile] = useState<File | null>(null);
  const [resourceDuration, setResourceDuration] = useState(15);
  const [creatingResource, setCreatingResource] = useState(false);

  const loadTopics = useCallback(async (courseId: string) => {
    if (!courseId) {
      setModules([]);
      setTopics([]);
      setVideos([]);
      setPdfs([]);
      return;
    }
    try {
      const [res, modList] = await Promise.all([
        fetchAdminTopicsAndResources(courseId),
        fetchAdminModules(courseId).catch(() => []),
      ]);
      setModules(modList);
      setTopicModuleId((prev) =>
        modList.some((m) => m.id === prev) ? prev : modList[0]?.id || '',
      );
      setTopics(res.topics);
      setVideos(res.videos);
      setPdfs(res.pdfs);
      setResourceTopicId((prev) =>
        res.topics.some((t) => t.id === prev) ? prev : res.topics[0]?.id || '',
      );
    } catch (err) {
      setError(extractApiError(err, 'Unable to load topics and resources.'));
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [list, mgrs] = await Promise.all([
          fetchAdminCourses(),
          fetchAdminManagers().catch(() => []),
        ]);
        setCourses(list);
        setManagers(mgrs);
        if (mgrs.length > 0) setTopicManagerId(mgrs[0].id);
        const resolved =
          initialCourseId && list.some((c) => c._id === initialCourseId)
            ? initialCourseId
            : list[0]?._id || '';
        setSelectedCourseId(resolved);
        if (resolved) {
          await loadTopics(resolved);
        }
      } catch (err) {
        setError(extractApiError(err, 'Unable to load courses.'));
      } finally {
        setLoading(false);
      }
    })();
  }, [initialCourseId, loadTopics]);

  const handleSelectCourse = async (courseId: string) => {
    setSelectedCourseId(courseId);
    setEditingTopicId(null);
    setSearchParams(courseId ? { course_id: courseId } : {});
    setError(null);
    setStatusMessage(null);
    await loadTopics(courseId);
  };

  const handleCreateTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId) return;
    setError(null);
    setStatusMessage(null);
    if (topicTitle.trim().length < 2) {
      return setError('Topic title must be at least 2 characters.');
    }
    setCreatingTopic(true);
    try {
      const created = await createAdminTopic({
        course_id: selectedCourseId,
        module_id: topicModuleId || undefined,
        title: topicTitle.trim(),
        summary: topicSummary.trim(),
        study_notes: topicStudyNotes.trim() || undefined,
        practical_example: topicPracticalExample.trim() || undefined,
        difficulty: topicDifficulty,
        estimated_minutes: topicMinutes,
        managed_by: topicManagerId || undefined,
        copyright_owner: topicCopyright.trim() || undefined,
        originality_attested: true,
      });
      setTopics((prev) => [...prev, created]);
      setResourceTopicId((prev) => prev || created.id);
      setTopicTitle('');
      setTopicSummary('');
      setTopicStudyNotes('');
      setTopicPracticalExample('');
      setStatusMessage(`Topic "${created.title}" added.`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to create topic.'));
    } finally {
      setCreatingTopic(false);
    }
  };

  const startEditingTopic = (topic: Topic) => {
    setEditingTopicId(topic.id);
    setEditModuleId(topic.module_id || '');
    setEditTitle(topic.title);
    setEditSummary(topic.summary || '');
    setEditStudyNotes(topic.study_notes || '');
    setEditPracticalExample(topic.practical_example || '');
    setEditDifficulty(topic.difficulty || 'Intermediate');
    setEditMinutes(topic.estimated_minutes || 30);
    setEditOrder(topic.order || 1);
  };

  const handleSaveTopicEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTopicId || editTitle.trim().length < 2) {
      return setError('Topic title must be at least 2 characters.');
    }
    setSavingTopicEdit(true);
    setError(null);
    setStatusMessage(null);
    try {
      const updated = await updateAdminTopic(editingTopicId, {
        module_id: editModuleId || undefined,
        title: editTitle.trim(),
        summary: editSummary.trim(),
        study_notes: editStudyNotes.trim(),
        practical_example: editPracticalExample.trim(),
        difficulty: editDifficulty,
        estimated_minutes: editMinutes,
        order: editOrder,
      });
      setTopics((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setEditingTopicId(null);
      setStatusMessage(`Updated topic "${updated.title}".`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to update topic.'));
    } finally {
      setSavingTopicEdit(false);
    }
  };

  const handleCreateResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId) return;
    setError(null);
    setStatusMessage(null);
    if (resourceTitle.trim().length < 2) {
      return setError('Resource title is required.');
    }
    setCreatingResource(true);
    try {
      let created: ResourceItem;
      if (resourceMode === 'file') {
        if (!resourceFile) {
          setCreatingResource(false);
          return setError('Select a PDF or MP4/WEBM file to upload.');
        }
        created = await uploadAdminResourceFile({
          resource_type: resourceType,
          course_id: selectedCourseId,
          topic_id: resourceTopicId || undefined,
          title: resourceTitle.trim(),
          duration_minutes: resourceDuration,
          file: resourceFile,
        });
      } else {
        if (!resourceUrl.trim()) {
          setCreatingResource(false);
          return setError('Provide a resource URL.');
        }
        created = await createAdminResourceUrl({
          resource_type: resourceType,
          course_id: selectedCourseId,
          topic_id: resourceTopicId || undefined,
          title: resourceTitle.trim(),
          url: resourceUrl.trim(),
          duration_minutes: resourceDuration,
        });
      }

      if (resourceType === 'video') {
        setVideos((prev) => [created, ...prev]);
      } else {
        setPdfs((prev) => [created, ...prev]);
      }
      setResourceTitle('');
      setResourceUrl('');
      setResourceFile(null);
      setStatusMessage(`${resourceType.toUpperCase()} resource "${created.title}" attached.`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to attach resource.'));
    } finally {
      setCreatingResource(false);
    }
  };

  const handleDeleteTopic = async (topic: Topic) => {
    setError(null);
    try {
      await deleteAdminTopic(topic.id);
      setTopics((prev) => prev.filter((t) => t.id !== topic.id));
      setVideos((prev) => prev.filter((v) => v.topic_id !== topic.id));
      setPdfs((prev) => prev.filter((p) => p.topic_id !== topic.id));
      setStatusMessage(`Topic "${topic.title}" removed.`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete topic.'));
    }
  };

  const handleDeleteResource = async (type: 'video' | 'pdf', item: ResourceItem) => {
    setError(null);
    try {
      await deleteAdminResource(type, item.id);
      if (type === 'video') {
        setVideos((prev) => prev.filter((v) => v.id !== item.id));
      } else {
        setPdfs((prev) => prev.filter((p) => p.id !== item.id));
      }
      setStatusMessage(`Removed "${item.title}".`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete resource.'));
    }
  };

  return (
    <div className="space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            Syllabus Builder · Lectures, PDFs & Topic Sequence
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            Topics & Study Resources
          </h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Order syllabus topics and attach lecture videos or PDF files in MongoDB.
          </p>
        </div>

        <div className="w-full md:w-80 shrink-0">
          <label htmlFor="admin-topic-course" className="block text-xs font-medium mb-1 ui-text-secondary">
            Active Course
          </label>
          <select
            id="admin-topic-course"
            value={selectedCourseId}
            onChange={(e) => handleSelectCourse(e.target.value)}
            className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
          >
            {courses.map((c) => (
              <option key={c._id} value={c._id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-red-300 bg-red-50 text-red-900 dark:bg-red-950/40 dark:border-red-900 dark:text-red-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-200"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <form onSubmit={handleCreateTopic} className="surface-card rounded-2xl p-6 space-y-4">
          <div className="text-sm font-semibold">Add Syllabus Topic</div>
          <select
            aria-label="Topic parent module"
            value={topicModuleId}
            onChange={(e) => setTopicModuleId(e.target.value)}
            className="ui-field w-full px-3.5 py-2 text-xs rounded-lg outline-none"
          >
            <option value="">General Course Syllabus (No Module)</option>
            {modules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title.toLowerCase().startsWith('module ') ? m.title : `Module ${m.order}: ${m.title}`}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              aria-label="Topic title"
              value={topicTitle}
              onChange={(e) => setTopicTitle(e.target.value)}
              placeholder="Topic title"
              className="ui-field sm:col-span-2 px-3.5 py-2 text-sm rounded-lg outline-none"
              required
            />
            <input
              type="number"
              min={5}
              max={240}
              aria-label="Estimated minutes"
              value={topicMinutes}
              onChange={(e) => setTopicMinutes(Number(e.target.value) || 30)}
              placeholder="Minutes"
              className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none font-mono-tabular"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              aria-label="Topic summary"
              value={topicSummary}
              onChange={(e) => setTopicSummary(e.target.value)}
              placeholder="Key concepts covered"
              className="ui-field sm:col-span-2 px-3.5 py-2 text-sm rounded-lg outline-none"
            />
            <select
              aria-label="Topic difficulty"
              value={topicDifficulty}
              onChange={(e) => setTopicDifficulty(e.target.value)}
              className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
          <textarea
            rows={2}
            aria-label="Topic study notes"
            value={topicStudyNotes}
            onChange={(e) => setTopicStudyNotes(e.target.value)}
            placeholder="Structured study notes (shown to students in syllabus reader)..."
            className="ui-field w-full p-3 text-xs rounded-lg outline-none"
          />
          <textarea
            rows={2}
            aria-label="Practical example"
            value={topicPracticalExample}
            onChange={(e) => setTopicPracticalExample(e.target.value)}
            placeholder="Optional practical code/walkthrough example..."
            className="ui-field w-full p-3 text-xs font-mono-tabular rounded-lg outline-none"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              aria-label="Topic manager owner"
              value={topicManagerId}
              onChange={(e) => setTopicManagerId(e.target.value)}
              className="ui-field px-3.5 py-2 text-xs rounded-lg outline-none"
            >
              <option value="">Assign Self as Topic Owner</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  Manager: {m.full_name} ({m.role})
                </option>
              ))}
            </select>
            <input
              type="text"
              aria-label="Topic copyright holder"
              value={topicCopyright}
              onChange={(e) => setTopicCopyright(e.target.value)}
              placeholder="Copyright holder"
              className="ui-field px-3.5 py-2 text-xs rounded-lg outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={creatingTopic || !selectedCourseId}
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{creatingTopic ? 'Adding...' : 'Add Topic'}</span>
          </button>
        </form>

        <form onSubmit={handleCreateResource} className="surface-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold">Attach Video or PDF Resource</span>
            <div className="flex items-center gap-1 p-1 rounded-lg surface-subtle">
              <button
                type="button"
                onClick={() => setResourceMode('url')}
                className={`admin-topics__mode-tab px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  resourceMode === 'url' ? 'admin-topics__mode-tab--active' : ''
                }`}
              >
                URL
              </button>
              <button
                type="button"
                onClick={() => setResourceMode('file')}
                className={`admin-topics__mode-tab px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  resourceMode === 'file' ? 'admin-topics__mode-tab--active' : ''
                }`}
              >
                Upload File
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              aria-label="Resource type"
              value={resourceType}
              onChange={(e) => setResourceType(e.target.value as 'video' | 'pdf')}
              className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none"
            >
              <option value="video">Video Lecture</option>
              <option value="pdf">PDF Document</option>
            </select>
            <select
              aria-label="Target topic"
              value={resourceTopicId}
              onChange={(e) => setResourceTopicId(e.target.value)}
              className="ui-field sm:col-span-2 px-3.5 py-2 text-sm rounded-lg outline-none"
            >
              <option value="">General Course Resource</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  Topic {t.order}: {t.title}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              aria-label="Resource title"
              value={resourceTitle}
              onChange={(e) => setResourceTitle(e.target.value)}
              placeholder="Resource title"
              className="ui-field sm:col-span-2 px-3.5 py-2 text-sm rounded-lg outline-none"
              required
            />
            <input
              type="number"
              min={1}
              max={240}
              aria-label="Resource duration minutes"
              value={resourceDuration}
              onChange={(e) => setResourceDuration(Number(e.target.value) || 15)}
              className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none font-mono-tabular"
            />
          </div>

          {resourceMode === 'url' ? (
            <input
              type="url"
              aria-label="Resource URL"
              value={resourceUrl}
              onChange={(e) => setResourceUrl(e.target.value)}
              placeholder="https://www.youtube.com/embed/... or PDF URL"
              className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
              required
            />
          ) : (
            <input
              type="file"
              aria-label="Upload resource file"
              accept={resourceType === 'pdf' ? '.pdf' : '.mp4,.webm'}
              onChange={(e) => setResourceFile(e.target.files?.[0] || null)}
              className="w-full text-xs"
            />
          )}

          <button
            type="submit"
            disabled={creatingResource || !selectedCourseId}
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{creatingResource ? 'Attaching...' : 'Attach Resource'}</span>
          </button>
        </form>
      </div>

      <section className="surface-card rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold">Ordered Topics & Attached Media</h2>
        {loading ? (
          <p className="text-sm ui-text-muted">Loading syllabus...</p>
        ) : topics.length === 0 ? (
          <p className="text-xs ui-text-muted">
            No topics created for this course yet. Use the form above to add the first syllabus topic.
          </p>
        ) : (
          <div className="space-y-4">
            {topics.map((topic) => {
              const tVideos = videos.filter((v) => v.topic_id === topic.id);
              const tPdfs = pdfs.filter((p) => p.topic_id === topic.id);
              const moduleLabel = modules.find((m) => m.id === topic.module_id)?.title;
              return (
                <div key={topic.id} className="admin-topics__topic-card p-4 rounded-xl space-y-3">
                  {editingTopicId === topic.id ? (
                    <form onSubmit={handleSaveTopicEdit} className="space-y-2.5 p-3 rounded-lg surface-subtle">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select
                          aria-label={`Edit module for ${topic.title}`}
                          value={editModuleId}
                          onChange={(e) => setEditModuleId(e.target.value)}
                          className="ui-field px-3 py-1.5 text-xs rounded-lg outline-none"
                        >
                          <option value="">General Syllabus</option>
                          {modules.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.title.toLowerCase().startsWith('module ') ? m.title : `Module ${m.order}: ${m.title}`}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          aria-label={`Edit title for ${topic.title}`}
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="ui-field px-3 py-1.5 text-xs rounded-lg outline-none"
                          required
                        />
                        <div className="grid grid-cols-3 gap-1.5">
                          <select
                            aria-label={`Edit difficulty for ${topic.title}`}
                            value={editDifficulty}
                            onChange={(e) => setEditDifficulty(e.target.value)}
                            className="ui-field px-2 py-1.5 text-xs rounded-lg outline-none"
                          >
                            <option value="Beginner">Beginner</option>
                            <option value="Intermediate">Intermediate</option>
                            <option value="Advanced">Advanced</option>
                          </select>
                          <input
                            type="number"
                            min={5}
                            max={240}
                            aria-label={`Edit minutes for ${topic.title}`}
                            value={editMinutes}
                            onChange={(e) => setEditMinutes(Number(e.target.value) || 30)}
                            className="ui-field px-2 py-1.5 text-xs rounded-lg outline-none font-mono-tabular"
                          />
                          <input
                            type="number"
                            min={1}
                            aria-label={`Edit order for ${topic.title}`}
                            value={editOrder}
                            onChange={(e) => setEditOrder(Number(e.target.value) || 1)}
                            className="ui-field px-2 py-1.5 text-xs rounded-lg outline-none font-mono-tabular"
                          />
                        </div>
                      </div>
                      <input
                        type="text"
                        aria-label={`Edit summary for ${topic.title}`}
                        value={editSummary}
                        onChange={(e) => setEditSummary(e.target.value)}
                        placeholder="Topic summary"
                        className="ui-field w-full px-3 py-1.5 text-xs rounded-lg outline-none"
                      />
                      <textarea
                        rows={2}
                        aria-label={`Edit study notes for ${topic.title}`}
                        value={editStudyNotes}
                        onChange={(e) => setEditStudyNotes(e.target.value)}
                        placeholder="Study notes"
                        className="ui-field w-full p-2.5 text-xs rounded-lg outline-none"
                      />
                      <textarea
                        rows={2}
                        aria-label={`Edit practical example for ${topic.title}`}
                        value={editPracticalExample}
                        onChange={(e) => setEditPracticalExample(e.target.value)}
                        placeholder="Practical example"
                        className="ui-field w-full p-2.5 text-xs font-mono-tabular rounded-lg outline-none"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingTopicId(null)}
                          className="ui-btn-outline px-2.5 py-1 text-xs rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingTopicEdit}
                          className="gradient-accent-btn px-3 py-1 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" /> {savingTopicEdit ? 'Saving...' : 'Save Changes'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-mono-tabular ui-text-muted flex flex-wrap items-center gap-2">
                          <span>Order {topic.order} · {topic.difficulty} · {topic.estimated_minutes}m</span>
                          {moduleLabel && (
                            <span className="px-2 py-0.5 rounded surface-subtle ui-text-cyan">
                              {moduleLabel}
                            </span>
                          )}
                          {topic.manager_name && (
                            <span className="inline-flex items-center gap-1">
                              <UserCheck className="w-3 h-3 ui-text-cyan" />
                              {topic.manager_name}
                            </span>
                          )}
                          {topic.copyright_owner && (
                            <span className="inline-flex items-center gap-1">
                              <Scale className="w-3 h-3" />
                              © {topic.copyright_owner}
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-semibold">{topic.title}</div>
                        {topic.summary && (
                          <div className="text-xs mt-0.5 ui-text-secondary">
                            {topic.summary}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditingTopic(topic)}
                          aria-label={`Edit topic ${topic.title}`}
                          className="ui-btn-outline p-1.5 rounded-lg cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTopic(topic)}
                          aria-label={`Delete topic ${topic.title}`}
                          className="ui-btn-outline p-1.5 rounded-lg text-red-600 dark:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {(tVideos.length > 0 || tPdfs.length > 0) && (
                    <div className="admin-topics__media-grid grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                      {tVideos.map((vid) => (
                        <div
                          key={vid.id}
                          className="px-3 py-2 rounded-lg surface-subtle flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{vid.title}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteResource('video', vid)}
                            aria-label={`Delete video ${vid.title}`}
                            className="text-red-600 dark:text-red-400 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      {tPdfs.map((pdf) => (
                        <div
                          key={pdf.id}
                          className="px-3 py-2 rounded-lg surface-subtle flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{pdf.title}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteResource('pdf', pdf)}
                            aria-label={`Delete PDF ${pdf.title}`}
                            className="text-red-600 dark:text-red-400 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
