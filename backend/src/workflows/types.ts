export type DepartmentCode =
  | 'CSE' | 'ISE' | 'AIML' | 'AIDS' | 'ECE' | 'EEE'
  | 'ME' | 'CV' | 'CS-AIML' | 'AE' | 'MBA' | 'M.Tech';

export type StudentProfileRecord = {
  userId: string;
  usn: string;
  fullName: string;
  identifier?: string;
  displayName?: string;
  email?: string | null;
  dateOfBirth?: string;
  gender?: 'female' | 'male' | 'non_binary' | 'prefer_not_to_say';
  address?: string;
  collegeEmail: string;
  personalEmail?: string;
  mobile: string;
  departmentCode: DepartmentCode;
  batch: string;
  admissionYear: number;
  graduationYear?: number;
  ugDegree: string;
  mastersDegree?: string;
  mastersSpecialization?: string;
  tenthPercentage?: number | null;
  twelfthPercentage?: number | null;
  careerSummary?: string;
  diplomaQualification?: Record<string, unknown>;
  careerExperience?: Record<string, unknown>;
  personalData?: Record<string, unknown>;
  academicData?: Record<string, unknown>;
  cgpa: number;
  activeBacklogs: number;
  previousBacklogs?: number;
  semester?: number | null;
  githubUrl?: string | null;
  linkedinUrl?: string | null;
  portfolioEntries?: Array<{
    id: string;
    type: string;
    data: Record<string, unknown>;
    verified: boolean;
  }>;
  verificationStatus: 'draft' | 'submitted' | 'verified' | 'rejected';
  profileLocked?: boolean;
};

export type StudentProfilePatch = {
  mobile?: string;
  cgpa?: number;
  semester?: number;
  personalData?: {
    dateOfBirth?: string | null;
    gender?: 'female' | 'male' | 'non_binary' | 'prefer_not_to_say' | null;
    address?: string | null;
    personalEmail?: string | null;
  };
  academicData?: {
    ugDegree?: string | null;
    mastersDegree?: string | null;
    mastersSpecialization?: string | null;
    tenthPercentage?: number | null;
    twelfthPercentage?: number | null;
  };
  careerSummary?: string | null;
  diplomaQualification?: Record<string, unknown>;
  careerExperience?: Record<string, unknown>;
  links?: { github?: string; linkedin?: string };
  portfolioEntries?: Array<{
    id?: string;
    type: 'skill' | 'project' | 'internship' | 'research' | 'achievement' | 'certification';
    data: Record<string, unknown>;
  }>;
  deletedPortfolioEntryIds?: string[];
};

export type DriveRecord = {
  id: string;
  companyName: string;
  roleTitle: string;
  ctcLpa: number;
  departments: DepartmentCode[];
  minCgpa: number;
  maxActiveBacklogs: number;
  minTenthPercentage?: number | null;
  minTwelfthPercentage?: number | null;
  bondRequired?: boolean;
  bondDetails?: string | null;
  opensAt: string;
  closesAt: string;
  status: 'draft' | 'open' | 'closed' | 'completed' | 'cancelled';
  eligibleDepartments?: DepartmentCode[];
};

export type DriveQuestionInput = {
  prompt: string;
  answerType: 'text' | 'number' | 'boolean' | 'single_choice' | 'multiple_choice';
  required: boolean;
  options: string[];
};

export type DriveInput = {
  companyId: string;
  roleTitle: string;
  description: string;
  venue: string;
  campus: string;
  timezone: string;
  registrationOpensAt: string;
  registrationDeadline: string;
  minCgpa: number;
  maxActiveBacklogs: number;
  minTenthPercentage?: number | null;
  minTwelfthPercentage?: number | null;
  bondRequired: boolean;
  bondDetails?: string | null;
  departmentCodes: DepartmentCode[];
  questions: DriveQuestionInput[];
};

export interface StudentWorkflowRepository {
  getProfile(userId: string): Promise<StudentProfileRecord | null>;
  upsertProfile(profile: StudentProfileRecord): Promise<StudentProfileRecord>;
  patchProfile(userId: string, patch: StudentProfilePatch): Promise<StudentProfileRecord>;
  listDrives(includeDraft?: boolean): Promise<DriveRecord[]>;
  listStudentDrives(userId: string): Promise<Array<Record<string, unknown>>>;
  listStudentRegistrations(userId: string): Promise<Array<Record<string, unknown>>>;
  listCompanies(): Promise<Array<{ id: string; name: string; industry: string | null; website: string | null; tier: string | null }>>;
  createCompany(input: { userId: string; name: string; industry: string; website: string; contactPerson: string; contactEmail: string }): Promise<{ id: string }>;
  createDrive(input: DriveInput & { userId: string; status: 'draft' | 'published' }): Promise<{ id: string }>;
  getPccDrive(driveId: string, departmentCodes?: DepartmentCode[]): Promise<Record<string, unknown> | null>;
  updateDrive(input: Omit<DriveInput, 'departmentCodes'> & {
    driveId: string;
    userId: string;
    departmentCodes?: DepartmentCode[];
    departments: DepartmentCode[];
  }): Promise<void>;
  updateDriveStatus(input: {
    driveId: string;
    userId: string;
    departmentCodes?: DepartmentCode[];
    status: 'open' | 'closed' | 'cancelled';
  }): Promise<void>;
  listVerificationQueue(departmentCodes?: DepartmentCode[]): Promise<Array<{
    userId: string;
    usn: string;
    fullName: string;
    email: string | null;
    departmentCode: DepartmentCode;
    semester: number | null;
    cgpa: number;
    activeBacklogs: number;
    verificationStatus: string;
    profileLocked: boolean;
    status: string;
    submittedAt: string;
  }>>;
  createResume(input: { userId: string; title: string; templateCode: 'professional' | 'modern'; summary: string; githubUrl?: string; linkedinUrl?: string }): Promise<{ id: string }>;
  listStudentResumes(userId: string): Promise<Array<Record<string, unknown>>>;
  getStudentResume(userId: string, resumeId: string): Promise<Record<string, unknown> | null>;
  generateStudentResume(userId: string, title: string): Promise<Record<string, unknown>>;
  createResumeDownloadToken(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<void>;
  consumeResumeDownloadToken(tokenHash: string, now: Date): Promise<string | null>;
  registerForDrive(input: {
    driveId: string;
    userId: string;
    answers: Record<string, unknown>;
    acceptBond?: boolean;
  }): Promise<{
    registered: boolean;
    reason?: string;
    registration?: { id: string; status: string };
  }>;
  withdrawDriveRegistration(input: { driveId: string; userId: string }): Promise<void>;
  submitOffCampusOffer(input: { userId: string; companyName: string; jobTitle: string; employmentType: string; packageLpa: number; offerDate: string; joiningDate?: string; proofUrl?: string; notes?: string }): Promise<{ id: string }>;
  submitOptOut(input: { userId: string; driveId: string; reason: string; explanation?: string }): Promise<{ id: string; status: string }>;
  listStudentOptOuts(userId: string): Promise<Array<Record<string, unknown>>>;
  listOffCampusOffers(userId: string): Promise<Array<Record<string, unknown>>>;
  listStudentBonds(userId: string): Promise<Array<Record<string, unknown>>>;
  acceptStudentBond(userId: string, bondId: string): Promise<Record<string, unknown>>;
  getCurrentCorrection(userId: string): Promise<Record<string, unknown> | null>;
  listCorrectionRequests(departmentCodes?: DepartmentCode[]): Promise<Array<{ id: string; userId: string; usn: string; fullName: string; departmentCode: DepartmentCode; fieldName: string; correctedValue: string; reason: string; submittedAt: string }>>;
  reviewCorrection(input: { id: string; reviewerUserId: string; departmentCodes?: DepartmentCode[]; status: 'approved' | 'rejected'; remarks?: string }): Promise<void>;
  submitCorrection(input: {
    userId: string;
    fieldName: string;
    correctedValue: string;
    reason: string;
  }): Promise<{ id: string }>;
  saveReminderPolicy(input: { driveId: string; userId: string; maxReminders: number; hours: number[]; enabled: boolean; departmentCodes?: DepartmentCode[] }): Promise<void>;
  queueReminders(input: { driveId: string; userIds: string[]; hoursBefore: 24 | 6 | 2; departmentCodes?: DepartmentCode[] }): Promise<number>;
  getNotificationAudit(departmentCodes?: DepartmentCode[]): Promise<Array<{ id: string; channel: string; status: string; recipient: string; attemptedAt: string | null }>>;
  getDriveRegistrationExport(driveId: string, departmentCodes?: DepartmentCode[]): Promise<Array<{ usn: string; name: string; department: string; cgpa: number; status: string }>>;
  getAnalytics(filters: { dateFrom?: string; dateTo?: string; batch?: string; departmentCodes?: DepartmentCode[] }): Promise<Record<string, unknown>>;
  updateNotificationPreferences(input: {
    userId: string;
    email: boolean;
    whatsapp: boolean;
    inApp: boolean;
    push: boolean;
  }): Promise<void>;
  getNotificationPreferences(userId: string): Promise<{
    email_enabled: boolean;
    whatsapp_enabled: boolean;
    in_app_enabled: boolean;
    push_enabled: boolean;
  } | null>;
  listStudentNotifications(userId: string, departmentCodes: DepartmentCode[]): Promise<Array<Record<string, unknown>>>;
  markNotificationRead(notificationId: string, userId: string, departmentCodes: DepartmentCode[]): Promise<boolean>;
  listPccDrives(departmentCodes?: DepartmentCode[]): Promise<Array<Record<string, unknown>>>;
  listDriveRegistrations(driveId: string, departmentCodes?: DepartmentCode[]): Promise<Array<Record<string, unknown>>>;
  updateDriveRegistration(input: {
    registrationId: string;
    actorUserId: string;
    departmentCodes?: DepartmentCode[];
    status?: 'registered' | 'withdrawn' | 'shortlisted' | 'attended' | 'placed' | 'rejected';
    applicationLocked?: boolean;
  }): Promise<Record<string, unknown>>;
  listSpcNotices(departmentCodes: DepartmentCode[]): Promise<Array<Record<string, unknown>>>;
  createSpcNotice(input: {
    userId: string;
    departmentCodes: DepartmentCode[];
    message: string;
    driveId?: string;
  }): Promise<Record<string, unknown>>;
  listAttendanceDrives(departmentCodes?: DepartmentCode[]): Promise<Array<Record<string, unknown>>>;
  listAttendanceRecords(driveId: string, departmentCodes?: DepartmentCode[]): Promise<Array<Record<string, unknown>>>;
  scanAttendance(input: {
    driveId: string;
    barcode: string;
    actorUserId: string;
    departmentCodes?: DepartmentCode[];
  }): Promise<Record<string, unknown>>;
  correctAttendance(input: {
    recordId: string;
    status: 'yes' | 'no';
    reason: string;
    actorUserId: string;
    departmentCodes?: DepartmentCode[];
  }): Promise<Record<string, unknown>>;
  reviewStudentVerification?(input: {
    userId: string;
    reviewerUserId: string;
    status: 'verified' | 'rejected';
    remarks: string | null;
  }): Promise<void>;
}
