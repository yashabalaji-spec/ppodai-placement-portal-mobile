import {
  calculateEligibility,
  isDuplicateRegistration,
  validateOffCampusOffer,
  validateResume,
  validateStudentProfile,
} from './placementRules';
import type { PlacementDrive, StudentProfile } from '../domain/placement';

const student: StudentProfile = {
  usn: '1GA21CS042',
  name: 'Test Student',
  department: 'CSE',
  batch: '2026',
  semester: 7,
  cgpa: 8,
  backlogs: 0,
  email: 'test@example.invalid',
  phone: '0000000000',
  verificationStatus: 'Verified',
  profileLocked: true,
};

const drive: PlacementDrive = {
  id: 'drive-1',
  company: 'Test Company',
  role: 'Engineer',
  ctc: 10,
  date: '2026-12-18',
  deadline: '2027-01-01T23:59:00',
  status: 'Open',
  departments: ['CSE', 'ISE'],
  minCgpa: 7.5,
  maxBacklogs: 0,
  registeredCount: 1,
};

describe('mobile placement rules', () => {
  it('marks an eligible student as eligible', () => {
    expect(calculateEligibility(student, drive).eligible).toBe(true);
  });

  it('rejects a department or CGPA mismatch', () => {
    const result = calculateEligibility(
      { ...student, department: 'ECE', cgpa: 6 },
      drive,
    );
    expect(result.eligible).toBe(false);
    expect(result.reasons).toContain('Department is not eligible.');
    expect(result.reasons).toContain('Minimum CGPA is 7.5.');
  });

  it('prevents duplicate registration for the same drive', () => {
    expect(isDuplicateRegistration(['drive-1'], 'drive-1')).toBe(true);
    expect(isDuplicateRegistration(['drive-1'], 'drive-2')).toBe(false);
  });

  it('validates student profile fields', () => {
    const errors = validateStudentProfile({
      name: 'A',
      usn: 'bad',
      cgpa: 11,
      backlogs: -1,
      email: 'bad',
      phone: '123',
    });
    expect(errors.length).toBeGreaterThan(0);
  });

  it('validates resume and off-campus offer inputs', () => {
    expect(validateResume({
      summary: 'short',
      education: '',
      skills: [],
      github: 'bad',
      linkedin: 'bad',
    }).length).toBeGreaterThan(0);
    expect(validateOffCampusOffer({
      companyName: '',
      role: '',
      ctc: 0,
      offerDate: '',
      proofLink: 'bad',
    }).length).toBeGreaterThan(0);
  });
});
