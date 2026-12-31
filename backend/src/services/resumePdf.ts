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
  studentNumber?: string;
  department?: string;
};

export async function generateResumePdf(input: ResumePdfInput): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 48;
  const maxTextWidth = pageWidth - margin * 2;
  let page = document.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const safeText = (value: string) => value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const nextPageIfNeeded = (size: number) => {
    if (y - size < margin) {
      page = document.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  const draw = (value: string, size = 11, isBold = false) => {
    const clean = safeText(value);
    if (!clean) return;
    const selectedFont = isBold ? bold : font;
    const words = clean.split(' ');
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (selectedFont.widthOfTextAtSize(candidate, size) <= maxTextWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (selectedFont.widthOfTextAtSize(word, size) <= maxTextWidth) {
        line = word;
      } else {
        let segment = '';
        for (const character of word) {
          if (selectedFont.widthOfTextAtSize(segment + character, size) > maxTextWidth) {
            if (segment) lines.push(segment);
            segment = character;
          } else {
            segment += character;
          }
        }
        line = segment;
      }
    }
    if (line) lines.push(line);
    for (const wrappedLine of lines) {
      nextPageIfNeeded(size);
      page.drawText(wrappedLine, {
        x: margin,
        y,
        size,
        font: selectedFont,
      });
      y -= size + 5;
    }
  };

  const section = (title: string, items: string[]) => {
    const presentItems = items.map(safeText).filter(Boolean);
    if (!presentItems.length) return;
    y -= 6;
    draw(title, 14, true);
    presentItems.forEach(item => draw(`- ${item}`, 10));
  };

  draw(input.fullName, 22, true);
  draw([input.studentNumber, input.department].filter(Boolean).join(' | '), 10);
  draw(`${input.email} | ${input.mobile}`, 10);
  if (input.summary.trim()) {
    y -= 8;
    draw('Profile', 14, true);
    draw(input.summary, 11);
  }
  section('Education', input.education.split(/\r?\n/));
  section('Skills', input.skills);
  section('Projects', input.projects);
  section('Internships', input.internships);
  section('Certifications', input.certifications);
  section('Achievements', input.achievements);
  if (input.github) draw(`GitHub: ${input.github}`, 9);
  if (input.linkedin) draw(`LinkedIn: ${input.linkedin}`, 9);

  return document.save();
}
