import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Eye,
  FileText,
  Gift,
  HelpCircle,
  KeyRound,
  Laptop,
  LogIn,
  LogOut,
  Mail,
  Palette,
  Save,
  Scale,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { THEME_OPTIONS, useTheme } from '../../contexts/ThemeContext';
import {
  applyStudentReferralCode,
  exportStudentData,
  fetchStudentReferrals,
  updateStudentProfile,
  uploadStudentAvatar,
} from '../../api/dashboardApi';
import {
  changePassword,
  fetchActiveSessions,
  revokeOtherSessions,
  revokeSessionByJti,
  verifyStudentEmail,
} from '../../api/authApi';
import { extractApiError } from '../../api/client';
import { StudentAvatar } from '../../components/common/StudentAvatar';
import type { ReferralSummaryData, ThemeMode, UserSessionItem } from '../../types/auth';
import { formatDateTime, formatShortDate, validateFullName } from '../../utils/validation';
import './StudentSettingsPage.css';

const SOFTWARE_VERSION = 'v4.2.0';
const COPYRIGHT_NOTICE = '© 2026 CognifyPath Enterprise Learning. All Rights Reserved.';

type SettingsTab =
  | 'profile'
  | 'account_performance'
  | 'security'
  | 'visibility'
  | 'data_privacy'
  | 'notifications'
  | 'user_agreement'
  | 'community_policy'
  | 'help_center'
  | 'eula';

const VALID_TABS = new Set<SettingsTab>([
  'profile',
  'account_performance',
  'security',
  'visibility',
  'data_privacy',
  'notifications',
  'user_agreement',
  'community_policy',
  'help_center',
  'eula',
]);

const SETTINGS_NAV_GROUPS: Array<{
  group: string;
  items: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    group: 'Account & Preferences',
    items: [
      { id: 'profile', label: 'Profile & Referrals', icon: UserCheck },
      { id: 'account_performance', label: 'Account Preferences & Theme', icon: SlidersHorizontal },
      { id: 'security', label: 'Sign In & Security', icon: ShieldCheck },
    ],
  },
  {
    group: 'Privacy & Alerts',
    items: [
      { id: 'visibility', label: 'Visibility', icon: Eye },
      { id: 'data_privacy', label: 'Data Privacy', icon: Database },
      { id: 'notifications', label: 'Notifications', icon: Bell },
    ],
  },
  {
    group: 'Help & Legal Compliance',
    items: [
      { id: 'help_center', label: 'Help Center', icon: HelpCircle },
      { id: 'user_agreement', label: 'User Agreement', icon: FileText },
      { id: 'community_policy', label: 'Professional Community Policy', icon: Users },
      { id: 'eula', label: 'End User License Agreement', icon: Scale },
    ],
  },
];

const HELP_ARTICLES = [
  {
    id: 'video-quiz-lab',
    category: 'Learning Flow',
    title: 'How Lecture Progress, Quizzes, and Coding Labs Unlock Sequentially',
    body: 'Watch each topic lecture video (playback capped up to 1.5x for comprehension integrity) to unlock the topic quiz. Completing the quiz unlocks the topic Coding or SQL Lab workspace.',
  },
  {
    id: 'proctor-setup',
    category: 'Proctoring & Hardware',
    title: 'Camera, Microphone & Tab-Switch Proctoring Troubleshooting',
    body: 'Allow camera and microphone permissions in your browser before entering Quizzes, Mock Tests, Coding Labs, or AI Voice Interviews. Avoid switching tabs, exiting fullscreen, or pasting external solutions to maintain a 100% integrity score.',
  },
  {
    id: 'sql-coding',
    category: 'Coding & SQL Lab',
    title: 'Supported Languages & Interactive Database Terminal',
    body: 'Select C, C++, Java, JavaScript, Python, React, or SQL inside the Coding Lab. Database courses launch an isolated SQLite relational terminal where you can inspect schema tables and execute queries directly.',
  },
  {
    id: 'voice-interview',
    category: 'AI Interviewer',
    title: 'Using Neural Voice Agents & Microphone Dictation',
    body: 'Choose Kore, Aoede, Puck, or Charon voice profiles in AI Interview. Enable Voice Input to dictate responses aloud, or submit structured text answers for real-time 4-pillar scoring and trajectory predictions.',
  },
];

function SettingSwitch({
  checked,
  label,
  onToggle,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`student-settings__switch ${checked ? 'student-settings__switch--on' : ''}`}
    >
      <span className="student-settings__switch-knob" />
    </button>
  );
}

export function StudentSettingsPage() {
  const { user, setUser, refreshUser, logout } = useAuth();
  const {
    theme,
    setTheme,
    customAccent,
    setCustomAccent,
    customSecondary,
    setCustomSecondary,
    customBase,
    setCustomBase,
  } = useTheme();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const paramTab = searchParams.get('tab') as SettingsTab | null;
  const [activeTab, setActiveTabState] = useState<SettingsTab>(
    paramTab && VALID_TABS.has(paramTab) ? paramTab : 'profile',
  );

  useEffect(() => {
    if (paramTab && VALID_TABS.has(paramTab)) {
      setActiveTabState(paramTab);
    }
  }, [paramTab]);

  const selectTab = (tab: SettingsTab) => {
    setActiveTabState(tab);
    setSearchParams({ tab }, { replace: true });
    setMessage(null);
    setError(null);
  };

  // Profile fields
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [qualification, setQualification] = useState(user?.qualification || '');
  const [college, setCollege] = useState(user?.college || '');
  const [academicYear, setAcademicYear] = useState(user?.academic_year || '');
  const [department, setDepartment] = useState(user?.department || 'Computer Applications (MCA)');
  const [semester, setSemester] = useState(user?.semester || 'Semester 1');
  const [headline, setHeadline] = useState(user?.headline || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [skillsInput, setSkillsInput] = useState((user?.skills || []).join(', '));
  const [careerInterestsInput, setCareerInterestsInput] = useState(
    (user?.career_interests || []).join(', '),
  );
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  // Account performance
  const [weeklyGoalHours, setWeeklyGoalHours] = useState<number>(
    user?.account_performance?.weekly_study_goal_hours ?? 10,
  );
  const [preferredPlaybackSpeed, setPreferredPlaybackSpeed] = useState<number>(
    user?.account_performance?.preferred_playback_speed ?? 1.25,
  );
  const [targetDifficulty, setTargetDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>(
    user?.account_performance?.target_difficulty ?? 'Intermediate',
  );

  // Visibility
  const [visibility, setVisibility] = useState({
    public_portfolio: user?.visibility_settings?.public_portfolio ?? true,
    show_in_cohorts: user?.visibility_settings?.show_in_cohorts ?? true,
    show_online_status: user?.visibility_settings?.show_online_status ?? true,
    allow_mentor_discovery: user?.visibility_settings?.allow_mentor_discovery ?? true,
  });

  // Data privacy
  const [privacy, setPrivacy] = useState({
    personalized_ml_recommendations: user?.data_privacy_settings?.personalized_ml_recommendations ?? true,
    research_telemetry_opt_in: user?.data_privacy_settings?.research_telemetry_opt_in ?? false,
    search_history_enabled: user?.data_privacy_settings?.search_history_enabled ?? true,
  });
  const [exportingData, setExportingData] = useState(false);

  // Notification preferences
  const [notifPrefs, setNotifPrefs] = useState({
    in_app_alerts: user?.notification_preferences?.in_app_alerts ?? true,
    mail_notifications: user?.notification_preferences?.mail_notifications ?? true,
    assessment_reminders: user?.notification_preferences?.assessment_reminders ?? true,
    cohort_activity: user?.notification_preferences?.cohort_activity ?? true,
  });

  // Referrals
  const [referralData, setReferralData] = useState<ReferralSummaryData | null>(null);
  const [loadingReferrals, setLoadingReferrals] = useState(true);
  const [redeemCodeInput, setRedeemCodeInput] = useState('');
  const [redeemingCode, setRedeemingCode] = useState(false);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  // Security & sessions
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);
  const [sessions, setSessions] = useState<UserSessionItem[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [revokingJti, setRevokingJti] = useState<string | null>(null);
  const [revokingAllOther, setRevokingAllOther] = useState(false);

  // Help filter
  const [helpQuery, setHelpQuery] = useState('');

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const list = await fetchActiveSessions();
      setSessions(list);
    } catch {
      // Non-blocking
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  const loadReferrals = useCallback(async () => {
    setLoadingReferrals(true);
    try {
      const data = await fetchStudentReferrals();
      setReferralData(data);
    } catch {
      // Non-blocking
    } finally {
      setLoadingReferrals(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
    loadReferrals();
  }, [loadSessions, loadReferrals]);

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setMessage(null);
    setError(null);
    try {
      const res = await uploadStudentAvatar(file);
      setUser(res.profile);
      setMessage('Profile photo updated.');
    } catch (err) {
      setError(extractApiError(err, 'Unable to upload profile photo.'));
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);

    const nameErr = validateFullName(fullName);
    if (nameErr) return setError(nameErr);

    setSaving(true);
    try {
      const skills = skillsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const careerInterests = careerInterestsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const updated = await updateStudentProfile({
        full_name: fullName.trim(),
        phone: phone.trim(),
        qualification: qualification.trim(),
        college: college.trim(),
        academic_year: academicYear.trim(),
        department,
        semester,
        headline: headline.trim(),
        bio: bio.trim(),
        skills,
        career_interests: careerInterests,
        profile_completed: true,
        theme_preference: theme,
        custom_accent: customAccent,
        custom_secondary: customSecondary,
      });
      setUser(updated);
      setMessage('Profile changes saved.');
    } catch (err) {
      setError(extractApiError(err, 'Failed to update profile.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAccountPreferences = async () => {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const updated = await updateStudentProfile({
        theme_preference: theme,
        custom_accent: customAccent,
        custom_secondary: customSecondary,
        account_performance: {
          weekly_study_goal_hours: weeklyGoalHours,
          preferred_playback_speed: preferredPlaybackSpeed,
          target_difficulty: targetDifficulty,
        },
      });
      setUser(updated);
      setMessage('Account performance and theme preferences saved.');
    } catch (err) {
      setError(extractApiError(err, 'Failed to save account preferences.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveVisibility = async () => {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const updated = await updateStudentProfile({ visibility_settings: visibility });
      setUser(updated);
      setMessage('Visibility settings updated.');
    } catch (err) {
      setError(extractApiError(err, 'Unable to update visibility settings.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSavePrivacy = async () => {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const updated = await updateStudentProfile({ data_privacy_settings: privacy });
      setUser(updated);
      setMessage('Data privacy preferences updated.');
    } catch (err) {
      setError(extractApiError(err, 'Unable to update data privacy preferences.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNotifications = async () => {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const updated = await updateStudentProfile({ notification_preferences: notifPrefs });
      setUser(updated);
      setMessage('Notification preferences updated.');
    } catch (err) {
      setError(extractApiError(err, 'Unable to save notification preferences.'));
    } finally {
      setSaving(false);
    }
  };

  const handleExportMyData = async () => {
    setExportingData(true);
    setMessage(null);
    setError(null);
    try {
      const payload = await exportStudentData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `cognifypath-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setMessage('Personal academic data archive downloaded.');
    } catch (err) {
      setError(extractApiError(err, 'Unable to prepare personal data export.'));
    } finally {
      setExportingData(false);
    }
  };

  const handleVerifyEmail = async () => {
    setVerifying(true);
    setMessage(null);
    setError(null);
    try {
      await verifyStudentEmail();
      await refreshUser();
      setMessage('Email verification recorded.');
    } catch (err) {
      setError(extractApiError(err, 'Unable to verify email.'));
    } finally {
      setVerifying(false);
    }
  };

  const handleApplyReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = redeemCodeInput.trim().toUpperCase();
    if (cleaned.length < 5) {
      setError('Enter a valid peer referral code (e.g. COG-8F2A1C).');
      return;
    }
    setRedeemingCode(true);
    setMessage(null);
    setError(null);
    try {
      const res = await applyStudentReferralCode(cleaned);
      setUser(res.profile);
      setRedeemCodeInput('');
      setMessage(`Referral code ${cleaned} redeemed. +${res.credits_awarded} learning credits added.`);
      await loadReferrals();
    } catch (err) {
      setError(extractApiError(err, 'Unable to redeem referral code.'));
    } finally {
      setRedeemingCode(false);
    }
  };

  const handleCopyText = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      setMessage(`${type === 'code' ? 'Referral code' : 'Invite link'}: ${text}`);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    if (!currentPassword || newPassword.length < 8) {
      setError('Enter your current password and a new password of at least 8 characters.');
      return;
    }
    setChangingPw(true);
    try {
      await changePassword({ current_password: currentPassword, new_password: newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setMessage('Password updated and other active sessions revoked.');
      await loadSessions();
    } catch (err) {
      setError(extractApiError(err, 'Unable to update password.'));
    } finally {
      setChangingPw(false);
    }
  };

  const handleRevokeSession = async (jti: string) => {
    setRevokingJti(jti);
    setMessage(null);
    setError(null);
    try {
      await revokeSessionByJti(jti);
      setSessions((prev) => prev.filter((s) => s.jti !== jti));
      setMessage('Device session revoked.');
    } catch (err) {
      setError(extractApiError(err, 'Unable to revoke session.'));
    } finally {
      setRevokingJti(null);
    }
  };

  const handleRevokeAllOther = async () => {
    setRevokingAllOther(true);
    setMessage(null);
    setError(null);
    try {
      const res = await revokeOtherSessions();
      await loadSessions();
      setMessage(`Signed out ${res.revoked_count} other device session(s).`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to revoke other device sessions.'));
    } finally {
      setRevokingAllOther(false);
    }
  };

  const handleSignOutCurrent = async () => {
    await logout();
    navigate('/login');
  };

  const filteredHelpArticles = useMemo(() => {
    const q = helpQuery.trim().toLowerCase();
    if (!q) return HELP_ARTICLES;
    return HELP_ARTICLES.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.body.toLowerCase().includes(q),
    );
  }, [helpQuery]);

  const inviteUrl =
    typeof window !== 'undefined' && referralData?.referral_code
      ? `${window.location.origin}/register?ref=${referralData.referral_code}`
      : '';

  return (
    <div className="max-w-6xl space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <StudentAvatar name={user?.full_name} avatarUrl={user?.avatar_url} size="lg" />
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarSelected}
                className="sr-only"
                aria-label="Upload profile photo"
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                title="Upload profile photo"
                aria-label="Upload profile photo"
                className="student-settings__avatar-btn ui-btn-outline p-1.5 rounded-lg cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>
            <div>
              <div className="text-xs font-semibold ui-text-cyan">
                Account &amp; Governance Settings · {user?.department || 'Computer Applications (MCA)'}
              </div>
              <h1 className="font-display text-2xl font-bold mt-0.5">{user?.full_name || 'Student Account'}</h1>
              <div className="text-xs ui-text-secondary mt-0.5">
                {user?.email} · {user?.college || 'CognifyPath Scholar'} · Software {SOFTWARE_VERSION}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="surface-card rounded-xl px-4 py-2 text-center">
              <div className="text-[11px] ui-text-muted">Streak</div>
              <div className="font-mono-tabular text-base font-bold">{user?.learning_streak ?? 0}d</div>
            </div>
            <div className="surface-card rounded-xl px-4 py-2 text-center">
              <div className="text-[11px] ui-text-muted">Credits</div>
              <div className="font-mono-tabular text-base font-bold ui-text-accent">
                {referralData?.referral_credits ?? user?.referral_credits ?? 0}
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOutCurrent}
              className="ui-btn-outline px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </section>

      <div className="student-settings__layout">
        <aside className="student-settings__sidebar" aria-label="Settings categories">
          {SETTINGS_NAV_GROUPS.map((grp) => (
            <div key={grp.group} className="mb-2 last:mb-0">
              <div className="student-settings__nav-group-label">{grp.group}</div>
              <div className="space-y-0.5">
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`student-settings__nav-btn ${
                        active ? 'student-settings__nav-btn--active' : ''
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="leading-snug">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="student-settings__meta-footer space-y-2 px-1">
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="ui-btn-outline flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <LogIn className="w-3 h-3" />
                <span>Sign In</span>
              </Link>
              <button
                type="button"
                onClick={handleSignOutCurrent}
                className="ui-btn-outline flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                <span>Sign Out</span>
              </button>
            </div>
            <div className="text-[11px] ui-text-muted leading-relaxed pt-1">
              <div className="font-semibold text-[var(--text-secondary)]">
                CognifyPath {SOFTWARE_VERSION}
              </div>
              <div>{COPYRIGHT_NOTICE}</div>
            </div>
          </div>
        </aside>

        <div className="space-y-6 min-w-0">
          {message && (
            <div role="status" className="ui-alert-success p-3.5 rounded-xl flex items-center gap-2.5 text-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{message}</span>
            </div>
          )}

          {error && (
            <div role="alert" className="ui-alert-error p-3.5 rounded-xl flex items-center gap-2.5 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="space-y-6">
              <div className="surface-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold">{user?.email}</div>
                  <div className="text-xs mt-0.5 ui-text-muted">
                    Role: {user?.role_label || 'Student'} · Status:{' '}
                    {user?.is_verified ? 'Email Verified' : 'Pending Verification'}
                  </div>
                </div>
                {!user?.is_verified && (
                  <button
                    type="button"
                    onClick={handleVerifyEmail}
                    disabled={verifying}
                    className="ui-btn-outline ui-text-accent px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {verifying ? 'Verifying...' : 'Confirm Email Verification'}
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveProfile} className="surface-card rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-base font-bold">Profile, Academic Identity &amp; Skills</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="prof-name" className="block text-xs font-semibold mb-1.5">
                      Full Name
                    </label>
                    <input
                      id="prof-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-phone" className="block text-xs font-semibold mb-1.5">
                      Phone Number
                    </label>
                    <input
                      id="prof-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="prof-college" className="block text-xs font-semibold mb-1.5">
                      College / University
                    </label>
                    <input
                      id="prof-college"
                      type="text"
                      value={college}
                      onChange={(e) => setCollege(e.target.value)}
                      className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-qual" className="block text-xs font-semibold mb-1.5">
                      Qualification / Degree
                    </label>
                    <input
                      id="prof-qual"
                      type="text"
                      value={qualification}
                      onChange={(e) => setQualification(e.target.value)}
                      placeholder="MCA / B.Tech CSE"
                      className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="prof-dept" className="block text-xs font-semibold mb-1.5">
                      Department
                    </label>
                    <input
                      id="prof-dept"
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-sem" className="block text-xs font-semibold mb-1.5">
                      Semester
                    </label>
                    <input
                      id="prof-sem"
                      type="text"
                      value={semester}
                      onChange={(e) => setSemester(e.target.value)}
                      className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-year" className="block text-xs font-semibold mb-1.5">
                      Academic Year
                    </label>
                    <input
                      id="prof-year"
                      type="text"
                      value={academicYear}
                      onChange={(e) => setAcademicYear(e.target.value)}
                      placeholder="Final Year"
                      className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="prof-headline" className="block text-xs font-semibold mb-1.5">
                    Academic Headline
                  </label>
                  <input
                    id="prof-headline"
                    type="text"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="prof-skills" className="block text-xs font-semibold mb-1.5">
                      Technical Skills (comma-separated)
                    </label>
                    <input
                      id="prof-skills"
                      type="text"
                      value={skillsInput}
                      onChange={(e) => setSkillsInput(e.target.value)}
                      placeholder="Python, Algorithms, MongoDB, SQL, React"
                      className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-interests" className="block text-xs font-semibold mb-1.5">
                      Career Interests (comma-separated)
                    </label>
                    <input
                      id="prof-interests"
                      type="text"
                      value={careerInterestsInput}
                      onChange={(e) => setCareerInterestsInput(e.target.value)}
                      placeholder="Full-Stack Engineering, ML Systems"
                      className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="prof-bio" className="block text-xs font-semibold mb-1.5">
                    About / Learning Goals
                  </label>
                  <textarea
                    id="prof-bio"
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="gradient-accent-btn px-5 py-2.5 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving Profile...' : 'Save Profile'}</span>
                </button>
              </form>

              <section className="surface-card rounded-2xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold flex items-center gap-2">
                      <Gift className="w-4 h-4 ui-text-accent" />
                      <span>Peer Referral Program</span>
                    </h2>
                    <p className="text-xs ui-text-muted mt-1">
                      Invite peers and earn +{referralData?.bonus_per_referral ?? 50} credits per verified signup.
                    </p>
                  </div>
                  <div className="text-xs font-mono-tabular ui-text-muted">
                    {referralData?.referred_peers?.length ?? 0} verified peers
                  </div>
                </div>

                {loadingReferrals ? (
                  <div className="text-xs ui-text-muted">Loading referral details...</div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="surface-subtle rounded-xl p-4 space-y-2">
                      <div className="text-[11px] font-semibold ui-text-muted">Personal Referral Code</div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tabular text-lg font-bold tracking-wider">
                          {referralData?.referral_code || user?.referral_code || 'COG-PENDING'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyText(referralData?.referral_code || '', 'code')}
                          className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedType === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedType === 'code' ? 'Copied' : 'Copy Code'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="surface-subtle rounded-xl p-4 space-y-2">
                      <div className="text-[11px] font-semibold ui-text-muted">Registration Invite Link</div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono-tabular truncate ui-text-secondary">
                          {inviteUrl}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyText(inviteUrl, 'link')}
                          className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          {copiedType === 'link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedType === 'link' ? 'Copied' : 'Copy Link'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <form onSubmit={handleApplyReferral} className="pt-3 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row gap-3">
                  <input
                    id="redeem-ref-code"
                    type="text"
                    value={redeemCodeInput}
                    onChange={(e) => setRedeemCodeInput(e.target.value.toUpperCase())}
                    placeholder={
                      referralData?.referred_by ? 'Referral already redeemed on this account' : 'Redeem a classmate referral code'
                    }
                    disabled={Boolean(referralData?.referred_by) || redeemingCode}
                    className="ui-field flex-1 px-3.5 py-2 text-sm rounded-lg outline-none font-mono-tabular uppercase disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={Boolean(referralData?.referred_by) || redeemingCode || !redeemCodeInput.trim()}
                    className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    {redeemingCode ? 'Redeeming...' : referralData?.referred_by ? 'Redeemed' : 'Redeem Code'}
                  </button>
                </form>

                {referralData?.referred_peers && referralData.referred_peers.length > 0 && (
                  <div className="student-settings__sessions rounded-xl overflow-hidden">
                    {referralData.referred_peers.map((peer) => (
                      <div key={peer.id} className="p-3 flex items-center justify-between gap-4 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{peer.full_name}</div>
                          <div className="text-[11px] ui-text-muted truncate">
                            {peer.masked_email} · {peer.department || 'Scholar'}
                          </div>
                        </div>
                        <div className="font-mono-tabular text-[11px] ui-text-muted shrink-0">
                          {peer.joined_at ? formatShortDate(peer.joined_at) : 'Active'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'account_performance' && (
            <div className="space-y-6">
              <section className="surface-card rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Palette className="w-4 h-4 ui-text-accent" />
                  <h2 className="font-display text-base font-bold">Interface Theme &amp; Color Personalization</h2>
                </div>
                <p className="text-xs ui-text-muted">
                  Choose Obsidian Dark, Enterprise Adaptive daylight reading surfaces, or configure custom brand accents. Changes apply across the entire platform immediately.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {THEME_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={async () => {
                        setTheme(opt.id as ThemeMode);
                        try {
                          const updated = await updateStudentProfile({
                            theme_preference: opt.id as ThemeMode,
                            custom_accent: customAccent,
                            custom_secondary: customSecondary,
                          });
                          setUser(updated);
                          setMessage(`Theme switched to ${opt.label}.`);
                        } catch {
                          setMessage(`Theme switched to ${opt.label}.`);
                        }
                      }}
                      className={`surface-subtle rounded-xl p-4 text-left cursor-pointer border transition-colors ${
                        theme === opt.id ? 'border-[var(--accent-primary)]' : 'border-[var(--border-hairline)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{opt.label}</span>
                        {theme === opt.id && <Check className="w-3.5 h-3.5 ui-text-accent" />}
                      </div>
                      <div className="text-[11px] ui-text-muted mt-1 leading-relaxed">{opt.description}</div>
                    </button>
                  ))}
                </div>

                {theme === 'custom' && (
                  <div className="surface-subtle rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-4">
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <span>Surface:</span>
                        <button
                          type="button"
                          onClick={() => setCustomBase('dark')}
                          className={`px-2.5 py-1 rounded-md cursor-pointer ${
                            customBase === 'dark' ? 'ui-btn-primary' : 'ui-btn-outline'
                          }`}
                        >
                          Dark
                        </button>
                        <button
                          type="button"
                          onClick={() => setCustomBase('adaptive')}
                          className={`px-2.5 py-1 rounded-md cursor-pointer ${
                            customBase === 'adaptive' ? 'ui-btn-primary' : 'ui-btn-outline'
                          }`}
                        >
                          Daylight
                        </button>
                      </div>
                      <label className="flex items-center gap-2 text-xs font-semibold">
                        <span>Primary</span>
                        <input
                          type="color"
                          value={customAccent}
                          onChange={(e) => setCustomAccent(e.target.value)}
                          className="w-8 h-7 rounded border border-[var(--border-hairline)] cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center gap-2 text-xs font-semibold">
                        <span>Secondary</span>
                        <input
                          type="color"
                          value={customSecondary}
                          onChange={(e) => setCustomSecondary(e.target.value)}
                          className="w-8 h-7 rounded border border-[var(--border-hairline)] cursor-pointer"
                        />
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveAccountPreferences}
                      className="ui-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Save Custom Theme
                    </button>
                  </div>
                )}
              </section>

              <section className="surface-card rounded-2xl p-6 space-y-5">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 ui-text-cyan" />
                  <h2 className="font-display text-base font-bold">Account Performance &amp; Study Calibration</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="pref-weekly-hours" className="block text-xs font-semibold mb-1.5">
                      Weekly Study Target ({weeklyGoalHours} hrs/wk)
                    </label>
                    <input
                      id="pref-weekly-hours"
                      type="range"
                      min={2}
                      max={40}
                      value={weeklyGoalHours}
                      onChange={(e) => setWeeklyGoalHours(Number(e.target.value))}
                      className="w-full cursor-pointer"
                    />
                  </div>
                  <div>
                    <label htmlFor="pref-playback" className="block text-xs font-semibold mb-1.5">
                      Default Lecture Speed (Max 1.5x)
                    </label>
                    <select
                      id="pref-playback"
                      value={String(preferredPlaybackSpeed)}
                      onChange={(e) => setPreferredPlaybackSpeed(Number(e.target.value))}
                      className="ui-field w-full px-3 py-2 rounded-lg text-xs outline-none font-mono-tabular"
                    >
                      <option value="1">1.0x Standard</option>
                      <option value="1.25">1.25x Focused</option>
                      <option value="1.5">1.5x Maximum Allowed</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="pref-difficulty" className="block text-xs font-semibold mb-1.5">
                      Preferred ML Track Rigor
                    </label>
                    <select
                      id="pref-difficulty"
                      value={targetDifficulty}
                      onChange={(e) =>
                        setTargetDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')
                      }
                      className="ui-field w-full px-3 py-2 rounded-lg text-xs outline-none"
                    >
                      <option value="Beginner">Beginner</option>
                      <option value="Intermediate">Intermediate</option>
                      <option value="Advanced">Advanced</option>
                    </select>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveAccountPreferences}
                  className="gradient-accent-btn px-5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Account Preferences'}</span>
                </button>
              </section>
            </div>
          )}

          {activeTab === 'security' && (
            <div className="space-y-6">
              <section className="surface-card rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 ui-text-cyan shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-display text-base font-bold">Exam Integrity &amp; Proctoring Policy</h2>
                    <p className="text-xs ui-text-muted mt-0.5">
                      Status: {user?.proctoring_policy_accepted ? 'Accepted & Active' : 'Pending Acceptance'} · Inspect monitoring rules and review appeals.
                    </p>
                  </div>
                </div>
                <Link
                  to="/student/proctoring-policy"
                  className="ui-btn-outline px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Open Integrity Portal
                </Link>
              </section>

              <section className="surface-card rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 ui-text-accent" />
                  <h2 className="font-display text-base font-bold">Sign In Credentials &amp; Password Rotation</h2>
                </div>
                <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="cur-pw" className="block text-xs font-semibold mb-1.5">
                      Current Password
                    </label>
                    <input
                      id="cur-pw"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-pw" className="block text-xs font-semibold mb-1.5">
                      New Password
                    </label>
                    <input
                      id="new-pw"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="ui-field w-full px-3.5 py-2 text-sm rounded-lg outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={changingPw}
                      className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {changingPw ? 'Updating Password...' : 'Update Password & Revoke Other Devices'}
                    </button>
                    <Link
                      to="/forgot-password"
                      className="text-xs font-semibold ui-text-accent hover:underline"
                    >
                      Need Password Recovery?
                    </Link>
                  </div>
                </form>
              </section>

              <section className="surface-card rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Laptop className="w-4 h-4 ui-text-cyan" />
                    <h2 className="font-display text-base font-bold">
                      Active Authenticated Sessions ({sessions.length})
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={revokingAllOther || sessions.length <= 1}
                      onClick={handleRevokeAllOther}
                      className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {revokingAllOther ? 'Signing Out...' : 'Sign Out Other Sessions'}
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOutCurrent}
                      className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out Current</span>
                    </button>
                  </div>
                </div>

                {loadingSessions ? (
                  <div className="text-xs ui-text-muted">Checking active device sessions...</div>
                ) : sessions.length === 0 ? (
                  <div className="text-xs ui-text-muted">No tracked device sessions found.</div>
                ) : (
                  <div className="student-settings__sessions rounded-xl overflow-hidden">
                    {sessions.map((sess) => (
                      <div key={sess.jti} className="p-3.5 flex items-center justify-between gap-4 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold truncate">
                            {sess.portal === 'admin' ? 'Staff Portal' : 'Student Workspace'}{' '}
                            {sess.is_current ? '· Current Session' : ''}
                          </div>
                          <div className="text-[11px] truncate ui-text-muted">
                            IP {sess.ip_address || '127.0.0.1'} · Signed in {formatDateTime(sess.created_at)}
                          </div>
                        </div>
                        {!sess.is_current && (
                          <button
                            type="button"
                            disabled={revokingJti === sess.jti}
                            onClick={() => handleRevokeSession(sess.jti)}
                            className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>{revokingJti === sess.jti ? 'Revoking...' : 'Revoke'}</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'visibility' && (
            <section className="surface-card rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold">Profile &amp; Cohort Visibility</h2>
                  <p className="text-xs ui-text-muted mt-0.5">
                    Control how classmates, study cohorts, and portfolio visitors discover your academic identity.
                  </p>
                </div>
                <Link to="/student/portfolio" className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold">
                  Manage Public Portfolio
                </Link>
              </div>

              <div className="space-y-3">
                <div className="student-settings__toggle-row">
                  <div>
                    <div className="text-xs font-semibold">Public Academic Portfolio Link</div>
                    <p className="text-[11px] ui-text-muted mt-0.5">
                      Allow verified recruiters and peers with your portfolio slug to view your verified achievements and projects.
                    </p>
                  </div>
                  <SettingSwitch
                    label="Toggle public portfolio link"
                    checked={visibility.public_portfolio}
                    onToggle={() => setVisibility((v) => ({ ...v, public_portfolio: !v.public_portfolio }))}
                  />
                </div>
                <div className="student-settings__toggle-row">
                  <div>
                    <div className="text-xs font-semibold">Show Profile in Study Cohorts</div>
                    <p className="text-[11px] ui-text-muted mt-0.5">
                      Appear inside cohort member rosters alongside enrolled peers and instructors.
                    </p>
                  </div>
                  <SettingSwitch
                    label="Toggle cohort visibility"
                    checked={visibility.show_in_cohorts}
                    onToggle={() => setVisibility((v) => ({ ...v, show_in_cohorts: !v.show_in_cohorts }))}
                  />
                </div>
                <div className="student-settings__toggle-row">
                  <div>
                    <div className="text-xs font-semibold">Display Live Online Status</div>
                    <p className="text-[11px] ui-text-muted mt-0.5">
                      Show active presence indicators inside Cohort channels and Study Sessions.
                    </p>
                  </div>
                  <SettingSwitch
                    label="Toggle online presence"
                    checked={visibility.show_online_status}
                    onToggle={() => setVisibility((v) => ({ ...v, show_online_status: !v.show_online_status }))}
                  />
                </div>
                <div className="student-settings__toggle-row">
                  <div>
                    <div className="text-xs font-semibold">Allow Faculty &amp; Advisor Discovery</div>
                    <p className="text-[11px] ui-text-muted mt-0.5">
                      Permit faculty mentors to view skill gaps and invite you to guided cohort workshops.
                    </p>
                  </div>
                  <SettingSwitch
                    label="Toggle advisor discovery"
                    checked={visibility.allow_mentor_discovery}
                    onToggle={() =>
                      setVisibility((v) => ({ ...v, allow_mentor_discovery: !v.allow_mentor_discovery }))
                    }
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={handleSaveVisibility}
                className="gradient-accent-btn px-5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Visibility Preferences'}</span>
              </button>
            </section>
          )}

          {activeTab === 'data_privacy' && (
            <div className="space-y-6">
              <section className="surface-card rounded-2xl p-6 space-y-4">
                <div>
                  <h2 className="font-display text-base font-bold">Data Privacy &amp; Telemetry Governance</h2>
                  <p className="text-xs ui-text-muted mt-0.5">
                    Protected under DPDP, GDPR, and FERPA academic privacy standards. Camera streams remain browser-local except verified proctoring audit events.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="student-settings__toggle-row">
                    <div>
                      <div className="text-xs font-semibold">Personalized ML Learning Recommendations</div>
                      <p className="text-[11px] ui-text-muted mt-0.5">
                        Use quiz accuracy, SQL/coding pass rates, and topic cadence to train your personal readiness forecast.
                      </p>
                    </div>
                    <SettingSwitch
                      label="Toggle personalized ML recommendations"
                      checked={privacy.personalized_ml_recommendations}
                      onToggle={() =>
                        setPrivacy((p) => ({
                          ...p,
                          personalized_ml_recommendations: !p.personalized_ml_recommendations,
                        }))
                      }
                    />
                  </div>
                  <div className="student-settings__toggle-row">
                    <div>
                      <div className="text-xs font-semibold">Quick Search Personalization</div>
                      <p className="text-[11px] ui-text-muted mt-0.5">
                        Tailor Ctrl+K Quick Search ranking to enrolled courses and active study cohorts.
                      </p>
                    </div>
                    <SettingSwitch
                      label="Toggle search personalization"
                      checked={privacy.search_history_enabled}
                      onToggle={() =>
                        setPrivacy((p) => ({ ...p, search_history_enabled: !p.search_history_enabled }))
                      }
                    />
                  </div>
                  <div className="student-settings__toggle-row">
                    <div>
                      <div className="text-xs font-semibold">Anonymized Educational Research Contribution</div>
                      <p className="text-[11px] ui-text-muted mt-0.5">
                        Allow de-identified aggregate performance trends to improve curriculum calibration.
                      </p>
                    </div>
                    <SettingSwitch
                      label="Toggle anonymized research opt-in"
                      checked={privacy.research_telemetry_opt_in}
                      onToggle={() =>
                        setPrivacy((p) => ({ ...p, research_telemetry_opt_in: !p.research_telemetry_opt_in }))
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSavePrivacy}
                    className="gradient-accent-btn px-5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? 'Saving...' : 'Save Privacy Controls'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingData}
                    onClick={handleExportMyData}
                    className="ui-btn-outline px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{exportingData ? 'Preparing JSON...' : 'Download Personal Data Archive (JSON)'}</span>
                  </button>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'notifications' && (
            <section className="surface-card rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold">Notification Delivery Controls</h2>
                  <p className="text-xs ui-text-muted mt-0.5">
                    Configure real-time alerts displayed on your Dashboard, Header Bell popover, and Mail inbox.
                  </p>
                </div>
                <Link
                  to="/student/notifications"
                  className="ui-btn-outline px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>Open All Notifications</span>
                </Link>
              </div>

              <div className="space-y-3">
                <div className="student-settings__toggle-row">
                  <div>
                    <div className="text-xs font-semibold">Live In-App Alert Banners</div>
                    <p className="text-[11px] ui-text-muted mt-0.5">
                      Display bottom-right toast alerts when new messages, evaluations, or schedules arrive.
                    </p>
                  </div>
                  <SettingSwitch
                    label="Toggle live toast alerts"
                    checked={notifPrefs.in_app_alerts}
                    onToggle={() => setNotifPrefs((n) => ({ ...n, in_app_alerts: !n.in_app_alerts }))}
                  />
                </div>
                <div className="student-settings__toggle-row">
                  <div>
                    <div className="text-xs font-semibold">Institutional Mail &amp; Broadcast Notifications</div>
                    <p className="text-[11px] ui-text-muted mt-0.5">
                      Notify immediately when instructors, admins, or peers send Mail threads or cohort announcements.
                    </p>
                  </div>
                  <SettingSwitch
                    label="Toggle mail notifications"
                    checked={notifPrefs.mail_notifications}
                    onToggle={() =>
                      setNotifPrefs((n) => ({ ...n, mail_notifications: !n.mail_notifications }))
                    }
                  />
                </div>
                <div className="student-settings__toggle-row">
                  <div>
                    <div className="text-xs font-semibold">Assessment, ML Revision &amp; Proctoring Reminders</div>
                    <p className="text-[11px] ui-text-muted mt-0.5">
                      Receive alerts for quiz results, interview readiness triggers, and proctoring status updates.
                    </p>
                  </div>
                  <SettingSwitch
                    label="Toggle assessment reminders"
                    checked={notifPrefs.assessment_reminders}
                    onToggle={() =>
                      setNotifPrefs((n) => ({ ...n, assessment_reminders: !n.assessment_reminders }))
                    }
                  />
                </div>
                <div className="student-settings__toggle-row">
                  <div>
                    <div className="text-xs font-semibold">Study Cohort Sessions &amp; Doubts Activity</div>
                    <p className="text-[11px] ui-text-muted mt-0.5">
                      Receive updates when cohort peers schedule live sessions or reply in Doubts &amp; Q&amp;A.
                    </p>
                  </div>
                  <SettingSwitch
                    label="Toggle cohort notifications"
                    checked={notifPrefs.cohort_activity}
                    onToggle={() => setNotifPrefs((n) => ({ ...n, cohort_activity: !n.cohort_activity }))}
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={handleSaveNotifications}
                className="gradient-accent-btn px-5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Notification Preferences'}</span>
              </button>
            </section>
          )}

          {activeTab === 'help_center' && (
            <div className="space-y-5">
              <section className="surface-card rounded-2xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold">CognifyPath Help Center</h2>
                    <p className="text-xs ui-text-muted mt-0.5">
                      Guides for Sequential Learning, Proctored Assessments, SQL Labs, and Gemini Voice Interviews.
                    </p>
                  </div>
                  <Link
                    to="/student/mail"
                    className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Message Academic Support</span>
                  </Link>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 ui-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={helpQuery}
                    onChange={(e) => setHelpQuery(e.target.value)}
                    placeholder="Search help guides (proctoring, SQL lab, playback speed, AI interview)..."
                    className="ui-field w-full pl-9 pr-3 py-2 text-xs rounded-lg outline-none"
                  />
                </div>

                <div className="space-y-3">
                  {filteredHelpArticles.map((article) => (
                    <div key={article.id} className="surface-subtle rounded-xl p-4 space-y-1.5">
                      <div className="text-[11px] font-semibold ui-text-cyan">{article.category}</div>
                      <h3 className="text-sm font-bold">{article.title}</h3>
                      <p className="text-xs ui-text-secondary leading-relaxed">{article.body}</p>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'user_agreement' && (
            <section className="surface-card rounded-2xl p-6 space-y-4 text-xs leading-relaxed ui-text-secondary">
              <div className="flex items-center gap-2 text-base font-bold font-display text-[var(--text-primary)]">
                <FileText className="w-4 h-4 ui-text-accent" />
                <h2>CognifyPath User Agreement</h2>
              </div>
              <p className="ui-text-muted">Effective Date: 2026 Academic Release · Version {SOFTWARE_VERSION}</p>
              <div className="space-y-3">
                <div>
                  <h3 className="font-semibold text-[var(--text-primary)]">1. Authorized Institutional Access</h3>
                  <p className="mt-1">
                    Access to CognifyPath courses, adaptive ML recommendations, Coding Labs, and proctored assessments is granted strictly to enrolled scholars, faculty instructors, and authorized institution staff using verified credentials. Account sharing or credential transfer is prohibited.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-[var(--text-primary)]">2. Academic Honesty &amp; Proctoring Verification</h3>
                  <p className="mt-1">
                    During Quizzes, Mock Tests, Coding Labs, and AI Voice Interviews, automated proctoring monitors camera presence, microphone availability, clipboard/copy-paste restrictions, and tab focus events. Violation logs are recorded chronologically for faculty review.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-[var(--text-primary)]">3. Automated ML Predictions Disclaimer</h3>
                  <p className="mt-1">
                    Exam readiness scores, completion forecasts, and weak-topic plans generated by the machine learning engine serve as structured academic guidance and do not substitute for official faculty grading decisions.
                  </p>
                </div>
              </div>
            </section>
          )}

          {activeTab === 'community_policy' && (
            <section className="surface-card rounded-2xl p-6 space-y-4 text-xs leading-relaxed ui-text-secondary">
              <div className="flex items-center gap-2 text-base font-bold font-display text-[var(--text-primary)]">
                <Users className="w-4 h-4 ui-text-cyan" />
                <h2>Professional Community Policy</h2>
              </div>
              <p className="ui-text-muted">Governs Study Cohorts, Doubts &amp; Q&amp;A, Pinned Resources, and Institutional Mail</p>
              <div className="space-y-3">
                <div>
                  <h3 className="font-semibold text-[var(--text-primary)]">1. Constructive Technical Discourse</h3>
                  <p className="mt-1">
                    All cohort discussions, code snippets, and peer feedback must remain respectful, scholarly, and free from harassment, discrimination, or spam.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-[var(--text-primary)]">2. Ethical Collaboration vs. Assessment Integrity</h3>
                  <p className="mt-1">
                    Sharing algorithmic intuition and reference notes inside Study Cohorts is encouraged. Publishing leaked live assessment answers, bypassing proctoring locks, or soliciting unauthorized solution dumps violates institutional policy.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-[var(--text-primary)]">3. Originality &amp; Attribution</h3>
                  <p className="mt-1">
                    Materials uploaded to Pinned Resources must respect course authorship licenses and faculty attribution notices. Administrators retain moderation authority across public cohort channels.
                  </p>
                </div>
              </div>
            </section>
          )}

          {activeTab === 'eula' && (
            <section className="surface-card rounded-2xl p-6 space-y-4 text-xs leading-relaxed ui-text-secondary">
              <div className="flex items-center gap-2 text-base font-bold font-display text-[var(--text-primary)]">
                <Scale className="w-4 h-4 ui-text-accent" />
                <h2>End User License Agreement (EULA)</h2>
              </div>
              <p className="ui-text-muted">{COPYRIGHT_NOTICE} · {SOFTWARE_VERSION}</p>
              <div className="space-y-3">
                <div>
                  <h3 className="font-semibold text-[var(--text-primary)]">1. Grant of Non-Transferable License</h3>
                  <p className="mt-1">
                    CognifyPath grants you a limited, revocable, non-exclusive, non-transferable license to access the web application, interactive SQL/code execution environment, and assigned course media strictly for authorized educational use.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-[var(--text-primary)]">2. Intellectual Property &amp; Copyright Protection</h3>
                  <p className="mt-1">
                    All proprietary software modules, ML scoring pipelines, curriculum lectures, SQL schemas, test suites, UI design tokens, and assessment banks remain the exclusive intellectual property of CognifyPath and its licensors. Unauthorized scraping, mirroring, redistribution, or commercial resale is strictly prohibited.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-[var(--text-primary)]">3. Software Version &amp; Documentation</h3>
                  <p className="mt-1 flex flex-wrap items-center gap-2">
                    <BookOpen className="w-3.5 h-3.5 ui-text-cyan shrink-0" />
                    <span>
                      Running CognifyPath {SOFTWARE_VERSION}. Refer to platform architecture and copyright documentation bundled in the institutional repository for governance and open-source dependency notices.
                    </span>
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
