export type DepartmentCode =
  | 'CSE' | 'ISE' | 'AIML' | 'AIDS' | 'ECE' | 'EEE'
  | 'ME' | 'CV' | 'CS-AIML' | 'AE' | 'MBA' | 'M.Tech';

export type StudentProfileRecord = {
  userId: string;
  usn: string;
  fullName: string;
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
  cgpa: number;
  activeBacklogs: number;
  verificationStatus: 'draft' | 'submitted' | 'verified' | 'rejected';
  profileLocked?: boolean;
};

export type DriveRecord = {
  id: string;
  companyName: string;
  roleTitle: string;
  ctcLpa: number;
  departments: DepartmentCode[];
  minCgpa: number;
  maxActiveBacklogs: number;
  opensAt: string;
  closesAt: string;
  eligibleDepartments?: DepartmentCode[];
};

export interface StudentWorkflowRepository {
  getProfile(userId: string): Promise<StudentProfileRecord | null>;
  upsertProfile(profile: StudentProfileRecord): Promise<StudentProfileRecord>;
  listDrives(): Promise<DriveRecord[]>;
  registerForDrive(input: {
    driveId: string;
    userId: string;
    answers: Record<string, string | boolean>;
  }): Promise<{ registered: boolean; reason?: string }>;
  submitCorrection(input: {
    userId: string;
    fieldName: string;
    correctedValue: string;
    reason: string;
  }): Promise<{ id: string }>;
  updateNotificationPreferences(input: {
    userId: string;
    email: boolean;
    whatsapp: boolean;
    inApp: boolean;
    push: boolean;
  }): Promise<void>;
  reviewStudentVerification?(input: {
    userId: string;
    reviewerUserId: string;
    status: 'verified' | 'rejected';
    remarks: string | null;
  }): Promise<void>;
}
