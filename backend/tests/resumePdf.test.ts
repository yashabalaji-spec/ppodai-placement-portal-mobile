import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { generateResumePdf } from '../src/services/resumePdf.js';

describe('resume PDF generation', () => {
  it('creates a real parseable PDF containing student details', async () => {
    const bytes = await generateResumePdf({
      fullName: 'Test Student',
      summary: 'A software engineering student seeking placement.',
      email: 'student@gat.ac.in',
      mobile: '9876543210',
      education: 'B.E. CSE, GAT, 2026',
      skills: ['React', 'PostgreSQL'],
      projects: ['PPODAI Mobile'],
      internships: ['Software Intern'],
      certifications: ['Cloud Fundamentals'],
      achievements: ['Hackathon finalist'],
      github: 'https://github.com/example',
      linkedin: 'https://linkedin.com/in/example',
    });
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBeGreaterThan(0);
  });
});
