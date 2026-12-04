import { apiClient } from './client';
import type {
  AdminDashboardData,
  ApiResponse,
  AuditLogItem,
  CourseItem,
  ManagerAccount,
  RbacOverviewData,
  ReferralSummaryData,
  StudentDashboardData,
  ThemeMode,
  User,
  UserRole,
} from '../types/auth';

import type { AdminStudentDirectoryItem, Student360Overview } from '../types/platform';

export async function fetchStudentDashboard(): Promise<StudentDashboardData> {
  const res = await apiClient.get<ApiResponse<StudentDashboardData>>('/students/dashboard');
  return res.data.data;
}

export async function updateStudentProfile(payload: {
  full_name?: string;
  phone?: string;
  qualification?: string;
  college?: string;
  academic_year?: string;
  department?: string;
  semester?: string;
  headline?: string;
  bio?: string;
  skills?: string[];
  career_interests?: string[];
  avatar_url?: string;
  profile_completed?: boolean;
  theme_preference?: ThemeMode;
  custom_accent?: string;
  custom_secondary?: string;
  account_performance?: User['account_performance'];
  visibility_settings?: User['visibility_settings'];
  data_privacy_settings?: User['data_privacy_settings'];
  notification_preferences?: User['notification_preferences'];
}): Promise<User> {
  const res = await apiClient.put<ApiResponse<{ profile: User }>>('/students/profile', payload);
  return res.data.data.profile;
}

export async function exportStudentData(): Promise<Record<string, unknown>> {
  const res = await apiClient.get<ApiResponse<{ export: Record<string, unknown> }>>('/students/export-data');
  return res.data.data.export;
}

export async function uploadStudentAvatar(file: File): Promise<{ avatar_url: string; profile: User }> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await apiClient.post<ApiResponse<{ avatar_url: string; profile: User }>>(
    '/students/avatar',
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return res.data.data;
}

export async function fetchStudentReferrals(): Promise<ReferralSummaryData> {
  const res = await apiClient.get<ApiResponse<ReferralSummaryData>>('/students/referrals');
  return res.data.data;
}

export async function applyStudentReferralCode(
  referralCode: string,
): Promise<{ profile: User; credits_awarded: number }> {
  const res = await apiClient.post<ApiResponse<{ profile: User; credits_awarded: number }>>(
    '/students/referrals/apply',
    { referral_code: referralCode },
  );
  return res.data.data;
}

export async function fetchAdminDashboard(): Promise<AdminDashboardData> {
  const res = await apiClient.get<ApiResponse<AdminDashboardData>>('/admin/dashboard');
  return res.data.data;
}

export async function fetchAdminStudents(params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
}): Promise<{
  students: AdminStudentDirectoryItem[];
  meta: { page: number; limit: number; total: number; total_pages: number };
}> {
  const res = await apiClient.get<ApiResponse<{ students: AdminStudentDirectoryItem[] }>>('/admin/students', { params });
  return {
    students: res.data.data.students,
    meta: res.data.meta || { page: 1, limit: 15, total: 0, total_pages: 1 },
  };
}

export async function fetchStudent360Overview(studentId: string): Promise<Student360Overview> {
  const res = await apiClient.get<ApiResponse<Student360Overview>>(`/admin/students/${studentId}/overview`);
  return res.data.data;
}

export async function updateStudentProfileByStaff(
  studentId: string,
  payload: {
    full_name?: string;
    department?: string;
    semester?: string;
    college?: string;
    headline?: string;
    bio?: string;
    learning_streak?: number;
    skills?: string[] | string;
    is_active?: boolean;
    is_verified?: boolean;
  },
): Promise<User> {
  const res = await apiClient.put<ApiResponse<{ student: User }>>(`/admin/students/${studentId}`, payload);
  return res.data.data.student;
}

export async function performStudent360Action(
  studentId: string,
  payload: {
    action:
      | 'enroll_course'
      | 'unenroll_course'
      | 'clear_proctoring_locks'
      | 'issue_certificate'
      | 'recompute_ml'
      | 'revoke_sessions'
      | 'trigger_ai_interview'
      | 'send_notification';
    course_id?: string;
    course_title?: string;
    title?: string;
    message?: string;
  },
): Promise<Record<string, unknown>> {
  const res = await apiClient.post<ApiResponse<Record<string, unknown>>>(
    `/admin/students/${studentId}/actions`,
    payload,
  );
  return res.data.data;
}

export async function toggleStudentActiveStatus(
  studentId: string,
  isActive: boolean,
): Promise<User> {
  const res = await apiClient.patch<ApiResponse<{ student: User }>>(
    `/admin/students/${studentId}/status`,
    { is_active: isActive },
  );
  return res.data.data.student;
}

export async function fetchAdminAuditLogs(params: {
  page?: number;
  limit?: number;
}): Promise<{
  logs: AuditLogItem[];
  meta: { page: number; limit: number; total: number; total_pages: number };
}> {
  const res = await apiClient.get<ApiResponse<{ logs: AuditLogItem[] }>>('/admin/audit-logs', {
    params,
  });
  return {
    logs: res.data.data.logs,
    meta: res.data.meta || { page: 1, limit: 20, total: 0, total_pages: 1 },
  };
}

export async function fetchAdminCourses(): Promise<CourseItem[]> {
  const res = await apiClient.get<ApiResponse<{ courses: CourseItem[] }>>('/admin/courses');
  return res.data.data.courses;
}

export async function createAdminCourse(payload: {
  title: string;
  category: string;
  difficulty: string;
  banner_theme?: string;
  short_description?: string;
  description: string;
  duration_hours?: number;
  skills?: string[];
  learning_objectives?: string[];
  prerequisites?: string[];
  banner_url?: string;
  cover_image_url?: string;
  thumbnail_url?: string;
  display_order?: number;
  status?: 'published' | 'draft';
  is_published?: boolean;
  managed_by?: string;
  copyright_owner?: string;
  license_type?: string;
  originality_attested?: boolean;
}): Promise<CourseItem> {
  const res = await apiClient.post<ApiResponse<{ course: CourseItem }>>('/admin/courses', payload);
  return res.data.data.course;
}

export async function fetchAdminManagers(): Promise<ManagerAccount[]> {
  const res = await apiClient.get<ApiResponse<{ managers: ManagerAccount[] }>>('/admin/managers');
  return res.data.data.managers;
}

export async function fetchAdminRbacOverview(): Promise<RbacOverviewData> {
  const res = await apiClient.get<ApiResponse<RbacOverviewData>>('/admin/rbac/overview');
  return res.data.data;
}

export async function assignUserRole(userId: string, role: UserRole): Promise<User> {
  const res = await apiClient.patch<ApiResponse<{ user: User }>>(`/admin/users/${userId}/role`, {
    role,
  });
  return res.data.data.user;
}

export async function delegateUserPermissions(
  userId: string,
  payload: { custom_permissions: string[]; revoked_permissions: string[] },
): Promise<User> {
  const res = await apiClient.patch<ApiResponse<{ user: User }>>(
    `/admin/users/${userId}/permissions`,
    payload,
  );
  return res.data.data.user;
}

export async function revokeUserAllSessions(userId: string): Promise<{ revoked_count: number }> {
  const res = await apiClient.post<ApiResponse<{ revoked_count: number }>>(
    `/admin/users/${userId}/revoke-sessions`,
  );
  return res.data.data;
}
