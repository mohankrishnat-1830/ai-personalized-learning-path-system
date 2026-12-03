import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, ArrowRight, AlertCircle, Gift } from 'lucide-react';
import { AuthLayout } from '../../layouts/AuthLayout';
import { useAuth } from '../../contexts/AuthContext';
import { extractApiError } from '../../api/client';
import { validateEmail, validateFullName, validatePassword } from '../../utils/validation';
import './StudentRegisterPage.css';

export function StudentRegisterPage() {
  const { registerStudent } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Computer Applications (MCA)');
  const [semester, setSemester] = useState('Semester 1');
  const [referralCode, setReferralCode] = useState(
    (searchParams.get('ref') || '').trim().toUpperCase(),
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const nameErr = validateFullName(fullName);
    if (nameErr) return setError(nameErr);

    const emailErr = validateEmail(email);
    if (emailErr) return setError(emailErr);

    const pwErr = validatePassword(password);
    if (pwErr) return setError(pwErr);

    if (password !== confirmPassword) {
      return setError('Password and confirmation password do not match.');
    }
    if (!consentAccepted) {
      return setError('Please accept the Terms of Service, Privacy Notice (DPDP/GDPR/FERPA), and Academic Integrity Policy.');
    }

    setSubmitting(true);
    try {
      await registerStudent({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        department,
        semester,
        referral_code: referralCode.trim().toUpperCase() || undefined,
      });
      navigate('/student/profile-setup');
    } catch (err) {
      setError(extractApiError(err, 'Registration failed. Please check your details.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      portalLabel="Student Portal"
      switchLinkTo="/login"
      switchLinkLabel="Student Sign In"
    >
      <div className="surface-card register-card">
        <div className="mb-6">
          <div className="text-xs font-semibold mb-1.5 register-card__eyebrow">
            Student Registration
          </div>
          <h2 className="font-display text-2xl font-bold text-balance">
            Create your academic account
          </h2>
          <p className="text-sm mt-1.5 register-card__subtitle">
            Persisted directly to MongoDB with encrypted credentials and role-based access.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 p-3.5 rounded-xl flex items-start gap-2.5 text-sm register-card__alert-error"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="reg-full-name" className="block text-xs font-semibold mb-1.5">
              Full Name
            </label>
            <input
              id="reg-full-name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Ananya Verma"
              className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
              required
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-semibold mb-1.5">
              Academic Email
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ananya@university.edu"
              className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="reg-department" className="block text-xs font-semibold mb-1.5">
                Department
              </label>
              <select
                id="reg-department"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="ui-field w-full px-3 py-2.5 text-sm rounded-lg outline-none"
              >
                <option value="Computer Applications (MCA)">Computer Applications (MCA)</option>
                <option value="Computer Science (M.Sc)">Computer Science (M.Sc)</option>
                <option value="Software Engineering (B.Tech)">Software Engineering (B.Tech)</option>
                <option value="Data Science & AI">Data Science & AI</option>
              </select>
            </div>

            <div>
              <label htmlFor="reg-semester" className="block text-xs font-semibold mb-1.5">
                Semester
              </label>
              <select
                id="reg-semester"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="ui-field w-full px-3 py-2.5 text-sm rounded-lg outline-none"
              >
                <option value="Semester 1">Semester 1</option>
                <option value="Semester 2">Semester 2</option>
                <option value="Semester 3">Semester 3</option>
                <option value="Semester 4">Semester 4</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="reg-referral" className="block text-xs font-semibold mb-1.5 flex items-center gap-1.5">
              <Gift className="w-3.5 h-3.5 ui-text-accent" />
              <span>Peer Referral Code (Optional)</span>
            </label>
            <input
              id="reg-referral"
              type="text"
              value={referralCode}
              onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
              placeholder="e.g. COG-8F2A1C"
              maxLength={24}
              className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none font-mono-tabular uppercase"
            />
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-xs font-semibold mb-1.5">
              Password (min 8 chars, letters + numbers)
            </label>
            <div className="relative">
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="ui-field w-full px-3.5 py-2.5 pr-10 text-sm rounded-lg outline-none"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="register-card__eye-btn absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="reg-confirm-password" className="block text-xs font-semibold mb-1.5">
              Confirm Password
            </label>
            <input
              id="reg-confirm-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
              required
            />
          </div>

          <label className="flex items-start gap-2.5 text-[11px] ui-text-secondary cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5 accent-indigo-500"
              required
            />
            <span>
              I agree to the institutional User Agreement, Privacy Policy (DPDP / GDPR / FERPA), and Academic Integrity &amp; Anti-Plagiarism Policy.
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="gradient-accent-btn w-full py-2.5 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            <span>{submitting ? 'Creating Account...' : 'Register Student Account'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="register-card__footer mt-6 pt-5 flex items-center justify-between text-xs">
          <span>Already registered?</span>
          <Link to="/login" className="font-semibold hover:underline register-card__link">
            Sign In
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
