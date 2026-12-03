import type { NotificationItem } from './auth';
import type { CodingProblem } from './platform';

export interface Course {
  id: string;
  title: string;
  slug: string;
  description: string;
  category: string;
  difficulty: string;
  instructor: string;
  managed_by?: string;
  manager_name?: string;
  manager_email?: string;
  copyright_owner?: string;
  license_type?: string;
  originality_attested?: boolean;
  skills?: string[];
  duration_hours?: number;
  cover_image_url?: string;
  banner_theme?: string;
  is_published: boolean;
  is_demo?: boolean;
  modules_count?: number;
  topics_count?: number;
  quizzes_count?: number;
  coding_labs_count?: number;
  is_enrolled?: boolean;
  progress_percentage?: number;
  created_at: string;
  updated_at?: string;
}

export interface CourseModule {
  id: string;
  _id?: string;
  course_id: string;
  title: string;
  description: string;
  order: number;
  is_published?: boolean;
  topic_ids?: string[];
  topic_count?: number;
  completed_topics_count?: number;
  module_quiz?: Quiz | null;
  module_coding_labs?: CodingProblem[];
  is_completed?: boolean;
}

export interface CourseCategory {
  id?: string;
  name: string;
  slug: string;
  description?: string;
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
  progress_percentage: number;
  status: string;
  completed_topics_count: number;
  total_topics_count: number;
  time_spent_minutes: number;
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
