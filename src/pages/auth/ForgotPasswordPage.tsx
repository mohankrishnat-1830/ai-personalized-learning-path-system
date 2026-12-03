import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import { AuthLayout } from '../../layouts/AuthLayout';
import { requestPasswordReset, resetPassword } from '../../api/authApi';
import { extractApiError } from '../../api/client';
import { validateEmail, validatePassword } from '../../utils/validation';
import './ForgotPasswordPage.css';

export function ForgotPasswordPage() {
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devTokenNotice, setDevTokenNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const emailErr = validateEmail(email);
    if (emailErr) return setError(emailErr);

    setSubmitting(true);
    try {
      const res = await requestPasswordReset(email.trim());
      if (res.dev_reset_token) {
        setDevTokenNotice(res.dev_reset_token);
        setToken(res.dev_reset_token);
      }
      setStep('reset');
    } catch (err) {
      setError(extractApiError(err, 'Unable to process password reset request.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token.trim()) return setError('Reset token is required.');
    const pwErr = validatePassword(newPassword);
    if (pwErr) return setError(pwErr);

    setSubmitting(true);
    try {
      await resetPassword(token.trim(), newPassword);
      setStep('done');
    } catch (err) {
      setError(extractApiError(err, 'Unable to reset password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      portalLabel="Student Portal"
      switchLinkTo="/login"
      switchLinkLabel="Back to Sign In"
    >
      <div className="surface-card recovery-card">
        <div className="mb-6">
          <div className="text-xs font-semibold mb-1.5 recovery-card__eyebrow">
            Account Recovery
          </div>
          <h2 className="font-display text-2xl font-bold">Reset your password</h2>
          <p className="text-sm mt-1.5 recovery-card__subtitle">
            Generate a time-limited reset token stored securely in MongoDB.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 p-3.5 rounded-xl flex items-start gap-2.5 text-sm recovery-card__alert-error"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {step === 'request' && (
          <form onSubmit={handleRequest} className="space-y-4" noValidate>
            <div>
              <label htmlFor="reset-email" className="block text-xs font-semibold mb-1.5">
                Registered Email
              </label>
              <input
                id="reset-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@university.edu"
                className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="gradient-accent-btn w-full py-2.5 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{submitting ? 'Generating Token...' : 'Request Password Reset'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={handleReset} className="space-y-4" noValidate>
            {devTokenNotice && (
              <div className="recovery-card__dev-box p-3.5 rounded-xl text-xs">
                <div className="font-semibold mb-1">Development Mode Token</div>
                <div className="recovery-card__dev-hint">
                  SMTP mail delivery is not configured in development. Token pre-filled from Flask
                  API:
                </div>
                <div className="font-mono-tabular mt-1 break-all">{devTokenNotice}</div>
              </div>
            )}

            <div>
              <label htmlFor="reset-token" className="block text-xs font-semibold mb-1.5">
                Reset Token
              </label>
              <input
                id="reset-token"
                type="text"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none font-mono-tabular"
                required
              />
            </div>

            <div>
              <label htmlFor="reset-new-password" className="block text-xs font-semibold mb-1.5">
                New Password
              </label>
              <input
                id="reset-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters with letters and numbers"
                className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="gradient-accent-btn w-full py-2.5 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{submitting ? 'Updating...' : 'Confirm Password Reset'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}

        {step === 'done' && (
          <div className="space-y-4">
            <div className="recovery-card__success-box p-4 rounded-xl flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-sm">
                Your password has been updated in MongoDB. You can now sign in with your new
                password.
              </div>
            </div>
            <Link
              to="/login"
              className="gradient-accent-btn w-full py-2.5 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-2"
            >
              <span>Proceed to Sign In</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}
      </div>
    </AuthLayout>
  );
}
