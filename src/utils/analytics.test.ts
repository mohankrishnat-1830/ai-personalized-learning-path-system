import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChronologicalAssessmentSeries,
  formatChatDayDivider,
  getNameInitials,
  sumUnreadConversations,
} from './analytics.ts';

test('buildChronologicalAssessmentSeries sorts quizzes and mocks chronologically and separates series', () => {
  const quizzes = [
    { id: 'q2', title: 'Dynamic Programming Quiz', accuracy: 90, created_at: '2026-11-15T10:00:00Z' },
    { id: 'q1', title: 'Asymptotics Quiz', accuracy: 70, created_at: '2026-11-10T08:00:00Z' },
  ];
  const mocks = [
    { id: 'm1', title: 'Midterm Algorithms Mock', accuracy: 82, created_at: '2026-11-12T09:00:00Z' },
  ];
  const series = buildChronologicalAssessmentSeries(quizzes, mocks);
  assert.equal(series.length, 3);
  assert.deepEqual(
    series.map((s) => s.id),
    ['q1', 'm1', 'q2'],
  );
  assert.equal(series[0].quizAccuracy, 70);
  assert.equal(series[0].mockAccuracy, null);
  assert.equal(series[1].quizAccuracy, null);
  assert.equal(series[1].mockAccuracy, 82);
});

test('formatChatDayDivider identifies Today, Yesterday, and older dates', () => {
  const ref = new Date(2026, 10, 16, 14, 0, 0);
  assert.equal(formatChatDayDivider(new Date(2026, 10, 16, 9, 0, 0).toISOString(), ref), 'Today');
  assert.equal(formatChatDayDivider(new Date(2026, 10, 15, 22, 0, 0).toISOString(), ref), 'Yesterday');
  assert.ok(formatChatDayDivider(new Date(2026, 10, 10, 12, 0, 0).toISOString(), ref).includes('2026'));
});

test('getNameInitials and sumUnreadConversations compute cleanly', () => {
  assert.equal(getNameInitials('Arjun Sharma'), 'AS');
  assert.equal(getNameInitials('Priya'), 'PR');
  assert.equal(sumUnreadConversations([{ unread_count: 2 }, { unread_count: 0 }, { unread_count: 3 }]), 5);
});
