import type { User } from './auth';

export type CodingLanguage = 'c' | 'cpp' | 'java' | 'javascript' | 'python' | 'react' | 'sql';

export interface LearningPathStep {
  step_number: number;
  topic_id: string;
  course_id: string;
  course_title: string;
  topic_title: string;
  difficulty: string;
  estimated_minutes: number;
  status: 'needs_revision' | 'recommended' | 'completed';
  reason: string;
}

export interface RecommendedCourseItem {
  course_id: string;
  title: string;
  category: string;
  difficulty: string;
  banner_theme?: string;
  skills?: string[];
  matched_skills?: string[];
  match_score?: number;
  match_reason: string;
  algorithm_breakdown?: {
    content_tfidf: number;
    collaborative_knn: number;
    skill_gap: number;
    zpd_fit: number;
  };
}

export interface MlModelMetrics {
  model_version?: string;
  algorithm: string;
  cv_r2_mean: number;
  r2_score: number;
  mae: number;
  rmse: number;
  dropout_cv_accuracy?: number;
  cluster_silhouette?: number;
  recommender_algorithm?: string;
  training_samples: number;
  feature_count: number;
  candidates?: Array<{ algorithm: string; cv_r2: number }>;
  trained_at: string;
}

export interface LearningPath {
  id: string;
  recommended_difficulty: string;
  predicted_exam_score: number;
  readiness_label: string;
  steps: LearningPathStep[];
  recommended_courses: RecommendedCourseItem[];
  model_metrics?: MlModelMetrics;
  updated_at?: string;
}

export interface SkillGapAnalysis {
  strengths?: string[];
  weaknesses?: string[];
  missing_skills?: string[];
  matched_skills?: string[];
  acquired_skills?: string[];
  target_skills?: string[];
  skill_coverage_pct?: number;
  coverage_pct?: number;
}

export interface MlPrediction {
  id: string;
  predicted_exam_score: number;
  confidence_interval?: string;
  telemetry_confidence_pct?: number;
  what_if_projected_score?: number;
  what_if_gain?: number;
  course_completion_probability?: number;
  dropout_risk?: 'Low' | 'Medium' | 'High';
  learner_cluster?: string;
  cluster_recommendation?: string;
  skill_gap_analysis?: SkillGapAnalysis;
  strengths?: string[];
  weaknesses?: string[];
  readiness_label: string;
  recommended_difficulty: string;
  features: Record<string, number>;
  feature_importances: Record<string, number>;
  model_name: string;
  model_metrics?: MlModelMetrics;
  advisory_notice?: string;
  created_at: string;
}

export interface WeakTopic {
  id: string;
  topic_id?: string;
  course_id?: string;
  topic_title: string;
  accuracy: number;
  attempts: number;
  severity: 'High' | 'Medium' | 'Low';
  action_plan: string;
}

export interface RevisionRecommendation {
  id: string;
  topic_title: string;
  accuracy: number;
  severity: string;
  priority_score: number;
  recommended_date: string;
  suggested_minutes: number;
  rationale: string;
}

export interface LearningPathBundle {
  learning_path: LearningPath | null;
  prediction: MlPrediction | null;
  weak_topics: WeakTopic[];
  revision_recommendations: RevisionRecommendation[];
  model_metrics?: MlModelMetrics | null;
}

export interface StudentAnalyticsData {
  summary: {
    total_study_minutes: number;
    quizzes_completed: number;
    mock_tests_completed: number;
    coding_submissions: number;
    coding_passed: number;
    coding_pass_rate: number;
    avg_interview_score: number;
    predicted_readiness: number | null;
  };
  topic_performance: Array<{
    _id: string;
    topic_title: string;
    accuracy: number;
    attempts: number;
    correct_answers: number;
    total_questions: number;
  }>;
  quiz_trend: Array<{ id: string; title: string; accuracy: number; score: number; total_marks: number; created_at: string }>;
  mock_trend: Array<{ id: string; title: string; model_type: string; accuracy: number; created_at: string }>;
  competency_radar?: Array<{ pillar: string; score: number; benchmark: number }>;
  coding_verdict_mix?: Array<{ name: string; value: number }>;
  proctoring_summary?: {
    total_sessions: number;
    clean_sessions: number;
    flagged_sessions: number;
    terminated_sessions: number;
  };
}

export interface AdminAnalyticsData {
  kpis: {
    total_students: number;
    active_students: number;
    total_enrollments: number;
    completed_enrollments: number;
    avg_quiz_accuracy: number;
    avg_mock_accuracy: number;
    coding_submissions: number;
    coding_pass_rate: number;
  };
  course_summary?: {
    total_courses: number;
    published_courses: number;
    draft_courses: number;
    by_difficulty: {
      easy: number;
      medium: number;
      advanced: number;
    };
    total_enrollments: number;
    completed_enrollments: number;
    completion_rate: number;
  };
  module_performance?: Array<{
    module_id: string;
    title: string;
    course_title: string;
    topics_count: number;
    avg_quiz_accuracy: number;
    attempts: number;
    completion_rate: number;
  }>;
  topic_performance_breakdown?: Array<{
    topic_id: string;
    topic_title: string;
    avg_accuracy: number;
    attempts: number;
    learners: number;
  }>;
  final_assessment_performance?: {
    mock_quiz_attempts: number;
    mock_quiz_avg_accuracy: number;
    coding_attempts: number;
    coding_pass_rate: number;
    interview_sessions: number;
    interview_completed: number;
    interview_avg_score: number;
    certificates_issued: number;
  };
  course_breakdown: Array<{
    course_id: string;
    title: string;
    category: string;
    difficulty: string;
    status?: string;
    modules_count?: number;
    topics_count?: number;
    enrollments: number;
    completed?: number;
    completion_rate?: number;
    avg_quiz_accuracy?: number;
    coding_pass_rate?: number;
  }>;
  institutional_weak_topics: Array<{
    topic_title: string;
    avg_accuracy: number;
    affected_learners: number;
  }>;
  proctoring_breakdown?: Array<{ status: string; count: number }>;
  institutional_radar?: Array<{ pillar: string; score: number; target: number }>;
  assessment_mix?: Array<{ channel: string; attempts: number; avg_score: number }>;
  activity_timeline?: Array<{ date: string; quizzes: number; coding: number; mocks: number; total: number }>;
  language_distribution?: Array<{ language: string; submissions: number; passed: number; pass_rate: number }>;
  manager_workload?: Array<{
    manager_name: string;
    manager_email: string;
    role: string;
    courses: number;
    quizzes: number;
    coding_labs: number;
    total: number;
  }>;
}

export interface RecommendedVideoItem {
  id: string;
  title: string;
  thumbnail_url: string;
  video_url: string;
  embed_url: string;
  course_id: string;
  course_title: string;
  module_title: string;
  topic_id: string;
  topic_title: string;
  concept_explained: string;
  duration_minutes: number;
  difficulty: string;
  recommended_timestamp: string;
  reason: string;
  expected_outcome: string;
  recommended_next_activity: {
    type: string;
    title: string;
    link: string;
  };
  priority_score: number;
  mastery_level: string;
}

export interface ContentRecommendationsBundle {
  student_profile: {
    student_name: string;
    enrolled_courses_count: number;
    completed_topics_count: number;
    total_topics_tracked: number;
    quiz_attempts_count: number;
    avg_quiz_accuracy: number | null;
    total_incorrect_answers: number;
    avg_coding_pass_rate: number | null;
    avg_mock_accuracy: number | null;
    avg_interview_score: number | null;
    total_study_minutes: number;
    avg_video_completion_pct: number;
    reading_completed_count: number;
    weak_concepts_count: number;
    watched_without_mastery_count: number;
    pending_prerequisites_count: number;
    revision_items_count: number;
  };
  recommended_videos: RecommendedVideoItem[];
  reading_materials: Array<{
    id: string;
    title: string;
    type: string;
    course_id: string;
    course_title: string;
    module_title: string;
    topic_id: string;
    topic_title: string;
    excerpt: string;
    estimated_minutes: number;
    reading_completed: boolean;
    reason: string;
    link: string;
  }>;
  weak_concepts: Array<{
    topic_id: string;
    concept: string;
    course_id: string;
    course_title: string;
    module_title: string;
    quiz_accuracy: number | null;
    coding_pass_rate: number | null;
    incorrect_answers: number;
    attempts: number;
    video_completion_pct: number;
    mastery_level: string;
    watched_without_mastery: boolean;
    reason: string;
    recommended_action: string;
    link: string;
  }>;
  recommended_topics: Array<{
    topic_id: string;
    title: string;
    course_id: string;
    course_title: string;
    module_title: string;
    difficulty: string;
    mastery_level: string;
    quiz_accuracy: number | null;
    time_spent_minutes: number;
    prerequisite_completed: boolean;
    is_completed: boolean;
    reason: string;
    link: string;
  }>;
  practice_questions: Array<{
    question_id: string;
    prompt: string;
    options: string[];
    topic_id?: string | null;
    topic_title: string;
    course_id?: string | null;
    course_title: string;
    quiz_id?: string | null;
    source: string;
    reason: string;
  }>;
  recommended_quizzes: Array<{
    quiz_id: string;
    title: string;
    course_id: string;
    course_title: string;
    topic_id?: string | null;
    topic_title: string;
    difficulty: string;
    question_count: number;
    passing_score: number;
    last_accuracy: number | null;
    reason: string;
    link: string;
  }>;
  recommended_coding_labs: Array<{
    problem_id: string;
    title: string;
    topic: string;
    topic_id?: string | null;
    course_id: string;
    course_title: string;
    difficulty: string;
    problem_mode: string;
    best_pass_rate: number | null;
    attempts: number;
    reason: string;
    link: string;
  }>;
  revision_materials: Array<{
    id: string;
    topic_id?: string | null;
    course_id?: string | null;
    topic_title: string;
    accuracy: number;
    severity: string;
    retention_pct?: number | null;
    suggested_minutes: number;
    recommended_date?: string | null;
    rationale: string;
    link: string;
  }>;
  additional_resources: Array<{
    id: string;
    title: string;
    resource_type: string;
    url: string;
    course_id: string;
    course_title: string;
    topic_id?: string | null;
    topic_title: string;
    duration_minutes: number;
    reason: string;
  }>;
  generated_at: string;
}

export interface CodingTestCase {
  input: string;
  expected_output: string;
  is_hidden?: boolean;
}

export interface CodingProblem {
  id: string;
  title: string;
  topic: string;
  difficulty: string;
  marks?: number;
  problem_mode?: 'code' | 'sql';
  course_id?: string | null;
  course_title?: string;
  module_id?: string | null;
  module_title?: string;
  scope?: 'topic' | 'module';
  topic_id?: string | null;
  topic_title?: string;
  topic_order?: number;
  supported_languages?: CodingLanguage[];
  sql_schema?: string;
  sql_seed?: string;
  description: string;
  constraints: string;
  starter_code: Partial<Record<CodingLanguage, string>>;
  reference_solution?: Partial<Record<CodingLanguage, string>> | string;
  solution_explanation?: string;
  test_cases: CodingTestCase[];
  total_cases?: number;
  hidden_cases_count?: number;
  input_format?: string;
  output_format?: string;
  managed_by?: string;
  manager_name?: string;
  manager_email?: string;
  copyright_owner?: string;
  license_type?: string;
  originality_attested?: boolean;
  is_demo?: boolean;
}

export interface SqlTableInfo {
  name: string;
  columns: Array<{ name: string; type: string; pk: boolean }>;
}

export interface SqlTerminalResponse {
  ok: boolean;
  columns: string[];
  rows: Array<Array<string | number | null>>;
  row_count: number;
  execution_ms: number;
  tables: SqlTableInfo[];
  error?: string;
}

export interface CodingSubmission {
  id: string;
  problem_id: string;
  problem_title: string;
  problem_description?: string;
  topic: string;
  language: CodingLanguage | string;
  code: string;
  passed_count: number;
  total_cases: number;
  pass_percentage: number;
  passed_all: boolean;
  marks_obtained?: number;
  total_marks?: number;
  reference_solution?: string;
  solution_explanation?: string;
  improvement_suggestions?: string[];
  invalidated?: boolean;
  runtime_ms: number;
  test_results: Array<{
    case_number: number;
    is_hidden: boolean;
    passed: boolean;
    input: string;
    expected_output: string;
    actual_output: string;
    stderr: string;
    runtime_ms: number;
  }>;
  created_at: string;
}

export interface MockTestQuestion {
  id: string;
  prompt: string;
  options: string[];
  correct_option_index?: number;
  explanation?: string;
}

export interface MockTest {
  id: string;
  title: string;
  model_type: string;
  subject: string;
  difficulty: string;
  skills?: string[];
  duration_minutes: number;
  question_count: number;
  questions: MockTestQuestion[];
}

export interface MockTestAttempt {
  id: string;
  mock_test_id: string;
  mock_test_title: string;
  model_type: string;
  subject: string;
  score: number;
  total_questions: number;
  accuracy: number;
  time_spent_seconds: number;
  breakdown: Array<{
    question_id: string;
    prompt: string;
    options: string[];
    selected_option_index: number;
    correct_option_index: number;
    is_correct: boolean;
    explanation: string;
  }>;
  created_at: string;
}

export interface InterviewQuestionItem {
  id?: string;
  question_id?: string;
  prompt: string;
  question?: string;
  category: string;
  difficulty: string;
  expected_keywords: string[];
  course_id?: string | null;
  course_title?: string;
  reference_answer?: string;
  is_ai_followup?: boolean;
}

export interface InterviewEvaluation {
  question_id: string;
  prompt: string;
  answer_text: string;
  clarity: number;
  technical_depth: number;
  communication?: number;
  technical_knowledge?: number;
  confidence: number;
  relevance?: number;
  overall_score: number;
  feedback: string;
  strengths?: string[];
  weaknesses?: string[];
  interviewer_reply?: string;
  matched_concepts: string[];
  source: string;
  answered_at: string;
}

export interface InterviewChatTurn {
  id: string;
  sender: 'ai' | 'student';
  text: string;
  question_id?: string | null;
  score?: number;
  is_ai_followup?: boolean;
  created_at: string;
}

export interface InterviewSession {
  id: string;
  category: string;
  difficulty?: string;
  role_focus: string;
  course_id?: string | null;
  course_title?: string;
  skills_tested?: string[];
  trigger_type?: 'manual' | 'course_completion';
  proctoring_session_id?: string | null;
  locked?: boolean;
  greeting?: string;
  caring_closing?: string;
  voice_profile?: string;
  trajectory_prediction?: {
    projected_final_score: number;
    readiness_band: string;
    confidence_interval: string;
    recommendation: string;
  };
  final_report?: {
    overall_grade: string;
    composite_score: number;
    pillars?: {
      communication: number;
      technical_knowledge: number;
      confidence: number;
      relevance: number;
    };
    pillar_averages?: {
      clarity: number;
      technical_depth: number;
      confidence: number;
      relevance: number;
    };
    strengths?: string[];
    key_strengths?: string[];
    priority_gaps?: string[];
    ml_readiness_impact?: string;
    ml_impact?: {
      baseline_readiness?: number;
      projected_readiness_delta?: number;
      trajectory_note?: string;
    };
    recommendations: Array<{
      title: string;
      reason?: string;
      action?: string;
      action_path?: string;
      link?: string;
      priority: string;
    }>;
    generated_at?: string;
  } | null;
  questions: InterviewQuestionItem[];
  responses: InterviewEvaluation[];
  conversation?: Array<InterviewChatTurn & { role_tag?: string }>;
  average_score: number;
  status: 'in_progress' | 'completed' | 'terminated_proctor';
  created_at: string;
}

export interface CommunityComment {
  id: string;
  author_id: string;
  author_name: string;
  text: string;
  created_at: string;
}

export interface CommunityPost {
  id: string;
  author_id: string;
  author_name: string;
  author_role: string;
  author_department: string;
  tag: string;
  content: string;
  like_count: number;
  liked_by_me: boolean;
  comment_count: number;
  comments: CommunityComment[];
  created_at: string;
}

export interface PeerStudent {
  id: string;
  full_name: string;
  email: string;
  avatar_url?: string;
  department: string;
  semester: string;
  headline: string;
  skills: string[];
  is_following: boolean;
  followers_count: number;
  is_online?: boolean;
}

export interface ChatReplyRef {
  id: string;
  sender_name: string;
  text: string;
}

export interface ChatAttachment {
  url: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  is_image: boolean;
}

export interface ChatMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  recipient_id?: string;
  group_id?: string;
  channel?: GroupChannel;
  text: string;
  message_type?: 'text' | 'code' | 'note' | 'file' | 'image';
  attachment?: ChatAttachment | null;
  reply_to?: ChatReplyRef | null;
  reactions?: Record<string, string[]>;
  read_at?: string | null;
  created_at: string;
}

export interface ConversationThread {
  thread_id: string;
  scope: 'dm' | 'group';
  title: string;
  subtitle: string;
  description?: string;
  avatar_url?: string;
  skills?: string[];
  headline?: string;
  department?: string;
  semester?: string;
  member_count?: number;
  is_member?: boolean;
  is_online: boolean;
  is_following?: boolean;
  followers_count?: number;
  unread_count: number;
  last_message: string;
  last_sender_id: string;
  last_message_read?: boolean;
  last_message_at: string;
  has_history: boolean;
}

export type GroupChannel = 'general' | 'doubts' | 'resources' | 'sessions';

export interface StudyGroup {
  id: string;
  name: string;
  topic: string;
  description: string;
  course_id?: string;
  course_title?: string;
  difficulty?: string;
  schedule_summary?: string;
  goals?: string[];
  channels?: GroupChannel[];
  resources_count?: number;
  sessions_count?: number;
  online_count?: number;
  creator_name: string;
  member_count: number;
  is_member: boolean;
  created_at: string;
}

export interface StudyGroupMember {
  id: string;
  full_name: string;
  email: string;
  role: string;
  department: string;
  is_online: boolean;
}

export interface GroupResource {
  _id?: string;
  id?: string;
  group_id: string;
  title: string;
  kind: 'note' | 'code' | 'link';
  content: string;
  url: string;
  author_id: string;
  author_name: string;
  created_at: string;
}

export interface GroupSession {
  _id?: string;
  id?: string;
  group_id: string;
  group_name: string;
  title: string;
  agenda: string;
  scheduled_date: string;
  time_label: string;
  host_id: string;
  host_name: string;
  created_at: string;
}

export interface MailParticipant {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface MailAttachment {
  url: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
}

export type MailFolder = 'inbox' | 'starred' | 'sent' | 'drafts' | 'important' | 'trash' | 'all';

export interface MailMessage {
  id: string;
  thread_id: string;
  in_reply_to?: string | null;
  sender: MailParticipant;
  to: MailParticipant[];
  cc: MailParticipant[];
  bcc: MailParticipant[];
  subject: string;
  body: string;
  snippet: string;
  labels: string[];
  attachments: MailAttachment[];
  is_draft: boolean;
  folder: string;
  is_read: boolean;
  is_starred: boolean;
  is_important: boolean;
  broadcast_group?: string;
  created_at: string;
  updated_at?: string;
}

export interface MailThreadSummary extends MailMessage {
  message_count: number;
  has_unread: boolean;
  any_starred: boolean;
  any_important: boolean;
}

export interface MailCounts {
  inbox_unread: number;
  inbox_total: number;
  starred: number;
  important: number;
  drafts: number;
  sent: number;
  trash: number;
}

export interface MailRecipientOption {
  id: string;
  full_name: string;
  email: string;
  role: string;
  department?: string;
}

export interface MailBroadcastOption {
  id: string;
  label: string;
  scope: string;
}

export interface CalendarEventItem {
  id: string;
  raw_id: string;
  source_type: 'calendar' | 'study_schedule' | 'ml_revision' | 'campus_event' | 'group_session';
  title: string;
  description: string;
  start_date: string;
  end_date: string;
  time_label: string;
  category: string;
  scope: 'personal' | 'cohort' | 'institution';
  completed: boolean;
  editable: boolean;
  link: string;
  created_by_name: string;
}

export interface QuickSearchResult {
  id: string;
  type: string;
  title: string;
  subtitle: string;
  path: string;
}

export interface StudentDirectorySummary {
  enrolled_courses: number;
  avg_progress: number;
  quizzes_taken: number;
  avg_quiz_accuracy: number;
  coding_solved: number;
  violations_count: number;
  locked_sessions: number;
  predicted_readiness: number;
  dropout_risk: string;
  learner_cluster: string;
}

export interface AdminStudentDirectoryItem extends User {
  summary?: StudentDirectorySummary;
}

export interface Student360Overview {
  student: User;
  kpis: {
    enrolled_courses: number;
    avg_progress: number;
    avg_quiz_accuracy: number;
    avg_coding_pass: number;
    avg_mock_score: number;
    avg_interview_score: number;
    avg_integrity_score: number;
    violations_count: number;
    locked_sessions: number;
    certificates_count: number;
    active_login_sessions: number;
    total_study_minutes: number;
  };
  enrollments: Array<{
    enrollment_id: string;
    course_id: string;
    title: string;
    category: string;
    difficulty: string;
    progress_percentage: number;
    status: string;
    time_spent_minutes: number;
    updated_at: string;
  }>;
  available_courses: Array<{ id: string; title: string; category: string; difficulty: string }>;
  quiz_results: Array<Record<string, unknown>>;
  mock_attempts: Array<Record<string, unknown>>;
  coding_submissions: Array<Record<string, unknown>>;
  interviews: Array<Record<string, unknown>>;
  proctoring_sessions: Array<Record<string, unknown>>;
  proctoring_violations: Array<{
    id: string;
    session_id?: string;
    assessment_id?: string;
    assessment_type?: string;
    violation_type: string;
    severity?: string;
    details: string;
    counts_as_violation?: boolean;
    timestamp: string;
  }>;
  ml_intelligence: {
    prediction?: MlPrediction | null;
    weak_topics?: WeakTopic[];
    revision_recommendations?: RevisionRecommendation[];
    learning_path?: LearningPath | null;
  };
  notes: Array<Record<string, unknown>>;
  schedules: Array<Record<string, unknown>>;
  certificates: Array<Record<string, unknown>>;
  audit_logs: Array<Record<string, unknown>>;
  analytics_series: {
    quiz_trend: Array<{ label: string; accuracy: number; date: string }>;
    domain_radar: Array<{ subject: string; score: number }>;
  };
}

export interface PlatformEvent {
  id: string;
  title: string;
  type: string;
  mode: string;
  start_date: string;
  description?: string;
  organizer?: string;
  is_registered: boolean;
  registration_count: number;
}

export interface CertificateItem {
  id: string;
  title: string;
  issuer: string;
  credential_code: string;
  issued_at: string;
}

export interface PortfolioProject {
  title: string;
  tech_stack: string;
  description: string;
  link: string;
}

export interface StudentPortfolioPayload {
  portfolio: {
    id: string;
    slug: string;
    summary: string;
    github_url: string;
    linkedin_url: string;
    projects: PortfolioProject[];
    achievements: string[];
    is_public: boolean;
  };
  student: User;
  metrics: {
    enrolled_courses: number;
    completed_courses: number;
    coding_problems_solved: number;
    certificates_count: number;
    predicted_readiness: number | null;
    avg_interview_score: number;
  };
  certificates: CertificateItem[];
}

export interface StudyNote {
  id: string;
  title: string;
  content: string;
  tag: string;
  updated_at: string;
}

export interface StudyBookmark {
  id: string;
  title: string;
  url: string;
  category: string;
  created_at: string;
}

export interface StudySchedule {
  id: string;
  title: string;
  scheduled_date: string;
  duration_minutes: number;
  completed: boolean;
}

export interface SystemSettings {
  institution_name: string;
  default_theme: string;
  custom_accent?: string;
  custom_secondary?: string;
  allow_student_registration: boolean;
  coding_timeout_seconds: number;
  ai_evaluation_mode: string;
  proctoring_max_violations?: number;
  enforce_proctoring?: boolean;
  require_camera_mic_proctoring?: boolean;
  max_video_playback_speed?: number;
  copyright_holder?: string;
  default_content_license?: string;
  privacy_policy_version?: string;
  legal_compliance_note?: string;
  allow_referral_program?: boolean;
  referral_bonus_credits?: number;
  updated_at?: string | null;
}
