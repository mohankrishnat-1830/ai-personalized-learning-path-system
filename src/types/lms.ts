import type { NotificationItem } from './auth';
import type { CodingProblem } from './platform';

export interface FinalAssessmentConfig {
  mock_quiz: {
    enabled: boolean;
    question_count: number;
    passing_score: number;
    time_limit_minutes: number;
    difficulty_distribution?: Record<string, number>;
    topic_distribution?: string;
  };
  mock_coding: {
    enabled: boolean;
    problem_count: number;
    passing_score: number;
    problem_ids?: string[];
  };
  ai_interview: {
    enabled: boolean;
    question_count: number;
    passing_score: number;
  };
  certificate_enabled: boolean;
}

export interface Course {
  id: string;
  title: string;
  slug: string;
  short_description?: string;
  description: string;
  category: string;
  difficulty: string;
  difficulty_tier?: 'easy' | 'medium' | 'advanced';
  instructor: string;
  managed_by?: string;
  manager_name?: string;
  manager_email?: string;
  copyright_owner?: string;
  license_type?: string;
  originality_attested?: boolean;
  skills?: string[];
  learning_objectives?: string[];
  prerequisites?: string[];
  final_assessment_config?: FinalAssessmentConfig;
  duration_hours?: number;
  banner_url?: string;
  cover_image_url?: string;
  thumbnail_url?: string;
  banner_theme?: string;
  display_order?: number;
  status?: 'published' | 'draft';
  is_published: boolean;
  is_demo?: boolean;
  modules_count?: number;
  topics_count?: number;
  quizzes_count?: number;
  coding_labs_count?: number;
  enrolled_count?: number;
  rating?: number | null;
  rating_count?: number;
  my_rating?: number | null;
  is_enrolled?: boolean;
  progress_percentage?: number;
  created_at: string;
  updated_at?: string;
}

export interface ModuleCheckpointConfig {
  mode: 'none' | 'quiz' | 'coding_lab' | 'both';
  mandatory: boolean;
  passing_score: number;
  quiz_id?: string | null;
  coding_problem_ids?: string[];
}

export interface ModuleCheckpointStatus extends ModuleCheckpointConfig {
  unlocked: boolean;
  quiz_passed: boolean;
  coding_passed: boolean;
  passed: boolean;
}

export interface CourseModule {
  id: string;
  _id?: string;
  course_id: string;
  title: string;
  description: string;
  order: number;
  is_mandatory?: boolean;
  is_published?: boolean;
  topic_ids?: string[];
  topic_count?: number;
  completed_topics_count?: number;
  module_quiz?: Quiz | null;
  module_coding_labs?: CodingProblem[];
  checkpoint_config?: ModuleCheckpointConfig;
  checkpoint_status?: ModuleCheckpointStatus;
  is_locked?: boolean;
  is_completed?: boolean;
}

export interface CourseCategory {
  id?: string;
  name: string;
  slug: string;
  description?: string;
}

export type TopicActivityType =
  | 'reading'
  | 'video'
  | 'pdf'
  | 'quiz'
  | 'coding_lab'
  | 'practice'
  | 'resource';

export interface TopicActivity {
  id: string;
  type: TopicActivityType;
  title: string;
  order: number;
  mandatory: boolean;
  content?: string;
  instructions?: string;
  url?: string;
  duration_minutes?: number;
  concept_tag?: string;
  recommended_timestamp?: string;
  quiz_id?: string | null;
  coding_problem_id?: string | null;
  resource_id?: string | null;
  passing_score?: number;
  max_retries?: number;
}

export interface Topic {
  id: string;
  course_id: string;
  module_id?: string | null;
  title: string;
  summary: string;
  study_notes?: string;
  practical_example?: string;
  difficulty: string;
  estimated_minutes: number;
  order: number;
  is_mandatory?: boolean;
  activities?: TopicActivity[];
  managed_by?: string;
  manager_name?: string;
  manager_email?: string;
  copyright_owner?: string;
  license_type?: string;
  originality_attested?: boolean;
  is_demo?: boolean;
  created_at?: string;
}

export interface ResourceItem {
  id: string;
  course_id: string;
  topic_id?: string | null;
  title: string;
  url: string;
  duration_minutes: number;
  copyright_owner?: string;
  license_type?: string;
  is_demo?: boolean;
  created_at?: string;
}

export interface Quiz {
  id: string;
  course_id: string;
  module_id?: string | null;
  module_title?: string;
  topic_id?: string | null;
  topic_title?: string;
  scope?: 'topic' | 'module';
  passing_score?: number;
  title: string;
  description: string;
  difficulty: string;
  time_limit_minutes: number;
  question_count?: number;
  managed_by?: string;
  manager_name?: string;
  manager_email?: string;
  copyright_owner?: string;
  license_type?: string;
  originality_attested?: boolean;
  is_demo?: boolean;
  created_at?: string;
}

export interface QuizQuestion {
  id: string;
  quiz_id: string;
  prompt: string;
  options: string[];
  marks: number;
  order: number;
  correct_option_index?: number;
  explanation?: string;
}

export interface CourseCompletionEligibility {
  all_modules_completed: boolean;
  quizzes_verified: boolean;
  labs_verified: boolean;
  mock_tests_verified: boolean;
  valid_mock_tests_count: number;
  integrity_clear: boolean;
  unresolved_proctoring_flags: number;
  unresolved_sessions: Array<{
    session_id: string;
    assessment_title: string;
    status: string;
    risk_classification: string;
  }>;
  invalidated_attempts: number;
  eligible_for_interview: boolean;
  eligible_for_certificate: boolean;
  blocking_reasons: string[];
  certificate?: {
    id?: string;
    title: string;
    credential_code: string;
    issued_at: string;
  } | null;
}

export interface CourseCompletionAssignment {
  id?: string;
  course_id: string;
  course_title: string;
  assigned_coding_problem_id?: string | null;
  assigned_coding_problem_title?: string;
  assigned_coding_problem_ids?: string[];
  assigned_mock_test_id?: string | null;
  assigned_mock_test_title?: string;
  assigned_interview_trigger_id?: string | null;
  status: string;
}

export interface FinalAssessmentStage {
  key: 'final_mock_quiz' | 'final_mock_coding' | 'ai_interview' | 'final_completion' | 'certificate';
  order: number;
  title: string;
  enabled: boolean;
  status: 'locked' | 'available' | 'completed' | 'skipped';
  passing_score?: number;
  best_score?: number | null;
  attempts_count?: number;
  sessions_count?: number;
  passed_count?: number;
  total_count?: number;
  mock_test_id?: string | null;
  problem_ids?: string[];
  primary_problem_id?: string | null;
  question_count?: number;
  credential_code?: string | null;
  action_url?: string;
}

export interface CourseDetailData {
  course: Course;
  modules?: CourseModule[];
  topics: Topic[];
  videos: ResourceItem[];
  pdfs: ResourceItem[];
  quizzes: Quiz[];
  coding_problems?: CodingProblem[];
  pending_course_interview?: {
    _id?: string;
    course_id: string;
    course_title: string;
    status: string;
  } | null;
  completion_assignment?: CourseCompletionAssignment | null;
  completion_eligibility?: CourseCompletionEligibility;
  final_assessment_stages?: FinalAssessmentStage[];
  enrollment: {
    _id?: string;
    id?: string;
    progress_percentage: number;
    status: string;
    created_at?: string;
  } | null;
  progress: {
    completion_percentage: number;
    completed_topic_ids: string[];
    completed_module_ids?: string[];
    video_completed_topic_ids?: string[];
    quiz_completed_topic_ids?: string[];
    coding_completed_topic_ids?: string[];
    reading_completed_topic_ids?: string[];
    completed_activity_ids?: string[];
    activity_status_map?: Record<string, 'completed' | 'in_progress' | 'failed'>;
    passed_coding_problem_ids?: string[];
    video_watch_progress?: Record<string, number>;
    max_video_speed?: number;
    time_spent_minutes: number;
  };
}

export interface ProgressHistoryItem {
  course_id: string;
  title: string;
  category: string;
  difficulty: string;
  banner_theme?: string;
  banner_url?: string;
  cover_image_url?: string;
  thumbnail_url?: string;
  display_order?: number;
  modules_count?: number;
  topics_count?: number;
  progress_percentage: number;
  status: string;
  completed_topics_count: number;
  total_topics_count: number;
  time_spent_minutes: number;
  current_module_title?: string;
  current_topic_id?: string | null;
  current_topic_title?: string | null;
  next_activity_title?: string | null;
  next_activity_type?: string | null;
  completion_assignment?: CourseCompletionAssignment | null;
  final_assessment_stages?: FinalAssessmentStage[];
  certificate?: {
    id?: string;
    title: string;
    credential_code: string;
    issued_at: string;
  } | null;
  updated_at?: string | null;
}

export interface TopicPerformanceItem {
  id: string;
  course_id: string;
  topic_id: string;
  topic_title: string;
  attempts: number;
  correct_answers: number;
  incorrect_answers: number;
  total_questions: number;
  accuracy: number;
  last_score_percentage: number;
  time_spent_seconds: number;
  last_attempted_at?: string;
}

export interface QuizSubmissionBreakdown {
  question_id: string;
  prompt: string;
  options: string[];
  selected_option_index: number;
  correct_option_index: number;
  is_correct: boolean;
  explanation: string;
  marks: number;
  marks_obtained?: number;
}

export interface QuizSubmissionResult {
  result_id: string;
  quiz_id: string;
  quiz_title: string;
  scope?: string;
  course_id?: string;
  topic_id?: string | null;
  next_coding_problem_id?: string | null;
  score: number;
  marks_obtained?: number;
  total_marks: number;
  correct_count: number;
  total_questions: number;
  accuracy: number;
  passing_score?: number;
  passed?: boolean;
  weak_topics_identified?: string[];
  performance_summary?: string;
  invalidated?: boolean;
  breakdown: QuizSubmissionBreakdown[];
  created_at: string;
}

export interface QuizResultHistoryItem {
  id: string;
  quiz_id: string;
  quiz_title: string;
  course_id: string;
  topic_id?: string | null;
  topic_title?: string;
  score: number;
  marks_obtained?: number;
  total_marks: number;
  correct_count: number;
  total_questions: number;
  accuracy: number;
  passing_score?: number;
  passed?: boolean;
  invalidated?: boolean;
  time_spent_seconds: number;
  breakdown?: QuizSubmissionBreakdown[];
  created_at: string;
}

export interface NotificationsData {
  notifications: NotificationItem[];
  unread_count: number;
  meta: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}
