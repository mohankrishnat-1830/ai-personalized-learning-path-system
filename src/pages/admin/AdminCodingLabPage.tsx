import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Code2,
  Database,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { fetchAdminCourses, fetchAdminManagers } from '../../api/dashboardApi';
import { fetchAdminModules, fetchAdminTopicsAndResources } from '../../api/lmsApi';
import {
  assignAdminCodingManager,
  createAdminCodingProblem,
  deleteAdminCodingProblem,
  fetchCodingProblems,
  updateAdminCodingProblem,
} from '../../api/practiceApi';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import type { CourseItem, ManagerAccount } from '../../types/auth';
import type { CourseModule, Topic } from '../../types/lms';
import type { CodingLanguage, CodingProblem, CodingTestCase } from '../../types/platform';
import './AdminCodingLabPage.css';

const CODE_LANGUAGES: Array<{ id: CodingLanguage; label: string }> = [
  { id: 'c', label: 'C' },
  { id: 'cpp', label: 'C++' },
  { id: 'java', label: 'Java' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'python', label: 'Python' },
  { id: 'react', label: 'React' },
];

const DEFAULT_STARTER: Record<CodingLanguage, string> = {
  c: '#include <stdio.h>\nint main(void) {\n    return 0;\n}\n',
  cpp: '#include <iostream>\nusing namespace std;\nint main() {\n    return 0;\n}\n',
  java: 'import java.util.*;\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n    }\n}\n',
  javascript: "const fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8').trim();\n",
  python: 'import sys\n# Read from sys.stdin.read()\n',
  react: 'export default function App({ input }) {\n  return <div className="output">{input}</div>;\n}\n',
  sql: '-- Write a standard SQL SELECT query\nSELECT name, department FROM students ORDER BY id;\n',
};

const DEFAULT_SQL_SCHEMA = `CREATE TABLE students (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    department TEXT NOT NULL,
    gpa REAL NOT NULL
);`;

const DEFAULT_SQL_SEED = `INSERT INTO students VALUES (1, 'Aarav', 'Computer Science', 9.2);
INSERT INTO students VALUES (2, 'Meera', 'Data Science', 9.6);`;

function formatProblemConstraints(val: unknown): string {
  if (Array.isArray(val)) return val.map((x) => String(x).trim()).filter(Boolean).join('; ');
  return String(val || '').trim();
}

export function AdminCodingLabPage() {
  const { hasPermission } = useAuth();
  const canAssignManager = hasPermission('managers.assign');

  const [problems, setProblems] = useState<CodingProblem[]>([]);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [managers, setManagers] = useState<ManagerAccount[]>([]);

  const [editingProblemId, setEditingProblemId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('Algorithms');
  const [difficulty, setDifficulty] = useState('Medium');
  const [problemMode, setProblemMode] = useState<'code' | 'sql'>('code');
  const [scope, setScope] = useState<'topic' | 'module'>('topic');
  const [courseId, setCourseId] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [selectedLanguages, setSelectedLanguages] = useState<CodingLanguage[]>([
    'c',
    'cpp',
    'java',
    'javascript',
    'python',
  ]);
  const [activeCodeTab, setActiveCodeTab] = useState<CodingLanguage>('python');
  const [starterByLang, setStarterByLang] = useState<Partial<Record<CodingLanguage, string>>>({});
  const [refSolutionByLang, setRefSolutionByLang] = useState<Partial<Record<CodingLanguage, string>>>({});

  const [sqlSchema, setSqlSchema] = useState(DEFAULT_SQL_SCHEMA);
  const [sqlSeed, setSqlSeed] = useState(DEFAULT_SQL_SEED);
  const [description, setDescription] = useState('');
  const [constraints, setConstraints] = useState('Time limit: 3s; Space limit: 256MB');
  const [labMarks, setLabMarks] = useState(20);
  const [solutionExplanation, setSolutionExplanation] = useState('');
  const [testCases, setTestCases] = useState<CodingTestCase[]>([
    { input: '4 5', expected_output: '9', is_hidden: false },
  ]);

  const [managedBy, setManagedBy] = useState('');
  const [copyrightOwner, setCopyrightOwner] = useState('CognifyPath Academic Press');
  const [licenseType, setLicenseType] = useState('Institutional Educational License');
  const [originalityAttested, setOriginalityAttested] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | 'code' | 'sql'>('all');
  const [courseListFilter, setCourseListFilter] = useState('all');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyProblemId, setBusyProblemId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadCourseChildren = useCallback(
    async (cid: string, preserveModuleId?: string, preserveTopicId?: string) => {
      if (!cid) {
        setModules([]);
        setTopics([]);
        setModuleId('');
        setTopicId('');
        return;
      }
      try {
        const [mods, res] = await Promise.all([
          fetchAdminModules(cid).catch(() => []),
          fetchAdminTopicsAndResources(cid),
        ]);
        setModules(mods);
        setTopics(res.topics);
        setModuleId(preserveModuleId !== undefined ? preserveModuleId : mods[0]?.id || '');
        setTopicId(preserveTopicId !== undefined ? preserveTopicId : res.topics[0]?.id || '');
      } catch {
        setModules([]);
        setTopics([]);
        setModuleId('');
        setTopicId('');
      }
    },
    [],
  );

  const resetForm = useCallback(
    (defaultCourseId?: string) => {
      setEditingProblemId(null);
      setTitle('');
      setTopic('Algorithms');
      setDifficulty('Medium');
      setProblemMode('code');
      setScope('topic');
      setSelectedLanguages(['c', 'cpp', 'java', 'javascript', 'python']);
      setActiveCodeTab('python');
      setStarterByLang({});
      setRefSolutionByLang({});
      setSqlSchema(DEFAULT_SQL_SCHEMA);
      setSqlSeed(DEFAULT_SQL_SEED);
      setDescription('');
      setConstraints('Time limit: 3s; Space limit: 256MB');
      setLabMarks(20);
      setSolutionExplanation('');
      setTestCases([{ input: '4 5', expected_output: '9', is_hidden: false }]);
      setCopyrightOwner('CognifyPath Academic Press');
      setLicenseType('Institutional Educational License');
      setOriginalityAttested(true);
      const cid = defaultCourseId ?? courses[0]?._id ?? '';
      setCourseId(cid);
      void loadCourseChildren(cid);
    },
    [courses, loadCourseChildren],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [problemList, courseList, mgrList] = await Promise.all([
        fetchCodingProblems(),
        fetchAdminCourses().catch(() => []),
        fetchAdminManagers().catch(() => []),
      ]);
      setProblems(problemList);
      setCourses(courseList);
      setManagers(mgrList);
      if (courseList[0]?._id) {
        setCourseId(courseList[0]._id);
        await loadCourseChildren(courseList[0]._id);
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to load coding problems.'));
    } finally {
      setLoading(false);
    }
  }, [loadCourseChildren]);

  useEffect(() => {
    load();
  }, [load]);

  const handleModeSwitch = (mode: 'code' | 'sql') => {
    setProblemMode(mode);
    if (mode === 'sql') {
      setSelectedLanguages(['sql']);
      setActiveCodeTab('sql');
      if (!editingProblemId) {
        setTopic('Relational Databases & SQL');
        if (!testCases.length || (testCases.length === 1 && testCases[0].input === '4 5')) {
          setTestCases([
            {
              input: 'SQL: High GPA Scholars',
              expected_output: 'Meera | 9.6\nAarav | 9.2',
              is_hidden: false,
            },
          ]);
        }
      }
    } else {
      const nextLangs: CodingLanguage[] = ['c', 'cpp', 'java', 'javascript', 'python'];
      setSelectedLanguages(nextLangs);
      setActiveCodeTab('python');
      if (!editingProblemId) {
        setTopic('Algorithms');
        if (testCases.length === 1 && testCases[0].input.startsWith('SQL:')) {
          setTestCases([{ input: '4 5', expected_output: '9', is_hidden: false }]);
        }
      }
    }
  };

  const toggleLanguage = (lang: CodingLanguage) => {
    if (problemMode === 'sql') return;
    setSelectedLanguages((prev) => {
      if (prev.includes(lang)) {
        if (prev.length === 1) return prev;
        const filtered = prev.filter((item) => item !== lang);
        if (activeCodeTab === lang) setActiveCodeTab(filtered[0]);
        return filtered;
      }
      setActiveCodeTab(lang);
      return [...prev, lang];
    });
  };

  const handleStartEdit = async (p: CodingProblem) => {
    setError(null);
    setStatusMessage(null);
    setEditingProblemId(p.id);
    const mode: 'code' | 'sql' = p.problem_mode === 'sql' ? 'sql' : 'code';
    const langs: CodingLanguage[] =
      mode === 'sql'
        ? ['sql']
        : p.supported_languages && p.supported_languages.length > 0
          ? p.supported_languages.filter((l) => l !== 'sql')
          : ['python', 'javascript'];

    setTitle(p.title);
    setTopic(p.topic || 'Algorithms');
    setDifficulty(p.difficulty || 'Medium');
    setProblemMode(mode);
    setScope(p.scope === 'module' ? 'module' : 'topic');
    setSelectedLanguages(langs.length > 0 ? langs : ['python']);
    setActiveCodeTab(langs[0] || 'python');
    setStarterByLang({ ...(p.starter_code || {}) });

    if (typeof p.reference_solution === 'string') {
      setRefSolutionByLang({ [langs[0] || 'python']: p.reference_solution });
    } else {
      setRefSolutionByLang({ ...(p.reference_solution || {}) });
    }

    setSqlSchema(p.sql_schema || DEFAULT_SQL_SCHEMA);
    setSqlSeed(p.sql_seed || DEFAULT_SQL_SEED);
    setDescription(p.description || '');
    setConstraints(formatProblemConstraints(p.constraints) || 'Time limit: 3s');
    setLabMarks(p.marks ?? 100);
    setSolutionExplanation(p.solution_explanation || '');
    setTestCases(
      p.test_cases && p.test_cases.length > 0
        ? p.test_cases.map((tc) => ({
            input: tc.input ?? '',
            expected_output: tc.expected_output ?? '',
            is_hidden: Boolean(tc.is_hidden),
          }))
        : [{ input: '', expected_output: '', is_hidden: false }],
    );
    setManagedBy(p.managed_by || '');
    setCopyrightOwner(p.copyright_owner || 'CognifyPath Academic Press');
    setLicenseType(p.license_type || 'Institutional Educational License');
    setOriginalityAttested(p.originality_attested ?? true);

    const cid = p.course_id || '';
    setCourseId(cid);
    await loadCourseChildren(cid, p.module_id || '', p.topic_id || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddTestCase = () => {
    setTestCases((prev) => [
      ...prev,
      { input: '', expected_output: '', is_hidden: prev.length >= 1 },
    ]);
  };

  const handleUpdateTestCase = (index: number, patch: Partial<CodingTestCase>) => {
    setTestCases((prev) => prev.map((tc, i) => (i === index ? { ...tc, ...patch } : tc)));
  };

  const handleRemoveTestCase = (index: number) => {
    setTestCases((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  };

  const handleSaveProblem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    if (!title.trim() || title.trim().length < 3) {
      return setError('Problem title must be at least 3 characters.');
    }
    if (!description.trim() || description.trim().length < 10) {
      return setError('Problem description must be at least 10 characters.');
    }
    const validCases = testCases.filter(
      (tc) => tc.expected_output.trim().length > 0 || tc.input.trim().length > 0,
    );
    if (validCases.length === 0) {
      return setError('Please define at least one test case with expected output.');
    }
    if (!originalityAttested) {
      return setError('Please attest copyright & originality compliance before publishing.');
    }

    const langsToSave: CodingLanguage[] =
      problemMode === 'sql' ? ['sql'] : selectedLanguages;

    const cleanStarter: Partial<Record<CodingLanguage, string>> = {};
    const cleanRefs: Partial<Record<CodingLanguage, string>> = {};
    for (const lang of langsToSave) {
      cleanStarter[lang] = starterByLang[lang] ?? DEFAULT_STARTER[lang];
      const refVal = (refSolutionByLang[lang] || '').trim();
      if (refVal) cleanRefs[lang] = refVal;
    }

    const effectiveTopicId = scope === 'topic' ? topicId || null : null;
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        topic: topic.trim() || 'Algorithms',
        difficulty,
        problem_mode: problemMode,
        scope,
        course_id: courseId || null,
        module_id: moduleId || null,
        topic_id: effectiveTopicId,
        supported_languages: langsToSave,
        sql_schema: problemMode === 'sql' ? sqlSchema : undefined,
        sql_seed: problemMode === 'sql' ? sqlSeed : undefined,
        description: description.trim(),
        constraints: constraints.trim() || 'Time limit: 3s',
        marks: Math.max(10, Math.min(500, labMarks)),
        starter_code: cleanStarter,
        reference_solution: Object.keys(cleanRefs).length > 0 ? cleanRefs : undefined,
        solution_explanation: solutionExplanation.trim() || undefined,
        copyright_owner: copyrightOwner.trim() || undefined,
        license_type: licenseType.trim() || undefined,
        originality_attested: originalityAttested,
        test_cases: validCases.map((tc) => ({
          input: tc.input,
          expected_output: tc.expected_output,
          is_hidden: Boolean(tc.is_hidden),
        })),
      };

      if (editingProblemId) {
        const updated = await updateAdminCodingProblem(editingProblemId, payload);
        setProblems((prev) => prev.map((item) => (item.id === editingProblemId ? updated : item)));
        setStatusMessage(`Updated coding lab "${updated.title}".`);
        resetForm(courseId);
      } else {
        const created = await createAdminCodingProblem({
          ...payload,
          managed_by: managedBy || undefined,
        });
        setProblems((prev) => [created, ...prev]);
        setStatusMessage(`Published coding lab "${created.title}".`);
        resetForm(courseId);
      }
    } catch (err) {
      setError(
        extractApiError(
          err,
          editingProblemId ? 'Failed to update coding problem.' : 'Failed to create coding problem.',
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProblem = async (p: CodingProblem) => {
    setError(null);
    setStatusMessage(null);
    setBusyProblemId(p.id);
    try {
      await deleteAdminCodingProblem(p.id);
      setProblems((prev) => prev.filter((item) => item.id !== p.id));
      if (editingProblemId === p.id) {
        resetForm();
      }
      setStatusMessage(`Deleted coding lab "${p.title}".`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete coding lab.'));
    } finally {
      setBusyProblemId(null);
    }
  };

  const handleReassignManager = async (problemId: string, managerUserId: string) => {
    if (!managerUserId) return;
    setBusyProblemId(problemId);
    setError(null);
    try {
      const updated = await assignAdminCodingManager(problemId, managerUserId);
      setProblems((prev) => prev.map((p) => (p.id === problemId ? updated : p)));
      setStatusMessage(
        `Assigned lab manager: ${updated.manager_name || updated.manager_email}.`,
      );
    } catch (err) {
      setError(extractApiError(err, 'Unable to reassign lab manager.'));
    } finally {
      setBusyProblemId(null);
    }
  };

  const filteredTopicsForModule = moduleId
    ? topics.filter((t) => !t.module_id || t.module_id === moduleId)
    : topics;

  const filteredProblems = problems.filter((p) => {
    if (modeFilter !== 'all' && (p.problem_mode || 'code') !== modeFilter) return false;
    if (courseListFilter !== 'all' && p.course_id !== courseListFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hay = `${p.title} ${p.topic} ${p.course_title || ''} ${p.topic_title || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6">
        <h1 className="font-display text-2xl font-bold">Coding &amp; Database Lab Management</h1>
        <p className="text-sm ui-text-secondary mt-1">
          Author and edit multi-language challenges (C, C++, Java, JS, Python, React) and interactive
          SQL database labs with multiple visible/hidden test cases and module/topic links.
        </p>
      </section>

      {error && (
        <div
          role="alert"
          className="surface-card rounded-xl p-4 text-xs text-red-400 border border-red-800 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="surface-card rounded-xl p-4 text-xs text-emerald-400 border border-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <form
          onSubmit={handleSaveProblem}
          className="xl:col-span-6 surface-card rounded-2xl p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              {editingProblemId ? (
                <>
                  <Pencil className="w-4 h-4 ui-text-cyan" />
                  <span>Edit Coding / SQL Lab</span>
                </>
              ) : (
                <span>Create Coding / SQL Lab</span>
              )}
            </h2>
            {editingProblemId && (
              <button
                type="button"
                onClick={() => resetForm()}
                className="ui-btn-outline px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Edit</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleModeSwitch('code')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 ${
                problemMode === 'code' ? 'admin-coding__lang-btn--active' : 'admin-coding__lang-btn'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Programming Lab</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('sql')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 ${
                problemMode === 'sql' ? 'admin-coding__lang-btn--active' : 'admin-coding__lang-btn'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>SQL Database Lab</span>
            </button>
          </div>

          <input
            aria-label="Problem title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Problem title (min 3 chars)"
            className="ui-field w-full px-3.5 py-2.5 rounded-xl text-sm outline-none"
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              aria-label="Linked course"
              value={courseId}
              onChange={(e) => {
                setCourseId(e.target.value);
                void loadCourseChildren(e.target.value);
              }}
              className="ui-field w-full px-3.5 py-2.5 rounded-xl text-sm outline-none"
            >
              <option value="">Standalone (No Course)</option>
              {courses.map((c) => (
                <option key={c._id} value={c._id}>
                  Course: {c.title}
                </option>
              ))}
            </select>

            <select
              aria-label="Lab scope"
              value={scope}
              onChange={(e) => setScope(e.target.value as 'topic' | 'module')}
              className="ui-field w-full px-3.5 py-2.5 rounded-xl text-sm outline-none"
            >
              <option value="topic">Scope: Topic Activity</option>
              <option value="module">Scope: Module Checkpoint</option>
            </select>
          </div>

          {courseId && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                aria-label="Linked module"
                value={moduleId}
                onChange={(e) => {
                  const nextMid = e.target.value;
                  setModuleId(nextMid);
                  const firstTopic = topics.find((t) => !nextMid || t.module_id === nextMid);
                  setTopicId(firstTopic?.id || '');
                }}
                className="ui-field w-full px-3.5 py-2.5 rounded-xl text-sm outline-none"
              >
                <option value="">Any / Unassigned Module</option>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    Module {m.order}: {m.title}
                  </option>
                ))}
              </select>

              {scope === 'topic' && (
                <select
                  aria-label="Linked topic"
                  value={topicId}
                  onChange={(e) => setTopicId(e.target.value)}
                  className="ui-field w-full px-3.5 py-2.5 rounded-xl text-sm outline-none"
                >
                  <option value="">No Specific Topic</option>
                  {filteredTopicsForModule.map((t) => (
                    <option key={t.id} value={t.id}>
                      Topic: {t.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              aria-label="Topic label"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Topic tag (e.g. Arrays)"
              className="ui-field w-full px-3.5 py-2.5 rounded-xl text-sm outline-none"
              required
            />
            <select
              aria-label="Difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="ui-field w-full px-3.5 py-2.5 rounded-xl text-sm outline-none"
            >
              {['Easy', 'Medium', 'Hard'].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <input
              aria-label="Lab marks"
              type="number"
              min={10}
              max={500}
              value={labMarks}
              onChange={(e) => setLabMarks(Math.max(10, Number(e.target.value) || 10))}
              placeholder="Marks"
              className="ui-field w-full px-3.5 py-2.5 rounded-xl text-sm outline-none font-mono-tabular"
            />
          </div>

          <div>
            <div className="text-xs font-semibold ui-text-muted mb-1.5">
              Supported Execution Runtimes
            </div>
            {problemMode === 'sql' ? (
              <div className="surface-subtle rounded-lg px-3 py-2 text-xs ui-text-cyan font-semibold inline-flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5" />
                <span>SQL (SQLite3 Sandbox Engine)</span>
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {CODE_LANGUAGES.map((lang) => {
                  const active = selectedLanguages.includes(lang.id);
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => toggleLanguage(lang.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        active ? 'admin-coding__lang-btn--active' : 'admin-coding__lang-btn'
                      }`}
                    >
                      {lang.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <textarea
            aria-label="Problem statement"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Problem description and input/output specification (min 10 chars)..."
            className="ui-field w-full px-3.5 py-2.5 rounded-xl text-sm outline-none"
            required
          />

          <input
            aria-label="Problem constraints"
            value={constraints}
            onChange={(e) => setConstraints(e.target.value)}
            placeholder="Constraints (e.g. 1 <= N <= 10^5; Time limit: 3s)"
            className="ui-field w-full px-3.5 py-2.5 rounded-xl text-xs font-mono-tabular outline-none"
          />

          {problemMode === 'sql' && (
            <div className="space-y-2 surface-subtle rounded-xl p-3">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 ui-text-cyan" />
                <span>SQL Schema &amp; Seed Dataset</span>
              </div>
              <textarea
                aria-label="SQL CREATE TABLE schema"
                value={sqlSchema}
                onChange={(e) => setSqlSchema(e.target.value)}
                rows={4}
                placeholder="CREATE TABLE ..."
                className="ui-field w-full px-3 py-2 rounded-lg font-mono-tabular text-xs outline-none"
              />
              <textarea
                aria-label="SQL seed INSERT statements"
                value={sqlSeed}
                onChange={(e) => setSqlSeed(e.target.value)}
                rows={3}
                placeholder="INSERT INTO ..."
                className="ui-field w-full px-3 py-2 rounded-lg font-mono-tabular text-xs outline-none"
              />
            </div>
          )}

          {/* Starter code & optional reference solution per language */}
          <div className="surface-subtle rounded-xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold">Starter Template &amp; Reference Solution</span>
              <div className="flex flex-wrap gap-1">
                {selectedLanguages.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setActiveCodeTab(lang)}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                      activeCodeTab === lang ? 'admin-coding__lang-btn--active' : 'admin-coding__lang-btn'
                    }`}
                  >
                    {lang.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] ui-text-muted">
                <span>Starter Code ({activeCodeTab.toUpperCase()})</span>
                <button
                  type="button"
                  onClick={() =>
                    setStarterByLang((prev) => ({
                      ...prev,
                      [activeCodeTab]: DEFAULT_STARTER[activeCodeTab],
                    }))
                  }
                  className="hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Default</span>
                </button>
              </div>
              <textarea
                aria-label={`Starter code for ${activeCodeTab}`}
                value={starterByLang[activeCodeTab] ?? DEFAULT_STARTER[activeCodeTab]}
                onChange={(e) =>
                  setStarterByLang((prev) => ({ ...prev, [activeCodeTab]: e.target.value }))
                }
                rows={4}
                spellCheck={false}
                className="ui-field w-full px-3 py-2 rounded-lg font-mono-tabular text-xs outline-none"
              />
            </div>

            <div className="space-y-1">
              <div className="text-[11px] ui-text-muted">
                Reference Solution ({activeCodeTab.toUpperCase()}, shown after submission)
              </div>
              <textarea
                aria-label={`Reference solution for ${activeCodeTab}`}
                value={refSolutionByLang[activeCodeTab] ?? ''}
                onChange={(e) =>
                  setRefSolutionByLang((prev) => ({ ...prev, [activeCodeTab]: e.target.value }))
                }
                rows={3}
                spellCheck={false}
                placeholder={`Optional working ${activeCodeTab.toUpperCase()} solution...`}
                className="ui-field w-full px-3 py-2 rounded-lg font-mono-tabular text-xs outline-none"
              />
            </div>

            <input
              aria-label="Solution explanation"
              value={solutionExplanation}
              onChange={(e) => setSolutionExplanation(e.target.value)}
              placeholder="Solution complexity / approach explanation..."
              className="ui-field w-full px-3 py-2 rounded-lg text-xs outline-none"
            />
          </div>

          {/* Multi-Test-Case Builder (Visible + Hidden) */}
          <div className="surface-subtle rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">
                Test Cases ({testCases.length} ·{' '}
                {testCases.filter((tc) => tc.is_hidden).length} hidden)
              </span>
              <button
                type="button"
                onClick={handleAddTestCase}
                className="ui-btn-outline px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add Test Case</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {testCases.map((tc, idx) => (
                <div key={idx} className="surface-card rounded-lg p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold">Case #{idx + 1}</span>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1 cursor-pointer ui-text-secondary">
                        <input
                          type="checkbox"
                          checked={Boolean(tc.is_hidden)}
                          onChange={(e) =>
                            handleUpdateTestCase(idx, { is_hidden: e.target.checked })
                          }
                        />
                        {tc.is_hidden ? (
                          <span className="inline-flex items-center gap-1 text-amber-300">
                            <EyeOff className="w-3 h-3" /> Hidden
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Eye className="w-3 h-3" /> Visible
                          </span>
                        )}
                      </label>
                      {testCases.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveTestCase(idx)}
                          aria-label={`Remove test case ${idx + 1}`}
                          className="text-red-400 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <textarea
                      aria-label={`Test case ${idx + 1} input`}
                      value={tc.input}
                      onChange={(e) => handleUpdateTestCase(idx, { input: e.target.value })}
                      rows={2}
                      placeholder={problemMode === 'sql' ? 'Dataset label / note' : 'stdin input'}
                      className="ui-field w-full px-2.5 py-1.5 rounded-lg font-mono-tabular text-xs outline-none"
                    />
                    <textarea
                      aria-label={`Test case ${idx + 1} expected output`}
                      value={tc.expected_output}
                      onChange={(e) =>
                        handleUpdateTestCase(idx, { expected_output: e.target.value })
                      }
                      rows={2}
                      placeholder={
                        problemMode === 'sql'
                          ? 'Expected rows (col1 | col2 per line)'
                          : 'Expected stdout'
                      }
                      className="ui-field w-full px-2.5 py-1.5 rounded-lg font-mono-tabular text-xs outline-none"
                      required
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="surface-subtle rounded-xl p-3 space-y-2.5">
            {canAssignManager && managers.length > 0 && !editingProblemId && (
              <select
                aria-label="Lab manager"
                value={managedBy}
                onChange={(e) => setManagedBy(e.target.value)}
                className="ui-field w-full px-3 py-2 rounded-lg text-xs outline-none"
              >
                <option value="">Managed by: Current Account (Default)</option>
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name} ({m.role})
                  </option>
                ))}
              </select>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                aria-label="Lab copyright holder"
                value={copyrightOwner}
                onChange={(e) => setCopyrightOwner(e.target.value)}
                placeholder="Copyright holder"
                className="ui-field w-full px-3 py-2 rounded-lg text-xs outline-none"
              />
              <input
                aria-label="Lab license type"
                value={licenseType}
                onChange={(e) => setLicenseType(e.target.value)}
                placeholder="License"
                className="ui-field w-full px-3 py-2 rounded-lg text-xs outline-none"
              />
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={originalityAttested}
                onChange={(e) => setOriginalityAttested(e.target.checked)}
              />
              <span className="flex items-center gap-1 ui-text-secondary">
                <Scale className="w-3.5 h-3.5" /> Originality Attested &amp; Licensed Problem Set
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="gradient-accent-btn px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {editingProblemId ? <CheckCircle2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>
              {saving
                ? 'Saving...'
                : editingProblemId
                  ? 'Update Coding Lab'
                  : 'Publish Coding Lab'}
            </span>
          </button>
        </form>

        <section className="xl:col-span-6 surface-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold">
              Published Coding &amp; SQL Labs ({filteredProblems.length})
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="relative sm:col-span-1">
              <Search className="w-3.5 h-3.5 ui-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                aria-label="Search coding labs"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search labs..."
                className="ui-field w-full pl-8 pr-3 py-1.5 rounded-lg text-xs outline-none"
              />
            </div>
            <select
              aria-label="Filter labs by mode"
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value as 'all' | 'code' | 'sql')}
              className="ui-field px-2.5 py-1.5 rounded-lg text-xs outline-none"
            >
              <option value="all">All Modes</option>
              <option value="code">Programming</option>
              <option value="sql">SQL Database</option>
            </select>
            <select
              aria-label="Filter labs by course"
              value={courseListFilter}
              onChange={(e) => setCourseListFilter(e.target.value)}
              className="ui-field px-2.5 py-1.5 rounded-lg text-xs outline-none"
            >
              <option value="all">All Courses</option>
              {courses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="h-48 surface-subtle rounded-xl animate-pulse" />
          ) : filteredProblems.length === 0 ? (
            <div className="surface-subtle rounded-xl p-6 text-center text-xs ui-text-muted">
              No coding labs match the active filter.
            </div>
          ) : (
            <div className="admin-coding__list">
              {filteredProblems.map((p) => {
                const isEditingThis = editingProblemId === p.id;
                const tcList = p.test_cases || [];
                const hiddenCount =
                  p.hidden_cases_count ?? tcList.filter((tc) => tc.is_hidden).length;
                return (
                  <div
                    key={p.id}
                    className={`py-3 flex flex-col gap-2 ${
                      isEditingThis ? 'rounded-xl px-2.5 border border-[var(--accent-primary)]' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold flex flex-wrap items-center gap-2">
                          <span>{p.title}</span>
                          <span className="text-[10px] font-mono-tabular uppercase px-1.5 py-0.5 rounded surface-subtle">
                            {p.problem_mode === 'sql' ? 'SQL DB' : 'CODE'}
                          </span>
                          {p.scope === 'module' && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded surface-subtle ui-text-accent">
                              Module Checkpoint
                            </span>
                          )}
                          <span className="text-[10px] font-mono-tabular ui-text-muted">
                            {p.marks ?? 100} pts
                          </span>
                        </div>
                        <div className="text-xs ui-text-muted">
                          {p.topic} · {p.difficulty} · {tcList.length} cases
                          {hiddenCount > 0 ? ` (${hiddenCount} hidden)` : ''} ·{' '}
                          {(p.supported_languages || ['python']).join(', ')}
                          {p.course_title ? ` · Course: ${p.course_title}` : ''}
                        </div>
                        <div className="text-[11px] ui-text-muted mt-0.5">
                          Manager: {p.manager_name || 'System'} · ©{' '}
                          {p.copyright_owner || 'CognifyPath Press'}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(p)}
                          aria-label={`Edit ${p.title}`}
                          className="ui-btn-outline px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>

                        {canAssignManager && managers.length > 0 ? (
                          <select
                            aria-label={`Assign manager for ${p.title}`}
                            value={p.managed_by || ''}
                            disabled={busyProblemId === p.id}
                            onChange={(e) => handleReassignManager(p.id, e.target.value)}
                            className="ui-field px-2 py-1 rounded-lg text-[11px] outline-none"
                          >
                            <option value="">Reassign...</option>
                            {managers.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.full_name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[11px] ui-text-muted flex items-center gap-1">
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Scoped</span>
                          </span>
                        )}

                        <button
                          type="button"
                          disabled={busyProblemId === p.id}
                          onClick={() => handleDeleteProblem(p)}
                          aria-label={`Delete ${p.title}`}
                          className="ui-text-muted hover:text-red-400 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
