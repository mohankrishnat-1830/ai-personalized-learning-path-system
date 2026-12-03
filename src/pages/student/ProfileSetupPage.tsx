import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { updateStudentProfile, uploadStudentAvatar } from '../../api/dashboardApi';
import { extractApiError } from '../../api/client';
import { StudentAvatar } from '../../components/common/StudentAvatar';
import { validateFullName } from '../../utils/validation';
import './ProfileSetupPage.css';

const CAREER_TRACK_OPTIONS = [
  'Full-Stack Engineering',
  'Data Science & ML',
  'Backend & Distributed Systems',
  'Database & SQL Architecture',
  'Cloud & DevOps',
  'Frontend & React Systems',
];

export function ProfileSetupPage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [qualification, setQualification] = useState(user?.qualification || 'MCA / Postgraduate');
  const [college, setCollege] = useState(user?.college || '');
  const [academicYear, setAcademicYear] = useState(user?.academic_year || '2025-2026');
  const [department, setDepartment] = useState(user?.department || 'Computer Applications (MCA)');
  const [semester, setSemester] = useState(user?.semester || 'Semester 1');
  const [skillsInput, setSkillsInput] = useState((user?.skills || []).join(', '));
  const [selectedTracks, setSelectedTracks] = useState<string[]>(
    user?.career_interests && user.career_interests.length > 0
      ? user.career_interests
      : ['Full-Stack Engineering'],
  );
  const [headline, setHeadline] = useState(user?.headline || '');

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleToggleTrack = (track: string) => {
    setSelectedTracks((prev) =>
      prev.includes(track) ? prev.filter((item) => item !== track) : [...prev, track],
    );
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setError(null);
    setMessage(null);
    try {
      const res = await uploadStudentAvatar(file);
      setUser(res.profile);
      setMessage('Verification avatar uploaded securely.');
    } catch (err) {
      setError(extractApiError(err, 'Could not upload avatar image (PNG/JPEG/WEBP <= 2MB).'));
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const nameErr = validateFullName(fullName);
    if (nameErr) return setError(nameErr);

    if (!college.trim() || !qualification.trim()) {
      return setError('Please enter your institution / college and current qualification.');
    }

    setSaving(true);
    try {
      const skills = skillsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const updated = await updateStudentProfile({
        full_name: fullName.trim(),
        phone: phone.trim(),
        qualification: qualification.trim(),
        college: college.trim(),
        academic_year: academicYear.trim(),
        department: department.trim(),
        semester: semester.trim(),
        headline: headline.trim(),
        skills: skills.length > 0 ? skills : ['Python', 'SQL'],
        career_interests: selectedTracks.length > 0 ? selectedTracks : ['Full-Stack Engineering'],
        profile_completed: true,
      });
      setUser(updated);
      if (!updated.proctoring_policy_accepted) {
        navigate('/student/proctoring-policy', { replace: true });
      } else {
        navigate('/student/dashboard', { replace: true });
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to save profile onboarding details.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="profile-setup__shell max-w-4xl mx-auto space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold ui-text-cyan mb-1.5">
              <GraduationCap className="w-4 h-4" />
              <span>Student Academic Onboarding</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
              Complete Your Verified Learner Profile
            </h1>
            <p className="text-sm ui-text-secondary mt-1.5">
              Required once before entering courses and proctored assessments. Your photo and academic track personalize ML course recommendations and identity verification.
            </p>
          </div>
          <div className="surface-subtle rounded-xl px-4 py-3 text-xs space-y-1 shrink-0">
            <div className="font-semibold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 ui-text-accent" />
              <span>Step 1 of 2</span>
            </div>
            <div className="ui-text-muted">Academic Profile &amp; Photo</div>
          </div>
        </div>
      </section>

      {message && (
        <div className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-emerald-800 bg-emerald-950/50 text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-red-800 bg-red-950/50 text-red-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="surface-card rounded-2xl p-6 sm:p-7 space-y-6">
        <div className="profile-setup__avatar-row rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <StudentAvatar
              name={fullName || user?.full_name}
              avatarUrl={user?.avatar_url}
              size="lg"
            />
            <div>
              <div className="text-sm font-semibold">Profile &amp; Identity Photo</div>
              <p className="text-xs ui-text-muted mt-0.5">
                Used strictly as your profile badge and exam identity baseline (PNG, JPEG, or WEBP up to 2 MB).
              </p>
            </div>
          </div>

          <div className="shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleAvatarSelected}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
              className="ui-btn-outline px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{uploadingAvatar ? 'Uploading...' : user?.avatar_url ? 'Replace Photo' : 'Upload Photo'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="setup-name" className="block text-xs font-semibold mb-1.5">
              Full Name
            </label>
            <input
              id="setup-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
              required
            />
          </div>
          <div>
            <label htmlFor="setup-phone" className="block text-xs font-semibold mb-1.5">
              Phone Number
            </label>
            <input
              id="setup-phone"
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
            <label htmlFor="setup-college" className="block text-xs font-semibold mb-1.5">
              College / University
            </label>
            <input
              id="setup-college"
              type="text"
              value={college}
              onChange={(e) => setCollege(e.target.value)}
              placeholder="e.g. National Institute of Technology"
              className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
              required
            />
          </div>
          <div>
            <label htmlFor="setup-qualification" className="block text-xs font-semibold mb-1.5">
              Degree / Qualification
            </label>
            <input
              id="setup-qualification"
              type="text"
              value={qualification}
              onChange={(e) => setQualification(e.target.value)}
              placeholder="e.g. MCA / B.Tech CSE"
              className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="setup-department" className="block text-xs font-semibold mb-1.5">
              Department
            </label>
            <input
              id="setup-department"
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
            />
          </div>
          <div>
            <label htmlFor="setup-semester" className="block text-xs font-semibold mb-1.5">
              Current Semester
            </label>
            <input
              id="setup-semester"
              type="text"
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
            />
          </div>
          <div>
            <label htmlFor="setup-year" className="block text-xs font-semibold mb-1.5">
              Academic Batch / Year
            </label>
            <input
              id="setup-year"
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="setup-headline" className="block text-xs font-semibold mb-1.5">
              Learner Headline (Optional)
            </label>
            <input
              id="setup-headline"
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Aspiring Backend & AI Engineer"
              className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
            />
          </div>
          <div>
            <label htmlFor="setup-skills" className="block text-xs font-semibold mb-1.5">
              Technical Skills (Comma-Separated)
            </label>
            <input
              id="setup-skills"
              type="text"
              value={skillsInput}
              onChange={(e) => setSkillsInput(e.target.value)}
              placeholder="Python, SQL, React, Data Structures"
              className="ui-field w-full px-3.5 py-2.5 text-sm rounded-lg outline-none"
            />
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 ui-text-accent" />
            <span>Career &amp; Learning Tracks</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {CAREER_TRACK_OPTIONS.map((track) => {
              const active = selectedTracks.includes(track);
              return (
                <button
                  key={track}
                  type="button"
                  onClick={() => handleToggleTrack(track)}
                  className={`profile-setup__track-btn px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    active ? 'profile-setup__track-btn--active' : ''
                  }`}
                >
                  {track}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-[var(--border-hairline)]">
          <button
            type="submit"
            disabled={saving}
            className="gradient-accent-btn px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <UserCheck className="w-4 h-4" />
            <span>{saving ? 'Saving Profile...' : 'Complete Setup & Continue'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
