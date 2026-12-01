import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canManageCompaniesAndDrives,
  canReadPlacementAnalytics,
  canReviewProfileCorrection,
  isEligibleForDrive,
  isRegistrationOpen,
  isStudentProfileVerified,
  reminderOffsetsForCount,
} from '../domain/placementPolicy.js';

test('drive administration is limited to placement leadership', () => {
  assert.equal(canManageCompaniesAndDrives('pcc'), true);
  assert.equal(canManageCompaniesAndDrives('placement_dean'), true);
  assert.equal(canManageCompaniesAndDrives('admin'), true);
  assert.equal(canManageCompaniesAndDrives('student'), false);
  assert.equal(canManageCompaniesAndDrives('hr'), false);
});

test('HOD correction review is limited to the assigned department', () => {
  assert.equal(canReviewProfileCorrection('hod', 'CSE', 'CSE'), true);
  assert.equal(canReviewProfileCorrection('hod', 'CSE', 'ISE'), false);
  assert.equal(canReviewProfileCorrection('hod', null, 'CSE'), false);
  assert.equal(canReviewProfileCorrection('pcc', 'CSE', 'CSE'), false);
});

test('registration closes at the server deadline and enforces eligibility', () => {
  const opensAt = new Date('2026-12-01T10:00:00.000Z');
  const deadline = new Date('2026-12-01T12:00:00.000Z');
  assert.equal(
    isRegistrationOpen('published', opensAt, deadline, new Date('2026-12-01T11:59:59.999Z')),
    true,
  );
  assert.equal(
    isRegistrationOpen('published', opensAt, deadline, deadline),
    false,
  );
  assert.equal(
    isEligibleForDrive({
      studentDepartment: 'CSE',
      targetedDepartments: ['CSE', 'ISE'],
      cgpa: 8,
      currentBacklogs: 0,
      minCgpa: 7,
      maxActiveBacklogs: 0,
    }),
    true,
  );
  assert.equal(
    isEligibleForDrive({
      studentDepartment: 'CSE',
      targetedDepartments: ['ISE'],
      cgpa: 9,
      currentBacklogs: 0,
      minCgpa: 7,
      maxActiveBacklogs: 0,
    }),
    false,
  );
});

test('PCC reminder counts map only to the approved offsets', () => {
  assert.deepEqual(reminderOffsetsForCount(0), []);
  assert.deepEqual(reminderOffsetsForCount(2), [24, 6]);
  assert.deepEqual(reminderOffsetsForCount(3), [24, 6, 2]);
  assert.throws(() => reminderOffsetsForCount(4));
});

test('restricted student placement workflows require FPC profile verification', () => {
  assert.equal(isStudentProfileVerified('pending'), false);
  assert.equal(isStudentProfileVerified('correction_required'), false);
  assert.equal(isStudentProfileVerified(null), false);
  assert.equal(isStudentProfileVerified('verified'), true);
});

test('analytics scopes remain limited to oversight roles', () => {
  assert.equal(canReadPlacementAnalytics('principal'), true);
  assert.equal(canReadPlacementAnalytics('pcc'), true);
  assert.equal(canReadPlacementAnalytics('student'), false);
  assert.equal(canReadPlacementAnalytics('hr'), false);
});
