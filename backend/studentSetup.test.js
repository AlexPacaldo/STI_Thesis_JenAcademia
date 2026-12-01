import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudentTemporaryPassword, studentSetupRouteAllowed } from './studentSetup.js';

test('student temporary passwords are random and usable', () => {
  const passwords = Array.from({ length: 100 }, createStudentTemporaryPassword);
  assert.equal(new Set(passwords).size, passwords.length);
  assert.ok(passwords.every(p => /^[A-Za-z0-9_-]{24}$/.test(p)));
});

test('students must change their password before using setup routes', () => {
  const check = (method, path, passwordChanged = false) => studentSetupRouteAllowed({ userId: 42, passwordChanged, method, path });
  assert.equal(check('GET', '/api/users/42'), true);
  assert.equal(check('PUT', '/api/users/42/password'), true);
  assert.equal(check('PUT', '/api/users/42/initial-password'), true);
  assert.equal(check('PUT', '/api/users/42/initial-password', true), false);
  assert.equal(check('PUT', '/api/users/43/initial-password'), false);
  assert.equal(check('PUT', '/api/users/42'), false);
  assert.equal(check('GET', '/api/users/42/line'), false);
  assert.equal(check('GET', '/api/users/42/line', true), true);
  assert.equal(check('POST', '/api/users/42/line/link-code', true), true);
  assert.equal(check('POST', '/api/users/42/student-setup', true), true);
  assert.equal(check('GET', '/api/dashboard/student/42', true), false);
  assert.equal(check('GET', '/api/users/43', true), false);
});
