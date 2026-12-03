import React, { useEffect, useState } from 'react';
import { Save, AlertCircle, CheckCircle2, Cpu, Gift, RefreshCw, ShieldCheck } from 'lucide-react';
import { fetchAdminSettings, updateAdminSettings } from '../../api/workspaceApi';
import { fetchMlModelStatus, retrainMlModel } from '../../api/aiApi';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import type { MlModelMetrics, SystemSettings } from '../../types/platform';
import './AdminSettingsPage.css';

export function AdminSettingsPage() {
  const { user } = useAuth();
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [mlMetrics, setMlMetrics] = useState<MlModelMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [retraining, setRetraining] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetchAdminSettings(),
      fetchMlModelStatus().catch(() => null),
    ])
      .then(([cfg, mlDiag]) => {
        setSettings(cfg);
        if (mlDiag) setMlMetrics(mlDiag.metrics);
      })
      .catch((err) => setError(extractApiError(err, 'Unable to load system settings.')))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      const updated = await updateAdminSettings(settings);
      setSettings(updated);
      setSavedMsg('Platform configuration persisted to MongoDB.');
    } catch (err) {
      setError(extractApiError(err, 'Failed to save system settings.'));
    } finally {
      setSaving(false);
    }
  };

  const handleRetrainMl = async () => {
    setRetraining(true);
    setSavedMsg(null);
    setError(null);
    try {
      const res = await retrainMlModel();
      setMlMetrics(res.metrics);
      setSavedMsg(
        `ML pipeline retrained: ${res.metrics.algorithm} (CV R2 ${res.metrics.cv_r2_mean}, MAE ${res.metrics.mae}).`,
      );
    } catch (err) {
      setError(extractApiError(err, 'Unable to retrain ML model.'));
    } finally {
      setRetraining(false);
    }
  };

  if (loading) {
    return <div className="surface-card rounded-2xl p-6 h-64 animate-pulse" aria-busy="true" />;
  }

  if (!settings) {
    return <div className="text-xs text-red-600 dark:text-red-400">{error || 'Settings unavailable.'}</div>;
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7">
        <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
          Institutional Configuration · MongoDB system_settings
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">System Settings & Governance</h1>
        <p className="text-sm mt-1 ui-text-secondary">
          Manage platform branding, coding sandbox timeouts, proctoring policies, referral incentives, and supervised ML readiness calibration.
        </p>
      </section>

      <section className="surface-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl surface-subtle flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 ui-text-accent" />
          </div>
          <div>
            <div className="text-sm font-bold">{user?.full_name || 'Administrator'}</div>
            <div className="text-xs ui-text-muted mt-0.5">
              {user?.email} · {user?.role_label || user?.role} · {user?.permissions?.length || 0} active permissions
            </div>
          </div>
        </div>
        <div className="text-xs font-mono-tabular ui-text-muted">
          Session Status: Authenticated JWT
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
      {savedMsg && (
        <div
          role="status"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-200"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="surface-card admin-settings__form rounded-2xl p-6 space-y-6">
        <div className="space-y-4">
          <h2 className="font-display text-base font-bold">Core Institution & Assessment Policy</h2>
          <div>
            <label htmlFor="sys-inst-name" className="block text-xs font-semibold mb-1.5 ui-text-secondary">
              Institution Name
            </label>
            <input
              id="sys-inst-name"
              type="text"
              value={settings.institution_name}
              onChange={(e) => setSettings({ ...settings, institution_name: e.target.value })}
              className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="sys-coding-timeout" className="block text-xs font-semibold mb-1.5 ui-text-secondary">
                Coding Sandbox Timeout (s)
              </label>
              <input
                id="sys-coding-timeout"
                type="number"
                min={1}
                max={10}
                value={settings.coding_timeout_seconds}
                onChange={(e) => setSettings({ ...settings, coding_timeout_seconds: Number(e.target.value) })}
                className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="sys-proctoring-max" className="block text-xs font-semibold mb-1.5 ui-text-secondary">
                Proctoring Auto-Lock Limit
              </label>
              <input
                id="sys-proctoring-max"
                type="number"
                min={1}
                max={10}
                value={settings.proctoring_max_violations ?? 3}
                onChange={(e) => setSettings({ ...settings, proctoring_max_violations: Number(e.target.value) })}
                className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="sys-video-speed" className="block text-xs font-semibold mb-1.5 ui-text-secondary">
                Max Video Speed Cap (1.5x)
              </label>
              <input
                id="sys-video-speed"
                type="number"
                step="0.25"
                min={1}
                max={1.5}
                value={settings.max_video_playback_speed ?? 1.5}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    max_video_playback_speed: Math.min(1.5, Math.max(1.0, Number(e.target.value) || 1.5)),
                  })
                }
                className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none font-mono-tabular"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4 pt-5 border-t border-[var(--border-hairline)]">
          <div className="flex items-center gap-2">
            <Gift className="w-4 h-4 ui-text-accent" />
            <h2 className="font-display text-base font-bold">Student Referral Program</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <label className="flex items-center gap-2.5 text-sm cursor-pointer pb-2">
              <input
                type="checkbox"
                checked={settings.allow_referral_program ?? true}
                onChange={(e) => setSettings({ ...settings, allow_referral_program: e.target.checked })}
              />
              <span>Enable peer referral codes & credit rewards</span>
            </label>

            <div>
              <label htmlFor="sys-referral-bonus" className="block text-xs font-semibold mb-1.5 ui-text-secondary">
                Bonus Credits per Verified Referral
              </label>
              <input
                id="sys-referral-bonus"
                type="number"
                min={5}
                max={500}
                value={settings.referral_bonus_credits ?? 50}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    referral_bonus_credits: Math.min(500, Math.max(5, Number(e.target.value) || 50)),
                  })
                }
                className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none font-mono-tabular"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4 pt-5 border-t border-[var(--border-hairline)]">
          <h2 className="font-display text-base font-bold">Copyright, Licensing & Privacy Compliance</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sys-copyright-holder" className="block text-xs font-semibold mb-1.5 ui-text-secondary">
                Copyright Holder
              </label>
              <input
                id="sys-copyright-holder"
                type="text"
                value={settings.copyright_holder ?? 'CognifyPath Academic Systems'}
                onChange={(e) => setSettings({ ...settings, copyright_holder: e.target.value })}
                className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
              />
            </div>
            <div>
              <label htmlFor="sys-default-license" className="block text-xs font-semibold mb-1.5 ui-text-secondary">
                Default Instructional License
              </label>
              <input
                id="sys-default-license"
                type="text"
                value={settings.default_content_license ?? 'Institutional Proprietary / CC-BY-NC-SA-4.0'}
                onChange={(e) => setSettings({ ...settings, default_content_license: e.target.value })}
                className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="sys-legal-note" className="block text-xs font-semibold mb-1.5 ui-text-secondary">
              Legal, Privacy & Copyright Notice (DPDP / GDPR / FERPA)
            </label>
            <textarea
              id="sys-legal-note"
              rows={2}
              value={
                settings.legal_compliance_note ??
                'All instructional videos, quizzes, SQL schemas, and coding labs are protected institutional intellectual property. Camera & microphone telemetry complies with DPDP, GDPR, and FERPA consent standards.'
              }
              onChange={(e) => setSettings({ ...settings, legal_compliance_note: e.target.value })}
              className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
            />
          </div>

          <div className="space-y-2.5">
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={settings.allow_student_registration}
                onChange={(e) => setSettings({ ...settings, allow_student_registration: e.target.checked })}
              />
              <span>Allow self-service Student Account registration</span>
            </label>

            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enforce_proctoring ?? true}
                onChange={(e) => setSettings({ ...settings, enforce_proctoring: e.target.checked })}
              />
              <span>Enforce fullscreen & strict anti-copy proctoring across quizzes & coding labs</span>
            </label>

            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={settings.require_camera_mic_proctoring ?? true}
                onChange={(e) => setSettings({ ...settings, require_camera_mic_proctoring: e.target.checked })}
              />
              <span>Enable Camera & Microphone telemetry verification in Quiz Runner & Coding Lab</span>
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="gradient-accent-btn px-5 py-2.5 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
        </button>
      </form>

      <section className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg surface-subtle flex items-center justify-center shrink-0">
              <Cpu className="w-4 h-4 ui-text-cyan" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold">Supervised ML Prediction Engine</h2>
              <p className="text-xs ui-text-muted mt-0.5">
                5-fold cross-validated model selection across GradientBoosting, RandomForest & Ridge Regression
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRetrainMl}
            disabled={retraining}
            className="ui-btn-outline px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${retraining ? 'animate-spin' : ''}`} />
            <span>{retraining ? 'Training Pipeline...' : 'Retrain ML Model'}</span>
          </button>
        </div>

        {mlMetrics && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div className="surface-subtle rounded-xl p-3">
              <div className="text-[11px] ui-text-muted">Active Estimator</div>
              <div className="text-xs font-bold mt-1 truncate">{mlMetrics.algorithm}</div>
            </div>
            <div className="surface-subtle rounded-xl p-3">
              <div className="text-[11px] ui-text-muted">5-Fold CV R²</div>
              <div className="text-sm font-mono-tabular font-bold mt-1">{mlMetrics.cv_r2_mean}</div>
            </div>
            <div className="surface-subtle rounded-xl p-3">
              <div className="text-[11px] ui-text-muted">Validation MAE / RMSE</div>
              <div className="text-sm font-mono-tabular font-bold mt-1">
                {mlMetrics.mae} / {mlMetrics.rmse}
              </div>
            </div>
            <div className="surface-subtle rounded-xl p-3">
              <div className="text-[11px] ui-text-muted">Training Dataset</div>
              <div className="text-sm font-mono-tabular font-bold mt-1">{mlMetrics.training_samples} rows</div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
