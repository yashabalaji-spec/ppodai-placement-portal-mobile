import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEPARTMENTS,
  PLACEMENT_CELL_ROLES,
  ROLES,
  matchesProvisionedRoleAndDepartment,
  resolvePortalRole,
} from '../domain/authPolicy.js';

test('declares the ten approved roles and twelve departments', () => {
  assert.equal(ROLES.length, 10);
  assert.equal(DEPARTMENTS.length, 12);
  assert.ok(DEPARTMENTS.includes('M.Tech'));
  assert.ok(DEPARTMENTS.includes('CS-AIML'));
});

test('enforces the website portal modes without trusting the selected role', () => {
  assert.equal(resolvePortalRole('student', 'admin'), 'student');
  assert.equal(resolvePortalRole('hr_staff', 'student'), 'hr');
  assert.equal(resolvePortalRole('admin', 'student'), 'admin');
  assert.equal(resolvePortalRole('placement_cell', 'faculty_mgmt'), 'faculty_mgmt');
  assert.deepEqual(PLACEMENT_CELL_ROLES, [
    'pcc',
    'fpc',
    'spc',
    'hod',
    'placement_dean',
    'principal',
    'faculty_mgmt',
  ]);
  assert.throws(() => resolvePortalRole('placement_cell', 'student'));
});

test('requires a HOD-selected department to match the provisioned account', () => {
  assert.equal(matchesProvisionedRoleAndDepartment('hod', 'CSE', 'hod', 'CSE'), true);
  assert.equal(matchesProvisionedRoleAndDepartment('hod', 'CSE', 'hod', 'ISE'), false);
  assert.equal(matchesProvisionedRoleAndDepartment('admin', null, 'hod', 'CSE'), false);
});
