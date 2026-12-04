export type UserRole = 'student' | 'instructor' | 'content_manager' | 'admin' | 'super_admin';

export type ThemeMode = 'adaptive' | 'dark' | 'custom';

export interface User {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  role_label?: string;
  permissions?: string[];
  custom_permissions?: string[];
  revoked_permissions?: string[];
  active_sessions?: number;
  department?: string;
  semester?: string;
  headline?: string;
  bio?: string;
  skills?: string[];
  is_active: boolean;
  is_verified: boolean;
  is_demo?: boolean;
  avatar_url?: string;
  phone?: string;
  qualification?: string;
  college?: string;
  academic_year?: string;
  career_interests?: string[];
  profile_completed?: boolean;
  proctoring_policy_accepted?: boolean;
  proctoring_policy_accepted_at?: string | null;
  proctoring_policy_version?: string;
  theme_preference?: ThemeMode;
  custom_accent?: string;
  custom_secondary?: string;
  learning_streak?: number;
  referral_code?: string;
  referral_credits?: number;
  referral_count?: number;
  referred_by?: string | null;
  account_performance?: {
    weekly_study_goal_hours: number;
    preferred_playback_speed: number;
    target_difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  };
  visibility_settings?: {
    public_portfolio: boolean;
    show_in_cohorts: boolean;
    show_online_status: boolean;
    allow_mentor_discovery: boolean;
  };
  data_privacy_settings?: {
    personalized_ml_recommendations: boolean;
    research_telemetry_opt_in: boolean;
    search_history_enabled: boolean;
  };
  notification_preferences?: {
    in_app_alerts: boolean;
    mail_notifications: boolean;
    assessment_reminders: boolean;
    cohort_activity: boolean;
  };
  created_at?: string;
  updated_at?: string;
  last_login_at?: string | null;
}

export interface ReferralPeerItem {
  id: string;
  full_name: string;
  masked_email: string;
  department: string;
  joined_at: string | null;
}

export interface ReferralSummaryData {
  referral_code: string;
  referral_credits: number;
  referral_count: number;
  referred_by: string | null;
  allow_referral_program: boolean;
  bonus_per_referral: number;
  referred_peers: ReferralPeerItem[];
}

export interface UserSessionItem {
  id?: string;
  _id?: string;
  jti: string;
  portal: string;
  ip_address?: string;
  user_agent?: string;
  revoked: boolean;
  is_current?: boolean;
  created_at: string;
  expires_at: string;
}

export interface PermissionGroupItem {
  group: string;
  permissions: Array<{ key: string; label: string }>;
}

export interface OwnershipSummaryItem {
  entity_type: string;
  id: string;
  title: string;
  manager_name: string;
  manager_email: string;
  copyright_owner: string;
  license_type: string;
  originality_attested: boolean;
}

export interface RbacOverviewData {
  role_labels: Record<UserRole, string>;
  role_permissions: Record<UserRole, string[]>;
  permission_groups?: PermissionGroupItem[];
  all_assignable_permissions?: string[];
  role_counts: Record<UserRole, number>;
  active_sessions_total: number;
  users: User[];
  ownership_summary?: OwnershipSummaryItem[];
}

export interface StaffManagerItem extends User {
  managed_courses: number;
  managed_quizzes: number;
  managed_labs: number;
  total_managed: number;
}

export type ManagerAccount = StaffManagerItem;

export type ProctoringAssessmentType = 'ai_interview' | 'mock_test' | 'quiz' | 'coding_lab';

export type ProctoringRiskClassification = 'Normal' | 'Suspicious' | 'High Risk';

export interface ProctoringAppeal {
  status: 'pending' | 'approved' | 'rejected';
  reason: string;
  submitted_at: string;
  resolution_notes?: string;
  resolved_by?: string | null;
  resolved_at?: string | null;
}

export interface ProctoringSession {
  id: string;
  _id?: string;
  user_id: string;
  student_name?: string;
  student_email?: string;
  assessment_type: ProctoringAssessmentType;
  reference_id?: string;
  course_id?: string;
  course_title?: string;
  assessment_title: string;
  status: 'active' | 'completed' | 'flagged_terminated' | 'cleared_by_admin' | 'invalidated_by_admin';
  locked: boolean;
  violation_count: number;
  max_violations: number;
  integrity_score: number;
  risk_classification?: ProctoringRiskClassification;
  anomaly_score?: number;
  violation_types?: string[];
  flagged_for_review?: boolean;
  fullscreen_verified: boolean;
  camera_verified: boolean;
  microphone_verified?: boolean;
  privacy_consent_accepted?: boolean;
  identity_verified?: boolean;
  identity_confidence?: number;
  demo_verified?: boolean;
  demo_events_tested?: string[];
  ai_engine_mode?: string;
  connection_quality?: string;
  admin_decision?: 'approve' | 'invalidate' | null;
  allow_retake?: boolean;
  review_notes?: string;
  appeal?: ProctoringAppeal | null;
  integrity_breakdown?: {
    integrity_score: number;
    risk_classification: ProctoringRiskClassification;
    anomaly_score: number;
    confirmed_violations: number;
    suspicious_events: number;
    technical_interruptions: number;
    signal_breakdown?: Record<string, number>;
    recommendation?: string;
  };
  restrictions: string[];
  reviewed_by?: string;
  started_at: string;
  ended_at?: string | null;
  created_at: string;
}

export interface ProctoringEvent {
  id?: string;
  _id?: string;
  session_id: string;
  event_type: string;
  violation_type?: string;
  category?: string;
  risk_level?: string;
  details: string;
  counts_as_violation: boolean;
  violation_count?: number;
  ai_confidence?: number | null;
  evidence_snapshot?: string;
  created_at: string;
}

export interface ProctoringPolicyConfig {
  proctoring_max_violations: number;
  enforce_proctoring: boolean;
  require_camera_mic_proctoring: boolean;
  auto_terminate_on_critical: boolean;
  evidence_retention_days: number;
  allow_student_appeals: boolean;
  privacy_policy_version: string;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

export interface EnrolledCourseSummary {
  enrollment_id: string;
  course_id: string;
  title: string;
  category: string;
  difficulty: string;
  banner_theme?: string;
  banner_url?: string;
  cover_image_url?: string;
  thumbnail_url?: string;
  modules_count?: number;
  topics_count?: number;
  skills?: string[];
  duration_hours?: number;
  progress_percentage: number;
  status: string;
  is_demo?: boolean;
}

export interface NotificationItem {
  _id: string;
  title: string;
  message: string;
  category: string;
  is_read: boolean;
  is_demo?: boolean;
  created_at: string;
}

export interface EventItem {
  _id: string;
  title: string;
  type: string;
  start_date: string;
  mode: string;
  is_demo?: boolean;
}

export interface AuditLogItem {
  _id: string;
  action: string;
  actor_id?: string;
  actor_email?: string;
  actor_role?: string;
  target_type?: string;
  target_id?: string;
  status: string;
  ip_address?: string;
  details?: Record<string, unknown>;
  created_at: string;
}

export interface StudentDashboardData {
  profile: User;
  summary: {
    overall_progress: number;
    enrolled_courses: number;
    ongoing_courses?: number;
    completed_courses: number;
    learning_streak: number;
    quiz_accuracy: number | null;
    coding_submissions: number;
    coding_pass_rate?: number;
    mock_tests_taken: number;
    interview_sessions: number;
    total_study_minutes?: number;
  };
  enrolled_courses: EnrolledCourseSummary[];
  ongoing_courses?: EnrolledCourseSummary[];
  completed_courses?: EnrolledCourseSummary[];
  skill_analytics?: Array<{ subject: string; accuracy: number; attempts: number }>;
  activity_timeline?: Array<{
    date: string;
    quizzes: number;
    coding: number;
    mocks: number;
    activities: number;
    quiz_score: number;
    coding_score: number;
  }>;
  ml_insights?: Record<string, unknown> | null;
  pending_course_interview?: {
    _id?: string;
    course_id: string;
    course_title: string;
    category?: string;
    skills?: string[];
    status: string;
  } | null;
  weak_topics: Array<Record<string, unknown>>;
  recommendations: Array<Record<string, unknown>>;
  notifications: NotificationItem[];
  upcoming_events: EventItem[];
  recent_activities: AuditLogItem[];
}

export interface AdminDashboardData {
  admin: User;
  metrics: {
    total_students: number;
    active_students: number;
    inactive_students: number;
    total_admins: number;
    total_courses: number;
    total_enrollments: number;
    total_quizzes: number;
    total_coding_problems: number;
    total_mock_tests: number;
    total_interviews: number;
    total_events: number;
  };
  recent_students: User[];
  recent_audit_logs: AuditLogItem[];
}

export interface CourseItem {
  _id: string;
  title: string;
  slug: string;
  short_description?: string;
  description: string;
  category: string;
  difficulty: string;
  difficulty_tier?: 'easy' | 'medium' | 'advanced';
  instructor: string;
  duration_hours?: number;
  skills?: string[];
  learning_objectives?: string[];
  prerequisites?: string[];
  banner_url?: string;
  cover_image_url?: string;
  thumbnail_url?: string;
  banner_theme?: string;
  display_order?: number;
  status?: 'published' | 'draft';
  modules_count?: number;
  topics_count?: number;
  quizzes_count?: number;
  coding_labs_count?: number;
  enrolled_count?: number;
  rating?: number | null;
  rating_count?: number;
  managed_by?: string;
  manager_name?: string;
  manager_email?: string;
  copyright_owner?: string;
  license_type?: string;
  originality_attested?: boolean;
  is_published: boolean;
  is_demo?: boolean;
  created_at: string;
}
