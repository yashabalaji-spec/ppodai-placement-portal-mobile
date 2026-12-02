import type { Role } from './authPolicy.js';

export function canManageCompaniesAndDrives(role: Role): boolean {
  return role === 'admin' || role === 'placement_dean' || role === 'pcc';
}

export function canReviewProfileCorrection(
  role: Role,
  reviewerDepartment: string | null,
  studentDepartment: string,
): boolean {
  return (
    role === 'hod' &&
    reviewerDepartment !== null &&
    reviewerDepartment === studentDepartment
  );
}

export function canReadPlacementAnalytics(role: Role): boolean {
  return [
    'admin',
    'faculty_mgmt',
    'principal',
    'placement_dean',
    'pcc',
  ].includes(role);
}

export function isStudentProfileVerified(status: string | null | undefined): boolean {
  return status === 'verified';
}

export function isRegistrationOpen(
  status: string,
  registrationOpensAt: Date,
  registrationDeadline: Date,
  now: Date,
): boolean {
  return (
    status === 'published' &&
    now.getTime() >= registrationOpensAt.getTime() &&
    now.getTime() < registrationDeadline.getTime()
  );
}

export function isEligibleForDrive(input: {
  studentDepartment: string;
  targetedDepartments: readonly string[];
  cgpa: number;
  currentBacklogs: number;
  minCgpa: number;
  maxActiveBacklogs: number;
}): boolean {
  return (
    (input.targetedDepartments.length === 0 ||
      input.targetedDepartments.includes(input.studentDepartment)) &&
    input.cgpa >= input.minCgpa &&
    input.currentBacklogs <= input.maxActiveBacklogs
  );
}

export function reminderOffsetsForCount(count: number): number[] {
  if (!Number.isInteger(count) || count < 0 || count > 3) {
    throw new Error('Reminder count must be between 0 and 3.');
  }
  return [24, 6, 2].slice(0, count);
}
