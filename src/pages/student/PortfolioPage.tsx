import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Trash2, Save, ExternalLink, Award, AlertCircle, CheckCircle2 } from 'lucide-react';
import { fetchMyPortfolio, updateMyPortfolio } from '../../api/workspaceApi';
import { extractApiError } from '../../api/client';
import type { PortfolioProject, StudentPortfolioPayload } from '../../types/platform';
import { computePortfolioCompleteness } from '../../utils/platform';
import { formatShortDate } from '../../utils/validation';
import './PortfolioPage.css';

export function PortfolioPage() {
  const [data, setData] = useState<StudentPortfolioPayload | null>(null);
  const [summary, setSummary] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [projects, setProjects] = useState<PortfolioProject[]>([]);

  const [newProjTitle, setNewProjTitle] = useState('');
  const [newProjStack, setNewProjStack] = useState('');
  const [newProjDesc, setNewProjDesc] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchMyPortfolio();
      setData(payload);
      setSummary(payload.portfolio.summary || '');
      setGithubUrl(payload.portfolio.github_url || '');
      setLinkedinUrl(payload.portfolio.linkedin_url || '');
      setIsPublic(payload.portfolio.is_public);
      setProjects(payload.portfolio.projects || []);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load portfolio.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      const updated = await updateMyPortfolio({
        summary,
        github_url: githubUrl,
        linkedin_url: linkedinUrl,
        is_public: isPublic,
        projects,
      });
      setData(updated);
      setSavedMsg('Portfolio updated in MongoDB.');
    } catch (err) {
      setError(extractApiError(err, 'Failed to save portfolio.'));
    } finally {
      setSaving(false);
    }
  };

  const handleAddProject = () => {
    if (newProjTitle.trim().length < 2) return;
    setProjects((prev) => [
      ...prev,
      {
        title: newProjTitle.trim(),
        tech_stack: newProjStack.trim() || 'Python, React, MongoDB',
        description: newProjDesc.trim() || 'Academic engineering project.',
        link: '',
      },
    ]);
    setNewProjTitle('');
    setNewProjStack('');
    setNewProjDesc('');
  };

  if (loading) {
    return <div className="surface-card rounded-2xl p-6 h-72 animate-pulse" aria-busy="true" />;
  }

  if (!data) {
    return <div className="text-xs text-red-600 dark:text-red-400">{error || 'Portfolio unavailable.'}</div>;
  }

  const completeness = computePortfolioCompleteness({
    summary,
    githubUrl,
    projectsCount: projects.length,
    certificatesCount: data.certificates.length,
    skillsCount: (data.student.skills || []).length,
  });

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            Verified Academic Showcase · Completeness {completeness}%
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">Professional Portfolio</h1>
          <p className="text-sm mt-1.5 max-w-2xl ui-text-secondary">
            Shareable portfolio backed by live MongoDB course, coding, ML readiness, and certificate metrics.
          </p>
        </div>

        <Link
          to={`/portfolio/${data.portfolio.slug}`}
          className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <span>View Public Profile</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="surface-card rounded-xl p-5">
          <div className="text-xs ui-text-muted">Courses Completed</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1">
            {data.metrics.completed_courses}/{data.metrics.enrolled_courses}
          </div>
        </div>
        <div className="surface-card rounded-xl p-5">
          <div className="text-xs ui-text-muted">Coding Problems Solved</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1">{data.metrics.coding_problems_solved}</div>
        </div>
        <div className="surface-card rounded-xl p-5">
          <div className="text-xs ui-text-muted">ML Readiness Score</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1">
            {data.metrics.predicted_readiness !== null ? `${data.metrics.predicted_readiness}%` : '--'}
          </div>
        </div>
        <div className="surface-card rounded-xl p-5">
          <div className="text-xs ui-text-muted">Earned Certificates</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1">{data.metrics.certificates_count}</div>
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

      <form onSubmit={handleSave} className="surface-card rounded-2xl p-6 space-y-5">
        <h2 className="font-display text-lg font-semibold">Portfolio Details & Projects</h2>

        <div>
          <label htmlFor="portfolio-summary" className="block text-xs font-semibold mb-1.5 ui-text-secondary">
            Executive Summary
          </label>
          <textarea
            id="portfolio-summary"
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            className="ui-field w-full p-3 text-sm rounded-xl outline-none"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="portfolio-github" className="block text-xs font-semibold mb-1.5 ui-text-secondary">
              GitHub Profile URL
            </label>
            <input
              id="portfolio-github"
              type="url"
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
              placeholder="https://github.com/username"
              className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
            />
          </div>
          <div>
            <label htmlFor="portfolio-linkedin" className="block text-xs font-semibold mb-1.5 ui-text-secondary">
              LinkedIn Profile URL
            </label>
            <input
              id="portfolio-linkedin"
              type="url"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              placeholder="https://linkedin.com/in/username"
              className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm cursor-pointer">
          <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
          <span>Allow public read-only sharing at /portfolio/{data.portfolio.slug}</span>
        </label>

        <div className="space-y-3 pt-2">
          <div className="text-sm font-semibold">Academic Projects ({projects.length})</div>
          {projects.map((p, idx) => (
            <div key={idx} className="surface-subtle portfolio-page__subcard rounded-xl p-4 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-semibold">{p.title}</div>
                <div className="text-xs font-mono-tabular ui-text-muted">{p.tech_stack}</div>
                <p className="text-xs mt-1 ui-text-secondary">{p.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setProjects((prev) => prev.filter((_, i) => i !== idx))}
                aria-label={`Remove project ${p.title}`}
                className="p-1.5 text-red-600 dark:text-red-400 cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-2">
            <input
              type="text"
              value={newProjTitle}
              onChange={(e) => setNewProjTitle(e.target.value)}
              placeholder="Project title"
              aria-label="New project title"
              className="ui-field md:col-span-4 px-3 py-2 text-xs rounded-lg outline-none"
            />
            <input
              type="text"
              value={newProjStack}
              onChange={(e) => setNewProjStack(e.target.value)}
              placeholder="Tech stack (e.g. Flask, React, MongoDB)"
              aria-label="New project tech stack"
              className="ui-field md:col-span-3 px-3 py-2 text-xs rounded-lg outline-none"
            />
            <input
              type="text"
              value={newProjDesc}
              onChange={(e) => setNewProjDesc(e.target.value)}
              placeholder="One-line outcome"
              aria-label="New project outcome"
              className="ui-field md:col-span-3 px-3 py-2 text-xs rounded-lg outline-none"
            />
            <button
              type="button"
              onClick={handleAddProject}
              className="ui-btn-outline md:col-span-2 px-3 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="gradient-accent-btn px-5 py-2.5 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save Portfolio'}</span>
        </button>
      </form>

      {data.certificates.length > 0 && (
        <section className="surface-card rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 ui-text-accent" />
            <h2 className="font-display text-lg font-semibold">Verified Credentials</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.certificates.map((c) => (
              <div key={c.id} className="surface-subtle portfolio-page__subcard rounded-xl p-4 text-xs space-y-1">
                <div className="text-sm font-semibold">{c.title}</div>
                <div className="ui-text-secondary">{c.issuer}</div>
                <div className="font-mono-tabular ui-text-muted">
                  {c.credential_code} · {formatShortDate(c.issued_at)}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
