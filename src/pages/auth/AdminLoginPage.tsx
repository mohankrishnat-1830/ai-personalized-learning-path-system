import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Eye, EyeOff, ArrowRight, AlertCircle } from 'lucide-react';
import { AuthLayout } from '../../layouts/AuthLayout';
import { useAuth } from '../../contexts/AuthContext';
import { extractApiError } from '../../api/client';
import { validateEmail } from '../../utils/validation';
import './AdminLoginPage.css';

export function AdminLoginPage() {
  const { loginAdmin } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const emailErr = validateEmail(email);
    if (emailErr) return setError(emailErr);
    if (!password) return setError('Administrator password is required.');

    setSubmitting(true);
    try {
      await loginAdmin({ email: email.trim(), password });
      navigate('/admin/dashboard');
    } catch (err) {
      setError(
        extractApiError(
          err,
          'Access denied. Verify your administrator credentials and role permissions.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      portalLabel="Admin Portal"
      switchLinkTo="/login"
      switchLinkLabel="Student Sign In"
    >
      <div className="surface-card admin-auth-card">
        <div className="mb-6">
          <div className="admin-auth-card__eyebrow flex items-center gap-2 text-xs font-semibold mb-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>Institutional Role-Based Access Control</span>
          </div>
          <h2 className="font-display text-2xl font-bold text-balance">
            Staff & Governance Portal Sign In
          </h2>
          <p className="text-sm mt-1.5 admin-auth-card__subtitle">
            Restricted to authorized Content Manager, Faculty Instructor, Program Admin, and Super Admin accounts.
            Student tokens are rejected by server-side RBAC.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 p-3.5 rounded-xl flex items-start gap-2.5 text-sm admin-auth-card__alert-error"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="admin-login-email" className="block text-xs font-semibold mb-1.5">
              Institutional Email
            </label>
            <input
              id="admin-login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@cognifypath.edu"
              className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
              required
            />
          </div>

          <div>
            <label htmlFor="admin-login-password" className="block text-xs font-semibold mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                id="admin-login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter administrator password"
                className="ui-field w-full px-3.5 py-2.5 pr-10 text-sm rounded-lg outline-none"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="admin-auth-card__eye-btn absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="gradient-accent-btn w-full py-2.5 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            <span>{submitting ? 'Verifying Role...' : 'Sign In to Staff Portal'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="admin-auth-card__divider mt-6 pt-5 space-y-1.5">
          <div className="text-[11px] font-semibold admin-auth-card__presets-label">
            Server-Side RBAC Security Enforced
          </div>
          <p className="text-[11px] leading-relaxed admin-auth-card__subtitle">
            Credentials are validated strictly against hashed institutional records. Contact your Super Administrator to provision or reset staff access.
          </p>
        </div>
      </div>
    </AuthLayout>
  );
}
