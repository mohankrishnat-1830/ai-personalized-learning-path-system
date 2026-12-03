export interface TimelineAssessmentPoint {
  id: string;
  label: string;
  kind: 'Quiz' | 'Mock';
  quizAccuracy: number | null;
  mockAccuracy: number | null;
  accuracy: number;
  createdAt: string;
}

export function buildChronologicalAssessmentSeries(
  quizTrend: Array<{ id: string; title: string; accuracy: number; created_at: string }>,
  mockTrend: Array<{ id: string; title: string; accuracy: number; created_at: string }>,
): TimelineAssessmentPoint[] {
  const combined: Array<{
    id: string;
    title: string;
    kind: 'Quiz' | 'Mock';
    accuracy: number;
    createdAt: string;
    ts: number;
  }> = [
    ...quizTrend.map((q) => ({
      id: q.id,
      title: q.title,
      kind: 'Quiz' as const,
      accuracy: Number(q.accuracy) || 0,
      createdAt: q.created_at || '',
      ts: q.created_at ? Date.parse(q.created_at) || 0 : 0,
    })),
    ...mockTrend.map((m) => ({
      id: m.id,
      title: m.title,
      kind: 'Mock' as const,
      accuracy: Number(m.accuracy) || 0,
      createdAt: m.created_at || '',
      ts: m.created_at ? Date.parse(m.created_at) || 0 : 0,
    })),
  ];

  combined.sort((a, b) => a.ts - b.ts);

  return combined.map((item) => ({
    id: item.id,
    label: item.title.length > 16 ? `${item.title.slice(0, 15)}…` : item.title,
    kind: item.kind,
    quizAccuracy: item.kind === 'Quiz' ? item.accuracy : null,
    mockAccuracy: item.kind === 'Mock' ? item.accuracy : null,
    accuracy: item.accuracy,
    createdAt: item.createdAt,
  }));
}

export function formatChatDayDivider(isoDate: string, now: Date = new Date()): string {
  if (!isoDate) return 'Recent';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Recent';

  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfDay(now) - startOfDay(parsed)) / 86400000);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatChatTime(isoDate: string): string {
  if (!isoDate) return '';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function getNameInitials(name: string): string {
  const parts = String(name || 'User')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function sumUnreadConversations(items: Array<{ unread_count?: number }>): number {
  return items.reduce((acc, item) => acc + Math.max(0, Number(item.unread_count || 0)), 0);
}
