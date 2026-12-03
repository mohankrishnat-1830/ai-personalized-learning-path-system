import { apiClient } from './client';
import type { ApiResponse } from '../types/auth';
import type {
  PortfolioProject,
  StudentPortfolioPayload,
  StudyBookmark,
  StudyNote,
  StudySchedule,
  SystemSettings,
} from '../types/platform';

type RawDoc = Record<string, unknown>;

function normalizeId<T extends RawDoc>(doc: T): T & { id: string } {
  const resolved = String(doc.id || doc._id || '');
  return { ...doc, id: resolved };
}

export async function fetchMyPortfolio(): Promise<StudentPortfolioPayload> {
  const res = await apiClient.get<ApiResponse<RawDoc>>('/portfolio');
  const d = res.data.data;
  return {
    ...(d as unknown as StudentPortfolioPayload),
    portfolio: normalizeId(d.portfolio as RawDoc) as unknown as StudentPortfolioPayload['portfolio'],
    certificates: (d.certificates as RawDoc[]).map((c) => normalizeId(c)) as unknown as StudentPortfolioPayload['certificates'],
  };
}

export async function updateMyPortfolio(payload: {
  summary?: string;
  github_url?: string;
  linkedin_url?: string;
  is_public?: boolean;
  projects?: PortfolioProject[];
  achievements?: string[];
}): Promise<StudentPortfolioPayload> {
  const res = await apiClient.put<ApiResponse<RawDoc>>('/portfolio', payload);
  const d = res.data.data;
  return {
    ...(d as unknown as StudentPortfolioPayload),
    portfolio: normalizeId(d.portfolio as RawDoc) as unknown as StudentPortfolioPayload['portfolio'],
    certificates: (d.certificates as RawDoc[]).map((c) => normalizeId(c)) as unknown as StudentPortfolioPayload['certificates'],
  };
}

export async function fetchPublicPortfolio(slug: string): Promise<StudentPortfolioPayload> {
  const res = await apiClient.get<ApiResponse<RawDoc>>(`/portfolio/public/${slug}`);
  const d = res.data.data;
  return {
    ...(d as unknown as StudentPortfolioPayload),
    portfolio: normalizeId(d.portfolio as RawDoc) as unknown as StudentPortfolioPayload['portfolio'],
    certificates: (d.certificates as RawDoc[]).map((c) => normalizeId(c)) as unknown as StudentPortfolioPayload['certificates'],
  };
}

export async function fetchNotes(): Promise<StudyNote[]> {
  const res = await apiClient.get<ApiResponse<{ notes: RawDoc[] }>>('/notes');
  return res.data.data.notes.map((n) => normalizeId(n) as unknown as StudyNote);
}

export async function createNote(payload: { title: string; content: string; tag: string }): Promise<StudyNote> {
  const res = await apiClient.post<ApiResponse<{ note: RawDoc }>>('/notes', payload);
  return normalizeId(res.data.data.note) as unknown as StudyNote;
}

export async function deleteNote(noteId: string): Promise<void> {
  await apiClient.delete(`/notes/${noteId}`);
}

export async function fetchBookmarks(): Promise<StudyBookmark[]> {
  const res = await apiClient.get<ApiResponse<{ bookmarks: RawDoc[] }>>('/bookmarks');
  return res.data.data.bookmarks.map((b) => normalizeId(b) as unknown as StudyBookmark);
}

export async function createBookmark(payload: { title: string; url: string; category: string }): Promise<StudyBookmark> {
  const res = await apiClient.post<ApiResponse<{ bookmark: RawDoc }>>('/bookmarks', payload);
  return normalizeId(res.data.data.bookmark) as unknown as StudyBookmark;
}

export async function deleteBookmark(bookmarkId: string): Promise<void> {
  await apiClient.delete(`/bookmarks/${bookmarkId}`);
}

export async function fetchSchedules(): Promise<StudySchedule[]> {
  const res = await apiClient.get<ApiResponse<{ schedules: RawDoc[] }>>('/schedules');
  return res.data.data.schedules.map((s) => normalizeId(s) as unknown as StudySchedule);
}

export async function createSchedule(payload: {
  title: string;
  scheduled_date: string;
  duration_minutes: number;
}): Promise<StudySchedule> {
  const res = await apiClient.post<ApiResponse<{ schedule: RawDoc }>>('/schedules', payload);
  return normalizeId(res.data.data.schedule) as unknown as StudySchedule;
}

export async function toggleScheduleItem(scheduleId: string): Promise<{ completed: boolean }> {
  const res = await apiClient.patch<ApiResponse<{ completed: boolean }>>(`/schedules/${scheduleId}`);
  return res.data.data;
}

export async function deleteScheduleItem(scheduleId: string): Promise<void> {
  await apiClient.delete(`/schedules/${scheduleId}`);
}

export async function downloadAdminCsvReport(reportType: 'students' | 'enrollments' | 'quizzes' | 'mock_tests' | 'audit_logs'): Promise<Blob> {
  const res = await apiClient.get('/admin/reports/export', {
    params: { type: reportType },
    responseType: 'blob',
  });
  return res.data as Blob;
}

export async function fetchAdminSettings(): Promise<SystemSettings> {
  const res = await apiClient.get<ApiResponse<{ settings: SystemSettings }>>('/admin/settings');
  return res.data.data.settings;
}

export async function updateAdminSettings(payload: Partial<SystemSettings>): Promise<SystemSettings> {
  const res = await apiClient.put<ApiResponse<{ settings: SystemSettings }>>('/admin/settings', payload);
  return res.data.data.settings;
}
