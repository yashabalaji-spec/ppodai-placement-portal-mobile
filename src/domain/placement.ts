export const DEPARTMENTS = [
  'CSE',
  'ISE',
  'AIML',
  'AIDS',
  'ECE',
  'EEE',
  'ME',
  'CV',
  'CS-AIML',
  'AE',
  'MBA',
  'M.Tech',
] as const;

export type DepartmentCode = (typeof DEPARTMENTS)[number];

export type StudentProfile = {
  usn: string;
  name: string;
  department: DepartmentCode;
  batch: string;
  semester: number;
  cgpa: number;
  backlogs: number;
  email: string;
  phone: string;
  verificationStatus: 'Verified' | 'Pending' | 'Rejected';
  profileLocked: boolean;
};

export type PlacementDrive = {
  id: string;
  company: string;
  role: string;
  ctc: number;
  date: string;
  deadline: string;
  opensAt?: string;
  status: 'Draft' | 'Open' | 'Closed' | 'Completed';
  departments: DepartmentCode[];
  minCgpa: number;
  maxBacklogs: number;
  registeredCount: number;
};

export type Company = {
  id: string;
  name: string;
  industry: string;
  website: string;
  tier: 'Tier 1' | 'Tier 2' | 'Tier 3';
  contact: string;
};

export type Notice = {
  id: string;
  title: string;
  body: string;
  audience: string;
  createdAt: string;
};

export type ResumeDraft = {
  template: 'Professional' | 'Modern';
  summary: string;
  education: string;
  skills: string[];
  projects: string[];
  internships: string[];
  certifications: string[];
  achievements: string[];
  github: string;
  linkedin: string;
};

export type OffCampusOffer = {
  id: string;
  studentUsn: string;
  companyName: string;
  role: string;
  ctc: number;
  offerDate: string;
  proofLink: string;
  status: 'Pending verification' | 'Verified' | 'Rejected';
};

export type OptOutRequest = {
  id: string;
  studentUsn: string;
  reason: string;
  status: 'Submitted' | 'Approved';
};

export type NotificationPreferences = {
  email: boolean;
  whatsapp: boolean;
  inApp: boolean;
};

export type NotificationDelivery = {
  id: string;
  channel: 'In-app' | 'Email' | 'WhatsApp';
  audience: string;
  subject: string;
  status: 'Mock queued' | 'Mock delivered' | 'Mock failed';
  sentAt: string;
};

export type ProfileCorrection = {
  id: string;
  usn: string;
  studentName: string;
  department: DepartmentCode;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
};
