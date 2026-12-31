import { describe, expect, it } from 'vitest';
import { canTransitionDriveStatus, evaluateDriveEligibility } from '../src/workflows/drivePolicy.js';

describe('drive eligibility policy', () => {
  const eligibleStudent = {
    profileVerified: true,
    profileLocked: false,
    departmentEligible: true,
    cgpa: 7,
    minCgpa: 7,
    activeBacklogs: 1,
    maxActiveBacklogs: 1,
    tenthPercentage: 80,
    minTenthPercentage: 80,
    twelfthPercentage: 75,
    minTwelfthPercentage: 75,
  };

  it('accepts values exactly on every configured threshold', () => {
    expect(evaluateDriveEligibility(eligibleStudent)).toMatchObject({
      eligible: true,
      reasons: [],
    });
  });

  it('reports missing school marks and unverified profiles as ineligible', () => {
    const result = evaluateDriveEligibility({
      ...eligibleStudent,
      profileVerified: false,
      tenthPercentage: null,
      twelfthPercentage: null,
    });
    expect(result.eligible).toBe(false);
    expect(result.reasons).toEqual(expect.arrayContaining([
      'Your student profile must be verified before applying.',
      'Minimum 10th percentage required: 80%.',
      'Minimum 12th percentage required: 75%.',
    ]));
  });
});

describe('drive status transitions', () => {
  const futureDeadline = new Date('2030-01-02T00:00:00.000Z');
  const now = new Date('2030-01-01T00:00:00.000Z');

  it('allows publish, close and unexpired reopen transitions only', () => {
    expect(canTransitionDriveStatus('draft', 'open', futureDeadline, now)).toBe(true);
    expect(canTransitionDriveStatus('open', 'closed', futureDeadline, now)).toBe(true);
    expect(canTransitionDriveStatus('closed', 'open', futureDeadline, now)).toBe(true);
    expect(canTransitionDriveStatus('cancelled', 'open', futureDeadline, now)).toBe(false);
    expect(canTransitionDriveStatus('closed', 'open', now, now)).toBe(false);
  });
});
