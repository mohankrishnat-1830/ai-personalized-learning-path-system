import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatShortDate,
  getInitials,
  validateEmail,
  validateFullName,
  validatePassword,
} from './validation';

test('validateEmail rejects invalid and accepts valid academic emails', () => {
  assert.equal(validateEmail(''), 'Email address is required.');
  assert.equal(validateEmail('not-an-email'), 'Enter a valid email address.');
  assert.equal(validateEmail('student@university.edu'), null);
});

test('validatePassword enforces length and alphanumeric characters', () => {
  assert.equal(validatePassword('short1'), 'Password must be at least 8 characters.');
  assert.equal(
    validatePassword('onlyletters'),
    'Password must include at least one letter and one number.',
  );
  assert.equal(validatePassword('12345678'), 'Password must include at least one letter and one number.');
  assert.equal(validatePassword('SecurePass1'), null);
});

test('validateFullName enforces bounds', () => {
  assert.equal(validateFullName(' '), 'Full name is required.');
  assert.equal(validateFullName('A'), 'Full name must be at least 2 characters.');
  assert.equal(validateFullName('Arjun Sharma'), null);
});

test('getInitials and formatShortDate return deterministic values', () => {
  assert.equal(getInitials('Arjun Sharma'), 'AS');
  assert.equal(getInitials('Meera'), 'ME');
  assert.equal(formatShortDate(null), 'Not recorded');
  assert.equal(formatShortDate('2026-11-15T12:00:00Z').includes('2026'), true);
});
