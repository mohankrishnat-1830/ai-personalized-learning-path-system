import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateIntegrityScore,
  classifyProctoringStatus,
  computeRemainingSeconds,
  detectCodingPasteBurst,
  formatViolationLabel,
  getSecurityIndicatorMeta,
} from './proctoring';

test('calculateIntegrityScore deducts penalties and clamps to [0, 100]', () => {
  assert.equal(calculateIntegrityScore(100, 'tab_switch', true), 82);
  assert.equal(calculateIntegrityScore(100, 'multiple_faces_detected', true), 76);
  assert.equal(calculateIntegrityScore(100, 'looking_away', false), 100);
  assert.equal(calculateIntegrityScore(10, 'phone_detected', true), 0);
  assert.equal(calculateIntegrityScore(120, 'copy_attempt', false), 100);
});

test('classifyProctoringStatus evaluates thresholds accurately', () => {
  assert.equal(classifyProctoringStatus(0, 3, false), 'clean');
  assert.equal(classifyProctoringStatus(1, 3, false), 'warning');
  assert.equal(classifyProctoringStatus(2, 3, false), 'critical');
  assert.equal(classifyProctoringStatus(3, 3, false), 'terminated');
  assert.equal(classifyProctoringStatus(0, 3, true), 'terminated');
});

test('getSecurityIndicatorMeta distinguishes Normal, Suspicious, and High Risk', () => {
  assert.deepEqual(getSecurityIndicatorMeta(95, 0, 3, false), {
    tier: 'green',
    label: 'Nominal Integrity',
    riskLabel: 'Normal',
  });
  assert.deepEqual(getSecurityIndicatorMeta(82, 1, 3, false), {
    tier: 'yellow',
    label: 'Suspicious Activity',
    riskLabel: 'Suspicious',
  });
  assert.deepEqual(getSecurityIndicatorMeta(55, 2, 3, false), {
    tier: 'red',
    label: 'High Risk Alert',
    riskLabel: 'High Risk',
  });
  assert.deepEqual(getSecurityIndicatorMeta(100, 0, 3, true), {
    tier: 'red',
    label: 'High Risk Alert',
    riskLabel: 'High Risk',
  });
});

test('detectCodingPasteBurst flags bulk pastes while allowing small manual edits', () => {
  const normalEdit = detectCodingPasteBurst('function sum(a, b) {', 'function sum(a, b) { return a + b; }');
  assert.equal(normalEdit.suspicious, false);

  const largeSingleLine = detectCodingPasteBurst('const x = 1;', 'const x = 1;\n' + 'x'.repeat(120));
  assert.equal(largeSingleLine.suspicious, true);

  const multiLinePaste = detectCodingPasteBurst(
    'def solve():',
    'def solve():\n    a = 1\n    b = 2\n    c = 3\n    return a + b + c + 12345678901234567890',
  );
  assert.equal(multiLinePaste.suspicious, true);
});

test('formatViolationLabel maps known events and formats unknown events cleanly', () => {
  assert.equal(formatViolationLabel('phone_detected'), 'Mobile Device Detected');
  assert.equal(formatViolationLabel('custom_browser_event'), 'custom browser event');
});

test('computeRemainingSeconds bounds elapsed countdown safely', () => {
  assert.equal(computeRemainingSeconds(10_000, 600, 70_000), 540);
  assert.equal(computeRemainingSeconds(10_000, 600, 999_000), 0);
  assert.equal(computeRemainingSeconds(10_000, 0, 15_000), 0);
});
