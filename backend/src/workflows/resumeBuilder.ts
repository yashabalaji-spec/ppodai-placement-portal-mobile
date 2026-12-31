import type { StudentProfileRecord } from './types.js';

export type ResumePreview = {
  fullName: string;
  studentNumber: string;
  department: string;
  email: string;
  mobile: string;
  github: string | null;
  linkedin: string | null;
  summary: string;
  education: string[];
  skills: string[];
  projects: string[];
  internships: string[];
  research: string[];
  certifications: string[];
  achievements: string[];
  missingSections: string[];
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function getText(data: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = text(data[key]);
    if (value) return value;
  }
  return '';
}

function formatPortfolioItem(data: Record<string, unknown>): string {
  const title = getText(data, 'title', 'name', 'role', 'company', 'issuer');
  const organization = getText(data, 'organization', 'company', 'issuer');
  const description = getText(data, 'description', 'details');
  const dates = [getText(data, 'startDate', 'start_date'), getText(data, 'endDate', 'end_date')]
    .filter(Boolean)
    .join(' - ');
  const parts = [
    title,
    organization && organization !== title ? organization : '',
    dates,
    description,
  ].filter(Boolean);
  if (parts.length) return parts.join(' | ');
  return Object.values(data).map(text).find(Boolean) ?? '';
}

export function buildResumePreview(profile: StudentProfileRecord): ResumePreview {
  const entries = profile.portfolioEntries ?? [];
  const skills = new Set<string>();
  const categorized: Record<'project' | 'internship' | 'research' | 'certification' | 'achievement', string[]> = {
    project: [],
    internship: [],
    research: [],
    certification: [],
    achievement: [],
  };

  for (const entry of entries) {
    if (entry.type === 'skill') {
      const values = entry.data.skills;
      if (Array.isArray(values)) {
        for (const value of values) {
          const skill = text(value);
          if (skill) skills.add(skill);
        }
      }
      const singleSkill = getText(entry.data, 'name', 'skill');
      if (singleSkill) skills.add(singleSkill);
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(categorized, entry.type)) {
      const category = entry.type as keyof typeof categorized;
      const value = formatPortfolioItem(entry.data);
      if (value) categorized[category].push(value);
    }
  }

  const education = [
    profile.ugDegree
      ? `${profile.ugDegree} - ${profile.departmentCode}, ${profile.admissionYear}-${profile.graduationYear ?? 'Present'}${profile.cgpa != null ? `, CGPA ${profile.cgpa.toFixed(2)}` : ''}`
      : '',
    profile.mastersDegree
      ? `${profile.mastersDegree}${profile.mastersSpecialization ? ` - ${profile.mastersSpecialization}` : ''}`
      : '',
    profile.tenthPercentage == null ? '' : `Class X - ${profile.tenthPercentage}%`,
    profile.twelfthPercentage == null ? '' : `Class XII - ${profile.twelfthPercentage}%`,
  ].filter(Boolean);
  const missingSections = [
    !profile.careerSummary?.trim() ? 'Career summary' : '',
    skills.size === 0 ? 'Skills' : '',
    categorized.project.length === 0 ? 'Projects' : '',
    education.length === 0 ? 'Education' : '',
  ].filter(Boolean);

  return {
    fullName: profile.fullName,
    studentNumber: profile.usn,
    department: profile.departmentCode,
    email: profile.personalEmail || profile.collegeEmail,
    mobile: profile.mobile,
    github: profile.githubUrl || null,
    linkedin: profile.linkedinUrl || null,
    summary: profile.careerSummary?.trim() ?? '',
    education,
    skills: [...skills],
    projects: categorized.project,
    internships: categorized.internship,
    research: categorized.research,
    certifications: categorized.certification,
    achievements: categorized.achievement,
    missingSections,
  };
}
