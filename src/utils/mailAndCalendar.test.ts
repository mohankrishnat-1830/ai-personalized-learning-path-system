import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCalendarMonthGrid,
  buildCalendarWeekDates,
  filterMailRecipients,
  groupEventsByDate,
} from './mailAndCalendar.ts';
import type { CalendarEventItem, MailRecipientOption } from '../types/platform.ts';

test('buildCalendarMonthGrid produces 42 cells anchored with month dates and today marker', () => {
  const cells = buildCalendarMonthGrid(2026, 11, '2026-12-10'); // December 2026
  assert.equal(cells.length, 42);
  const dec10 = cells.find((c) => c.dateStr === '2026-12-10');
  assert.ok(dec10);
  assert.equal(dec10.inCurrentMonth, true);
  assert.equal(dec10.isToday, true);

  const novCell = cells.find((c) => c.dateStr.startsWith('2026-11-'));
  assert.ok(novCell);
  assert.equal(novCell.inCurrentMonth, false);
});

test('buildCalendarWeekDates returns 7 sequential days for week of anchor', () => {
  const week = buildCalendarWeekDates('2026-12-09');
  assert.equal(week.length, 7);
  assert.equal(week[0], '2026-12-06');
  assert.equal(week[6], '2026-12-12');
});

test('groupEventsByDate buckets events cleanly by YYYY-MM-DD', () => {
  const sample: CalendarEventItem[] = [
    {
      id: '1',
      raw_id: '1',
      source_type: 'calendar',
      title: 'Mock Exam',
      description: '',
      start_date: '2026-12-15',
      end_date: '2026-12-15',
      time_label: '10:00 AM',
      category: 'assessment',
      scope: 'institution',
      completed: false,
      editable: true,
      link: '/student/calendar',
      created_by_name: 'Admin',
    },
    {
      id: '2',
      raw_id: '2',
      source_type: 'study_schedule',
      title: 'DP Revision',
      description: '',
      start_date: '2026-12-15',
      end_date: '2026-12-15',
      time_label: '45m',
      category: 'study',
      scope: 'personal',
      completed: false,
      editable: true,
      link: '/student/calendar',
      created_by_name: 'Student',
    },
  ];
  const grouped = groupEventsByDate(sample);
  assert.equal(grouped['2026-12-15']?.length, 2);
});

test('filterMailRecipients excludes already selected users and filters by name/email/role', () => {
  const pool: MailRecipientOption[] = [
    { id: 'u1', full_name: 'Aarav Sharma', email: 'aarav@student.edu', role: 'student' },
    { id: 'u2', full_name: 'Dr. Vikram Mehta', email: 'instructor@cognifypath.edu', role: 'instructor' },
    { id: 'u3', full_name: 'Platform Admin', email: 'admin@cognifypath.edu', role: 'super_admin' },
  ];
  const filtered = filterMailRecipients(pool, 'instructor', ['u1']);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'u2');
});
