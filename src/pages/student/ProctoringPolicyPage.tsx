import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Eye,
  FileWarning,
  Lock,
  Mic,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  acceptProctoringPolicy,
  fetchMyProctoringSessions,
  fetchProctoringPolicyStatus,
  submitProctoringAppeal,
} from '../../api/practiceApi';
import { extractApiError } from '../../api/client';
import type { ProctoringPolicyConfig, ProctoringSession } from '../../types/auth';
import { formatDateTime } from '../../utils/validation';
import './ProctoringPolicyPage.css';

export function ProctoringPolicyPage() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [policy, setPolicy] = useState<ProctoringPolicyConfig | null>(null);
  const [accepted, setAccepted] = useState(Boolean(user?.proctoring_policy_accepted));
  const [acceptedAt, setAcceptedAt] = useState<string | null>(null);
  const [consentChecked, setConsentChecked] = useState(Boolean(user?.proctoring_policy_accepted));
  const [submitting, setSubmitting] = useState(false);

  const [sessions, setSessions] = useState<ProctoringSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [appealTargetId, setAppealTargetId] = useState<string | null>(null);
  const [appealReason, setAppealReason] = useState('');
  const [submittingAppeal, setSubmittingAppeal] = useState(false);

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [polRes, sessRes] = await Promise.all([
        fetchProctoringPolicyStatus(),
        fetchMyProctoringSessions(),
      ]);
      setPolicy(polRes.policy);
      setAccepted(polRes.accepted);
      setAcceptedAt(polRes.accepted_at);
      setConsentChecked(polRes.accepted);
      setSessions(sessRes);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load proctoring policy and session ledger.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAcceptPolicy = async () => {
    if (!consentChecked) {
      setError('Please check the acknowledgment box confirming you have read the AI Monitoring & Privacy Notice.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      await acceptProctoringPolicy();
      await refreshUser();
      setAccepted(true);
      setMessage('AI Proctoring & Academic Integrity Policy accepted. You may now enter monitored assessments.');
      await loadData();
    } catch (err) {
      setError(extractApiError(err, 'Failed to record policy acceptance.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitAppeal = async (sessionId: string) => {
    if (appealReason.trim().length < 10) {
      setError('Please enter at least 10 characters explaining the reason for your integrity appeal.');
      return;
    }
    setSubmittingAppeal(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await submitProctoringAppeal(sessionId, appealReason.trim());
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? updated : s)));
      setAppealTargetId(null);
      setAppealReason('');
      setMessage('Integrity review appeal submitted. Administration will review your session timeline.');
    } catch (err) {
      setError(extractApiError(err, 'Unable to submit appeal.'));
    } finally {
      setSubmittingAppeal(false);
    }
  };

  return (
    <div className="proctor-policy__shell max-w-5xl space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold ui-text-cyan mb-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>AI Monitoring Policy, Privacy Notice &amp; Integrity Ledger</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
              Examination Integrity &amp; Proctoring Safeguards
            </h1>
            <p className="text-sm ui-text-secondary mt-1.5">
              Transparent guidelines governing camera &amp; microphone telemetry, forbidden actions, automatic safeguards, and your right to formal academic appeals.
            </p>
          </div>
          <div className="surface-subtle rounded-xl px-4 py-3 text-xs shrink-0 space-y-1">
            <div className="ui-text-muted">Policy Status</div>
            <div className={`font-semibold ${accepted ? 'ui-text-cyan' : 'text-amber-400'}`}>
              {accepted ? 'Accepted & Active' : 'Acceptance Required'}
            </div>
            {acceptedAt && (
              <div className="font-mono-tabular text-[11px] ui-text-muted">
                {formatDateTime(acceptedAt)}
              </div>
            )}
          </div>
        </div>
      </section>

      {message && (
        <div className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-emerald-800 bg-emerald-950/50 text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-red-800 bg-red-950/50 text-red-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="surface-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Camera className="w-4 h-4 ui-text-cyan" />
            <span>What AI Proctoring Monitors</span>
          </div>
          <ul className="space-y-2 text-xs ui-text-secondary list-disc pl-4">
            <li>Pre-assessment identity frame check against your registered learner profile.</li>
            <li>Live selfie camera checks for face presence, multiple faces, looking away, frame exit, or handheld devices.</li>
            <li>Microphone ambient audio anomaly checks during spoken AI interviews and exams.</li>
            <li>Browser tab switches, window focus changes, fullscreen exits, DevTools shortcuts, and clipboard operations.</li>
          </ul>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Scale className="w-4 h-4 ui-text-accent" />
            <span>Privacy Law &amp; Data Minimization</span>
          </div>
          <ul className="space-y-2 text-xs ui-text-secondary list-disc pl-4">
            <li>No continuous raw audio or full-length video streams are stored on institutional servers.</li>
            <li>Only structured violation timestamps and compact flagged-incident snapshots (up to {policy?.evidence_retention_days ?? 30} days retention) are logged under DPDP, GDPR, and FERPA rules.</li>
            <li>Maximum violation threshold before automated termination: <span className="font-mono-tabular font-semibold">{policy?.proctoring_max_violations ?? 3}</span> confirmed violations.</li>
            <li>You retain full transparency into every flagged event and can submit a formal appeal for admin review.</li>
          </ul>
        </div>
      </div>

      <section className="surface-card rounded-2xl p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="surface-subtle rounded-xl p-3.5 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <Eye className="w-3.5 h-3.5 ui-text-accent" />
              <span>Prohibited Actions</span>
            </div>
            <p className="ui-text-muted">
              Switching tabs, copying questions, pasting external code solutions, opening DevTools, or leaving the camera frame.
            </p>
          </div>
          <div className="surface-subtle rounded-xl p-3.5 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <Mic className="w-3.5 h-3.5 ui-text-cyan" />
              <span>Camera &amp; Mic Requirement</span>
            </div>
            <p className="ui-text-muted">
              Mandatory environment readiness and identity verification run before Quizzes, Mock Tests, Coding Labs, and AI Interviews.
            </p>
          </div>
          <div className="surface-subtle rounded-xl p-3.5 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>Certificate Eligibility Gate</span>
            </div>
            <p className="ui-text-muted">
              Verified certificates require completed curriculum modules plus cleared proctoring integrity status.
            </p>
          </div>
        </div>

        <label className="flex items-start gap-2.5 text-xs cursor-pointer select-none pt-2">
          <input
            type="checkbox"
            checked={consentChecked}
            onChange={(e) => setConsentChecked(e.target.checked)}
            className="mt-0.5 accent-blue-600"
          />
          <span className="ui-text-secondary">
            I have read and agree to the CognifyPath AI Proctoring, Privacy Notice (v{policy?.privacy_policy_version ?? '2026.1'}), and Academic Integrity Rules. I understand that flagged sessions are reviewed by authorized administrators without public labeling on certificates.
          </span>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/student/dashboard')}
            className="ui-btn-outline px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Back to Dashboard
          </button>
          <button
            type="button"
            disabled={submitting || !consentChecked}
            onClick={handleAcceptPolicy}
            className="gradient-accent-btn px-5 py-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{accepted ? 'Re-Confirm Policy Acceptance' : submitting ? 'Recording Acceptance...' : 'Accept Policy & Continue'}</span>
          </button>
        </div>
      </section>

      <section className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileWarning className="w-4 h-4 ui-text-accent" />
            <h2 className="font-display text-base font-bold">My Proctoring Integrity Records &amp; Appeals</h2>
          </div>
          <span className="font-mono-tabular text-xs ui-text-muted">{sessions.length} sessions</span>
        </div>

        {loading ? (
          <div className="text-xs ui-text-muted">Loading proctoring session records...</div>
        ) : sessions.length === 0 ? (
          <div className="text-xs ui-text-muted">
            No proctored assessment sessions recorded yet.
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.map((sess) => {
              const risk = sess.risk_classification || (sess.violation_count === 0 ? 'Normal' : sess.locked ? 'High Risk' : 'Suspicious');
              const canAppeal =
                (sess.locked || sess.violation_count > 0 || sess.status === 'invalidated_by_admin' || sess.status === 'flagged_terminated') &&
                !sess.appeal;
              return (
                <div key={sess.id} className="surface-subtle rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{sess.assessment_title}</div>
                      <div className="text-xs ui-text-muted mt-0.5">
                        {sess.assessment_type.replace('_', ' ')} · {formatDateTime(sess.started_at)} · Violations: <span className="font-mono-tabular">{sess.violation_count}/{sess.max_violations}</span> · Integrity: <span className="font-mono-tabular">{sess.integrity_score}%</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs shrink-0">
                      <span
                        className={`proctor-policy__risk-label font-semibold ${
                          risk === 'High Risk'
                            ? 'text-red-400'
                            : risk === 'Suspicious'
                              ? 'text-amber-400'
                              : 'ui-text-cyan'
                        }`}
                      >
                        {risk}
                      </span>
                      <span className="ui-text-muted">·</span>
                      <span className="font-mono-tabular ui-text-secondary">
                        {sess.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>

                  {sess.appeal && (
                    <div className="text-xs p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] space-y-1">
                      <div className="font-semibold flex items-center gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 ui-text-accent" />
                        <span>Appeal Status: {sess.appeal.status}</span>
                      </div>
                      <p className="ui-text-secondary">{sess.appeal.reason}</p>
                      {sess.appeal.resolution_notes && (
                        <p className="ui-text-muted">Admin Resolution: {sess.appeal.resolution_notes}</p>
                      )}
                    </div>
                  )}

                  {canAppeal && policy?.allow_student_appeals !== false && (
                    <div>
                      {appealTargetId === sess.id ? (
                        <div className="space-y-2 pt-1">
                          <textarea
                            rows={2}
                            value={appealReason}
                            onChange={(e) => setAppealReason(e.target.value)}
                            placeholder="Explain any technical issue, lighting drop, or interruption during this session..."
                            className="ui-field w-full px-3 py-2 text-xs rounded-lg outline-none"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setAppealTargetId(null);
                                setAppealReason('');
                              }}
                              className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={submittingAppeal}
                              onClick={() => handleSubmitAppeal(sess.id)}
                              className="gradient-accent-btn px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{submittingAppeal ? 'Submitting...' : 'Submit Appeal'}</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAppealTargetId(sess.id)}
                          className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Submit Integrity Appeal
                        </button>
                      )}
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
