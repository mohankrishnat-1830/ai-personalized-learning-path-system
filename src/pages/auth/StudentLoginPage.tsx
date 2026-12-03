import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, ArrowRight, AlertCircle } from 'lucide-react';
import { AuthLayout } from '../../layouts/AuthLayout';
import { useAuth } from '../../contexts/AuthContext';
import { extractApiError } from '../../api/client';
import { validateEmail } from '../../utils/validation';
import './StudentLoginPage.css';

export function StudentLoginPage() {
  const { loginStudent } = useAuth();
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
    if (emailErr) {
      setError(emailErr);
      return;
    }
    if (!password) {
      setError('Password is required.');
      return;
    }

    setSubmitting(true);
    try {
      await loginStudent({ email: email.trim(), password });
      navigate('/student/dashboard');
    } catch (err) {
      setError(extractApiError(err, 'Unable to sign in. Please verify your credentials.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      portalLabel="Student Portal"
      switchLinkTo="/admin/login"
      switchLinkLabel="Admin Portal"
    >
      <div className="surface-card auth-card">
        <div className="mb-6">
          <div className="text-xs font-semibold mb-1.5 auth-card__eyebrow">
            Student Authentication
          </div>
          <h2 className="font-display text-2xl font-bold text-balance">
            Sign in to your learning workspace
          </h2>
          <p className="text-sm mt-1.5 auth-card__subtitle">
            Access your personalized learning path, coding lab, and progress metrics.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 p-3.5 rounded-xl flex items-start gap-2.5 text-sm auth-card__alert-error"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="student-login-email" className="block text-xs font-semibold mb-1.5">
              Academic Email
            </label>
            <input
              id="student-login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@university.edu"
              className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="student-login-password" className="block text-xs font-semibold">
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium hover:underline auth-card__link"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id="student-login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="ui-field w-full px-3.5 py-2.5 pr-10 text-sm rounded-lg outline-none"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="auth-card__eye-btn absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded cursor-pointer"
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
            <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="auth-card__divider mt-6 pt-5 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span>New student?</span>
            <Link
              to="/register"
              className="font-semibold hover:underline auth-card__link"
            >
              Create Student Account
            </Link>
          </div>
          <p className="text-[11px] leading-relaxed">
            Use your institutional email and personal password, or register a new scholar profile above.
          </p>
        </div>
      </div>
    </AuthLayout>
  );
}
