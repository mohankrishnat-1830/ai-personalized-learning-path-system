import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { PortalBrand } from '../components/PortalBrand';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import './AuthLayout.css';

interface AuthLayoutProps {
  portalLabel: 'Student Portal' | 'Admin Portal';
  switchLinkTo: string;
  switchLinkLabel: string;
  children: React.ReactNode;
}

export function AuthLayout({
  portalLabel,
  switchLinkTo,
  switchLinkLabel,
  children,
}: AuthLayoutProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="auth-layout min-h-screen flex flex-col">
      <header className="auth-layout__header w-full px-6 py-3.5 flex items-center justify-between gap-8">
        <PortalBrand to="/login" />
        <nav aria-label="Authentication navigation" className="hidden sm:flex items-center gap-6 text-sm font-medium">
          <Link to="/login" className="auth-layout__nav-link whitespace-nowrap shrink-0 hover:underline">
            Student Sign In
          </Link>
          <Link to="/register" className="auth-layout__nav-link whitespace-nowrap shrink-0 hover:underline">
            Student Register
          </Link>
          <Link to="/forgot-password" className="auth-layout__nav-link whitespace-nowrap shrink-0 hover:underline">
            Reset Password
          </Link>
        </nav>
        <div className="flex items-center gap-3 shrink-0">
          <ThemeSwitcher />
          <Link
            to={switchLinkTo}
            className="auth-layout__switch-btn px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            {switchLinkLabel}
          </Link>
        </div>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <section className="auth-layout__showcase lg:col-span-6 relative hidden lg:flex flex-col justify-end overflow-hidden">
          {!imgFailed ? (
            <img
              src="/src/assets/images/auth_learning_studio_1794806523049.jpg"
              alt="Modern computational research studio and graduate learning library"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="auth-layout__showcase-fallback absolute inset-0" />
          )}
          <div className="auth-layout__scrim absolute inset-0" />
          <div className="relative z-10 p-10 xl:p-14 max-w-xl">
            <div className="auth-layout__kicker text-xs font-medium tracking-wide mb-3">
              AI Based Personalized Learning Path System · {portalLabel}
            </div>
            <h1 className="font-display text-3xl xl:text-4xl font-bold text-white leading-tight text-balance mb-4">
              Adaptive mastery built on real academic telemetry.
            </h1>
            <p className="text-sm leading-relaxed text-slate-300 mb-6">
              Unifies personalized learning paths, topic-wise coding practice, mock examinations,
              AI interview readiness, and institutional analytics on one MongoDB-backed platform.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-300 font-mono-tabular">
              <span>Flask REST API</span>
              <span aria-hidden="true">·</span>
              <span>MongoDB Persistence</span>
              <span aria-hidden="true">·</span>
              <span>JWT + Bcrypt RBAC</span>
            </div>
          </div>
        </section>

        <section className="auth-layout__form-stage lg:col-span-6 flex items-center justify-center p-6 sm:p-10 lg:p-12">
          <div className="w-full max-w-md">{children}</div>
        </section>
      </main>
    </div>
  );
}
