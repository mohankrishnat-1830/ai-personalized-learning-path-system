import { apiClient } from './client';
import type {
  ApiResponse,
  ProctoringAssessmentType,
  ProctoringEvent,
  ProctoringPolicyConfig,
  ProctoringSession,
} from '../types/auth';
import type {
  CodingLanguage,
  CodingProblem,
  CodingSubmission,
  InterviewQuestionItem,
  InterviewSession,
  MockTest,
  MockTestAttempt,
  SqlTerminalResponse,
} from '../types/platform';

type RawDoc = Record<string, unknown>;

function normalizeId<T extends RawDoc>(doc: T): T & { id: string } {
  const resolved = String(doc.id || doc._id || '');
  return { ...doc, id: resolved };
}

export async function fetchCodingProblems(params?: {
  topic?: string;
  difficulty?: string;
  course_id?: string;
  module_id?: string;
  topic_id?: string;
  scope?: 'topic' | 'module';
}): Promise<CodingProblem[]> {
  const res = await apiClient.get<ApiResponse<{ problems: RawDoc[] }>>('/coding/problems', { params });
  return res.data.data.problems.map((p) => normalizeId(p) as unknown as CodingProblem);
}

export async function fetchCodingSubmissions(problemId?: string): Promise<CodingSubmission[]> {
  const res = await apiClient.get<ApiResponse<{ submissions: RawDoc[] }>>('/coding/submissions', {
    params: problemId ? { problem_id: problemId } : undefined,
  });
  return res.data.data.submissions.map((s) => normalizeId(s) as unknown as CodingSubmission);
}

export async function submitCodingSolution(
  problemId: string,
  payload: { language: CodingLanguage; code: string; proctoring_session_id?: string },
): Promise<CodingSubmission> {
  const res = await apiClient.post<ApiResponse<{ submission: RawDoc }>>(
    `/coding/problems/${problemId}/submit`,
    payload,
  );
  return normalizeId(res.data.data.submission) as unknown as CodingSubmission;
}

export interface CodingDryRunResult {
  problem_id: string;
  language: string;
  mode: 'dry_run';
  passed_count: number;
  total_cases: number;
  pass_percentage: number;
  passed_all: boolean;
  runtime_ms: number;
  test_results: CodingSubmission['test_results'];
}

export async function runCodingSamples(
  problemId: string,
  payload: { language: CodingLanguage; code: string },
): Promise<CodingDryRunResult> {
  const res = await apiClient.post<ApiResponse<{ run: CodingDryRunResult }>>(
    `/coding/problems/${problemId}/run`,
    payload,
  );
  return res.data.data.run;
}

export async function runSqlTerminal(payload: {
  query: string;
  problem_id?: string;
}): Promise<SqlTerminalResponse> {
  const res = await apiClient.post<ApiResponse<SqlTerminalResponse>>('/coding/sql-terminal', payload);
  return res.data.data;
}

export async function requestCodingHint(
  problemId: string,
  payload: { language: string; code: string },
): Promise<{ hint: string; source: string }> {
  const res = await apiClient.post<ApiResponse<{ hint: string; source: string }>>(
    `/coding/problems/${problemId}/hint`,
    payload,
  );
  return res.data.data;
}

export interface AdminCodingProblemPayload {
  title: string;
  topic: string;
  difficulty: string;
  description: string;
  constraints?: string;
  marks?: number;
  course_id?: string | null;
  module_id?: string | null;
  topic_id?: string | null;
  scope?: 'topic' | 'module';
  problem_mode?: 'code' | 'sql';
  supported_languages?: CodingLanguage[];
  sql_schema?: string;
  sql_seed?: string;
  starter_code?: Partial<Record<CodingLanguage, string>>;
  reference_solution?: Partial<Record<CodingLanguage, string>> | string;
  solution_explanation?: string;
  managed_by?: string;
  copyright_owner?: string;
  license_type?: string;
  originality_attested?: boolean;
  test_cases: Array<{ input: string; expected_output: string; is_hidden: boolean }>;
}

export async function createAdminCodingProblem(
  payload: AdminCodingProblemPayload,
): Promise<CodingProblem> {
  const res = await apiClient.post<ApiResponse<{ problem: RawDoc }>>('/admin/coding-problems', payload);
  return normalizeId(res.data.data.problem) as unknown as CodingProblem;
}

export async function updateAdminCodingProblem(
  problemId: string,
  payload: Partial<AdminCodingProblemPayload>,
): Promise<CodingProblem> {
  const res = await apiClient.put<ApiResponse<{ problem: RawDoc }>>(
    `/admin/coding-problems/${problemId}`,
    payload,
  );
  return normalizeId(res.data.data.problem) as unknown as CodingProblem;
}

export async function assignAdminCodingManager(
  problemId: string,
  managedByUserId: string,
): Promise<CodingProblem> {
  const res = await apiClient.patch<ApiResponse<{ problem: RawDoc }>>(
    `/admin/coding-problems/${problemId}/manager`,
    { managed_by: managedByUserId },
  );
  return normalizeId(res.data.data.problem) as unknown as CodingProblem;
}

export async function deleteAdminCodingProblem(problemId: string): Promise<void> {
  await apiClient.delete(`/admin/coding-problems/${problemId}`);
}

export async function fetchMockTests(params?: {
  model_type?: string;
  subject?: string;
  difficulty?: string;
  skill?: string;
} | string): Promise<MockTest[]> {
  const queryParams =
    typeof params === 'string'
      ? params && params !== 'all'
        ? { model_type: params }
        : undefined
      : params;
  const res = await apiClient.get<ApiResponse<{ mock_tests: RawDoc[] }>>('/mock-tests', {
    params: queryParams,
  });
  return res.data.data.mock_tests.map((m) => normalizeId(m) as unknown as MockTest);
}

export async function fetchMockTestAttempts(): Promise<MockTestAttempt[]> {
  const res = await apiClient.get<ApiResponse<{ attempts: RawDoc[] }>>('/mock-tests/attempts');
  return res.data.data.attempts.map((a) => normalizeId(a) as unknown as MockTestAttempt);
}

export async function fetchMockAttemptDetail(attemptId: string): Promise<MockTestAttempt> {
  const res = await apiClient.get<ApiResponse<{ attempt: RawDoc }>>(`/mock-tests/attempts/${attemptId}`);
  return normalizeId(res.data.data.attempt) as unknown as MockTestAttempt;
}

export async function submitMockTestAttempt(
  testId: string,
  payload: { answers: Record<string, number>; time_spent_seconds: number; proctoring_session_id?: string },
): Promise<MockTestAttempt> {
  const res = await apiClient.post<ApiResponse<{ attempt: RawDoc }>>(`/mock-tests/${testId}/submit`, payload);
  return normalizeId(res.data.data.attempt) as unknown as MockTestAttempt;
}

export async function createAdminMockTest(payload: {
  title: string;
  model_type: string;
  subject: string;
  difficulty: string;
  skills?: string[];
  duration_minutes: number;
  questions: Array<{ prompt: string; options: string[]; correct_option_index: number; explanation?: string }>;
}): Promise<MockTest> {
  const res = await apiClient.post<ApiResponse<{ mock_test: RawDoc }>>('/admin/mock-tests', payload);
  return normalizeId(res.data.data.mock_test) as unknown as MockTest;
}

export async function updateAdminMockTest(
  testId: string,
  payload: Partial<{
    title: string;
    model_type: string;
    subject: string;
    difficulty: string;
    skills: string[];
    duration_minutes: number;
  }>,
): Promise<MockTest> {
  const res = await apiClient.put<ApiResponse<{ mock_test: RawDoc }>>(`/admin/mock-tests/${testId}`, payload);
  return normalizeId(res.data.data.mock_test) as unknown as MockTest;
}

export async function deleteAdminMockTest(testId: string): Promise<void> {
  await apiClient.delete(`/admin/mock-tests/${testId}`);
}

export async function fetchInterviewSessions(): Promise<InterviewSession[]> {
  const res = await apiClient.get<ApiResponse<{ sessions: RawDoc[] }>>('/interviews/sessions');
  return res.data.data.sessions.map((s) => normalizeId(s) as unknown as InterviewSession);
}

export async function fetchPendingCourseInterviewTrigger(): Promise<{
  _id?: string;
  course_id: string;
  course_title: string;
  category?: string;
  skills?: string[];
  status: string;
} | null> {
  const res = await apiClient.get<
    ApiResponse<{
      pending_trigger: {
        _id?: string;
        course_id: string;
        course_title: string;
        category?: string;
        skills?: string[];
        status: string;
      } | null;
    }>
  >('/interviews/pending-trigger');
  return res.data.data.pending_trigger;
}

export async function startInterviewSession(payload: {
  category: string;
  difficulty?: string;
  role_focus: string;
  course_id?: string;
  voice_profile?: string;
  question_count?: number;
  proctoring_session_id?: string;
}): Promise<InterviewSession> {
  const res = await apiClient.post<ApiResponse<{ session: RawDoc }>>('/interviews/start', payload);
  return normalizeId(res.data.data.session) as unknown as InterviewSession;
}

export async function synthesizeInterviewTts(payload: {
  text: string;
  voice_name?: string;
}): Promise<{ ok: boolean; audio_b64?: string; mime_type?: string; source?: string }> {
  const res = await apiClient.post<
    ApiResponse<{ ok: boolean; audio_b64?: string; mime_type?: string; source?: string }>
  >('/interviews/tts', payload);
  return res.data.data;
}

export async function submitInterviewAnswer(
  sessionId: string,
  payload: { question_id: string; answer_text: string },
): Promise<InterviewSession> {
  const res = await apiClient.post<ApiResponse<{ session: RawDoc }>>(
    `/interviews/${sessionId}/answer`,
    payload,
  );
  return normalizeId(res.data.data.session) as unknown as InterviewSession;
}

export async function fetchAdminInterviewQuestions(): Promise<InterviewQuestionItem[]> {
  const res = await apiClient.get<ApiResponse<{ questions: RawDoc[] }>>('/admin/interviews');
  return res.data.data.questions.map((q) => normalizeId(q) as unknown as InterviewQuestionItem);
}

export async function createAdminInterviewQuestion(payload: {
  prompt: string;
  category: string;
  difficulty: string;
  expected_keywords: string[];
  course_id?: string | null;
  reference_answer?: string;
}): Promise<InterviewQuestionItem> {
  const res = await apiClient.post<ApiResponse<{ question: RawDoc }>>('/admin/interviews', payload);
  return normalizeId(res.data.data.question) as unknown as InterviewQuestionItem;
}

export async function updateAdminInterviewQuestion(
  questionId: string,
  payload: Partial<{
    prompt: string;
    category: string;
    difficulty: string;
    expected_keywords: string[];
    course_id: string | null;
    reference_answer: string;
  }>,
): Promise<InterviewQuestionItem> {
  const res = await apiClient.put<ApiResponse<{ question: RawDoc }>>(
    `/admin/interviews/${questionId}`,
    payload,
  );
  return normalizeId(res.data.data.question) as unknown as InterviewQuestionItem;
}

export async function deleteAdminInterviewQuestion(questionId: string): Promise<void> {
  await apiClient.delete(`/admin/interviews/${questionId}`);
}

export interface AdminInterviewTrigger {
  id: string;
  user_id: string;
  student_name?: string;
  student_email?: string;
  course_id?: string;
  course_title?: string;
  assigned_by?: string;
  status: string;
  created_at?: string;
}

export async function fetchAdminInterviewTriggers(): Promise<AdminInterviewTrigger[]> {
  const res = await apiClient.get<ApiResponse<{ triggers: RawDoc[] }>>('/admin/interviews/triggers');
  return res.data.data.triggers.map((t) => normalizeId(t) as unknown as AdminInterviewTrigger);
}

export async function deleteAdminInterviewTrigger(triggerId: string): Promise<void> {
  await apiClient.delete(`/admin/interviews/triggers/${triggerId}`);
}

export interface AdminInterviewSession extends InterviewSession {
  student_name?: string;
  student_email?: string;
  final_score?: number;
  faculty_review?: {
    decision: string;
    review_notes: string;
    score_override: number | null;
    reviewed_by: string;
    reviewed_at: string;
  };
}

export async function fetchAdminInterviewSessions(status = 'all'): Promise<AdminInterviewSession[]> {
  const res = await apiClient.get<ApiResponse<{ sessions: RawDoc[] }>>('/admin/interviews/sessions', {
    params: { status },
  });
  return res.data.data.sessions.map((s) => normalizeId(s) as unknown as AdminInterviewSession);
}

export async function reviewAdminInterviewSession(
  sessionId: string,
  payload: {
    decision: 'approve' | 'invalidate' | 'request_retake';
    review_notes?: string;
    score_override?: number | null;
  },
): Promise<AdminInterviewSession> {
  const res = await apiClient.post<ApiResponse<{ session: RawDoc }>>(
    `/admin/interviews/sessions/${sessionId}/review`,
    payload,
  );
  return normalizeId(res.data.data.session) as unknown as AdminInterviewSession;
}

export async function fetchProctoringPolicyStatus(): Promise<{
  policy: ProctoringPolicyConfig;
  accepted: boolean;
  accepted_at: string | null;
  accepted_version: string;
}> {
  const res = await apiClient.get<
    ApiResponse<{
      policy: ProctoringPolicyConfig;
      accepted: boolean;
      accepted_at: string | null;
      accepted_version: string;
    }>
  >('/proctoring/policy');
  return res.data.data;
}

export async function acceptProctoringPolicy(): Promise<{
  accepted: boolean;
  policy_version: string;
}> {
  const res = await apiClient.post<ApiResponse<{ accepted: boolean; policy_version: string }>>(
    '/proctoring/policy/accept',
    { accepted: true },
  );
  return res.data.data;
}

export async function verifyProctoringIdentity(payload: {
  image_b64: string;
  assessment_type: ProctoringAssessmentType;
}): Promise<{
  ok: boolean;
  face_count: number;
  identity_verified: boolean;
  confidence_score: number;
  lighting_ok: boolean;
  brightness?: number;
  sharpness?: number;
  notes: string;
  verified_at: string;
  student_name?: string;
  reference_avatar_present?: boolean;
}> {
  const res = await apiClient.post<
    ApiResponse<{
      ok: boolean;
      face_count: number;
      identity_verified: boolean;
      confidence_score: number;
      lighting_ok: boolean;
      brightness?: number;
      sharpness?: number;
      notes: string;
      verified_at: string;
      student_name?: string;
      reference_avatar_present?: boolean;
    }>
  >('/proctoring/verify-identity', payload);
  return res.data.data;
}

export async function startProctoringSession(payload: {
  assessment_type: ProctoringAssessmentType;
  assessment_title: string;
  reference_id?: string;
  course_id?: string;
  course_title?: string;
  fullscreen_verified?: boolean;
  camera_verified?: boolean;
  microphone_verified?: boolean;
  privacy_consent_accepted?: boolean;
  compatibility_report?: {
    camera: boolean;
    microphone: boolean;
    browser_supported: boolean;
    latency_ms: number;
    fullscreen_supported: boolean;
  };
  identity_verification?: {
    identity_verified: boolean;
    confidence_score: number;
  };
  demo_verified?: boolean;
  demo_events_tested?: string[];
  ai_engine_mode?: string;
}): Promise<ProctoringSession> {
  const res = await apiClient.post<ApiResponse<{ session: RawDoc }>>(
    '/proctoring/sessions/start',
    payload,
  );
  return normalizeId(res.data.data.session) as unknown as ProctoringSession;
}

export async function logProctoringEvent(
  sessionId: string,
  payload: {
    event_type: string;
    details: string;
    counts_as_violation?: boolean;
    risk_level?: string;
    ai_confidence?: number;
    evidence_snapshot?: string;
  },
): Promise<{
  session: ProctoringSession;
  auto_terminate: boolean;
  warning?: {
    warning_level: 'initial' | 'strict' | 'admin_review' | 'terminated';
    tier_label: string;
    alert_message: string;
    guidance: string;
    severity: string;
  };
}> {
  const res = await apiClient.post<
    ApiResponse<{
      session: RawDoc;
      auto_terminate: boolean;
      warning?: {
        warning_level: 'initial' | 'strict' | 'admin_review' | 'terminated';
        tier_label: string;
        alert_message: string;
        guidance: string;
        severity: string;
      };
    }>
  >(`/proctoring/sessions/${sessionId}/event`, payload);
  return {
    session: normalizeId(res.data.data.session) as unknown as ProctoringSession,
    auto_terminate: res.data.data.auto_terminate,
    warning: res.data.data.warning,
  };
}

export async function sendProctoringHeartbeat(
  sessionId: string,
  payload: {
    connection_quality: string;
    camera_active: boolean;
    mic_active: boolean;
    ai_engine_mode?: string;
  },
): Promise<{ session: ProctoringSession; locked: boolean; status: string }> {
  const res = await apiClient.post<
    ApiResponse<{ session: RawDoc; locked: boolean; status: string }>
  >(`/proctoring/sessions/${sessionId}/heartbeat`, payload);
  return {
    session: normalizeId(res.data.data.session) as unknown as ProctoringSession,
    locked: res.data.data.locked,
    status: res.data.data.status,
  };
}

export async function completeProctoringSession(sessionId: string): Promise<ProctoringSession> {
  const res = await apiClient.post<ApiResponse<{ session: RawDoc }>>(
    `/proctoring/sessions/${sessionId}/complete`,
  );
  return normalizeId(res.data.data.session) as unknown as ProctoringSession;
}

export async function submitProctoringAppeal(
  sessionId: string,
  reason: string,
): Promise<ProctoringSession> {
  const res = await apiClient.post<ApiResponse<{ session: RawDoc }>>(
    `/proctoring/sessions/${sessionId}/appeal`,
    { reason },
  );
  return normalizeId(res.data.data.session) as unknown as ProctoringSession;
}

export async function fetchMyProctoringSessions(): Promise<ProctoringSession[]> {
  const res = await apiClient.get<ApiResponse<{ sessions: RawDoc[] }>>('/proctoring/my-sessions');
  return res.data.data.sessions.map((s) => normalizeId(s) as unknown as ProctoringSession);
}

export async function fetchAdminProctoringSessions(params?: {
  status?: string;
  assessment_type?: string;
  risk_level?: string;
  violation_type?: string;
  course_id?: string;
  student?: string;
  appeal_status?: string;
}): Promise<{
  sessions: ProctoringSession[];
  summary: {
    total_monitored: number;
    active_now: number;
    flagged_terminated: number;
    clean_completed: number;
    pending_appeals?: number;
    high_risk_count?: number;
    suspicious_count?: number;
    avg_integrity_score?: number;
  };
  policy?: ProctoringPolicyConfig;
}> {
  const res = await apiClient.get<
    ApiResponse<{
      sessions: RawDoc[];
      summary: {
        total_monitored: number;
        active_now: number;
        flagged_terminated: number;
        clean_completed: number;
        pending_appeals?: number;
        high_risk_count?: number;
        suspicious_count?: number;
        avg_integrity_score?: number;
      };
      policy?: ProctoringPolicyConfig;
    }>
  >('/admin/proctoring', { params });
  return {
    sessions: res.data.data.sessions.map((s) => normalizeId(s) as unknown as ProctoringSession),
    summary: res.data.data.summary,
    policy: res.data.data.policy,
  };
}

export async function fetchAdminProctoringEvents(sessionId: string): Promise<ProctoringEvent[]> {
  const res = await apiClient.get<ApiResponse<{ events: ProctoringEvent[] }>>(
    `/admin/proctoring/${sessionId}/events`,
  );
  return res.data.data.events;
}

export async function reviewAdminProctoringSession(
  sessionId: string,
  payload: { decision: 'approve' | 'invalidate'; allow_retake?: boolean; review_notes?: string },
): Promise<ProctoringSession> {
  const res = await apiClient.post<ApiResponse<{ session: RawDoc }>>(
    `/admin/proctoring/${sessionId}/review`,
    payload,
  );
  return normalizeId(res.data.data.session) as unknown as ProctoringSession;
}

export async function unlockAdminProctoringSession(sessionId: string): Promise<ProctoringSession> {
  const res = await apiClient.post<ApiResponse<{ session: RawDoc }>>(
    `/admin/proctoring/${sessionId}/unlock`,
  );
  return normalizeId(res.data.data.session) as unknown as ProctoringSession;
}

export async function updateAdminProctoringPolicy(
  payload: Partial<ProctoringPolicyConfig>,
): Promise<ProctoringPolicyConfig> {
  const res = await apiClient.put<ApiResponse<{ policy: ProctoringPolicyConfig }>>(
    '/admin/proctoring/policy',
    payload,
  );
  return res.data.data.policy;
}

export async function downloadAdminProctoringReport(format: 'csv' | 'json' = 'csv'): Promise<Blob> {
  const res = await apiClient.get('/admin/proctoring/report', {
    params: { format },
    responseType: 'blob',
  });
  return res.data as Blob;
}
