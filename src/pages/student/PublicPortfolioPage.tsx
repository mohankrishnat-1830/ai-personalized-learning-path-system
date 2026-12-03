import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Award, ExternalLink } from 'lucide-react';
import { fetchPublicPortfolio } from '../../api/workspaceApi';
import { extractApiError } from '../../api/client';
import type { StudentPortfolioPayload } from '../../types/platform';
import { PortalBrand } from '../../components/PortalBrand';
import './PublicPortfolioPage.css';

export function PublicPortfolioPage() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<StudentPortfolioPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    fetchPublicPortfolio(slug)
      .then(setData)
      .catch((err) => setError(extractApiError(err, 'Public portfolio not found.')))
      .finally(() => setLoading(false));
  }, [slug]);

  return (
    <div className="public-portfolio min-h-screen">
      <header className="public-portfolio__header px-6 py-4 flex items-center justify-between gap-8">
        <PortalBrand to="/login" />
        <Link
          to="/login"
          className="text-xs font-semibold flex items-center gap-1.5 ui-text-accent whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Sign In to Portal</span>
        </Link>
      </header>

      <main className="max-w-4xl mx-auto p-6 sm:p-10 space-y-8">
        {loading && <div className="surface-card rounded-2xl p-8 h-64 animate-pulse" aria-busy="true" />}

        {!loading && error && (
          <div className="surface-card rounded-2xl p-8 text-sm text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        {!loading && data && (
          <>
            <section className="enterprise-hero-gradient rounded-2xl p-7 space-y-3">
              <div className="text-xs font-semibold ui-text-cyan">
                {data.student.department} · {data.student.semester}
              </div>
              <h1 className="font-display text-3xl font-bold text-balance">{data.student.full_name}</h1>
              <p className="text-sm leading-relaxed ui-text-secondary">
                {data.portfolio.summary}
              </p>
              <div className="flex flex-wrap gap-4 pt-2 text-xs font-semibold">
                {data.portfolio.github_url && (
                  <a
                    href={data.portfolio.github_url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 ui-text-accent hover:underline"
                  >
                    <span>GitHub</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {data.portfolio.linkedin_url && (
                  <a
                    href={data.portfolio.linkedin_url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 ui-text-accent hover:underline"
                  >
                    <span>LinkedIn</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </section>

            <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="surface-card rounded-xl p-4">
                <div className="text-xs ui-text-muted">Courses Completed</div>
                <div className="font-mono-tabular text-xl font-bold mt-1">{data.metrics.completed_courses}</div>
              </div>
              <div className="surface-card rounded-xl p-4">
                <div className="text-xs ui-text-muted">Coding Solved</div>
                <div className="font-mono-tabular text-xl font-bold mt-1">{data.metrics.coding_problems_solved}</div>
              </div>
              <div className="surface-card rounded-xl p-4">
                <div className="text-xs ui-text-muted">Readiness</div>
                <div className="font-mono-tabular text-xl font-bold mt-1">
                  {data.metrics.predicted_readiness !== null ? `${data.metrics.predicted_readiness}%` : '--'}
                </div>
              </div>
              <div className="surface-card rounded-xl p-4">
                <div className="text-xs ui-text-muted">Certificates</div>
                <div className="font-mono-tabular text-xl font-bold mt-1">{data.metrics.certificates_count}</div>
              </div>
            </section>

            <section className="surface-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold">Projects</h2>
              <div className="space-y-3">
                {data.portfolio.projects.map((p, idx) => (
                  <div key={idx} className="surface-subtle public-portfolio__subcard rounded-xl p-4">
                    <div className="text-sm font-semibold">{p.title}</div>
                    <div className="text-xs font-mono-tabular mt-0.5 ui-text-muted">
                      {p.tech_stack}
                    </div>
                    <p className="text-xs mt-1.5 ui-text-secondary">{p.description}</p>
                  </div>
                ))}
              </div>
            </section>

            {data.certificates.length > 0 && (
              <section className="surface-card rounded-2xl p-6 space-y-3">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 ui-text-accent" />
                  <h2 className="font-display text-lg font-semibold">Verified Certificates</h2>
                </div>
                {data.certificates.map((c) => (
                  <div key={c.id} className="surface-subtle public-portfolio__subcard rounded-xl p-3 text-xs">
                    <div className="font-semibold text-sm">{c.title}</div>
                    <div className="font-mono-tabular ui-text-muted">
                      {c.issuer} · {c.credential_code}
                    </div>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
