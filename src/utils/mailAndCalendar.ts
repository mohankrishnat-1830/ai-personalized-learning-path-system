import type { CalendarEventItem, MailFolder, MailRecipientOption } from '../types/platform';

export interface CalendarGridCell {
  dateStr: string;
  dayNum: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export function toIsoDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildCalendarMonthGrid(
  year: number,
  monthZeroIndexed: number,
  todayStr: string = toIsoDateStr(new Date()),
): CalendarGridCell[] {
  const firstDay = new Date(year, monthZeroIndexed, 1);
  const startWeekday = firstDay.getDay(); // 0 = Sun ... 6 = Sat
  const cursor = new Date(year, monthZeroIndexed, 1 - startWeekday);

  const cells: CalendarGridCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const dateStr = toIsoDateStr(cursor);
    cells.push({
      dateStr,
      dayNum: cursor.getDate(),
      inCurrentMonth: cursor.getMonth() === monthZeroIndexed && cursor.getFullYear() === year,
      isToday: dateStr === todayStr,
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return cells;
}

export function buildCalendarWeekDates(anchorDateStr: string): string[] {
  const [y, m, d] = anchorDateStr.split('-').map((n) => Number(n));
  const anchor = new Date(y, (m || 1) - 1, d || 1);
  const weekday = anchor.getDay();
  const start = new Date(anchor);
  start.setDate(anchor.getDate() - weekday);
  const dates: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    dates.push(toIsoDateStr(start));
    start.setDate(start.getDate() + 1);
  }
  return dates;
}

export function groupEventsByDate(events: CalendarEventItem[]): Record<string, CalendarEventItem[]> {
  const grouped: Record<string, CalendarEventItem[]> = {};
  for (const ev of events) {
    const key = (ev.start_date || '').slice(0, 10);
    if (!key) continue;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(ev);
  }
  return grouped;
}

export function filterMailRecipients(
  recipients: MailRecipientOption[],
  query: string,
  excludeIds: string[],
): MailRecipientOption[] {
  const q = query.trim().toLowerCase();
  const excluded = new Set(excludeIds);
  return recipients
    .filter((r) => !excluded.has(r.id))
    .filter((r) => {
      if (!q) return true;
      return (
        r.full_name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.role.toLowerCase().includes(q) ||
        (r.department || '').toLowerCase().includes(q)
      );
    })
    .slice(0, 12);
}

export function formatMailTimestamp(iso: string | undefined): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const now = new Date();
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  if (sameDay) {
    return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return dt.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function getMailFolderTitle(folder: MailFolder): string {
  switch (folder) {
    case 'inbox':
      return 'Inbox';
    case 'starred':
      return 'Starred';
    case 'important':
      return 'Important';
    case 'sent':
      return 'Sent';
    case 'drafts':
      return 'Drafts';
    case 'trash':
      return 'Trash';
    default:
      return 'All Mail';
  }
}
