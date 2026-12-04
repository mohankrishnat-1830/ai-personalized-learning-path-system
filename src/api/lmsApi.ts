import { apiClient } from './client';
import type { ApiResponse, NotificationItem } from '../types/auth';
import type {
  Course,
  CourseCategory,
  CourseDetailData,
  CourseModule,
  FinalAssessmentConfig,
  ModuleCheckpointConfig,
  NotificationsData,
  ProgressHistoryItem,
  Quiz,
  QuizQuestion,
  QuizResultHistoryItem,
  QuizSubmissionResult,
  ResourceItem,
  Topic,
  TopicActivity,
  TopicPerformanceItem,
} from '../types/lms';

type RawDoc = Record<string, unknown>;

function normalizeId<T extends RawDoc>(doc: T): T & { id: string } {
  const resolvedId = String(doc.id || doc._id || '');
  return { ...doc, id: resolvedId };
}

export async function fetchCourses(params?: {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  difficulty?: string;
}): Promise<{
  courses: Course[];
  meta: { page: number; limit: number; total: number; total_pages: number };
}> {
  const res = await apiClient.get<ApiResponse<{ courses: RawDoc[] }>>('/courses', { params });
  return {
    courses: res.data.data.courses.map((c) => normalizeId(c) as unknown as Course),
    meta: res.data.meta || { page: 1, limit: 12, total: 0, total_pages: 1 },
  };
}

export async function fetchCourseCategories(): Promise<CourseCategory[]> {
  const res = await apiClient.get<ApiResponse<{ categories: RawDoc[] }>>('/courses/categories');
  return res.data.data.categories.map((c) => normalizeId(c) as unknown as CourseCategory);
}

export async function fetchCourseDetail(courseId: string): Promise<CourseDetailData> {
  const res = await apiClient.get<ApiResponse<CourseDetailData>>(`/courses/${courseId}`);
  return res.data.data;
}

export async function enrollInCourse(courseId: string): Promise<{ id: string }> {
  const res = await apiClient.post<ApiResponse<{ enrollment: { id: string } }>>(
    `/courses/${courseId}/enroll`,
  );
  return res.data.data.enrollment;
}

export async function claimCourseCertificate(courseId: string): Promise<{
  id: string;
  title: string;
  credential_code: string;
  issued_at: string;
}> {
  const res = await apiClient.post<
    ApiResponse<{ certificate: { id: string; title: string; credential_code: string; issued_at: string } }>
  >(`/courses/${courseId}/certificate`);
  return res.data.data.certificate;
}

export async function fetchLearningProgress(): Promise<ProgressHistoryItem[]> {
  const res = await apiClient.get<ApiResponse<{ items: ProgressHistoryItem[] }>>('/progress');
  return res.data.data.items;
}

export async function updateTopicProgress(payload: {
  course_id: string;
  topic_id: string;
  completed: boolean;
  minutes_spent?: number;
}): Promise<{
  course_id: string;
  topic_id: string;
  completed: boolean;
  completion_percentage: number;
  completed_topic_ids: string[];
  status: string;
  time_spent_minutes: number;
}> {
  const res = await apiClient.post<
    ApiResponse<{
      course_id: string;
      topic_id: string;
      completed: boolean;
      completion_percentage: number;
      completed_topic_ids: string[];
      status: string;
      time_spent_minutes: number;
    }>
  >('/progress/update', payload);
  return res.data.data;
}

export async function recordVideoProgress(payload: {
  course_id: string;
  topic_id: string;
  watch_percentage: number;
  playback_rate: number;
  minutes_spent?: number;
  completed?: boolean;
}): Promise<{
  course_id: string;
  topic_id: string;
  watch_percentage: number;
  max_video_speed: number;
  video_completed: boolean;
  quiz_unlocked: boolean;
  completion_percentage: number;
  video_completed_topic_ids: string[];
  quiz_completed_topic_ids: string[];
  coding_completed_topic_ids: string[];
  completed_topic_ids: string[];
  status: string;
}> {
  const res = await apiClient.post<
    ApiResponse<{
      course_id: string;
      topic_id: string;
      watch_percentage: number;
      max_video_speed: number;
      video_completed: boolean;
      quiz_unlocked: boolean;
      completion_percentage: number;
      video_completed_topic_ids: string[];
      quiz_completed_topic_ids: string[];
      coding_completed_topic_ids: string[];
      completed_topic_ids: string[];
      status: string;
    }>
  >('/progress/video-complete', payload);
  return res.data.data;
}

export async function fetchTopicPerformance(): Promise<TopicPerformanceItem[]> {
  const res = await apiClient.get<ApiResponse<{ topics: TopicPerformanceItem[] }>>('/progress/topics');
  return res.data.data.topics;
}

export async function fetchQuizForAttempt(
  quizId: string,
): Promise<{ quiz: Quiz; questions: QuizQuestion[] }> {
  const res = await apiClient.get<ApiResponse<{ quiz: Quiz; questions: QuizQuestion[] }>>(
    `/quizzes/${quizId}`,
  );
  return res.data.data;
}

export async function submitQuizAttempt(
  quizId: string,
  payload: { answers: Record<string, number>; time_spent_seconds: number; proctoring_session_id?: string },
): Promise<QuizSubmissionResult> {
  const res = await apiClient.post<ApiResponse<QuizSubmissionResult>>(
    `/quizzes/${quizId}/submit`,
    payload,
  );
  return res.data.data;
}

export async function fetchQuizResults(): Promise<QuizResultHistoryItem[]> {
  const res = await apiClient.get<ApiResponse<{ results: QuizResultHistoryItem[] }>>('/quizzes/results');
  return res.data.data.results;
}

export async function fetchQuizResultDetail(resultId: string): Promise<QuizResultHistoryItem> {
  const res = await apiClient.get<ApiResponse<{ result: QuizResultHistoryItem }>>(
    `/quizzes/results/${resultId}`,
  );
  return res.data.data.result;
}

export async function fetchNotifications(page = 1, limit = 25): Promise<NotificationsData> {
  const res = await apiClient.get<
    ApiResponse<{ notifications: Array<NotificationItem & { id?: string }>; unread_count: number }>
  >('/notifications', { params: { page, limit } });
  const normalized = res.data.data.notifications.map((n) => {
    const resolved = n.id || n._id || '';
    return { ...n, _id: resolved, id: resolved };
  });
  return {
    notifications: normalized,
    unread_count: res.data.data.unread_count,
    meta: res.data.meta || { page: 1, limit, total: 0, total_pages: 1 },
  };
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await apiClient.put(`/notifications/${notificationId}/read`);
}

export async function markAllNotificationsRead(): Promise<number> {
  const res = await apiClient.put<ApiResponse<{ updated_count: number }>>('/notifications/read-all');
  return res.data.data.updated_count;
}

export async function updateAdminCourse(
  courseId: string,
  payload: Partial<{
    title: string;
    category: string;
    difficulty: string;
    banner_theme: string;
    short_description: string;
    description: string;
    duration_hours: number;
    skills: string[];
    learning_objectives: string[];
    prerequisites: string[];
    final_assessment_config: FinalAssessmentConfig;
    banner_url: string;
    cover_image_url: string;
    thumbnail_url: string;
    display_order: number;
    status: 'published' | 'draft';
    is_published: boolean;
    managed_by: string;
    copyright_owner: string;
    license_type: string;
    originality_attested: boolean;
  }>,
): Promise<Course> {
  const res = await apiClient.put<ApiResponse<{ course: RawDoc }>>(
    `/admin/courses/${courseId}`,
    payload,
  );
  return normalizeId(res.data.data.course) as unknown as Course;
}

export async function uploadCourseMedia(
  file: File,
  kind: 'banner' | 'thumbnail' = 'banner',
): Promise<{ url: string; kind: string }> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('kind', kind);
  const res = await apiClient.post<ApiResponse<{ url: string; kind: string }>>(
    '/admin/courses/upload-media',
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return res.data.data;
}

export async function uploadCourseBanner(
  courseId: string,
  file: File,
  kind: 'banner' | 'thumbnail' = 'banner',
): Promise<{ url: string; kind: string; course: Course }> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('kind', kind);
  const res = await apiClient.post<ApiResponse<{ url: string; kind: string; course: RawDoc }>>(
    `/admin/courses/${courseId}/banner`,
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return {
    url: res.data.data.url,
    kind: res.data.data.kind,
    course: normalizeId(res.data.data.course) as unknown as Course,
  };
}

export async function reorderAdminCourses(
  orders: Array<{ course_id: string; display_order: number }>,
): Promise<void> {
  await apiClient.patch('/admin/courses/reorder', { orders });
}

export async function submitCourseFeedback(
  courseId: string,
  payload: { rating: number; comment?: string },
): Promise<{ rating: number | null; rating_count: number; my_rating: number }> {
  const res = await apiClient.post<
    ApiResponse<{ rating: number | null; rating_count: number; my_rating: number }>
  >(`/courses/${courseId}/feedback`, payload);
  return res.data.data;
}

export async function recordActivityProgress(payload: {
  course_id: string;
  topic_id: string;
  activity_id: string;
  status?: 'completed' | 'in_progress' | 'failed';
  minutes_spent?: number;
}): Promise<{
  course_id: string;
  topic_id: string;
  activity_id: string;
  activity_status: string;
  completed_activity_ids: string[];
  activity_status_map: Record<string, 'completed' | 'in_progress' | 'failed'>;
  completed_topic_ids: string[];
  completion_percentage: number;
  status: string;
}> {
  const res = await apiClient.post<
    ApiResponse<{
      course_id: string;
      topic_id: string;
      activity_id: string;
      activity_status: string;
      completed_activity_ids: string[];
      activity_status_map: Record<string, 'completed' | 'in_progress' | 'failed'>;
      completed_topic_ids: string[];
      completion_percentage: number;
      status: string;
    }>
  >('/progress/activity-complete', payload);
  return res.data.data;
}

export async function fetchAdminCourseEnrollments(courseId: string): Promise<
  Array<{
    id: string;
    user_id: string;
    student_name: string;
    student_email: string;
    department?: string;
    progress_percentage: number;
    status: string;
    enrolled_at?: string | null;
  }>
> {
  const res = await apiClient.get<
    ApiResponse<{
      enrollments: Array<{
        id: string;
        user_id: string;
        student_name: string;
        student_email: string;
        department?: string;
        progress_percentage: number;
        status: string;
        enrolled_at?: string | null;
      }>;
    }>
  >(`/admin/courses/${courseId}/enrollments`);
  return res.data.data.enrollments;
}

export async function fetchAdminModules(courseId?: string): Promise<CourseModule[]> {
  const res = await apiClient.get<ApiResponse<{ modules: RawDoc[] }>>('/admin/modules', {
    params: courseId ? { course_id: courseId } : undefined,
  });
  return res.data.data.modules.map((m) => normalizeId(m) as unknown as CourseModule);
}

export async function createAdminModule(payload: {
  course_id: string;
  title: string;
  description: string;
  order?: number;
  is_mandatory?: boolean;
  checkpoint_config?: ModuleCheckpointConfig;
  is_published?: boolean;
}): Promise<CourseModule> {
  const res = await apiClient.post<ApiResponse<{ module: RawDoc }>>('/admin/modules', payload);
  return normalizeId(res.data.data.module) as unknown as CourseModule;
}

export async function updateAdminModule(
  moduleId: string,
  payload: Partial<{
    title: string;
    description: string;
    order: number;
    is_mandatory: boolean;
    checkpoint_config: ModuleCheckpointConfig;
    is_published: boolean;
  }>,
): Promise<CourseModule> {
  const res = await apiClient.put<ApiResponse<{ module: RawDoc }>>(`/admin/modules/${moduleId}`, payload);
  return normalizeId(res.data.data.module) as unknown as CourseModule;
}

export async function deleteAdminModule(moduleId: string): Promise<void> {
  await apiClient.delete(`/admin/modules/${moduleId}`);
}

export async function reorderAdminModules(courseId: string, moduleIds: string[]): Promise<CourseModule[]> {
  const res = await apiClient.patch<ApiResponse<{ modules: RawDoc[] }>>('/admin/modules/reorder', {
    course_id: courseId,
    module_ids: moduleIds,
  });
  return res.data.data.modules.map((m) => normalizeId(m) as unknown as CourseModule);
}

export async function assignAdminCourseManager(
  courseId: string,
  managedByUserId: string,
): Promise<Course> {
  const res = await apiClient.patch<ApiResponse<{ course: RawDoc }>>(
    `/admin/courses/${courseId}/manager`,
    { managed_by: managedByUserId },
  );
  return normalizeId(res.data.data.course) as unknown as Course;
}

export async function deleteAdminCourse(courseId: string): Promise<void> {
  await apiClient.delete(`/admin/courses/${courseId}`);
}

export async function fetchAdminTopicsAndResources(courseId?: string): Promise<{
  topics: Topic[];
  videos: ResourceItem[];
  pdfs: ResourceItem[];
}> {
  const res = await apiClient.get<
    ApiResponse<{ topics: RawDoc[]; videos: RawDoc[]; pdfs: RawDoc[] }>
  >('/admin/topics', { params: courseId ? { course_id: courseId } : undefined });
  return {
    topics: res.data.data.topics.map((t) => normalizeId(t) as unknown as Topic),
    videos: res.data.data.videos.map((v) => normalizeId(v) as unknown as ResourceItem),
    pdfs: res.data.data.pdfs.map((p) => normalizeId(p) as unknown as ResourceItem),
  };
}

export async function createAdminTopic(payload: {
  course_id: string;
  module_id?: string;
  title: string;
  summary: string;
  study_notes?: string;
  practical_example?: string;
  difficulty: string;
  estimated_minutes: number;
  order?: number;
  is_mandatory?: boolean;
  activities?: TopicActivity[];
  managed_by?: string;
  copyright_owner?: string;
  license_type?: string;
  originality_attested?: boolean;
}): Promise<Topic> {
  const res = await apiClient.post<ApiResponse<{ topic: RawDoc }>>('/admin/topics', payload);
  return normalizeId(res.data.data.topic) as unknown as Topic;
}

export async function updateAdminTopic(
  topicId: string,
  payload: Partial<{
    module_id: string;
    title: string;
    summary: string;
    study_notes: string;
    practical_example: string;
    difficulty: string;
    estimated_minutes: number;
    order: number;
    is_mandatory: boolean;
    activities: TopicActivity[];
  }>,
): Promise<Topic> {
  const res = await apiClient.put<ApiResponse<{ topic: RawDoc }>>(`/admin/topics/${topicId}`, payload);
  return normalizeId(res.data.data.topic) as unknown as Topic;
}

export async function reorderAdminTopics(topicIds: string[]): Promise<void> {
  await apiClient.patch('/admin/topics/reorder', { topic_ids: topicIds });
}

export async function reorderAdminTopicActivities(topicId: string, activityIds: string[]): Promise<Topic> {
  const res = await apiClient.patch<ApiResponse<{ topic: RawDoc }>>(
    `/admin/topics/${topicId}/activities/reorder`,
    { activity_ids: activityIds },
  );
  return normalizeId(res.data.data.topic) as unknown as Topic;
}

export async function deleteAdminTopic(topicId: string): Promise<void> {
  await apiClient.delete(`/admin/topics/${topicId}`);
}

export async function createAdminResourceUrl(payload: {
  resource_type: 'video' | 'pdf';
  course_id: string;
  topic_id?: string;
  title: string;
  url: string;
  duration_minutes: number;
  copyright_owner?: string;
  license_type?: string;
}): Promise<ResourceItem> {
  const res = await apiClient.post<ApiResponse<{ resource: RawDoc }>>('/admin/resources', payload);
  return normalizeId(res.data.data.resource) as unknown as ResourceItem;
}

export async function uploadAdminResourceFile(payload: {
  resource_type: 'video' | 'pdf';
  course_id: string;
  topic_id?: string;
  title: string;
  duration_minutes: number;
  file: File;
}): Promise<ResourceItem> {
  const formData = new FormData();
  formData.append('resource_type', payload.resource_type);
  formData.append('course_id', payload.course_id);
  if (payload.topic_id) formData.append('topic_id', payload.topic_id);
  formData.append('title', payload.title);
  formData.append('duration_minutes', String(payload.duration_minutes));
  formData.append('file', payload.file);

  const res = await apiClient.post<ApiResponse<{ resource: RawDoc }>>('/admin/resources', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return normalizeId(res.data.data.resource) as unknown as ResourceItem;
}

export async function deleteAdminResource(
  resourceType: 'video' | 'pdf',
  resourceId: string,
): Promise<void> {
  await apiClient.delete(`/admin/resources/${resourceType}/${resourceId}`);
}

export async function fetchAdminQuizzes(): Promise<Quiz[]> {
  const res = await apiClient.get<ApiResponse<{ quizzes: RawDoc[] }>>('/admin/quizzes');
  return res.data.data.quizzes.map((q) => normalizeId(q) as unknown as Quiz);
}

export async function createAdminQuiz(payload: {
  course_id: string;
  module_id?: string;
  topic_id?: string;
  scope?: 'topic' | 'module';
  passing_score?: number;
  title: string;
  description: string;
  difficulty: string;
  time_limit_minutes: number;
  managed_by?: string;
  copyright_owner?: string;
  license_type?: string;
  originality_attested?: boolean;
}): Promise<Quiz> {
  const res = await apiClient.post<ApiResponse<{ quiz: RawDoc }>>('/admin/quizzes', payload);
  return normalizeId(res.data.data.quiz) as unknown as Quiz;
}

export async function assignAdminQuizManager(
  quizId: string,
  managedByUserId: string,
): Promise<Quiz> {
  const res = await apiClient.patch<ApiResponse<{ quiz: RawDoc }>>(
    `/admin/quizzes/${quizId}/manager`,
    { managed_by: managedByUserId },
  );
  return normalizeId(res.data.data.quiz) as unknown as Quiz;
}

export async function addAdminQuizQuestion(
  quizId: string,
  payload: {
    prompt: string;
    options: string[];
    correct_option_index: number;
    explanation: string;
    marks?: number;
  },
): Promise<QuizQuestion> {
  const res = await apiClient.post<ApiResponse<{ question: RawDoc }>>(
    `/admin/quizzes/${quizId}/questions`,
    payload,
  );
  return normalizeId(res.data.data.question) as unknown as QuizQuestion;
}

export async function deleteAdminQuiz(quizId: string): Promise<void> {
  await apiClient.delete(`/admin/quizzes/${quizId}`);
}

export async function broadcastAdminNotification(payload: {
  title: string;
  message: string;
  category: string;
}): Promise<{ recipients: number; title: string }> {
  const res = await apiClient.post<ApiResponse<{ recipients: number; title: string }>>(
    '/admin/notifications/broadcast',
    payload,
  );
  return res.data.data;
}
