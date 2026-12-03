import { apiClient } from './client';
import type { ApiResponse } from '../types/auth';
import type { CalendarEventItem, QuickSearchResult } from '../types/platform';

export async function fetchUnifiedCalendar(month?: string): Promise<{
  events: CalendarEventItem[];
  total: number;
}> {
  const res = await apiClient.get<ApiResponse<{ events: CalendarEventItem[]; total: number }>>(
    '/calendar/events',
    { params: month ? { month } : undefined },
  );
  return res.data.data;
}

export async function createCalendarEvent(payload: {
  title: string;
  description?: string;
  start_date: string;
  end_date?: string;
  time_label?: string;
  category?: string;
  scope?: 'personal' | 'cohort' | 'institution';
  notify_students?: boolean;
}): Promise<CalendarEventItem> {
  const res = await apiClient.post<ApiResponse<{ event: CalendarEventItem }>>(
    '/calendar/events',
    payload,
  );
  return res.data.data.event;
}

export async function updateCalendarEvent(
  rawId: string,
  sourceType: 'calendar' | 'study_schedule',
  payload: {
    title?: string;
    description?: string;
    start_date?: string;
    time_label?: string;
    completed?: boolean;
  },
): Promise<void> {
  await apiClient.patch(`/calendar/events/${rawId}`, payload, {
    params: { source_type: sourceType },
  });
}

export async function deleteCalendarEvent(rawId: string): Promise<void> {
  await apiClient.delete(`/calendar/events/${rawId}`);
}

export async function searchQuickEntities(q: string): Promise<QuickSearchResult[]> {
  const trimmed = q.trim();
  if (!trimmed) return [];
  const res = await apiClient.get<ApiResponse<{ results: QuickSearchResult[] }>>('/search', {
    params: { q: trimmed },
  });
  return res.data.data.results;
}
