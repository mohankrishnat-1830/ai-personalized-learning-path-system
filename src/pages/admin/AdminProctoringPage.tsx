import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Unlock,
  X,
} from 'lucide-react';
import {
  downloadAdminProctoringReport,
  fetchAdminProctoringEvents,
  fetchAdminProctoringSessions,
  reviewAdminProctoringSession,
  unlockAdminProctoringSession,
  updateAdminProctoringPolicy,
} from '../../api/practiceApi';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import type {
  ProctoringEvent,
  ProctoringPolicyConfig,
  ProctoringSession,
} from '../../types/auth';
import { formatDateTime } from '../../utils/validation';
import { formatViolationLabel, getSecurityIndicatorMeta } from '../../utils/proctoring';
import './AdminProctoringPage.css';

const STATUS_TABS = [
  { key: 'all', label: 'All Sessions' },
  { key: 'active', label: 'Active' },
  { key: 'flagged_terminated', label: 'Flagged & Locked' },
  { key: 'completed', label: 'Completed' },
  { key: 'cleared_by_admin', label: 'Approved' },
  { key: 'invalidated_by_admin', label: 'Invalidated' },
] as const;

const TYPE_OPTIONS = [
  { key: 'all', label: 'All Assessments' },
  { key: 'ai_interview', label: 'AI Interview' },
  { key: 'mock_test', label: 'Mock Test' },
  { key: 'quiz', label: 'Course Quiz' },
  { key: 'coding_lab', label: 'Coding Exam' },
] as const;

export function AdminProctoringPage() {
  const { hasPermission } = useAuth();
  const canOverride = hasPermission('proctoring.override');

  const [sessions, setSessions] = useState<ProctoringSession[]>([]);
  const [summary, setSummary] = useState({
    total_monitored: 0,
    active_now: 0,
    flagged_terminated: 0,
    clean_completed: 0,
    pending_appeals: 0,
    high_risk_count: 0,
    suspicious_count: 0,
    avg_integrity_score: 100,
  });

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [riskFilter, setRiskFilter] = useState<string>('all');
  const [appealFilter, setAppealFilter] = useState<string>('all');
  const [violationFilter, setViolationFilter] = useState<string>('all');
  const [studentQuery, setStudentQuery] = useState<string>('');

  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyDraft, setPolicyDraft] = useState<ProctoringPolicyConfig>({
    proctoring_max_violations: 3,
    enforce_proctoring: true,
    require_camera_mic_proctoring: true,
    auto_terminate_on_critical: true,
    evidence_retention_days: 30,
    allow_student_appeals: true,
    privacy_policy_version: '2026.1',
  });
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [selectedSession, setSelectedSession] = useState<ProctoringSession | null>(null);
  const [events, setEvents] = useState<ProctoringEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');
  const [allowRetake, setAllowRetake] = useState(true);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'json' | null>(null);
  const reviewPanelRef = useRef<HTMLElement | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminProctoringSessions({
        status: statusFilter,
        assessment_type: typeFilter,
        risk_level: riskFilter !== 'all' ? riskFilter : undefined,
        appeal_status: appealFilter !== 'all' ? appealFilter : undefined,
        violation_type: violationFilter !== 'all' ? violationFilter : undefined,
        student: studentQuery.trim() || undefined,
      });
      setSessions(data.sessions);
      setSummary({
        total_monitored: data.summary.total_monitored,
        active_now: data.summary.active_now,
        flagged_terminated: data.summary.flagged_terminated,
        clean_completed: data.summary.clean_completed,
        pending_appeals: data.summary.pending_appeals ?? 0,
        high_risk_count: data.summary.high_risk_count ?? 0,
        suspicious_count: data.summary.suspicious_count ?? 0,
        avg_integrity_score: data.summary.avg_integrity_score ?? 100,
      });
      if (data.policy) {
        setPolicyDraft(data.policy);
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to load proctoring telemetry.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, riskFilter, appealFilter, violationFilter, studentQuery]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleInspectTimeline = async (sess: ProctoringSession) => {
    setSelectedSession(sess);
    setFeedback(null);
    window.setTimeout(() => {
      reviewPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    setReviewNotes(sess.review_notes || '');
    setAllowRetake(sess.allow_retake ?? true);
    setLoadingEvents(true);
    setEvents([]);
    try {
      const evs = await fetchAdminProctoringEvents(sess.id);
      setEvents(evs);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load session event timeline.'));
    } finally {
      setLoadingEvents(false);
    }
  };

  const handleReviewDecision = async (decision: 'approve' | 'invalidate') => {
    if (!selectedSession || !canOverride) return;
    setReviewingId(selectedSession.id);
    setError(null);
    setFeedback(null);
    try {
      const updated = await reviewAdminProctoringSession(selectedSession.id, {
        decision,
        allow_retake: decision === 'invalidate' ? allowRetake : false,
        review_notes: reviewNotes.trim(),
      });
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setSelectedSession(updated);
      setFeedback(
        decision === 'approve'
          ? `Approved result and cleared flags for ${updated.student_name || 'student'}.`
          : `Invalidated result for ${updated.student_name || 'student'}${allowRetake ? ' (retake permitted)' : ''}.`,
      );
      await loadSessions();
    } catch (err) {
      setError(extractApiError(err, 'Failed to apply admin integrity decision.'));
    } finally {
      setReviewingId(null);
    }
  };

  const handleUnlock = async (sess: ProctoringSession) => {
    if (!canOverride) return;
    setUnlockingId(sess.id);
    setError(null);
    setFeedback(null);
    try {
      const updated = await unlockAdminProctoringSession(sess.id);
      setSessions((prev) => prev.map((s) => (s.id === sess.id ? updated : s)));
      if (selectedSession?.id === sess.id) {
        setSelectedSession(updated);
      }
      setFeedback(`Proctoring lock cleared for ${sess.student_name || sess.student_email || 'student'}.`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to unlock proctoring session.'));
    } finally {
      setUnlockingId(null);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canOverride) return;
    setSavingPolicy(true);
    setError(null);
    setFeedback(null);
    try {
      const saved = await updateAdminProctoringPolicy(policyDraft);
      setPolicyDraft(saved);
      setFeedback('Proctoring enforcement policy & thresholds updated in MongoDB.');
      setPolicyOpen(false);
    } catch (err) {
      setError(extractApiError(err, 'Failed to update proctoring policy.'));
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleDownloadReport = async (format: 'csv' | 'json') => {
    setExportingFormat(format);
    setError(null);
    try {
      const blob = await downloadAdminProctoringReport(format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cognifypath-proctoring-report.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(extractApiError(err, `Failed to export ${format.toUpperCase()} integrity report.`));
    } finally {
      setExportingFormat(null);
    }
  };

  const renderStatusText = (sess: ProctoringSession) => {
    if (sess.status === 'invalidated_by_admin') {
      return (
        <span className="inline-flex items-center gap-1.5 text-red-400 font-semibold">
          <ShieldX className="w-3.5 h-3.5 shrink-0" />
          <span>Invalidated</span>
        </span>
      );
    }
    if (sess.status === 'flagged_terminated' || sess.locked) {
      return (
        <span className="inline-flex items-center gap-1.5 text-red-400 font-semibold">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span>Flagged &amp; Locked</span>
        </span>
      );
    }
    if (sess.status === 'cleared_by_admin') {
      return (
        <span className="inline-flex items-center gap-1.5 font-semibold ui-text-accent">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Admin Approved</span>
        </span>
      );
    }
    if (sess.status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Completed Clean</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-amber-400 font-semibold">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>Monitoring Active</span>
      </span>
    );
  };

  const renderRiskBadge = (sess: ProctoringSession) => {
    const meta = getSecurityIndicatorMeta(
      sess.integrity_score ?? 100,
      sess.violation_count ?? 0,
      sess.max_violations ?? policyDraft.proctoring_max_violations ?? 3,
      Boolean(sess.locked),
    );
    const resolvedRisk =
      sess.risk_classification === 'High Risk' || meta.tier === 'red'
        ? 'high'
        : sess.risk_classification === 'Suspicious' || meta.tier === 'yellow'
          ? 'suspicious'
          : 'normal';
    const toneClass =
      resolvedRisk === 'high'
        ? 'admin-proctoring__risk--high'
        : resolvedRisk === 'suspicious'
          ? 'admin-proctoring__risk--suspicious'
          : 'admin-proctoring__risk--normal';
    const label = sess.risk_classification || meta.riskLabel;
    return <span className={`admin-proctoring__risk ${toneClass}`}>{label}</span>;
  };

  return (
    <div className="space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Integrity Governance · AI Monitoring, Appeals &amp; Evidence Review</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            Assessment Proctoring Console
          </h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Review AI risk classifications, inspect flagged-only evidence frames, resolve student appeals, and enforce examination policies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canOverride && (
            <button
              type="button"
              onClick={() => setPolicyOpen((p) => !p)}
              className="ui-btn-outline px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Policy Settings</span>
            </button>
          )}
          <button
            type="button"
            disabled={exportingFormat !== null}
            onClick={() => handleDownloadReport('csv')}
            className="ui-btn-outline px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingFormat === 'csv' ? 'Exporting...' : 'CSV'}</span>
          </button>
          <button
            type="button"
            disabled={exportingFormat !== null}
            onClick={() => handleDownloadReport('json')}
            className="ui-btn-outline px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingFormat === 'json' ? 'Exporting...' : 'JSON'}</span>
          </button>
          <button
            type="button"
            onClick={loadSessions}
            className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="surface-card rounded-2xl p-4">
          <div className="text-[11px] font-medium ui-text-muted">Total Monitored</div>
          <div className="font-mono-tabular text-xl font-bold mt-1.5">{summary.total_monitored}</div>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <div className="text-[11px] font-medium ui-text-muted">Active Now</div>
          <div className="font-mono-tabular text-xl font-bold mt-1.5 ui-text-accent">
            {summary.active_now}
          </div>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <div className="text-[11px] font-medium ui-text-muted">Flagged &amp; Locked</div>
          <div className="font-mono-tabular text-xl font-bold mt-1.5 text-red-400">
            {summary.flagged_terminated}
          </div>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <div className="text-[11px] font-medium ui-text-muted">High Risk</div>
          <div className="font-mono-tabular text-xl font-bold mt-1.5 text-amber-400">
            {summary.high_risk_count}
          </div>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <div className="text-[11px] font-medium ui-text-muted">Pending Appeals</div>
          <div className="font-mono-tabular text-xl font-bold mt-1.5 ui-text-accent">
            {summary.pending_appeals}
          </div>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <div className="text-[11px] font-medium ui-text-muted">Avg Integrity</div>
          <div className="font-mono-tabular text-xl font-bold mt-1.5 text-emerald-400">
            {summary.avg_integrity_score}%
          </div>
        </div>
      </div>

      {policyOpen && canOverride && (
        <form onSubmit={handleSavePolicy} className="surface-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold">
              Institutional Proctoring Policy &amp; Thresholds
            </h2>
            <button
              type="button"
              onClick={() => setPolicyOpen(false)}
              className="ui-btn-outline p-1.5 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <label className="space-y-1">
              <span className="font-semibold block">Max Violations Before Lock</span>
              <input
                type="number"
                min={1}
                max={10}
                value={policyDraft.proctoring_max_violations}
                onChange={(e) =>
                  setPolicyDraft((p) => ({
                    ...p,
                    proctoring_max_violations: Math.max(1, Number(e.target.value) || 3),
                  }))
                }
                className="ui-field w-full px-3 py-2 rounded-lg font-mono-tabular outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold block">Evidence Retention (Days)</span>
              <input
                type="number"
                min={7}
                max={365}
                value={policyDraft.evidence_retention_days}
                onChange={(e) =>
                  setPolicyDraft((p) => ({
                    ...p,
                    evidence_retention_days: Math.max(7, Number(e.target.value) || 30),
                  }))
                }
                className="ui-field w-full px-3 py-2 rounded-lg font-mono-tabular outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold block">Privacy Policy Version</span>
              <input
                type="text"
                value={policyDraft.privacy_policy_version}
                onChange={(e) =>
                  setPolicyDraft((p) => ({ ...p, privacy_policy_version: e.target.value }))
                }
                className="ui-field w-full px-3 py-2 rounded-lg font-mono-tabular outline-none"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-5 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={policyDraft.require_camera_mic_proctoring}
                onChange={(e) =>
                  setPolicyDraft((p) => ({ ...p, require_camera_mic_proctoring: e.target.checked }))
                }
                className="accent-blue-600"
              />
              <span>Mandatory Camera &amp; Mic Verification</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={policyDraft.auto_terminate_on_critical}
                onChange={(e) =>
                  setPolicyDraft((p) => ({ ...p, auto_terminate_on_critical: e.target.checked }))
                }
                className="accent-blue-600"
              />
              <span>Auto-Terminate on Critical Violations</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={policyDraft.allow_student_appeals}
                onChange={(e) =>
                  setPolicyDraft((p) => ({ ...p, allow_student_appeals: e.target.checked }))
                }
                className="accent-blue-600"
              />
              <span>Allow Student Integrity Appeals</span>
            </label>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPolicy}
              className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingPolicy ? 'Saving Policy...' : 'Save Proctoring Policy'}
            </button>
          </div>
        </form>
      )}

      {error && (
        <div role="alert" className="p-4 rounded-xl border border-red-800 bg-red-950/50 text-red-200 text-sm">
          {error}
        </div>
      )}

      {feedback && (
        <div className="p-4 rounded-xl border border-emerald-800 bg-emerald-950/50 text-emerald-200 text-sm flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="surface-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="admin-proctoring__tabs flex flex-wrap items-center gap-1 p-1 rounded-xl">
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`admin-proctoring__tab px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active ? 'admin-proctoring__tab--active' : ''
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ui-text-muted pointer-events-none" />
            <input
              type="search"
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
              placeholder="Search student or email..."
              aria-label="Search student"
              className="ui-field w-full pl-8 pr-3 py-2 rounded-lg text-xs outline-none"
            />
          </div>
          <select
            aria-label="Assessment Type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="ui-field px-3 py-2 rounded-lg text-xs font-semibold outline-none"
          >
            {TYPE_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Risk Level Filter"
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            className="ui-field px-3 py-2 rounded-lg text-xs font-semibold outline-none"
          >
            <option value="all">All Risk Levels</option>
            <option value="Normal">Normal</option>
            <option value="Suspicious">Suspicious</option>
            <option value="High Risk">High Risk</option>
          </select>
          <select
            aria-label="Appeal Status Filter"
            value={appealFilter}
            onChange={(e) => setAppealFilter(e.target.value)}
            className="ui-field px-3 py-2 rounded-lg text-xs font-semibold outline-none"
          >
            <option value="all">All Appeals</option>
            <option value="pending">Pending Appeal</option>
            <option value="approved">Appeal Approved</option>
            <option value="rejected">Appeal Rejected</option>
          </select>
          <select
            aria-label="Violation Type Filter"
            value={violationFilter}
            onChange={(e) => setViolationFilter(e.target.value)}
            className="ui-field px-3 py-2 rounded-lg text-xs font-semibold outline-none"
          >
            <option value="all">All Violations</option>
            <option value="no_face_detected">No Face Detected</option>
            <option value="multiple_faces_detected">Multiple Faces</option>
            <option value="looking_away">Looking Away</option>
            <option value="mobile_phone_detected">Mobile Phone Detected</option>
            <option value="tab_switch">Tab Switch</option>
            <option value="copy_paste_attempt">Copy / Paste Attempt</option>
            <option value="devtools_attempt">DevTools Shortcut</option>
          </select>
        </div>
      </div>

      <div className="surface-card rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm ui-text-muted">
            Loading monitored proctoring sessions...
          </div>
        ) : sessions.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 mx-auto opacity-50" />
            <div className="text-sm font-semibold">No proctoring sessions match this filter</div>
            <p className="text-xs ui-text-muted">
              Monitored student assessments appear here in real time once started.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="ui-table-head">
                  <th className="py-3 pl-4 pr-3 font-semibold">Candidate</th>
                  <th className="py-3 px-3 font-semibold">Assessment</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">AI Risk</th>
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Violations</th>
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Integrity</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Status</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Started</th>
                  <th className="py-3 pl-3 pr-4 font-semibold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((sess) => (
                  <tr key={sess.id} className="ui-row-divider transition-colors">
                    <td className="py-3 pl-4 pr-3">
                      <div className="font-semibold">{sess.student_name || 'Student'}</div>
                      <div className="text-[11px] ui-text-muted">{sess.student_email}</div>
                    </td>
                    <td className="py-3 px-3 max-w-[230px]">
                      <div className="font-medium truncate" title={sess.assessment_title}>
                        {sess.assessment_title}
                      </div>
                      <div className="text-[11px] truncate ui-text-muted">
                        {sess.assessment_type.replace('_', ' ')}
                        {sess.camera_verified ? ' · Camera' : ''}
                        {sess.appeal?.status === 'pending' ? ' · Appeal Pending' : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">{renderRiskBadge(sess)}</td>
                    <td className="py-3 px-3 text-right font-mono-tabular font-semibold whitespace-nowrap">
                      {sess.violation_count} / {sess.max_violations}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular font-semibold whitespace-nowrap">
                      {sess.integrity_score}%
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">{renderStatusText(sess)}</td>
                    <td className="py-3 px-3 font-mono-tabular whitespace-nowrap ui-text-muted">
                      {formatDateTime(sess.started_at)}
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Inspect event timeline"
                          onClick={() => handleInspectTimeline(sess)}
                          className="ui-btn-outline px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Review</span>
                        </button>
                        {sess.locked && canOverride && (
                          <button
                            type="button"
                            disabled={unlockingId === sess.id}
                            onClick={() => handleUnlock(sess)}
                            className="gradient-accent-btn px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>{unlockingId === sess.id ? 'Clearing...' : 'Unlock'}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedSession && (
        <section ref={reviewPanelRef} className="surface-card rounded-2xl p-6 space-y-5 scroll-mt-24">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold ui-text-accent">
                <span>Incident Review Drawer · Session {selectedSession.id.slice(-8)}</span>
                {renderRiskBadge(selectedSession)}
              </div>
              <h2 className="font-display text-lg font-bold mt-1">
                {selectedSession.student_name || selectedSession.student_email} — {selectedSession.assessment_title}
              </h2>
              <p className="text-xs mt-0.5 ui-text-muted">
                Integrity Score {selectedSession.integrity_score}% · Violations {selectedSession.violation_count}/
                {selectedSession.max_violations} · Anomaly Score {selectedSession.anomaly_score ?? 0}% · Engine{' '}
                {selectedSession.ai_engine_mode || 'opencv'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedSession(null)}
              aria-label="Close event timeline"
              className="ui-btn-outline p-1.5 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {selectedSession.integrity_breakdown && (
            <div className="surface-subtle rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="ui-text-muted">Confirmed Violations</div>
                <div className="font-mono-tabular font-bold mt-0.5">
                  {selectedSession.integrity_breakdown.confirmed_violations}
                </div>
              </div>
              <div>
                <div className="ui-text-muted">Suspicious Events</div>
                <div className="font-mono-tabular font-bold mt-0.5">
                  {selectedSession.integrity_breakdown.suspicious_events}
                </div>
              </div>
              <div>
                <div className="ui-text-muted">Technical Interruptions</div>
                <div className="font-mono-tabular font-bold mt-0.5">
                  {selectedSession.integrity_breakdown.technical_interruptions}
                </div>
              </div>
              <div>
                <div className="ui-text-muted">Recommendation</div>
                <div className="font-semibold mt-0.5">
                  {selectedSession.integrity_breakdown.recommendation || 'Review timeline'}
                </div>
              </div>
            </div>
          )}

          {selectedSession.appeal && (
            <div className="surface-subtle rounded-xl p-4 space-y-1.5 text-xs border border-amber-800/50">
              <div className="font-semibold text-amber-400">
                Student Integrity Appeal · Status: {selectedSession.appeal.status}
              </div>
              <p className="ui-text-primary">{selectedSession.appeal.reason}</p>
              <div className="ui-text-muted font-mono-tabular text-[11px]">
                Submitted {formatDateTime(selectedSession.appeal.submitted_at)}
              </div>
            </div>
          )}

          {canOverride ? (
            <div className="surface-subtle rounded-xl p-4 space-y-3">
              <div className="text-xs font-bold">Administrative Integrity Decision</div>
              <textarea
                rows={2}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Document formal decision notes for audit logs and student appeal outcome..."
                className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowRetake}
                    onChange={(e) => setAllowRetake(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>Permit student retake if invalidated</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={reviewingId === selectedSession.id}
                    onClick={() => handleReviewDecision('approve')}
                    className="gradient-accent-btn px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve Result &amp; Clear Flag</span>
                  </button>
                  <button
                    type="button"
                    disabled={reviewingId === selectedSession.id}
                    onClick={() => handleReviewDecision('invalidate')}
                    className="ui-btn-outline px-3.5 py-2 rounded-lg text-xs font-semibold text-red-400 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <ShieldX className="w-3.5 h-3.5" />
                    <span>Invalidate Result</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="surface-subtle rounded-xl p-4 text-xs ui-text-muted">
              Your role can inspect this session but lacks the <code>proctoring.override</code> permission required to
              approve or invalidate results. Ask a Program Administrator to grant it under RBAC &amp; Security.
            </div>
          )}

          <div>
            <h3 className="text-xs font-semibold mb-2 ui-text-muted">
              Violation Timeline &amp; Flagged-Only Evidence Snapshots
            </h3>
            {loadingEvents ? (
              <div className="text-xs py-4 ui-text-muted">
                Loading proctoring event timeline...
              </div>
            ) : events.length === 0 ? (
              <div className="text-xs py-4 ui-text-muted">
                Zero restriction violations recorded for this assessment session.
              </div>
            ) : (
              <div className="admin-proctoring__events rounded-xl overflow-hidden">
                {events.map((ev) => (
                  <div
                    key={ev.id || ev._id || `${ev.event_type}_${ev.created_at}`}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 text-xs"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          ev.counts_as_violation ? 'text-amber-400' : 'ui-text-muted'
                        }`}
                      />
                      <div className="space-y-1">
                        <div className="font-semibold flex flex-wrap items-center gap-2">
                          <span>{formatViolationLabel(ev.event_type)}</span>
                          {typeof ev.ai_confidence === 'number' && (
                            <span className="font-mono-tabular text-[11px] ui-text-cyan">
                              Confidence {Math.round(ev.ai_confidence * 100)}%
                            </span>
                          )}
                        </div>
                        <div className="ui-text-muted">{ev.details}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {ev.evidence_snapshot && (
                        <img
                          src={ev.evidence_snapshot}
                          alt={`Evidence for ${ev.event_type}`}
                          className="admin-proctoring__snapshot"
                        />
                      )}
                      <div className="font-mono-tabular ui-text-muted">
                        {formatDateTime(ev.created_at)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
