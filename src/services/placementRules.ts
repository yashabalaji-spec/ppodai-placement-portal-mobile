import type { PlacementDrive, StudentProfile } from '../domain/placement';

export type EligibilityResult = {
  eligible: boolean;
  reasons: string[];
};

export function calculateEligibility(
  student: StudentProfile,
  drive: PlacementDrive,
): EligibilityResult {
  const reasons: string[] = [];
  if (!drive.departments.includes(student.department)) {
    reasons.push('Department is not eligible.');
  }
  if (student.cgpa < drive.minCgpa) {
    reasons.push(`Minimum CGPA is ${drive.minCgpa}.`);
  }
  if (student.backlogs > drive.maxBacklogs) {
    reasons.push(`Maximum allowed backlogs is ${drive.maxBacklogs}.`);
  }
  if (new Date(drive.deadline).getTime() < Date.now()) {
    reasons.push('Registration deadline has passed.');
  }
  return { eligible: reasons.length === 0, reasons };
}

export function isDuplicateRegistration(
  registeredDriveIds: string[],
  driveId: string,
): boolean {
  return registeredDriveIds.includes(driveId);
}

export function validateStudentProfile(input: {
  name: string;
  usn: string;
  cgpa: number;
  backlogs: number;
  email: string;
  phone: string;
}) {
  const errors: string[] = [];
  if (input.name.trim().length < 3) errors.push('Name must be at least 3 characters.');
  if (!/^1GA\d{2}[A-Z]{2,4}\d{3}$/i.test(input.usn.trim())) errors.push('Enter a valid USN.');
  if (!/^.+@.+\..+$/.test(input.email.trim())) errors.push('Enter a valid email address.');
  if (!/^\d{10}$/.test(input.phone.trim())) errors.push('Phone number must contain 10 digits.');
  if (input.cgpa < 0 || input.cgpa > 10) errors.push('CGPA must be from 0 to 10.');
  if (!Number.isInteger(input.backlogs) || input.backlogs < 0) errors.push('Backlogs must be zero or a positive integer.');
  return errors;
}

export function validateResume(input: {
  summary: string;
  education: string;
  skills: string[];
  github: string;
  linkedin: string;
}) {
  const errors: string[] = [];
  if (input.summary.trim().length < 20) errors.push('Summary must be at least 20 characters.');
  if (input.education.trim().length < 5) errors.push('Education is required.');
  if (input.skills.length === 0) errors.push('Add at least one skill.');
  if (input.github && !/^https?:\/\//i.test(input.github)) errors.push('GitHub link must start with http:// or https://.');
  if (input.linkedin && !/^https?:\/\//i.test(input.linkedin)) errors.push('LinkedIn link must start with http:// or https://.');
  return errors;
}

export function validateOffCampusOffer(input: {
  companyName: string;
  role: string;
  ctc: number;
  offerDate: string;
  proofLink: string;
}) {
  const errors: string[] = [];
  if (input.companyName.trim().length < 2) errors.push('Company name is required.');
  if (input.role.trim().length < 2) errors.push('Role is required.');
  if (!Number.isFinite(input.ctc) || input.ctc <= 0) errors.push('CTC must be greater than zero.');
  if (!input.offerDate) errors.push('Offer date is required.');
  if (input.proofLink && !/^https?:\/\//i.test(input.proofLink)) errors.push('Proof link must start with http:// or https://.');
  return errors;
}
