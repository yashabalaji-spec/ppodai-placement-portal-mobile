import { DEPARTMENTS } from '../types/auth';

export type StudentVerificationChannel = 'phone' | 'college_email';

export type StudentRegistrationInput = {
  fullName: string;
  usn: string;
  personalEmail: string;
  collegeEmail: string;
  phone: string;
  department: string;
  degree: string;
  batch: string;
  semester: string;
  password: string;
  confirmPassword: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USN_PATTERN = /^[A-Z0-9]{8,12}$/;
const PHONE_PATTERN = /^\+[1-9]\d{9,14}$/;
const DEPARTMENT_CODES = new Set<string>(DEPARTMENTS.map(({ code }) => code));

export function validateStudentRegistration(
  input: StudentRegistrationInput,
): Partial<Record<keyof StudentRegistrationInput, string>> {
  const errors: Partial<Record<keyof StudentRegistrationInput, string>> = {};
  const semester = Number(input.semester);
  const batch = Number(input.batch);
  const normalizedUsn = input.usn.trim().toUpperCase();
  const normalizedPhone = input.phone.replace(/[\s()-]/g, '');

  if (!input.fullName.trim()) errors.fullName = 'Enter your full name.';
  if (!USN_PATTERN.test(normalizedUsn)) {
    errors.usn = 'Enter a valid USN using 8–12 letters or numbers.';
  }
  if (!EMAIL_PATTERN.test(input.personalEmail.trim())) {
    errors.personalEmail = 'Enter a valid personal email address.';
  }
  if (!EMAIL_PATTERN.test(input.collegeEmail.trim())) {
    errors.collegeEmail = 'Enter a valid college email address; it is required for verification.';
  }
  if (!PHONE_PATTERN.test(normalizedPhone)) {
    errors.phone = 'Enter a valid phone number in international format, including country code.';
  }
  if (!DEPARTMENT_CODES.has(input.department)) {
    errors.department = 'Select a supported department.';
  }
  if (!input.degree.trim()) errors.degree = 'Enter your degree.';
  if (!Number.isInteger(batch) || batch < 2000 || batch > 2100) {
    errors.batch = 'Enter a valid batch year.';
  }
  if (!Number.isInteger(semester) || semester < 1 || semester > 12) {
    errors.semester = 'Semester must be between 1 and 12.';
  }
  if (input.password.length < 12 || !/[A-Za-z]/.test(input.password) || !/\d/.test(input.password)) {
    errors.password = 'Use at least 12 characters with a letter and a number.';
  }
  if (input.password !== input.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }
  return errors;
}
