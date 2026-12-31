import { getApiBaseUrl } from '../config/api';
import { refreshAccessToken } from '../auth/accessTokenRefresh';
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
  tenth_percentage: number | null;
  twelfth_percentage: number | null;
  career_summary: string;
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
  min_tenth_percentage: number | null;
  min_twelfth_percentage: number | null;
  bond_required: boolean;
  bond_details: string | null;
  bond_accepted: boolean;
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
  ineligibleReasons: string[];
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
  bond_accepted_at?: string | null;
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

export type StaffRole =
  | 'faculty_mgmt'
  | 'principal'
  | 'placement_dean'
  | 'hod'
  | 'pcc'
  | 'fpc'
  | 'spc'
  | 'hr';

export type StaffAccount = {
  id: string;
  identifier: string;
  email: string | null;
  displayName: string;
  role: StaffRole | 'admin';
  departmentCodes: string[];
  accountStatus: 'active' | 'disabled';
};

export type NotificationPreferences = {
  email_enabled: boolean;
  whatsapp_enabled: boolean;
  in_app_enabled: boolean;
  push_enabled: boolean;
};

export type AtsStage =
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

export type HrCandidateSource = {
  sourceStudentUserId: string;
  displayName: string;
  studentNumber: string;
  department: string;
  degree: string;
  semester: number | null;
  cgpa: number;
  skills: string[];
  internships: number;
  projects: Array<{ name: string; description: string; proofUrl: string }>;
  certifications: string[];
  resumeSnapshot: {
    filename: string;
    status: 'profile_snapshot' | 'not_provided';
    content: string[];
  };
  snapshotAt: string;
};

export type HrCandidate = HrCandidateSource & {
  id: string;
  stage: AtsStage;
  createdAt: string;
  updatedAt: string;
  stageHistory: Array<{
    id: string;
    fromStage: AtsStage | null;
    stage: AtsStage;
    changedAt: string;
    changedBy: string;
  }>;
  evaluations: Array<{
    id: string;
    jobDescriptionId: string;
    evaluatedAt: string;
    evaluatedBy: string;
    method: 'deterministic_rules';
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
};

export type HrJob = {
  id: string;
  title: string;
  description: string;
  requiredSkills: string[];
  minimumCgpa: number;
  status: 'active' | 'closed';
  createdAt: string;
  createdBy: string;
};

export type AttendanceDrive = {
  id: string;
  title: string;
};

export type AttendanceRecord = {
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
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toAttendanceRecord(record: Record<string, unknown>): AttendanceRecord {
  return {
    id: String(record.id ?? ''),
    driveId: String(record.drive_id ?? ''),
    driveTitle: String(record.drive_title ?? ''),
    barcode: String(record.barcode ?? ''),
    studentNumber: String(record.student_number ?? ''),
    displayName: String(record.display_name ?? ''),
    department: String(record.department ?? ''),
    status: record.status === 'yes' || record.status === 'no' ? record.status : 'pending',
    scannedAt: typeof record.scanned_at === 'string' ? record.scanned_at : null,
    updatedAt: String(record.updated_at ?? ''),
    updatedBy: String(record.updated_by ?? ''),
    history: Array.isArray(record.history)
      ? record.history.filter(isRecord).map((entry) => ({
        status: entry.status === 'yes' || entry.status === 'no' ? entry.status : 'pending',
        at: String(entry.at ?? ''),
        actorId: String(entry.actorId ?? ''),
        reason: String(entry.reason ?? ''),
      }))
      : [],
  };
}

function toStudentProfile(value: unknown): StudentProfile {
  if (!isRecord(value)) {
    throw new Error('The mobile service returned an invalid student profile.');
  }
  const portfolioEntries = Array.isArray(value.portfolioEntries)
    ? value.portfolioEntries.filter(isRecord).map((entry) => ({
      id: String(entry.id),
      type: String(entry.type),
      data: isRecord(entry.data) ? entry.data : {},
      verified: entry.verified === true,
    }))
    : [];
  const semester = typeof value.semester === 'number' ? value.semester : null;
  const admissionYear = typeof value.admissionYear === 'number' ? value.admissionYear : null;
  return {
    user_id: String(value.userId ?? ''),
    student_number: String(value.usn ?? ''),
    department_code: String(value.departmentCode ?? ''),
    section: '',
    semester,
    batch_year: admissionYear,
    cgpa: String(value.cgpa ?? ''),
    current_backlogs: Number(value.activeBacklogs ?? 0),
    backlog_history: Number(value.previousBacklogs ?? 0),
    tenth_percentage: typeof value.tenthPercentage === 'number' ? value.tenthPercentage : null,
    twelfth_percentage: typeof value.twelfthPercentage === 'number' ? value.twelfthPercentage : null,
    career_summary: String(value.careerSummary ?? ''),
    phone: String(value.mobile ?? ''),
    date_of_birth: typeof value.dateOfBirth === 'string' ? value.dateOfBirth : null,
    gender: String(value.gender ?? ''),
    academic_data: {
      ugDegree: value.ugDegree ?? '',
      masterDegree: value.mastersDegree ?? '',
      mastersSpecialization: value.mastersSpecialization ?? '',
      tenthPercentage: value.tenthPercentage ?? null,
      twelfthPercentage: value.twelfthPercentage ?? null,
      diplomaQualification:
        typeof value.diplomaQualification === 'object' && value.diplomaQualification !== null
          ? String((value.diplomaQualification as Record<string, unknown>).qualification ?? '')
          : '',
    },
    personal_data: {
      address: value.address ?? '',
      personalEmail: value.personalEmail ?? '',
      careerExperience:
        typeof value.careerExperience === 'object' && value.careerExperience !== null
          ? String((value.careerExperience as Record<string, unknown>).details ?? '')
          : '',
    },
    profile_locked: value.profileLocked === true,
    verification_status: String(value.verificationStatus ?? 'draft'),
    portfolio_entries: portfolioEntries,
    links: {
      github: String(value.githubUrl ?? ''),
      linkedin: String(value.linkedinUrl ?? ''),
    },
    display_name: String(value.displayName ?? value.fullName ?? ''),
    email: String(value.email ?? value.collegeEmail ?? ''),
  };
}

async function request<T>(
  accessToken: string,
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const send = async (token: string): Promise<Response> => {
    try {
      return await fetch(`${getApiBaseUrl()}${path}`, {
        ...options,
        headers: {
          Accept: 'application/json',
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          Authorization: `Bearer ${token}`,
          ...options.headers,
        },
      });
    } catch {
      throw new Error('Could not reach the mobile service. Check your connection and try again.');
    }
  };
  let response = await send(accessToken);
  if (response.status === 204) {
    return undefined as T;
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error('The mobile service returned an invalid response.');
  }
  const getError = (value: unknown): Record<string, unknown> => {
    const body = isRecord(value) ? value : {};
    return isRecord(body.error) ? body.error : body;
  };
  let error = getError(payload);
  if (response.status === 401 && error.code === 'session_invalid') {
    response = await send(await refreshAccessToken(accessToken));
    if (response.status === 204) {
      return undefined as T;
    }
    try {
      payload = await response.json();
    } catch {
      throw new Error('The mobile service returned an invalid response.');
    }
    error = getError(payload);
  }
  if (!response.ok) {
    throw new AuthApiError(
      response.status,
      typeof error.code === 'string' ? error.code : 'request_failed',
      typeof error.message === 'string' ? error.message : 'The request could not be completed.',
    );
  }
  return payload as T;
}

function jsonBody(value: unknown): Pick<RequestInit, 'method' | 'body'> {
  return { method: 'POST', body: JSON.stringify(value) };
}

export const placementApi = {
  getStaffAccounts(token: string): Promise<{ staff: StaffAccount[] }> {
    return request(token, '/admin/staff');
  },
  inviteStaff(
    token: string,
    input: {
      displayName: string;
      email: string;
      role: StaffRole;
      departmentCodes: string[];
    },
  ): Promise<{
    staff: StaffAccount;
    passwordSetupEmailSent: boolean;
    message: string;
  }> {
    return request(token, '/admin/staff', jsonBody(input));
  },
  async getStudentProfile(token: string): Promise<{ profile: StudentProfile }> {
    const result = await request<{ profile: unknown }>(token, '/student/profile');
    return { profile: toStudentProfile(result.profile) };
  },
  async updateStudentProfile(
    token: string,
    updates: Record<string, unknown>,
  ): Promise<{ profile: StudentProfile }> {
    const result = await request<{ profile: unknown }>(token, '/student/profile', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    return { profile: toStudentProfile(result.profile) };
  },
  getStudentDrives(token: string): Promise<{ drives: PlacementDrive[] }> {
    return request(token, '/student/drives');
  },
  registerForDrive(
    token: string,
    driveId: string,
    answers: Record<string, unknown>,
    acceptBond = false,
  ): Promise<{ registration: { id: string; status: string } }> {
    return request(token, `/student/drives/${encodeURIComponent(driveId)}/registrations`, jsonBody({ answers, acceptBond }));
  },
  withdrawFromDrive(token: string, driveId: string): Promise<{ withdrawn: boolean }> {
    return request(token, `/student/drives/${encodeURIComponent(driveId)}/withdrawal`, jsonBody({}));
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
  getResumePreview(token: string): Promise<{ resume: ResumePreview }> {
    return request(token, '/student/resume/preview');
  },
  createResumeDownloadLink(token: string): Promise<{
    path: string;
    expiresAt: string;
  }> {
    return request(token, '/student/resume/download-link', jsonBody({}));
  },
  getCorrectionRequest(token: string): Promise<{ request: ProfileCorrection | null }> {
    return request(token, '/student/profile-corrections/current');
  },
  requestProfileCorrection(
    token: string,
    input: { fieldName: string; correctedValue: string; reason: string },
  ): Promise<{ request: ProfileCorrection }> {
    return request(token, '/student/profile-corrections', jsonBody(input));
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
  async updateNotificationPreferences(
    token: string,
    preferences: NotificationPreferences,
  ): Promise<{ preferences: NotificationPreferences }> {
    await request<{ saved: boolean }>(token, '/student/notification-preferences', {
      method: 'PUT',
      body: JSON.stringify({
        email: preferences.email_enabled,
        whatsapp: preferences.whatsapp_enabled,
        inApp: preferences.in_app_enabled,
        push: preferences.push_enabled,
      }),
    });
    return { preferences };
  },
  async getHodCorrections(token: string): Promise<{ requests: Array<{
    id: string;
    reason: string;
    requested_at: string;
    student_number: string;
    display_name: string;
    department_code: string;
    section: string;
    cgpa: string;
  }> }> {
    const result = await request<{ requests: Array<Record<string, unknown>> }>(
      token,
      '/hod/profile-correction-requests',
    );
    return {
      requests: result.requests.map((item) => ({
        id: String(item.id ?? ''),
        reason: String(item.reason ?? ''),
        requested_at: String(item.submittedAt ?? ''),
        student_number: String(item.usn ?? ''),
        display_name: String(item.fullName ?? ''),
        department_code: String(item.departmentCode ?? ''),
        section: '',
        cgpa: '',
      })),
    };
  },
  reviewHodCorrection(
    token: string,
    requestId: string,
    status: 'approved' | 'rejected',
    remarks: string,
  ): Promise<{ id: string; status: string }> {
    return request(token, `/hod/profile-correction-requests/${encodeURIComponent(requestId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, remarks }),
    });
  },
  getPccDrives(token: string): Promise<{ drives: Array<Record<string, unknown>> }> {
    return request(token, '/pcc/drives');
  },
  getPccDrive(token: string, driveId: string): Promise<{ drive: Record<string, unknown> }> {
    return request(token, `/pcc/drives/${encodeURIComponent(driveId)}`);
  },
  getCompanies(token: string): Promise<{ companies: PlacementCompany[] }> {
    return request<{ companies: Array<Record<string, unknown>> }>(token, '/companies').then((result) => ({
      companies: result.companies.map((company) => ({
        id: String(company.id ?? ''),
        name: String(company.name ?? ''),
        industry: String(company.industry ?? ''),
        website: String(company.website ?? ''),
      })),
    }));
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
    return request(token, '/pcc/companies', jsonBody({
      name: company.name,
      industry: company.industry ?? '',
      website: company.website ?? '',
      contactPerson: company.contactPerson ?? '',
      contactEmail: company.contactEmail ?? '',
    }));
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
      minTenthPercentage?: number | null;
      minTwelfthPercentage?: number | null;
      bondRequired: boolean;
      bondDetails?: string;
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
    const { title, ...fields } = drive;
    return request(token, '/pcc/drives', jsonBody({ ...fields, roleTitle: title }));
  },
  updatePccDrive(
    token: string,
    driveId: string,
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
      minTenthPercentage?: number | null;
      minTwelfthPercentage?: number | null;
      bondRequired: boolean;
      bondDetails?: string;
      departmentCodes: string[];
      questions: Array<{
        prompt: string;
        answerType: 'text' | 'number' | 'boolean' | 'single_choice' | 'multiple_choice';
        required: boolean;
        options: string[];
      }>;
    },
  ): Promise<{ updated: boolean }> {
    const { title, ...fields } = drive;
    return request(token, `/pcc/drives/${encodeURIComponent(driveId)}`, {
      method: 'PUT',
      body: JSON.stringify({ ...fields, roleTitle: title }),
    });
  },
  updatePccDriveStatus(
    token: string,
    driveId: string,
    status: 'open' | 'closed' | 'cancelled',
  ): Promise<{ updated: boolean; status: string }> {
    return request(token, `/pcc/drives/${encodeURIComponent(driveId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
  updateReminderCount(token: string, driveId: string, reminderCount: number): Promise<void> {
    return request(token, `/pcc/drives/${encodeURIComponent(driveId)}/reminder-policy`, {
      method: 'PUT',
      body: JSON.stringify({
        driveId,
        maxReminders: reminderCount,
        hours: [24, 6, 2].slice(0, reminderCount),
        enabled: reminderCount > 0,
      }),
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
  async getNotificationDeliveries(token: string): Promise<{ deliveries: Array<Record<string, unknown>> }> {
    const result = await request<{ records: Array<Record<string, unknown>> }>(
      token,
      '/pcc/notification-audit',
    );
    return { deliveries: result.records };
  },
  getHrScreeningReports(token: string): Promise<{ reports: Array<Record<string, unknown>> }> {
    return request(token, '/hr/screening-reports');
  },
  createHrScreeningReport(token: string, title: string): Promise<{ report: Record<string, unknown>; source: string }> {
    return request(token, '/hr/screening-reports', jsonBody({ title }));
  },
  getHrCandidateSources(token: string, search = ''): Promise<{ students: HrCandidateSource[]; source: string }> {
    const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    return request(token, `/hr/candidate-sources${query}`);
  },
  createHrCandidate(token: string, studentUserId: string): Promise<{ candidate: HrCandidate; source: string }> {
    return request(token, '/hr/candidates', jsonBody({ studentUserId }));
  },
  getHrCandidates(token: string): Promise<{ candidates: HrCandidate[]; source: string }> {
    return request(token, '/hr/candidates');
  },
  getHrJobs(token: string): Promise<{ jobs: HrJob[]; source: string }> {
    return request(token, '/hr/jobs');
  },
  createHrJob(
    token: string,
    job: {
      title: string;
      description: string;
      requiredSkills: string[];
      minimumCgpa: number;
    },
  ): Promise<{ job: HrJob; source: string }> {
    return request(token, '/hr/jobs', jsonBody(job));
  },
  updateHrJobStatus(
    token: string,
    jobId: string,
    status: HrJob['status'],
  ): Promise<{ job: HrJob; source: string }> {
    return request(token, `/hr/jobs/${encodeURIComponent(jobId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
  createHrEvaluationDownloadLink(token: string): Promise<{
    path: string;
    expiresAt: string;
  }> {
    return request(token, '/hr/exports/evaluations.xlsx/link', jsonBody({}));
  },
  evaluateHrCandidate(
    token: string,
    candidateId: string,
    jobDescriptionId: string,
  ): Promise<{ evaluation: HrCandidate['evaluations'][number]; source: string }> {
    return request(
      token,
      `/hr/candidates/${encodeURIComponent(candidateId)}/evaluations`,
      jsonBody({ jobDescriptionId }),
    );
  },
  updateHrCandidateStage(
    token: string,
    candidateId: string,
    stage: AtsStage,
  ): Promise<{ candidate: HrCandidate; source: string }> {
    return request(
      token,
      `/hr/candidates/${encodeURIComponent(candidateId)}/stage`,
      { method: 'PATCH', body: JSON.stringify({ stage }) },
    );
  },
  async getAttendanceDrives(token: string): Promise<{ drives: AttendanceDrive[]; source: string }> {
    const result = await request<{ drives: Array<Record<string, unknown>> }>(token, '/attendance/drives');
    return {
      drives: result.drives.map((drive) => ({
        id: String(drive.id ?? ''),
        title: String(drive.title ?? ''),
      })),
      source: 'postgresql',
    };
  },
  async getAttendanceRecords(
    token: string,
    driveId: string,
  ): Promise<{ records: AttendanceRecord[]; source: string }> {
    const result = await request<{ records: Array<Record<string, unknown>> }>(
      token,
      `/attendance/drives/${encodeURIComponent(driveId)}/records`,
    );
    return {
      records: result.records.map(toAttendanceRecord),
      source: 'postgresql',
    };
  },
  async scanAttendance(
    token: string,
    driveId: string,
    barcode: string,
  ): Promise<{ record: AttendanceRecord; source: string }> {
    const result = await request<{ record: Record<string, unknown> }>(
      token,
      `/attendance/drives/${encodeURIComponent(driveId)}/scans`,
      jsonBody({ barcode }),
    );
    const record = result.record;
    return {
      record: toAttendanceRecord(record),
      source: 'postgresql',
    };
  },
  async correctAttendance(
    token: string,
    recordId: string,
    status: 'yes' | 'no',
    reason: string,
  ): Promise<{ record: AttendanceRecord; source: string }> {
    const result = await request<{ record: Record<string, unknown> }>(
      token,
      `/attendance/records/${encodeURIComponent(recordId)}`,
      { method: 'PATCH', body: JSON.stringify({ status, reason }) },
    );
    const record = result.record;
    return {
      record: toAttendanceRecord(record),
      source: 'postgresql',
    };
  },
  async getFpcStudents(token: string): Promise<{ students: FpcStudent[] }> {
    const result = await request<{ students: Array<Record<string, unknown>> }>(
      token,
      '/fpc/verification-queue',
    );
    return {
      students: result.students.map((student) => ({
        user_id: String(student.userId ?? ''),
        student_number: String(student.usn ?? ''),
        display_name: String(student.fullName ?? ''),
        email: String(student.email ?? ''),
        department_code: String(student.departmentCode ?? ''),
        section: '',
        semester: typeof student.semester === 'number' ? student.semester : null,
        cgpa: String(student.cgpa ?? ''),
        current_backlogs: Number(student.activeBacklogs ?? 0),
        verification_status: String(student.verificationStatus ?? student.status ?? ''),
        profile_locked: student.profileLocked === true,
      })),
    };
  },
  verifyFpcStudent(
    token: string,
    studentId: string,
    status: 'verified' | 'rejected',
  ): Promise<{ reviewed: boolean; status: string }> {
    return request(token, `/fpc/students/${encodeURIComponent(studentId)}/verification`, {
      method: 'POST',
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
  submitOptOut(
    token: string,
    driveId: string,
    reason: string,
  ): Promise<{ optOut: Record<string, unknown> }> {
    return request(token, `/student/drives/${encodeURIComponent(driveId)}/opt-out`, jsonBody({ reason }));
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
      offerDate: string;
    },
  ): Promise<{ offer: Record<string, unknown> }> {
    return request(token, '/student/off-campus-offers', jsonBody({
      companyName: offer.companyName,
      jobTitle: offer.roleTitle,
      employmentType: 'full_time',
      packageLpa: offer.packageLpa,
      offerDate: offer.offerDate,
    }));
  },
  getBonds(token: string): Promise<{ bonds: Array<Record<string, unknown>> }> {
    return request(token, '/student/bonds');
  },
  acceptBond(token: string, bondId: string): Promise<{ acceptance: Record<string, unknown> }> {
    return request(token, `/student/bonds/${encodeURIComponent(bondId)}/acceptance`, jsonBody({ accepted: true }));
  },
};
