import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Palette } from 'lucide-react';
import { THEME_OPTIONS, useTheme } from '../../contexts/ThemeContext';
import { fetchAdminSettings, updateAdminSettings } from '../../api/workspaceApi';
import { extractApiError } from '../../api/client';
import type { ThemeMode } from '../../types/auth';
import './AdminThemesPage.css';

export function AdminThemesPage() {
  const { theme, customAccent, customSecondary, setTheme, setCustomAccent, setCustomSecondary } =
    useTheme();
  const [defaultTheme, setDefaultTheme] = useState<string>('adaptive');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminSettings()
      .then((s) => {
        setDefaultTheme(s.default_theme);
        if (s.custom_accent) setCustomAccent(s.custom_accent);
        if (s.custom_secondary) setCustomSecondary(s.custom_secondary);
      })
      .catch((err) => setError(extractApiError(err, 'Unable to load theme settings.')));
  }, [setCustomAccent, setCustomSecondary]);

  const handleSetDefault = async (mode: ThemeMode) => {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const updated = await updateAdminSettings({
        default_theme: mode,
        custom_accent: customAccent,
        custom_secondary: customSecondary,
      });
      setDefaultTheme(updated.default_theme);
      setTheme(mode);
      setMessage(`Institutional default theme set to "${mode}" in MongoDB.`);
    } catch (err) {
      setError(extractApiError(err, 'Failed to persist theme setting.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            Design Token Governance · Active Preview: {theme}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">Theme Management</h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Manage the three enterprise theme profiles — Enterprise Adaptive, Dark Theme, and Custom Theme.
          </p>
        </div>
        <div className="font-mono-tabular text-xs ui-text-muted shrink-0">
          {THEME_OPTIONS.length} Enterprise Profiles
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
      {message && (
        <div
          role="status"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-200"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {THEME_OPTIONS.map((opt) => {
          const isDefault = defaultTheme === opt.id;
          return (
            <div key={opt.id} className="surface-card admin-themes__card rounded-2xl p-6 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-semibold">{opt.label}</h2>
                  {isDefault && (
                    <span className="text-xs font-semibold flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Default</span>
                    </span>
                  )}
                </div>
                <p className="text-xs ui-text-secondary">{opt.description}</p>

                {opt.id === 'custom' && (
                  <div className="surface-subtle rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Palette className="w-3.5 h-3.5 ui-text-accent" />
                      <span>Custom Brand Palette</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="admin-custom-accent">Primary Accent</label>
                      <input
                        id="admin-custom-accent"
                        type="color"
                        value={customAccent}
                        onChange={(e) => setCustomAccent(e.target.value)}
                        className="w-9 h-6 rounded border-0 cursor-pointer bg-transparent"
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="admin-custom-secondary">Secondary Accent</label>
                      <input
                        id="admin-custom-secondary"
                        type="color"
                        value={customSecondary}
                        onChange={(e) => setCustomSecondary(e.target.value)}
                        className="w-9 h-6 rounded border-0 cursor-pointer bg-transparent"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTheme(opt.id)}
                  className="ui-btn-outline px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Preview
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSetDefault(opt.id)}
                  className="gradient-accent-btn px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {isDefault ? 'Update Default' : 'Set Default'}
                </button>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
