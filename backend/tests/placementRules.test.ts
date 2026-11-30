import { describe, expect, it } from 'vitest';
import {
  calculateEligibility,
  preventDuplicateRegistration,
  validateOffer,
  validateProfile,
  validateResume,
} from '../src/business/placementRules';

describe('mobile placement business rules', () => {
  it('calculates department, CGPA, backlog, and deadline eligibility', () => {
    const result = calculateEligibility(
      { department: 'CSE', cgpa: 7.2, backlogs: 1 },
      {
        departments: ['CSE', 'ISE'],
        minCgpa: 7.5,
        maxBacklogs: 0,
        deadline: '2026-12-10T23:59:00Z',
      },
      new Date('2026-11-30T00:00:00Z'),
    );

    expect(result.eligible).toBe(false);
    expect(result.reasons).toEqual([
      'Minimum CGPA is 7.5.',
      'Maximum allowed backlogs is 0.',
    ]);
  });

  it('passes an eligible student before the deadline', () => {
    const result = calculateEligibility(
      { department: 'CSE', cgpa: 8.2, backlogs: 0 },
      {
        departments: ['CSE'],
        minCgpa: 7.5,
        maxBacklogs: 0,
        deadline: '2026-12-10T23:59:00Z',
      },
      new Date('2026-11-30T00:00:00Z'),
    );

    expect(result).toEqual({ eligible: true, reasons: [] });
  });

  it('rejects expired and duplicate registrations', () => {
    const expired = calculateEligibility(
      { department: 'CSE', cgpa: 8.2, backlogs: 0 },
      {
        departments: ['CSE'],
        minCgpa: 7.5,
        maxBacklogs: 0,
        deadline: '2026-11-29T23:59:00Z',
      },
      new Date('2026-11-30T00:00:00Z'),
    );

    expect(expired.reasons).toContain('Registration deadline has passed.');
    expect(
      preventDuplicateRegistration(['drive-1', 'drive-2'], 'drive-1'),
    ).toBe(true);
  });

  it('validates profile, resume, and offer inputs', () => {
    expect(validateProfile({
      name: 'A', usn: 'bad', cgpa: 11, backlogs: -1,
      email: 'bad', phone: '12',
    }).length).toBeGreaterThan(0);
    expect(validateResume({
      summary: 'short', education: '', skills: [], github: '', linkedin: '',
    }).length).toBeGreaterThan(0);
    expect(validateOffer({
      companyName: '', role: '', ctc: 0, offerDate: '', proofLink: 'bad',
    }).length).toBeGreaterThan(0);
  });
});
