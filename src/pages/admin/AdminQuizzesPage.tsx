import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Plus, Scale, Trash2, UserCheck } from 'lucide-react';
import { fetchAdminCourses, fetchAdminManagers } from '../../api/dashboardApi';
import {
  addAdminQuizQuestion,
  assignAdminQuizManager,
  createAdminQuiz,
  deleteAdminQuiz,
  fetchAdminModules,
  fetchAdminQuizzes,
  fetchAdminTopicsAndResources,
} from '../../api/lmsApi';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import type { CourseItem, ManagerAccount } from '../../types/auth';
import type { CourseModule, Quiz, Topic } from '../../types/lms';
import './AdminQuizzesPage.css';

export function AdminQuizzesPage() {
  const { hasPermission } = useAuth();
  const canAssignManager = hasPermission('managers.assign');

  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [managers, setManagers] = useState<ManagerAccount[]>([]);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [courseId, setCourseId] = useState('');
  const [quizScope, setQuizScope] = useState<'topic' | 'module'>('topic');
  const [moduleId, setModuleId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [quizTitle, setQuizTitle] = useState('');
  const [quizDifficulty, setQuizDifficulty] = useState('Intermediate');
  const [timeLimit, setTimeLimit] = useState(15);
  const [passingScore, setPassingScore] = useState(70);
  const [managedBy, setManagedBy] = useState('');
  const [copyrightOwner, setCopyrightOwner] = useState('CognifyPath Academic Press');
  const [licenseType, setLicenseType] = useState('Institutional Assessment License');
  const [originalityAttested, setOriginalityAttested] = useState(true);
  const [creatingQuiz, setCreatingQuiz] = useState(false);

  const [selectedQuizId, setSelectedQuizId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [opt0, setOpt0] = useState('');
  const [opt1, setOpt1] = useState('');
  const [opt2, setOpt2] = useState('');
  const [opt3, setOpt3] = useState('');
  const [correctIdx, setCorrectIdx] = useState(0);
  const [marks, setMarks] = useState(2);
  const [explanation, setExplanation] = useState('');
  const [addingQuestion, setAddingQuestion] = useState(false);
  const [busyQuizId, setBusyQuizId] = useState<string | null>(null);

  const loadTopicsForCourse = useCallback(async (cid: string) => {
    if (!cid) {
      setTopics([]);
      setModules([]);
      setModuleId('');
      setTopicId('');
      return;
    }
    try {
      const [res, modList] = await Promise.all([
        fetchAdminTopicsAndResources(cid),
        fetchAdminModules(cid).catch(() => []),
      ]);
      setTopics(res.topics);
      setTopicId(res.topics[0]?.id || '');
      setModules(modList);
      setModuleId(modList[0]?.id || '');
    } catch {
      setTopics([]);
      setModules([]);
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [courseList, quizList, mgrList] = await Promise.all([
          fetchAdminCourses(),
          fetchAdminQuizzes(),
          fetchAdminManagers().catch(() => []),
        ]);
        setCourses(courseList);
        setQuizzes(quizList);
        setManagers(mgrList);
        if (mgrList.length > 0) setManagedBy(mgrList[0].id);
        const firstCourse = courseList[0]?._id || '';
        setCourseId(firstCourse);
        if (firstCourse) {
          await loadTopicsForCourse(firstCourse);
        }
        setSelectedQuizId(quizList[0]?.id || '');
      } catch (err) {
        setError(extractApiError(err, 'Unable to load quizzes.'));
      } finally {
        setLoading(false);
      }
    })();
  }, [loadTopicsForCourse]);

  const handleCourseChange = async (cid: string) => {
    setCourseId(cid);
    await loadTopicsForCourse(cid);
  };

  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    if (!courseId || quizTitle.trim().length < 3) {
      return setError('Select a course and enter a quiz title (min 3 characters).');
    }
    if (quizScope === 'module' && !moduleId) {
      return setError('Select a course module for a module-level quiz.');
    }
    if (!originalityAttested) {
      return setError('Please attest copyright & originality rights before publishing this quiz.');
    }
    setCreatingQuiz(true);
    try {
      const created = await createAdminQuiz({
        course_id: courseId,
        scope: quizScope,
        module_id: quizScope === 'module' ? moduleId || undefined : undefined,
        topic_id: quizScope === 'topic' ? topicId || undefined : undefined,
        passing_score: Math.max(10, Math.min(100, passingScore)),
        title: quizTitle.trim(),
        description: `${quizScope === 'module' ? 'Module' : 'Topic'} assessment for ${quizTitle.trim()}`,
        difficulty: quizDifficulty,
        time_limit_minutes: timeLimit,
        managed_by: managedBy || undefined,
        copyright_owner: copyrightOwner.trim() || undefined,
        license_type: licenseType.trim() || undefined,
        originality_attested: originalityAttested,
      });
      created.question_count = 0;
      setQuizzes((prev) => [created, ...prev]);
      setSelectedQuizId(created.id);
      setQuizTitle('');
      setStatusMessage(`Quiz "${created.title}" created & assigned.`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to create quiz.'));
    } finally {
      setCreatingQuiz(false);
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    if (!selectedQuizId) {
      return setError('Select a quiz before adding a question.');
    }
    const options = [opt0, opt1, opt2, opt3].map((s) => s.trim()).filter(Boolean);
    if (prompt.trim().length < 5 || options.length < 2) {
      return setError('Enter a question prompt and at least 2 answer options.');
    }
    const boundedIdx = Math.min(correctIdx, options.length - 1);
    setAddingQuestion(true);
    try {
      await addAdminQuizQuestion(selectedQuizId, {
        prompt: prompt.trim(),
        options,
        correct_option_index: boundedIdx,
        explanation: explanation.trim(),
        marks: Math.max(1, marks),
      });
      setQuizzes((prev) =>
        prev.map((q) =>
          q.id === selectedQuizId
            ? { ...q, question_count: (q.question_count || 0) + 1 }
            : q,
        ),
      );
      setPrompt('');
      setOpt0('');
      setOpt1('');
      setOpt2('');
      setOpt3('');
      setExplanation('');
      setCorrectIdx(0);
      setStatusMessage('Question added to MongoDB question bank.');
    } catch (err) {
      setError(extractApiError(err, 'Unable to add question.'));
    } finally {
      setAddingQuestion(false);
    }
  };

  const handleReassignManager = async (quizId: string, managerUserId: string) => {
    setBusyQuizId(quizId);
    setError(null);
    try {
      const updated = await assignAdminQuizManager(quizId, managerUserId);
      setQuizzes((prev) =>
        prev.map((q) =>
          q.id === quizId
            ? {
                ...q,
                managed_by: updated.managed_by,
                manager_name: updated.manager_name,
                manager_email: updated.manager_email,
              }
            : q,
        ),
      );
      setStatusMessage(`Quiz manager updated for "${updated.title}".`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to reassign quiz manager.'));
    } finally {
      setBusyQuizId(null);
    }
  };

  const handleDeleteQuiz = async (quiz: Quiz) => {
    setError(null);
    try {
      await deleteAdminQuiz(quiz.id);
      const next = quizzes.filter((q) => q.id !== quiz.id);
      setQuizzes(next);
      if (selectedQuizId === quiz.id) {
        setSelectedQuizId(next[0]?.id || '');
      }
      setStatusMessage(`Deleted quiz "${quiz.title}".`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete quiz.'));
    }
  };

  return (
    <div className="space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7">
        <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
          Assessment Authoring · Topic Quizzes, Marks & Ownership
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">Quiz & Question Bank</h1>
        <p className="text-sm mt-1 ui-text-secondary">
          Create topic-linked proctored quizzes, configure per-question marks, assign managers, and attest copyright compliance.
        </p>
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
        <form onSubmit={handleCreateQuiz} className="surface-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">Create Topic / Module Quiz</span>
            <span className="text-[11px] ui-text-muted flex items-center gap-1">
              <Scale className="w-3.5 h-3.5" /> Ownership & IP Attestation
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              aria-label="Quiz course"
              value={courseId}
              onChange={(e) => handleCourseChange(e.target.value)}
              className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none"
            >
              {courses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.title}
                </option>
              ))}
            </select>
            <select
              aria-label="Quiz scope"
              value={quizScope}
              onChange={(e) => setQuizScope(e.target.value as 'topic' | 'module')}
              className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none"
            >
              <option value="topic">Topic Quiz</option>
              <option value="module">Module Quiz</option>
            </select>
            {quizScope === 'module' ? (
              <select
                aria-label="Quiz module"
                value={moduleId}
                onChange={(e) => setModuleId(e.target.value)}
                className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none"
              >
                <option value="">Select Module</option>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title.toLowerCase().startsWith('module ') ? m.title : `Module ${m.order}: ${m.title}`}
                  </option>
                ))}
              </select>
            ) : (
              <select
                aria-label="Quiz topic"
                value={topicId}
                onChange={(e) => setTopicId(e.target.value)}
                className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none"
              >
                <option value="">General Course Quiz</option>
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              aria-label="Quiz title"
              value={quizTitle}
              onChange={(e) => setQuizTitle(e.target.value)}
              placeholder="Quiz title"
              className="ui-field sm:col-span-2 px-3.5 py-2 text-sm rounded-lg outline-none"
              required
            />
            <input
              type="number"
              min={5}
              max={120}
              aria-label="Time limit minutes"
              value={timeLimit}
              onChange={(e) => setTimeLimit(Number(e.target.value) || 15)}
              title="Time limit (minutes)"
              placeholder="Minutes"
              className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none font-mono-tabular"
            />
            <input
              type="number"
              min={10}
              max={100}
              aria-label="Passing score percentage"
              value={passingScore}
              onChange={(e) => setPassingScore(Number(e.target.value) || 70)}
              title="Passing score (%)"
              placeholder="Pass %"
              className="ui-field px-3.5 py-2 text-sm rounded-lg outline-none font-mono-tabular"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              aria-label="Quiz manager owner"
              value={managedBy}
              onChange={(e) => setManagedBy(e.target.value)}
              className="ui-field px-3.5 py-2 text-xs rounded-lg outline-none"
            >
              <option value="">Assign Self as Quiz Owner</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  Manager: {m.full_name} ({m.role})
                </option>
              ))}
            </select>
            <select
              aria-label="Quiz difficulty"
              value={quizDifficulty}
              onChange={(e) => setQuizDifficulty(e.target.value)}
              className="ui-field px-3.5 py-2 text-xs rounded-lg outline-none"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              aria-label="Quiz copyright holder"
              value={copyrightOwner}
              onChange={(e) => setCopyrightOwner(e.target.value)}
              placeholder="Copyright holder"
              className="ui-field px-3.5 py-2 text-xs rounded-lg outline-none"
            />
            <select
              aria-label="Quiz license type"
              value={licenseType}
              onChange={(e) => setLicenseType(e.target.value)}
              className="ui-field px-3.5 py-2 text-xs rounded-lg outline-none"
            >
              <option value="Institutional Assessment License">Institutional Assessment License</option>
              <option value="Creative Commons CC-BY-NC 4.0">Creative Commons CC-BY-NC 4.0</option>
              <option value="Proprietary Enterprise Exam">Proprietary Enterprise Exam</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
              <input
                type="checkbox"
                checked={originalityAttested}
                onChange={(e) => setOriginalityAttested(e.target.checked)}
                className="accent-blue-600"
              />
              <span>Attest Originality & IP Compliance</span>
            </label>
            <button
              type="submit"
              disabled={creatingQuiz}
              className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{creatingQuiz ? 'Creating...' : 'Create Quiz'}</span>
            </button>
          </div>
        </form>

        <form onSubmit={handleAddQuestion} className="surface-card rounded-2xl p-6 space-y-3.5">
          <div className="text-sm font-semibold">Add Question to Quiz</div>
          <select
            aria-label="Target quiz"
            value={selectedQuizId}
            onChange={(e) => setSelectedQuizId(e.target.value)}
            className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
          >
            {quizzes.map((qz) => (
              <option key={qz.id} value={qz.id}>
                {qz.title} ({qz.question_count ?? 0} questions)
              </option>
            ))}
          </select>

          <input
            type="text"
            aria-label="Question prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Question prompt"
            className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              aria-label="Option A"
              value={opt0}
              onChange={(e) => setOpt0(e.target.value)}
              placeholder="Option A"
              className="ui-field px-3 py-1.5 text-xs rounded-lg outline-none"
              required
            />
            <input
              type="text"
              aria-label="Option B"
              value={opt1}
              onChange={(e) => setOpt1(e.target.value)}
              placeholder="Option B"
              className="ui-field px-3 py-1.5 text-xs rounded-lg outline-none"
              required
            />
            <input
              type="text"
              aria-label="Option C"
              value={opt2}
              onChange={(e) => setOpt2(e.target.value)}
              placeholder="Option C"
              className="ui-field px-3 py-1.5 text-xs rounded-lg outline-none"
            />
            <input
              type="text"
              aria-label="Option D"
              value={opt3}
              onChange={(e) => setOpt3(e.target.value)}
              placeholder="Option D"
              className="ui-field px-3 py-1.5 text-xs rounded-lg outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <select
              aria-label="Correct option"
              value={correctIdx}
              onChange={(e) => setCorrectIdx(Number(e.target.value))}
              className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
            >
              <option value={0}>Correct: Option A</option>
              <option value={1}>Correct: Option B</option>
              <option value={2}>Correct: Option C</option>
              <option value={3}>Correct: Option D</option>
            </select>
            <input
              type="number"
              min={1}
              max={20}
              aria-label="Question marks"
              value={marks}
              onChange={(e) => setMarks(Math.max(1, Number(e.target.value) || 1))}
              title="Question marks"
              placeholder="Marks"
              className="ui-field px-3 py-2 text-xs rounded-lg outline-none font-mono-tabular"
            />
            <input
              type="text"
              aria-label="Answer explanation"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Explanation shown after submission"
              className="ui-field sm:col-span-2 px-3 py-2 text-xs rounded-lg outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={addingQuestion || !selectedQuizId}
            className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{addingQuestion ? 'Saving...' : 'Add Question'}</span>
          </button>
        </form>
      </div>

      <section className="surface-card rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm ui-text-muted">Loading quizzes...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="text-xs ui-table-head">
                  <th className="py-3 px-5 font-semibold">Quiz & Copyright</th>
                  <th className="py-3 px-4 font-semibold">Topic · Difficulty</th>
                  <th className="py-3 px-4 font-semibold">Managed By</th>
                  <th className="py-3 px-4 font-semibold">Questions</th>
                  <th className="py-3 px-4 font-semibold">Limit</th>
                  <th className="py-3 px-5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {quizzes.map((qz) => (
                  <tr key={qz.id} className="ui-row-divider">
                    <td className="py-3 px-5">
                      <div className="font-medium">{qz.title}</div>
                      <div className="text-[11px] ui-text-muted">
                        © {qz.copyright_owner || 'CognifyPath Press'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs ui-text-muted">
                      <span className="uppercase font-semibold mr-1.5">
                        {qz.scope === 'module' ? 'Module' : 'Topic'}:
                      </span>
                      {(qz.scope === 'module' ? qz.module_title : qz.topic_title) || 'General'} · {qz.difficulty} · Pass {qz.passing_score ?? 70}%
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {canAssignManager && managers.length > 0 ? (
                        <select
                          aria-label={`Assign manager for quiz ${qz.title}`}
                          value={qz.managed_by || ''}
                          disabled={busyQuizId === qz.id}
                          onChange={(e) => handleReassignManager(qz.id, e.target.value)}
                          className="ui-field px-2 py-1 rounded-lg text-xs outline-none cursor-pointer max-w-[180px]"
                        >
                          {!qz.managed_by && <option value="">Unassigned</option>}
                          {managers.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.full_name} ({m.role})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium">
                          <UserCheck className="w-3.5 h-3.5 ui-text-cyan" />
                          {qz.manager_name || 'Curriculum Staff'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs">{qz.question_count ?? 0}</td>
                    <td className="py-3 px-4 font-mono-tabular text-xs">{qz.time_limit_minutes}m</td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteQuiz(qz)}
                        aria-label={`Delete quiz ${qz.title}`}
                        className="ui-btn-outline admin-quizzes__delete-btn rounded-lg text-red-600 dark:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
