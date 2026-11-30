import type {
  Company,
  Notice,
  PlacementDrive,
  ProfileCorrection,
  StudentProfile,
  ResumeDraft,
  OffCampusOffer,
  OptOutRequest,
  NotificationPreferences,
  NotificationDelivery,
} from '../domain/placement';

const wait = async <T>(value: T): Promise<T> => {
  await new Promise<void>(resolve => setTimeout(resolve, 350));
  return value;
};

export const mockStudents: StudentProfile[] = [
  {
    usn: '1GA21CS042',
    name: 'Aarav Kumar',
    department: 'CSE',
    batch: '2026',
    semester: 7,
    cgpa: 8.72,
    backlogs: 0,
    email: 'aarav.1ga21cs042@gat.ac.in',
    phone: '9876543210',
    verificationStatus: 'Verified',
    profileLocked: true,
  },
  {
    usn: '1GA22ISE018',
    name: 'Diya Rao',
    department: 'ISE',
    batch: '2026',
    semester: 7,
    cgpa: 8.15,
    backlogs: 0,
    email: 'diya.1ga22ise018@gat.ac.in',
    phone: '9876501234',
    verificationStatus: 'Pending',
    profileLocked: false,
  },
];

export const mockDrives: PlacementDrive[] = [
  {
    id: 'drive-1',
    company: 'Amazon',
    role: 'SDE I',
    ctc: 18,
    date: '2026-12-18',
    deadline: '2026-12-10T23:59:00',
    opensAt: '2026-11-20T09:00:00',
    status: 'Open',
    departments: ['CSE', 'ISE', 'AIML', 'AIDS'],
    minCgpa: 7.5,
    maxBacklogs: 0,
    registeredCount: 42,
  },
  {
    id: 'drive-2',
    company: 'Bosch',
    role: 'Graduate Engineer',
    ctc: 8.5,
    date: '2026-12-22',
    deadline: '2026-12-15T23:59:00',
    opensAt: '2026-11-22T09:00:00',
    status: 'Open',
    departments: ['ECE', 'EEE', 'ME'],
    minCgpa: 7,
    maxBacklogs: 1,
    registeredCount: 28,
  },
];

export const mockCompanies: Company[] = [
  {
    id: 'company-1',
    name: 'Amazon',
    industry: 'Technology',
    website: 'https://amazon.jobs',
    tier: 'Tier 1',
    contact: 'campus.amazon@example.com',
  },
  {
    id: 'company-2',
    name: 'Bosch',
    industry: 'Engineering',
    website: 'https://www.bosch.com',
    tier: 'Tier 2',
    contact: 'campus.bosch@example.com',
  },
];

export const mockNotices: Notice[] = [
  {
    id: 'notice-1',
    title: 'Amazon registration closes soon',
    body: 'Eligible students must complete their registration before 10 December.',
    audience: 'CSE, ISE, AIML, AIDS',
    createdAt: '2026-11-28',
  },
];

export const mockCorrections: ProfileCorrection[] = [
  {
    id: 'correction-1',
    usn: '1GA22ISE018',
    studentName: 'Diya Rao',
    department: 'ISE',
    reason: 'Update communication address and tenth percentage.',
    status: 'Pending',
  },
];

export let mockResume: ResumeDraft = {
  template: 'Professional',
  summary: 'Computer Science graduate interested in software engineering.',
  education: 'B.E. CSE, GAT Bengaluru, 2026',
  skills: ['React', 'TypeScript', 'PostgreSQL'],
  projects: ['PPODAI Mobile Application'],
  internships: ['Software Engineering Intern'],
  certifications: ['Full Stack Development'],
  achievements: ['University hackathon finalist'],
  github: 'https://github.com/example',
  linkedin: 'https://linkedin.com/in/example',
};

export const mockOffers: OffCampusOffer[] = [];
export const mockOptOuts: OptOutRequest[] = [];
export let mockNotificationPreferences: NotificationPreferences = {
  email: true,
  whatsapp: false,
  inApp: true,
};
export const mockDeliveries: NotificationDelivery[] = [
  {
    id: 'delivery-1',
    channel: 'In-app',
    audience: 'CSE, ISE',
    subject: 'Amazon registration closes soon',
    status: 'Mock delivered',
    sentAt: '2026-11-30 09:30',
  },
];

export const mockSessionRepository = {
  updateResume: (resume: ResumeDraft) => {
    mockResume = resume;
  },
  submitOffer: (offer: OffCampusOffer) => {
    mockOffers.push(offer);
  },
  submitOptOut: (request: OptOutRequest) => {
    mockOptOuts.push(request);
  },
  updateNotificationPreferences: (preferences: NotificationPreferences) => {
    mockNotificationPreferences = preferences;
  },
  createMockDelivery: (delivery: NotificationDelivery) => {
    mockDeliveries.unshift(delivery);
  },
};

export interface StudentRepository {
  list(): Promise<StudentProfile[]>;
  updateProfile(profile: StudentProfile): Promise<StudentProfile>;
}

export interface PlacementRepository {
  listDrives(): Promise<PlacementDrive[]>;
  createDrive(drive: PlacementDrive): Promise<PlacementDrive>;
}

export const mockStudentRepository: StudentRepository = {
  list: () => wait(mockStudents),
  updateProfile: async profile => wait(profile),
};

export const mockPlacementRepository: PlacementRepository = {
  listDrives: () => wait(mockDrives),
  createDrive: async drive => wait(drive),
};
