import { PDFDocument, StandardFonts } from 'pdf-lib';

export type ResumePdfInput = {
  fullName: string;
  summary: string;
  email: string;
  mobile: string;
  education: string;
  skills: string[];
  projects: string[];
  internships: string[];
  certifications: string[];
  achievements: string[];
  github?: string;
  linkedin?: string;
};

export async function generateResumePdf(input: ResumePdfInput): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const page = document.addPage([595, 842]);
  let y = 800;

  const draw = (text: string, size = 11, isBold = false) => {
    const clean = text.replace(/[^\x20-\x7E]/g, '').slice(0, 120);
    if (y < 40) return;
    page.drawText(clean, { x: 50, y, size, font: isBold ? bold : font });
    y -= size + 8;
  };

  draw(input.fullName, 20, true);
  draw(`${input.email} | ${input.mobile}`, 10);
  draw(input.summary, 11);
  draw('Education', 14, true);
  draw(input.education, 11);
  draw('Skills', 14, true);
  draw(input.skills.join(', ') || 'None', 11);
  draw('Projects', 14, true);
  input.projects.forEach(item => draw(`- ${item}`, 10));
  draw('Internships', 14, true);
  input.internships.forEach(item => draw(`- ${item}`, 10));
  draw('Certifications', 14, true);
  input.certifications.forEach(item => draw(`- ${item}`, 10));
  draw('Achievements', 14, true);
  input.achievements.forEach(item => draw(`- ${item}`, 10));
  if (input.github) draw(`GitHub: ${input.github}`, 9);
  if (input.linkedin) draw(`LinkedIn: ${input.linkedin}`, 9);

  return document.save();
}
