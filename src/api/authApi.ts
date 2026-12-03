import { apiClient, setInMemoryToken } from './client';
import type { ApiResponse, User, UserSessionItem } from '../types/auth';

export interface RegisterPayload {
  full_name: string;
  email: string;
  password: string;
  department: string;
  semester: string;
  referral_code?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface AuthResult {
  user: User;
  access_token: string;
  token_type: string;
}

export async function registerStudent(payload: RegisterPayload): Promise<AuthResult> {
  const res = await apiClient.post<ApiResponse<AuthResult>>('/auth/register', payload);
  setInMemoryToken(res.data.data.access_token);
  return res.data.data;
}

export async function loginStudent(payload: LoginPayload): Promise<AuthResult> {
  const res = await apiClient.post<ApiResponse<AuthResult>>('/auth/login', payload);
  setInMemoryToken(res.data.data.access_token);
  return res.data.data;
}

export async function loginAdmin(payload: LoginPayload): Promise<AuthResult> {
  const res = await apiClient.post<ApiResponse<AuthResult>>('/auth/admin/login', payload);
  setInMemoryToken(res.data.data.access_token);
  return res.data.data;
}

export async function logoutSession(): Promise<void> {
  try {
    await apiClient.post('/auth/logout');
  } finally {
    setInMemoryToken(null);
  }
}

export async function fetchCurrentUser(): Promise<User> {
  const res = await apiClient.get<ApiResponse<{ user: User }>>('/auth/me');
  return res.data.data.user;
}

export async function fetchSession(): Promise<User | null> {
  const res = await apiClient.get<ApiResponse<{ authenticated: boolean; user: User | null }>>(
    '/auth/session',
  );
  return res.data.data.authenticated ? res.data.data.user : null;
}

export async function fetchActiveSessions(): Promise<UserSessionItem[]> {
  const res = await apiClient.get<ApiResponse<{ sessions: UserSessionItem[] }>>('/auth/sessions');
  return res.data.data.sessions;
}

export async function revokeSessionByJti(jti: string): Promise<void> {
  await apiClient.post(`/auth/sessions/${jti}/revoke`);
}

export async function revokeOtherSessions(): Promise<{ revoked_count: number }> {
  const res = await apiClient.post<ApiResponse<{ revoked_count: number }>>('/auth/sessions/revoke-other');
  return res.data.data;
}

export async function changePassword(payload: {
  current_password: string;
  new_password: string;
}): Promise<void> {
  await apiClient.post('/auth/change-password', payload);
}

export async function requestPasswordReset(email: string): Promise<{
  requested: boolean;
  dev_reset_token?: string;
  expires_at?: string;
}> {
  const res = await apiClient.post<
    ApiResponse<{ requested: boolean; dev_reset_token?: string; expires_at?: string }>
  >('/auth/forgot-password', { email });
  return res.data.data;
}

export async function resetPassword(token: string, new_password: string): Promise<void> {
  await apiClient.post('/auth/reset-password', { token, new_password });
}

export async function verifyStudentEmail(): Promise<void> {
  await apiClient.post('/auth/verify-email');
}

export async function checkBackendHealth(): Promise<{
  status: string;
  database: string;
  mongodb_status: string;
}> {
  const res = await apiClient.get<
    ApiResponse<{ status: string; database: string; mongodb_status: string }>
  >('/health');
  return res.data.data;
}
