export type MockStudent = {
  department: string;
  cgpa: number;
  backlogs: number;
};

export type MockDrive = {
  departments: string[];
  minCgpa: number;
  maxBacklogs: number;
  deadline: string;
};

export function calculateEligibility(
  student: MockStudent,
  drive: MockDrive,
  now = new Date(),
) {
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
  if (new Date(drive.deadline).getTime() < now.getTime()) {
    reasons.push('Registration deadline has passed.');
  }
  return { eligible: reasons.length === 0, reasons };
}

export function preventDuplicateRegistration(
  registeredDriveIds: Iterable<string>,
  driveId: string,
) {
  return new Set(registeredDriveIds).has(driveId);
}

export function validateProfile(input: {
  name: string;
  usn: string;
  cgpa: number;
  backlogs: number;
  email: string;
  phone: string;
}) {
  const errors: string[] = [];
  if (input.name.trim().length < 3) errors.push('Name must be at least 3 characters.');
  if (!/^1GA\d{2}[A-Z]{2,4}\d{3}$/i.test(input.usn.trim())) errors.push('Invalid USN.');
  if (!/^.+@.+\..+$/.test(input.email.trim())) errors.push('Invalid email.');
  if (!/^\d{10}$/.test(input.phone.trim())) errors.push('Invalid phone.');
  if (input.cgpa < 0 || input.cgpa > 10) errors.push('Invalid CGPA.');
  if (!Number.isInteger(input.backlogs) || input.backlogs < 0) errors.push('Invalid backlog count.');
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
  if (input.summary.trim().length < 20) errors.push('Summary is too short.');
  if (input.education.trim().length < 5) errors.push('Education is required.');
  if (input.skills.length === 0) errors.push('Add at least one skill.');
  if (input.github && !/^https?:\/\//i.test(input.github)) errors.push('Invalid GitHub link.');
  if (input.linkedin && !/^https?:\/\//i.test(input.linkedin)) errors.push('Invalid LinkedIn link.');
  return errors;
}

export function validateOffer(input: {
  companyName: string;
  role: string;
  ctc: number;
  offerDate: string;
  proofLink: string;
}) {
  const errors: string[] = [];
  if (input.companyName.trim().length < 2) errors.push('Company is required.');
  if (input.role.trim().length < 2) errors.push('Role is required.');
  if (!Number.isFinite(input.ctc) || input.ctc <= 0) errors.push('Invalid CTC.');
  if (!input.offerDate) errors.push('Offer date is required.');
  if (input.proofLink && !/^https?:\/\//i.test(input.proofLink)) errors.push('Invalid proof link.');
  return errors;
}
