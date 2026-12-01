import assert from 'node:assert/strict';
import test from 'node:test';
import { isAllowedCollegeEmail } from '../domain/studentRegistrationPolicy.js';

test('student registration accepts only exact configured college email domains', () => {
  const domains = ['college.edu', 'students.college.edu'];

  assert.equal(isAllowedCollegeEmail('  STUDENT@college.edu ', domains), true);
  assert.equal(isAllowedCollegeEmail('student@students.college.edu', domains), true);
  assert.equal(isAllowedCollegeEmail('student@unapproved.edu', domains), false);
  assert.equal(isAllowedCollegeEmail('student@sub.college.edu', domains), false);
  assert.equal(isAllowedCollegeEmail('not-an-email', domains), false);
});
