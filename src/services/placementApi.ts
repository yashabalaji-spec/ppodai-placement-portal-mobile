import { getApiBaseUrl } from '../config/api';
import { LOCAL_DEMO_ACCESS_TOKEN_PREFIX } from '../demo/demoAccounts';
import { demoPlacementApi } from '../demo/demoPlacementApi';
import { AuthApiError } from './authApi';

export type StudentProfile = {
  user_id: string;
  student_number: string;
  department_code: string;
  section: string;
  semester: number | null;
  batch_year: number | null;
  cgpa: string;
  current_backlogs: number;
  backlog_history: number;
  phone: string;
  date_of_birth: string | null;
  gender: string;
  academic_data: Record<string, unknown>;
  personal_data: Record<string, unknown>;
  profile_locked: boolean;
  verification_status: string;
  portfolio_entries: Array<{
    id: string;
    type: string;
    data: Record<string, unknown>;
    verified: boolean;
  }>;
  links: Record<string, string>;
  display_name: string;
  email: string;
};

export type PlacementDrive = {
  id: string;
  title: string;
  description: string;
  venue: string;
  campus: string;
  registration_opens_at: string;
  registration_deadline: string;
  timezone: string;
  min_cgpa: string;
  max_active_backlogs: number;
  company_id: string;
  company_name: string;
  questions: Array<{
    id: string;
    prompt: string;
    answer_type: 'text' | 'number' | 'boolean' | 'single_choice' | 'multiple_choice';
    required: boolean;
    options: string[];
  }>;
  registration_id: string | null;
  registration_status: string | null;
  application_locked: boolean | null;
  targetedDepartments: string[];
  eligible: boolean;
  registrationOpen: boolean;
};

export type PlacementRegistration = {
  id: string;
  status: string;
  answers: Record<string, unknown>;
  application_locked: boolean;
  registered_at: string;
  drive_id: string;
  drive_title: string;
  registration_deadline: string;
  company_name: string;
};

export type ProfileCorrection = {
  id: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewer_remarks?: string;
  requested_at: string;
  reviewed_at?: string | null;
};

export type StudentResume = {
  id: string;
  title: string;
  content: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type MobileNotification = {
  id: string;
  category: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

export type FpcStudent = {
  user_id: string;
  student_number: string;
  display_name: string;
  email: string;
  department_code: string;
  section: string;
  semester: number | null;
  cgpa: string;
  current_backlogs: number;
  verification_status: string;
  profile_locked: boolean;
};

export type SpcNotice = {
  id: string;
  message: string;
  created_at: string;
  drive_id: string | null;
  drive_title: string | null;
};

export type PlacementCompany = {
  id: string;
  name: string;
  industry: string;
  website: string;
};

export type NotificationPreferences = {
  email_enabled: boolean;
  whatsapp_enabled: boolean;
  in_app_enabled: boolean;
  push_enabled: boolean;
};

export type MockAtsStage =
  | 'application_received'
  | 'profile_verified'
  | 'resume_reviewed'
  | 'eligible'
  | 'shortlisted'
  | 'assessment_scheduled'
  | 'interview_scheduled'
  | 'selected'
  | 'rejected'
  | 'offer_released'
  | 'offer_accepted'
  | 'offer_declined';

export type MockHrCandidate = {
  id: string;
  displayName: string;
  studentNumber: string;
  department: string;
  degree: string;
  semester: number;
  cgpa: number;
  skills: string[];
  internships: number;
  projects: Array<{ name: string; description: string; proofUrl: string }>;
  certifications: string[];
  resumeSnapshot: {
    filename: string;
    status: 'mock_profile_snapshot';
    content: string[];
  };
  stage: MockAtsStage;
  stageHistory: Array<{ stage: MockAtsStage; changedAt: string; changedBy: string }>;
  evaluations: Array<{
    id: string;
    jobDescriptionId: string;
    evaluatedAt: string;
    evaluatedBy: string;
    method: 'deterministic_mock_rules';
    aiGenerated: false;
    eligible: boolean;
    totalScore: number;
    categoryScores: {
      skillMatch: number;
      academics: number;
      internships: number;
      projects: number;
      certifications: number;
    };
    matchedSkills: string[];
    missingSkills: string[];
  }>;
  mockData: true;
};

export type MockHrJob = {
  id: string;
  title: string;
  description: string;
  requiredSkills: string[];
  minimumCgpa: number;
  createdAt: string;
  createdBy: string;
  mockData: true;
};

export type MockAttendanceDrive = {
  id: string;
  title: string;
  mockData: true;
};

export type MockAttendanceRecord = {
  id: string;
  driveId: string;
  driveTitle: string;
  barcode: string;
  studentNumber: string;
  displayName: string;
  department: string;
  status: 'pending' | 'yes' | 'no';
  scannedAt: string | null;
  updatedAt: string;
  updatedBy: string;
  history: Array<{
    status: 'pending' | 'yes' | 'no';
    at: string;
    actorId: string;
    reason: string;
  }>;
  mockData: true;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function request<T>(
  accessToken: string,
  path: string,
  options: RequestInit = {},
): Promise<T> {
  if (__DEV__ && accessToken.startsWith(LOCAL_DEMO_ACCESS_TOKEN_PREFIX)) {
    return demoPlacementApi.request<T>(accessToken, path, options);
  }

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${accessToken}`,
        ...options.headers,
      },
    });
  } catch {
    throw new Error('Could not reach the mobile service. Check your connection and try again.');
  }
  if (response.status === 204) {
    return undefined as T;
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error('The mobile service returned an invalid response.');
  }
  if (!response.ok) {
    const body = isRecord(payload) ? payload : {};
    throw new AuthApiError(
      response.status,
      typeof body.code === 'string' ? body.code : 'request_failed',
      typeof body.message === 'string' ? body.message : 'The request could not be completed.',
    );
  }
  return payload as T;
}

function jsonBody(value: unknown): Pick<RequestInit, 'method' | 'body'> {
  return { method: 'POST', body: JSON.stringify(value) };
}

export const placementApi = {
  getStudentProfile(token: string): Promise<{ profile: StudentProfile }> {
    return request(token, '/student/profile');
  },
  updateStudentProfile(
    token: string,
    updates: Record<string, unknown>,
  ): Promise<{ profile: StudentProfile }> {
    return request(token, '/student/profile', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },
  getStudentDrives(token: string): Promise<{ drives: PlacementDrive[] }> {
    return request(token, '/student/drives');
  },
  registerForDrive(
    token: string,
    driveId: string,
    answers: Record<string, unknown>,
  ): Promise<{ registration: { id: string; status: string } }> {
    return request(token, `/student/drives/${encodeURIComponent(driveId)}/registrations`, {
      ...jsonBody({ answers }),
    });
  },
  getStudentRegistrations(token: string): Promise<{ registrations: PlacementRegistration[] }> {
    return request(token, '/student/registrations');
  },
  getStudentResumes(token: string): Promise<{ resumes: Array<Omit<StudentResume, 'content'>> }> {
    return request(token, '/student/resumes');
  },
  generateStudentResume(token: string, title: string): Promise<{ resume: StudentResume }> {
    return request(token, '/student/resumes', jsonBody({ title }));
  },
  getStudentResume(token: string, resumeId: string): Promise<{ resume: StudentResume }> {
    return request(token, `/student/resumes/${encodeURIComponent(resumeId)}`);
  },
  getCorrectionRequest(token: string): Promise<{ request: ProfileCorrection | null }> {
    return request(token, '/student/profile-corrections/current');
  },
  requestProfileCorrection(token: string, reason: string): Promise<{ request: ProfileCorrection }> {
    return request(token, '/student/profile-corrections', jsonBody({ reason }));
  },
  getNotifications(token: string): Promise<{
    notifications: MobileNotification[];
    preferences: NotificationPreferences | null;
  }> {
    return request(token, '/student/notifications');
  },
  markNotificationRead(token: string, notificationId: string): Promise<void> {
    return request(token, `/student/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'PATCH',
    });
  },
  updateNotificationPreferences(
    token: string,
    preferences: NotificationPreferences,
  ): Promise<{ preferences: NotificationPreferences }> {
    return request(token, '/student/notification-preferences', {
      method: 'PUT',
      body: JSON.stringify({
        emailEnabled: preferences.email_enabled,
        whatsappEnabled: preferences.whatsapp_enabled,
        inAppEnabled: preferences.in_app_enabled,
        pushEnabled: preferences.push_enabled,
      }),
    });
  },
  getHodCorrections(token: string): Promise<{ requests: Array<{
    id: string;
    reason: string;
    requested_at: string;
    student_number: string;
    display_name: string;
    department_code: string;
    section: string;
    cgpa: string;
  }> }> {
    return request(token, '/hod/profile-corrections');
  },
  reviewHodCorrection(
    token: string,
    requestId: string,
    status: 'approved' | 'rejected',
    remarks: string,
  ): Promise<{ id: string; status: string }> {
    return request(token, `/hod/profile-corrections/${encodeURIComponent(requestId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, remarks }),
    });
  },
  getPccDrives(token: string): Promise<{ drives: Array<Record<string, unknown>> }> {
    return request(token, '/pcc/drives');
  },
  getCompanies(token: string): Promise<{ companies: PlacementCompany[] }> {
    return request(token, '/companies');
  },
  saveCompany(
    token: string,
    company: {
      name: string;
      industry?: string;
      website?: string;
      contactPerson?: string;
      contactEmail?: string;
      contactPhone?: string;
    },
  ): Promise<{ company: PlacementCompany }> {
    return request(token, '/pcc/companies', jsonBody(company));
  },
  createPccDrive(
    token: string,
    drive: {
      companyId: string;
      title: string;
      description: string;
      venue: string;
      campus: string;
      registrationOpensAt: string;
      registrationDeadline: string;
      timezone: string;
      minCgpa: number;
      maxActiveBacklogs: number;
      departmentCodes: string[];
      status: 'draft' | 'published';
      questions: Array<{
        prompt: string;
        answerType: 'text' | 'number' | 'boolean' | 'single_choice' | 'multiple_choice';
        required: boolean;
        options: string[];
      }>;
    },
  ): Promise<{ drive: Record<string, unknown> }> {
    return request(token, '/pcc/drives', jsonBody(drive));
  },
  updateReminderCount(token: string, driveId: string, reminderCount: number): Promise<void> {
    return request(token, `/pcc/drives/${encodeURIComponent(driveId)}/reminder-policy`, {
      method: 'PUT',
      body: JSON.stringify({ reminderCount }),
    });
  },
  getDriveRegistrations(
    token: string,
    driveId: string,
  ): Promise<{ registrations: Array<Record<string, unknown>> }> {
    return request(token, `/pcc/drives/${encodeURIComponent(driveId)}/registrations`);
  },
  updateDriveRegistration(
    token: string,
    registrationId: string,
    update: { status?: string; applicationLocked?: boolean },
  ): Promise<{ registration: Record<string, unknown> }> {
    return request(token, `/pcc/registrations/${encodeURIComponent(registrationId)}`, {
      method: 'PATCH',
      body: JSON.stringify(update),
    });
  },
  getPccAnalytics(token: string): Promise<{
    drives: Array<{ status: string; count: number }>;
    studentsByDepartment: Array<{ department_code: string; count: number; verified: number }>;
    registrationsByDrive: Array<{
      drive_id: string;
      title: string;
      company_name: string;
      registrations: number;
      selected: number;
    }>;
  }> {
    return request(token, '/pcc/analytics');
  },
  getNotificationDeliveries(token: string): Promise<{ deliveries: Array<Record<string, unknown>> }> {
    return request(token, '/pcc/notification-deliveries');
  },
  getHrScreeningReports(token: string): Promise<{ reports: Array<Record<string, unknown>> }> {
    return request(token, '/hr/screening-reports');
  },
  getMockHrCandidates(token: string): Promise<{ candidates: MockHrCandidate[]; source: string }> {
    return request(token, '/mock/hr/candidates');
  },
  getMockHrJobs(token: string): Promise<{ jobs: MockHrJob[]; source: string }> {
    return request(token, '/mock/hr/jobs');
  },
  createMockHrJob(
    token: string,
    job: {
      title: string;
      description: string;
      requiredSkills: string[];
      minimumCgpa: number;
    },
  ): Promise<{ job: MockHrJob; source: string }> {
    return request(token, '/mock/hr/jobs', jsonBody(job));
  },
  evaluateMockHrCandidate(
    token: string,
    candidateId: string,
    jobDescriptionId: string,
  ): Promise<{ evaluation: MockHrCandidate['evaluations'][number]; source: string }> {
    return request(
      token,
      `/mock/hr/candidates/${encodeURIComponent(candidateId)}/evaluations`,
      jsonBody({ jobDescriptionId }),
    );
  },
  updateMockHrCandidateStage(
    token: string,
    candidateId: string,
    stage: MockAtsStage,
  ): Promise<{ candidate: MockHrCandidate; source: string }> {
    return request(
      token,
      `/mock/hr/candidates/${encodeURIComponent(candidateId)}/stage`,
      { method: 'PATCH', body: JSON.stringify({ stage }) },
    );
  },
  getMockAttendanceDrives(token: string): Promise<{ drives: MockAttendanceDrive[]; source: string }> {
    return request(token, '/mock/attendance/drives');
  },
  getMockAttendanceRecords(
    token: string,
    driveId: string,
  ): Promise<{ records: MockAttendanceRecord[]; source: string }> {
    return request(token, `/mock/attendance/drives/${encodeURIComponent(driveId)}/attendance`);
  },
  scanMockAttendance(
    token: string,
    driveId: string,
    barcode: string,
  ): Promise<{ record: MockAttendanceRecord; source: string }> {
    return request(
      token,
      `/mock/attendance/drives/${encodeURIComponent(driveId)}/attendance/scans`,
      jsonBody({ barcode }),
    );
  },
  correctMockAttendance(
    token: string,
    recordId: string,
    status: 'yes' | 'no',
    reason: string,
  ): Promise<{ record: MockAttendanceRecord; source: string }> {
    return request(
      token,
      `/mock/attendance/attendance/${encodeURIComponent(recordId)}`,
      { method: 'PATCH', body: JSON.stringify({ status, reason }) },
    );
  },
  getFpcStudents(token: string): Promise<{ students: FpcStudent[] }> {
    return request(token, '/fpc/students');
  },
  verifyFpcStudent(
    token: string,
    studentId: string,
    status: 'verified' | 'correction_required',
  ): Promise<{ student: FpcStudent }> {
    return request(token, `/fpc/students/${encodeURIComponent(studentId)}/verification`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
  getSpcNotices(token: string): Promise<{ notices: SpcNotice[] }> {
    return request(token, '/spc/notices');
  },
  createSpcNotice(
    token: string,
    message: string,
    driveId?: string,
  ): Promise<{ notice: SpcNotice }> {
    return request(token, '/spc/notices', jsonBody({ message, driveId: driveId ?? null }));
  },
  getOptOuts(token: string): Promise<{ optOuts: Array<Record<string, unknown>> }> {
    return request(token, '/student/opt-outs');
  },
  submitOptOut(token: string, reason: string): Promise<{ optOut: Record<string, unknown> }> {
    return request(token, '/student/opt-outs', jsonBody({ reason }));
  },
  getOffCampusOffers(token: string): Promise<{ offers: Array<Record<string, unknown>> }> {
    return request(token, '/student/off-campus-offers');
  },
  submitOffCampusOffer(
    token: string,
    offer: {
      companyName: string;
      roleTitle: string;
      packageLpa: number;
      offerDate?: string | null;
    },
  ): Promise<{ offer: Record<string, unknown> }> {
    return request(token, '/student/off-campus-offers', jsonBody(offer));
  },
  getBonds(token: string): Promise<{ bonds: Array<Record<string, unknown>> }> {
    return request(token, '/student/bonds');
  },
  acceptBond(token: string, bondId: string): Promise<{ acceptance: Record<string, unknown> }> {
    return request(token, `/student/bonds/${encodeURIComponent(bondId)}/acceptance`, jsonBody({ accepted: true }));
  },
};
