import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { generateResumePdf } from '../src/services/resumePdf.js';
import { buildResumePreview } from '../src/workflows/resumeBuilder.js';
import type { StudentProfileRecord } from '../src/workflows/types.js';

const profile: StudentProfileRecord = {
  userId: 'student-id',
  usn: '1PP00CS001',
  fullName: 'Student Example',
  collegeEmail: 'student@example.invalid',
  personalEmail: 'personal@example.invalid',
  mobile: '9876543210',
  departmentCode: 'CSE',
  batch: '2025-2029',
  admissionYear: 2025,
  graduationYear: 2029,
  ugDegree: 'B.E. Computer Science',
  mastersDegree: 'M.Tech',
  mastersSpecialization: 'Systems',
  tenthPercentage: 90,
  twelfthPercentage: 88,
  careerSummary: 'A focused student interested in secure software engineering.',
  cgpa: 8.2,
  activeBacklogs: 0,
  portfolioEntries: [
    { id: 'skill-id', type: 'skill', data: { skills: ['TypeScript', 'PostgreSQL'] }, verified: false },
    { id: 'project-id', type: 'project', data: { name: 'Portal', description: 'Placement portal' }, verified: false },
    { id: 'internship-id', type: 'internship', data: { role: 'Engineering intern', company: 'Example Co' }, verified: false },
  ],
  verificationStatus: 'verified',
  profileLocked: false,
};

describe('resume preview builder', () => {
  it('builds resume sections from PostgreSQL profile and portfolio records', () => {
    expect(buildResumePreview(profile)).toMatchObject({
      fullName: 'Student Example',
      studentNumber: '1PP00CS001',
      email: 'personal@example.invalid',
      education: expect.arrayContaining([
        expect.stringContaining('B.E. Computer Science'),
        'Class X - 90%',
        'Class XII - 88%',
      ]),
      skills: ['TypeScript', 'PostgreSQL'],
      projects: ['Portal | Placement portal'],
      internships: ['Engineering intern | Example Co'],
      missingSections: [],
    });
  });

  it('creates multi-page PDFs safely for long and non-ASCII profile content', async () => {
    const pdf = await generateResumePdf({
      fullName: 'Student Example',
      summary: 'Secure engineering student. '.repeat(400),
      email: 'student@example.invalid',
      mobile: '9876543210',
      education: 'B.E. Computer Science',
      skills: ['TypeScript'],
      projects: ['Résumé project 🚀 '.repeat(400)],
      internships: [],
      certifications: [],
      achievements: [],
    });
    const parsed = await PDFDocument.load(pdf);
    expect(parsed.getPageCount()).toBeGreaterThan(1);
  });
});
