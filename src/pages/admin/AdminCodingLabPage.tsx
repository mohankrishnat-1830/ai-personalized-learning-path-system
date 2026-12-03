import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Database, Plus, Scale, Trash2, UserCheck } from 'lucide-react';
import { fetchAdminCourses, fetchAdminManagers } from '../../api/dashboardApi';
import { fetchAdminTopicsAndResources } from '../../api/lmsApi';
import {
  assignAdminCodingManager,
  createAdminCodingProblem,
  deleteAdminCodingProblem,
  fetchCodingProblems,
} from '../../api/practiceApi';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import type { CourseItem, ManagerAccount } from '../../types/auth';
import type { Topic } from '../../types/lms';
import type { CodingLanguage, CodingProblem } from '../../types/platform';
import './AdminCodingLabPage.css';

const ALL_LANGUAGES: Array<{ id: CodingLanguage; label: string }> = [
  { id: 'c', label: 'C' },
  { id: 'cpp', label: 'C++' },
  { id: 'java', label: 'Java' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'python', label: 'Python' },
  { id: 'react', label: 'React' },
  { id: 'sql', label: 'SQL' },
];

const DEFAULT_SQL_SCHEMA = `CREATE TABLE students (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  gpa REAL NOT NULL
);`;

const DEFAULT_SQL_SEED = `INSERT INTO students VALUES (1, 'Aarav', 'Computer Science', 9.2);
INSERT INTO students VALUES (2, 'Diya', 'Data Science', 8.9);
INSERT INTO students VALUES (3, 'Kabir', 'Computer Science', 8.4);`;

export function AdminCodingLabPage() {
  const { hasPermission } = useAuth();
  const canAssignManager = hasPermission('managers.assign');

  const [problems, setProblems] = useState<CodingProblem[]>([]);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [managers, setManagers] = useState<ManagerAccount[]>([]);

  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('Algorithms');
  const [difficulty, setDifficulty] = useState('Medium');
  const [problemMode, setProblemMode] = useState<'code' | 'sql'>('code');
  const [courseId, setCourseId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [selectedLanguages, setSelectedLanguages] = useState<CodingLanguage[]>([
    'c',
    'cpp',
    'java',
    'javascript',
    'python',
    'react',
  ]);
  const [sqlSchema, setSqlSchema] = useState(DEFAULT_SQL_SCHEMA);
  const [sqlSeed, setSqlSeed] = useState(DEFAULT_SQL_SEED);
  const [description, setDescription] = useState('');
  const [labMarks, setLabMarks] = useState(20);
  const [referenceSolution, setReferenceSolution] = useState('');
  const [solutionExplanation, setSolutionExplanation] = useState('');
  const [sampleInput, setSampleInput] = useState('4 5');
  const [sampleOutput, setSampleOutput] = useState('9');
  const [managedBy, setManagedBy] = useState('');
  const [copyrightOwner, setCopyrightOwner] = useState('CognifyPath Academic Press');
  const [licenseType, setLicenseType] = useState('Institutional Educational License');
  const [originalityAttested, setOriginalityAttested] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyProblemId, setBusyProblemId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadTopics = useCallback(async (cid: string) => {
    if (!cid) {
      setTopics([]);
      setTopicId('');
      return;
    }
    try {
      const res = await fetchAdminTopicsAndResources(cid);
      setTopics(res.topics);
      setTopicId(res.topics[0]?.id || '');
    } catch {
      setTopics([]);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [problemList, courseList, mgrList] = await Promise.all([
        fetchCodingProblems(),
        fetchAdminCourses().catch(() => []),
        fetchAdminManagers().catch(() => []),
      ]);
      setProblems(problemList);
      setCourses(courseList);
      setManagers(mgrList);
      if (mgrList.length > 0) setManagedBy(mgrList[0].id);
      if (courseList[0]?._id) {
        setCourseId(courseList[0]._id);
        await loadTopics(courseList[0]._id);
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to load coding problems.'));
    } finally {
      setLoading(false);
    }
  }, [loadTopics]);

  useEffect(() => {
    load();
  }, [load]);

  const handleModeSwitch = (mode: 'code' | 'sql') => {
    setProblemMode(mode);
    if (mode === 'sql') {
      setSelectedLanguages(['sql']);
      setTopic('Relational Databases & SQL');
      setSampleInput('');
      setSampleOutput('Aarav | Computer Science | 9.2');
    } else {
      setSelectedLanguages(['c', 'cpp', 'java', 'javascript', 'python', 'react']);
      setTopic('Algorithms');
      setSampleInput('4 5');
      setSampleOutput('9');
    }
  };

  const toggleLanguage = (lang: CodingLanguage) => {
    setSelectedLanguages((prev) =>
      prev.includes(lang)
        ? prev.length > 1
          ? prev.filter((item) => item !== lang)
          : prev
        : [...prev, lang],
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    if (title.trim().length < 3 || description.trim().length < 10) {
      return setError('Enter a title (min 3 chars) and description (min 10 chars).');
    }
    if (!originalityAttested) {
      return setError('Please attest copyright & originality compliance before publishing.');
    }
    setSaving(true);
    try {
      const created = await createAdminCodingProblem({
        title: title.trim(),
        topic: topic.trim(),
        difficulty,
        marks: Math.max(5, labMarks),
        problem_mode: problemMode,
        course_id: courseId || undefined,
        topic_id: topicId || undefined,
        supported_languages: selectedLanguages,
        sql_schema: problemMode === 'sql' ? sqlSchema : undefined,
        sql_seed: problemMode === 'sql' ? sqlSeed : undefined,
        description: description.trim(),
        reference_solution: referenceSolution.trim() || undefined,
        solution_explanation: solutionExplanation.trim() || undefined,
        managed_by: managedBy || undefined,
        copyright_owner: copyrightOwner.trim() || undefined,
        license_type: licenseType.trim() || undefined,
        originality_attested: originalityAttested,
        test_cases: [{ input: sampleInput, expected_output: sampleOutput, is_hidden: false }],
      });
      setProblems((prev) => [created, ...prev]);
      setTitle('');
      setDescription('');
      setReferenceSolution('');
      setSolutionExplanation('');
      setStatusMessage(`Published ${problemMode === 'sql' ? 'SQL Lab' : 'Coding Lab'} "${created.title}".`);
    } catch (err) {
      setError(extractApiError(err, 'Failed to create coding problem.'));
    } finally {
      setSaving(false);
    }
  };

  const handleReassignManager = async (problemId: string, managerUserId: string) => {
    setBusyProblemId(problemId);
    setError(null);
    try {
      const updated = await assignAdminCodingManager(problemId, managerUserId);
      setProblems((prev) =>
        prev.map((p) =>
          p.id === problemId
            ? {
                ...p,
                managed_by: updated.managed_by,
                manager_name: updated.manager_name,
                manager_email: updated.manager_email,
              }
            : p,
        ),
      );
      setStatusMessage(`Lab manager updated for "${updated.title}".`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to reassign lab manager.'));
    } finally {
      setBusyProblemId(null);
    }
  };

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            Coding & SQL Lab Governance · 7 Runtimes & Ownership
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            Coding & Database Lab Management
          </h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Author multi-language challenges (C, C++, Java, JS, Python, React) and interactive SQL database labs linked to course topics.
          </p>
        </div>
        <div className="font-mono-tabular text-xs ui-text-muted shrink-0">
          {problems.length} Published Labs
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

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <form onSubmit={handleCreate} className="xl:col-span-5 surface-card rounded-2xl p-6 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold">Create Coding / SQL Lab</h2>
            <div className="flex items-center gap-1 p-1 rounded-lg surface-subtle">
              <button
                type="button"
                onClick={() => handleModeSwitch('code')}
                className={`admin-coding__lang-btn px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  problemMode === 'code' ? 'admin-coding__lang-btn--active' : ''
                }`}
              >
                Code Lab
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('sql')}
                className={`admin-coding__lang-btn px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1 ${
                  problemMode === 'sql' ? 'admin-coding__lang-btn--active' : ''
                }`}
              >
                <Database className="w-3 h-3" />
                SQL Lab
              </button>
            </div>
          </div>

          <input
            type="text"
            aria-label="Problem title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={problemMode === 'sql' ? 'SQL Lab title (e.g., Top GPA by Department)' : 'Coding Lab title'}
            required
            className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Linked course"
              value={courseId}
              onChange={(e) => {
                setCourseId(e.target.value);
                loadTopics(e.target.value);
              }}
              className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
            >
              <option value="">Standalone Practice Lab</option>
              {courses.map((c) => (
                <option key={c._id} value={c._id}>
                  Course: {c.title}
                </option>
              ))}
            </select>
            <select
              aria-label="Linked topic"
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
            >
              <option value="">No Specific Topic</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  Topic: {t.title}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              aria-label="Topic label"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Topic label"
              className="ui-field px-3 py-2 text-sm rounded-lg outline-none"
            />
            <select
              aria-label="Difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="ui-field px-3 py-2 text-sm rounded-lg outline-none"
            >
              {['Easy', 'Medium', 'Hard'].map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <input
              type="number"
              min={5}
              max={100}
              aria-label="Problem marks"
              value={labMarks}
              onChange={(e) => setLabMarks(Math.max(5, Number(e.target.value) || 20))}
              title="Total marks"
              placeholder="Marks"
              className="ui-field px-3 py-2 text-sm rounded-lg outline-none font-mono-tabular"
            />
          </div>

          <div>
            <div className="text-[11px] font-semibold mb-1.5 ui-text-muted">Supported Languages</div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_LANGUAGES.map((lang) => {
                const active = selectedLanguages.includes(lang.id);
                return (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => toggleLanguage(lang.id)}
                    className={`admin-coding__lang-btn px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                      active ? 'admin-coding__lang-btn--active' : ''
                    }`}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>
          </div>

          <textarea
            rows={3}
            aria-label="Problem prompt specification"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Problem specification & requirements (min 10 chars)..."
            required
            className="ui-field w-full p-3 text-sm rounded-xl outline-none"
          />

          {problemMode === 'sql' && (
            <div className="space-y-2">
              <textarea
                rows={3}
                aria-label="SQL table schema DDL"
                value={sqlSchema}
                onChange={(e) => setSqlSchema(e.target.value)}
                placeholder="SQL CREATE TABLE DDL..."
                className="ui-field w-full p-2.5 text-xs font-mono-tabular rounded-lg outline-none"
              />
              <textarea
                rows={3}
                aria-label="SQL seed INSERT statements"
                value={sqlSeed}
                onChange={(e) => setSqlSeed(e.target.value)}
                placeholder="SQL INSERT seed rows..."
                className="ui-field w-full p-2.5 text-xs font-mono-tabular rounded-lg outline-none"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              aria-label="Sample stdin input"
              value={sampleInput}
              onChange={(e) => setSampleInput(e.target.value)}
              placeholder={problemMode === 'sql' ? 'Optional SQL context' : 'Stdin sample input'}
              className="ui-field px-3 py-2 text-xs font-mono-tabular rounded-lg outline-none"
            />
            <input
              type="text"
              aria-label="Expected stdout output"
              value={sampleOutput}
              onChange={(e) => setSampleOutput(e.target.value)}
              placeholder="Expected output"
              className="ui-field px-3 py-2 text-xs font-mono-tabular rounded-lg outline-none"
            />
          </div>

          <textarea
            rows={2}
            aria-label="Reference solution"
            value={referenceSolution}
            onChange={(e) => setReferenceSolution(e.target.value)}
            placeholder="Optional reference solution shown after evaluation..."
            className="ui-field w-full p-2.5 text-xs font-mono-tabular rounded-lg outline-none"
          />

          <textarea
            rows={2}
            aria-label="Solution explanation"
            value={solutionExplanation}
            onChange={(e) => setSolutionExplanation(e.target.value)}
            placeholder="Optional complexity & approach explanation..."
            className="ui-field w-full p-2.5 text-xs rounded-lg outline-none"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Lab manager owner"
              value={managedBy}
              onChange={(e) => setManagedBy(e.target.value)}
              className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
            >
              <option value="">Assign Self as Owner</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  Manager: {m.full_name}
                </option>
              ))}
            </select>
            <input
              type="text"
              aria-label="Lab copyright holder"
              value={copyrightOwner}
              onChange={(e) => setCopyrightOwner(e.target.value)}
              placeholder="Copyright holder"
              className="ui-field px-3 py-2 text-xs rounded-lg outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
              <input
                type="checkbox"
                checked={originalityAttested}
                onChange={(e) => setOriginalityAttested(e.target.checked)}
                className="accent-blue-600"
              />
              <span className="inline-flex items-center gap-1">
                <Scale className="w-3.5 h-3.5" /> Originality Attested
              </span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Create Lab'}</span>
            </button>
          </div>
        </form>

        <section className="xl:col-span-7 surface-card rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Published Labs ({problems.length})</h2>
          {loading ? (
            <div className="h-40 animate-pulse" aria-busy="true" />
          ) : problems.length === 0 ? (
            <p className="text-xs ui-text-muted">No coding or SQL labs published yet.</p>
          ) : (
            <div className="admin-coding__list">
              {problems.map((p) => (
                <div key={p.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{p.title}</span>
                      <span className="text-[11px] font-mono-tabular px-2 py-0.5 rounded surface-subtle">
                        {p.problem_mode === 'sql' ? 'SQL DB' : 'CODE'}
                      </span>
                      <span className="text-[11px] font-mono-tabular px-2 py-0.5 rounded surface-subtle ui-text-cyan">
                        {p.marks ?? 20} pts
                      </span>
                    </div>
                    <div className="text-xs font-mono-tabular mt-0.5 ui-text-muted">
                      {p.topic} · {p.difficulty} · {p.test_cases.length} cases ·{' '}
                      {(p.supported_languages || ['python']).join(', ').toUpperCase()}
                    </div>
                    <div className="text-[11px] mt-0.5 ui-text-muted">
                      © {p.copyright_owner || 'CognifyPath Press'}
                      {p.course_title ? ` · Course: ${p.course_title}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {canAssignManager && managers.length > 0 ? (
                      <select
                        aria-label={`Assign manager for lab ${p.title}`}
                        value={p.managed_by || ''}
                        disabled={busyProblemId === p.id}
                        onChange={(e) => handleReassignManager(p.id, e.target.value)}
                        className="ui-field px-2 py-1 rounded-lg text-xs outline-none cursor-pointer max-w-[165px]"
                      >
                        {!p.managed_by && <option value="">Unassigned</option>}
                        {managers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.full_name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs ui-text-muted">
                        <UserCheck className="w-3.5 h-3.5 ui-text-cyan" />
                        {p.manager_name || 'Faculty'}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteAdminCodingProblem(p.id);
                        setProblems((prev) => prev.filter((item) => item.id !== p.id));
                        setStatusMessage(`Deleted "${p.title}".`);
                      }}
                      aria-label={`Delete ${p.title}`}
                      className="p-1.5 text-red-600 dark:text-red-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
