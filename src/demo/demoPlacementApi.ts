import type {
  FpcStudent,
  MockAtsStage,
  MockAttendanceDrive,
  MockAttendanceRecord,
  MockHrCandidate,
  MockHrJob,
  MobileNotification,
  NotificationPreferences,
  PlacementCompany,
  PlacementDrive,
  PlacementRegistration,
  ProfileCorrection,
  SpcNotice,
  StudentProfile,
  StudentResume,
} from '../services/placementApi';
import {
  findLocalDemoAccountById,
  isLocalDemoAccessToken,
  LOCAL_DEMO_ACCESS_TOKEN_PREFIX,
  type LocalDemoAccount,
} from './demoAccounts';

const now = Date.now();
const nowIso = new Date(now).toISOString();
const futureIso = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
const pastIso = new Date(now - 60 * 60 * 1000).toISOString();

const studentProfile: StudentProfile = {
  user_id: 'demo-student',
  student_number: '1GA99CS001',
  department_code: 'CSE',
  section: 'A',
  semester: 7,
  batch_year: 2027,
  cgpa: '8.60',
  current_backlogs: 0,
  backlog_history: 0,
  phone: '+19995550123',
  date_of_birth: null,
  gender: 'Not specified',
  academic_data: {
    masterDegree: 'MSc Software Engineering, Demo Institute, 2027',
  },
  personal_data: {},
  profile_locked: true,
  verification_status: 'pending',
  portfolio_entries: [
    { id: 'demo-skill-1', type: 'skill', data: { skills: ['TypeScript', 'React Native', 'SQL'] }, verified: false },
    {
      id: 'demo-project-1',
      type: 'project',
      data: { name: 'Campus Planner Demo', description: 'A fictional sample project.', proofUrl: '' },
      verified: false,
    },
  ],
  links: {
    github: 'https://github.com/demo-student',
    linkedin: 'https://linkedin.com/in/demo-student',
  },
  display_name: 'Demo Student Aarav',
  email: 'student.demo@example.invalid',
};

const companies: PlacementCompany[] = [
  { id: 'demo-company-1', name: 'Northstar Sample Labs', industry: 'Software (fictional)', website: 'https://northstar.example.invalid' },
];

type DemoDrive = PlacementDrive & Record<string, unknown> & { reminder_count: number };

const drives: DemoDrive[] = [
  {
    id: 'demo-drive-1',
    title: 'Graduate Software Associate (Demo)',
    description: 'Fictional campus placement drive for demonstration only.',
    venue: 'Demo Hall A',
    campus: 'GAT Demo Campus',
    registration_opens_at: pastIso,
    registration_deadline: futureIso,
    timezone: 'Asia/Kolkata',
    min_cgpa: '7.00',
    max_active_backlogs: 0,
    company_id: companies[0].id,
    company_name: companies[0].name,
    questions: [
      { id: 'demo-question-1', prompt: 'Which project are you most proud of?', answer_type: 'text', required: true, options: [] },
    ],
    registration_id: null,
    registration_status: null,
    application_locked: null,
    targetedDepartments: ['CSE'],
    eligible: true,
    registrationOpen: true,
    status: 'published',
    reminder_count: 1,
  },
];

const registrations: PlacementRegistration[] = [];

let correctionRequests: Array<ProfileCorrection & {
  student_number: string;
  display_name: string;
  department_code: string;
  section: string;
  cgpa: string;
}> = [
  {
    id: 'demo-correction-ise',
    reason: 'Fictional ISE request used to demonstrate department scoping.',
    status: 'pending',
    requested_at: nowIso,
    student_number: '1GA99IS001',
    display_name: 'Demo Student Isha',
    department_code: 'ISE',
    section: 'B',
    cgpa: '8.10',
  },
];

const notifications: MobileNotification[] = [
  {
    id: 'demo-notification-1',
    category: 'placement',
    title: 'A demo placement drive is open',
    body: 'Northstar Sample Labs has a fictional CSE opportunity. No real notification was sent.',
    created_at: nowIso,
    read_at: null,
  },
];

const notificationPreferences: NotificationPreferences = {
  email_enabled: true,
  whatsapp_enabled: false,
  in_app_enabled: true,
  push_enabled: false,
};

const fpcStudents: FpcStudent[] = [
  {
    user_id: studentProfile.user_id,
    student_number: studentProfile.student_number,
    display_name: studentProfile.display_name,
    email: studentProfile.email,
    department_code: studentProfile.department_code,
    section: studentProfile.section,
    semester: studentProfile.semester,
    cgpa: studentProfile.cgpa,
    current_backlogs: 0,
    verification_status: studentProfile.verification_status,
    profile_locked: studentProfile.profile_locked,
  },
];

const notices: SpcNotice[] = [
  { id: 'demo-notice-1', message: 'Welcome to the CSE demo notice board.', created_at: nowIso, drive_id: null, drive_title: null },
];

const attendanceDrives: MockAttendanceDrive[] = [
  { id: 'demo-attendance-drive', title: 'Northstar Sample Labs — Demo Check-in', mockData: true },
];

let attendanceRecords: MockAttendanceRecord[] = [
  {
    id: 'demo-attendance-cse',
    driveId: attendanceDrives[0].id,
    driveTitle: attendanceDrives[0].title,
    barcode: 'GAT-DEMO-CSE-001',
    studentNumber: '1GA99CS001',
    displayName: 'Demo Student Aarav',
    department: 'CSE',
    status: 'pending',
    scannedAt: null,
    updatedAt: nowIso,
    updatedBy: 'DEMO-SYSTEM',
    history: [],
    mockData: true,
  },
  {
    id: 'demo-attendance-ise',
    driveId: attendanceDrives[0].id,
    driveTitle: attendanceDrives[0].title,
    barcode: 'GAT-DEMO-ISE-001',
    studentNumber: '1GA99IS001',
    displayName: 'Demo Student Isha',
    department: 'ISE',
    status: 'pending',
    scannedAt: null,
    updatedAt: nowIso,
    updatedBy: 'DEMO-SYSTEM',
    history: [],
    mockData: true,
  },
];

const mockHrCandidate: MockHrCandidate = {
  id: 'demo-candidate-1',
  displayName: 'Demo Candidate Mira',
  studentNumber: '1GA99CS002',
  department: 'CSE',
  degree: 'BE Computer Science',
  semester: 8,
  cgpa: 8.4,
  skills: ['TypeScript', 'React Native', 'SQL'],
  internships: 1,
  projects: [{ name: 'Sample Inventory App', description: 'Fictional portfolio item.', proofUrl: 'https://portfolio.example.invalid' }],
  certifications: ['Demo Cloud Fundamentals'],
  resumeSnapshot: {
    filename: 'demo-candidate-resume.txt',
    status: 'mock_profile_snapshot',
    content: ['SYNTHETIC DEMO PROFILE — not a real student.', 'Skills: TypeScript, React Native, SQL', 'No PDF is stored or downloaded.'],
  },
  stage: 'eligible',
  stageHistory: [{ stage: 'eligible', changedAt: nowIso, changedBy: 'DEMO-SYSTEM' }],
  evaluations: [],
  mockData: true,
};

let mockHrJobs: MockHrJob[] = [
  {
    id: 'demo-job-1',
    title: 'Junior Mobile Developer (Demo)',
    description: 'Fictional job description for the local demo.',
    requiredSkills: ['TypeScript', 'React Native'],
    minimumCgpa: 7,
    createdAt: nowIso,
    createdBy: 'DEMO-HR',
    mockData: true,
  },
];
let mockHrCandidates: MockHrCandidate[] = [mockHrCandidate];
let studentResumes: StudentResume[] = [];
let studentOptOuts: Array<Record<string, unknown>> = [];
let studentOffers: Array<Record<string, unknown>> = [];
let studentBonds: Array<Record<string, unknown>> = [
  {
    id: 'demo-bond-1',
    company_name: companies[0].name,
    drive_title: drives[0].title,
    terms: 'Fictional sample bond terms. This is not a legal document.',
    duration_months: 12,
    accepted: false,
    accepted_at: null,
  },
];
let deliveryRecords: Array<Record<string, unknown>> = [
  { id: 'demo-delivery-1', title: 'Demo placement notice', channel: 'in_app', status: 'simulated', attempt_count: 0, updated_at: nowIso },
];

function accountFromToken(token: string): LocalDemoAccount {
  if (!isLocalDemoAccessToken(token)) {
    throw new Error('This local demo API accepts only active development demo sessions.');
  }
  const userId = token.slice(LOCAL_DEMO_ACCESS_TOKEN_PREFIX.length);
  const account = findLocalDemoAccountById(userId);
  if (!account) throw new Error('The local demo account is not recognized.');
  return account;
}

function requireRoles(account: LocalDemoAccount, allowed: readonly string[], label: string): void {
  if (!allowed.includes(account.user.role)) {
    throw new Error(`${label} is not available to the ${account.label} demo account.`);
  }
}

function parseBody(options: RequestInit): Record<string, unknown> {
  if (typeof options.body !== 'string' || options.body.length === 0) return {};
  const value: unknown = JSON.parse(options.body);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('The local demo API received an invalid request body.');
  }
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function createRegistration(drive: DemoDrive, answers: Record<string, unknown>): PlacementRegistration {
  const registration: PlacementRegistration = {
    id: 'demo-registration-1',
    status: 'registered',
    answers,
    application_locked: false,
    registered_at: new Date().toISOString(),
    drive_id: drive.id,
    drive_title: drive.title,
    registration_deadline: drive.registration_deadline,
    company_name: drive.company_name,
  };
  const existing = registrations.findIndex(item => item.id === registration.id);
  if (existing < 0) registrations.push(registration);
  else registrations[existing] = registration;
  drive.registration_id = registration.id;
  drive.registration_status = registration.status;
  drive.application_locked = registration.application_locked;
  return registration;
}

function execute(
  account: LocalDemoAccount,
  path: string,
  options: RequestInit,
): unknown {
  const method = (options.method ?? 'GET').toUpperCase();
  const body = parseBody(options);
  const role = account.user.role;
  const department = account.user.departmentCodes[0] ?? null;

  if (path === '/student/profile' && method === 'GET') {
    requireRoles(account, ['student'], 'Student profile');
    return { profile: studentProfile };
  }
  if (path === '/student/profile' && method === 'PATCH') {
    requireRoles(account, ['student'], 'Student profile update');
    if (studentProfile.profile_locked) throw new Error('The sample student profile is locked pending FPC verification.');
    if (typeof body.phone === 'string') studentProfile.phone = body.phone;
    if (typeof body.cgpa === 'number') studentProfile.cgpa = body.cgpa.toFixed(2);
    if (typeof body.semester === 'number') studentProfile.semester = body.semester;
    if (typeof body.links === 'object' && body.links !== null) studentProfile.links = body.links as Record<string, string>;
    if (typeof body.academicData === 'object' && body.academicData !== null) {
      studentProfile.academic_data = { ...studentProfile.academic_data, ...body.academicData };
    }
    if (Array.isArray(body.portfolioEntries)) {
      studentProfile.portfolio_entries = body.portfolioEntries as StudentProfile['portfolio_entries'];
    }
    return { profile: studentProfile };
  }
  if (path === '/student/drives' && method === 'GET') {
    requireRoles(account, ['student'], 'Student drive discovery');
    if (studentProfile.verification_status !== 'verified' || studentProfile.profile_locked) {
      return { drives: [] };
    }
    return {
      drives: drives.map(drive => ({
        ...drive,
        registrationOpen: new Date(drive.registration_deadline).getTime() > Date.now(),
        eligible:
          (drive.targetedDepartments.length === 0 || drive.targetedDepartments.includes(studentProfile.department_code)) &&
          Number(studentProfile.cgpa) >= Number(drive.min_cgpa) &&
          studentProfile.current_backlogs <= drive.max_active_backlogs,
      })),
    };
  }
  const registerDrive = path.match(/^\/student\/drives\/([^/]+)\/registrations$/);
  if (registerDrive && method === 'POST') {
    requireRoles(account, ['student'], 'Student drive registration');
    if (studentProfile.verification_status !== 'verified' || studentProfile.profile_locked) {
      throw new Error('FPC verification is required before registering for a placement drive.');
    }
    const drive = drives.find(item => item.id === decodeURIComponent(registerDrive[1]));
    if (!drive) throw new Error('The demo placement drive was not found.');
    const registration = createRegistration(drive, (body.answers ?? {}) as Record<string, unknown>);
    return { registration: { id: registration.id, status: registration.status } };
  }
  if (path === '/student/registrations' && method === 'GET') {
    requireRoles(account, ['student'], 'Student applications');
    return { registrations };
  }
  if (path === '/student/resumes' && method === 'GET') {
    requireRoles(account, ['student'], 'Student resumes');
    return { resumes: studentResumes.map(({ content: _content, ...resume }) => resume) };
  }
  if (path === '/student/resumes' && method === 'POST') {
    requireRoles(account, ['student'], 'Resume generation');
    const resume: StudentResume = {
      id: `demo-resume-${studentResumes.length + 1}`,
      title: text(body.title) || 'Demo Resume',
      content: {
        name: studentProfile.display_name,
        usn: studentProfile.student_number,
        department: studentProfile.department_code,
        cgpa: studentProfile.cgpa,
        skills: studentProfile.portfolio_entries.filter(item => item.type === 'skill'),
        projects: studentProfile.portfolio_entries.filter(item => item.type === 'project'),
        demo: true,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    studentResumes.unshift(resume);
    return { resume };
  }
  const resumeMatch = path.match(/^\/student\/resumes\/([^/]+)$/);
  if (resumeMatch && method === 'GET') {
    requireRoles(account, ['student'], 'Resume preview');
    const resume = studentResumes.find(item => item.id === decodeURIComponent(resumeMatch[1]));
    if (!resume) throw new Error('The requested demo resume was not found.');
    return { resume };
  }
  if (path === '/student/profile-corrections/current' && method === 'GET') {
    requireRoles(account, ['student'], 'Student correction request');
    const request = correctionRequests
      .filter(item => item.student_number === studentProfile.student_number)
      .sort((left, right) => right.requested_at.localeCompare(left.requested_at))[0];
    return { request: request ?? null };
  }
  if (path === '/student/profile-corrections' && method === 'POST') {
    requireRoles(account, ['student'], 'Student correction request');
    const reason = text(body.reason).trim();
    if (!reason) throw new Error('Enter a reason for the profile correction request.');
    const request = {
      id: `demo-correction-${Date.now()}`,
      reason,
      status: 'pending' as const,
      requested_at: new Date().toISOString(),
      student_number: studentProfile.student_number,
      display_name: studentProfile.display_name,
      department_code: studentProfile.department_code,
      section: studentProfile.section,
      cgpa: studentProfile.cgpa,
    };
    correctionRequests.push(request);
    return { request };
  }
  if (path === '/student/notifications' && method === 'GET') {
    requireRoles(account, ['student'], 'Student notifications');
    return { notifications, preferences: notificationPreferences };
  }
  const notificationMatch = path.match(/^\/student\/notifications\/([^/]+)\/read$/);
  if (notificationMatch && method === 'PATCH') {
    requireRoles(account, ['student'], 'Notification update');
    const notification = notifications.find(item => item.id === decodeURIComponent(notificationMatch[1]));
    if (notification) notification.read_at = new Date().toISOString();
    return undefined;
  }
  if (path === '/student/notification-preferences' && method === 'PUT') {
    requireRoles(account, ['student'], 'Notification preferences');
    Object.assign(notificationPreferences, {
      email_enabled: body.emailEnabled === true,
      whatsapp_enabled: false,
      in_app_enabled: body.inAppEnabled === true,
      push_enabled: false,
    });
    return { preferences: notificationPreferences };
  }
  if (path === '/student/opt-outs' && method === 'GET') {
    requireRoles(account, ['student'], 'Placement opt-outs');
    return { optOuts: studentOptOuts };
  }
  if (path === '/student/opt-outs' && method === 'POST') {
    requireRoles(account, ['student'], 'Placement opt-out');
    const reason = text(body.reason).trim();
    if (!reason) throw new Error('Enter a reason for the demo opt-out.');
    const optOut = { id: `demo-opt-out-${Date.now()}`, reason, status: 'submitted', created_at: new Date().toISOString() };
    studentOptOuts.unshift(optOut);
    return { optOut };
  }
  if (path === '/student/off-campus-offers' && method === 'GET') {
    requireRoles(account, ['student'], 'Off-campus offers');
    return { offers: studentOffers };
  }
  if (path === '/student/off-campus-offers' && method === 'POST') {
    requireRoles(account, ['student'], 'Off-campus offer submission');
    const offer = {
      id: `demo-offer-${Date.now()}`,
      company_name: text(body.companyName),
      role_title: text(body.roleTitle),
      package_lpa: Number(body.packageLpa),
      offer_date: body.offerDate ?? null,
      status: 'pending_review',
    };
    if (!offer.company_name || !offer.role_title || !Number.isFinite(offer.package_lpa) || offer.package_lpa <= 0) {
      throw new Error('Enter a sample company, role, and valid package amount.');
    }
    studentOffers.unshift(offer);
    return { offer };
  }
  if (path === '/student/bonds' && method === 'GET') {
    requireRoles(account, ['student'], 'Placement bonds');
    return { bonds: studentBonds };
  }
  const bondMatch = path.match(/^\/student\/bonds\/([^/]+)\/acceptance$/);
  if (bondMatch && method === 'POST') {
    requireRoles(account, ['student'], 'Bond acceptance');
    const bond = studentBonds.find(item => item.id === decodeURIComponent(bondMatch[1]));
    if (!bond) throw new Error('The sample bond was not found.');
    bond.accepted = true;
    bond.accepted_at = new Date().toISOString();
    return { acceptance: { bond_id: bond.id, accepted: true, accepted_at: bond.accepted_at } };
  }

  if (path === '/hod/profile-corrections' && method === 'GET') {
    requireRoles(account, ['hod'], 'HOD correction review');
    return {
      requests: correctionRequests.filter(item =>
        item.department_code === department && item.status === 'pending',
      ),
    };
  }
  const hodCorrection = path.match(/^\/hod\/profile-corrections\/([^/]+)$/);
  if (hodCorrection && method === 'PATCH') {
    requireRoles(account, ['hod'], 'HOD correction review');
    const request = correctionRequests.find(item => item.id === decodeURIComponent(hodCorrection[1]));
    if (!request || request.department_code !== department || request.status !== 'pending') {
      throw new Error('The correction request is outside this HOD demo account department.');
    }
    if (body.status !== 'approved' && body.status !== 'rejected') throw new Error('Choose approve or reject.');
    request.status = body.status;
    request.reviewer_remarks = text(body.remarks);
    request.reviewed_at = new Date().toISOString();
    if (body.status === 'approved' && request.student_number === studentProfile.student_number) {
      studentProfile.profile_locked = false;
    }
    return { id: request.id, status: request.status };
  }
  if (path === '/fpc/students' && method === 'GET') {
    requireRoles(account, ['fpc'], 'FPC student verification');
    return {
      students: fpcStudents.filter(item => account.user.departmentCodes.includes(item.department_code)),
    };
  }
  const fpcStudent = path.match(/^\/fpc\/students\/([^/]+)\/verification$/);
  if (fpcStudent && method === 'PATCH') {
    requireRoles(account, ['fpc'], 'FPC student verification');
    const student = fpcStudents.find(item =>
      item.user_id === decodeURIComponent(fpcStudent[1]) &&
      account.user.departmentCodes.includes(item.department_code),
    );
    if (!student) throw new Error('The student is outside this FPC demo account department.');
    if (body.status !== 'verified' && body.status !== 'correction_required') {
      throw new Error('Choose verified or correction required.');
    }
    student.verification_status = body.status;
    student.profile_locked = body.status !== 'verified';
    if (student.user_id === studentProfile.user_id) {
      studentProfile.verification_status = body.status;
      studentProfile.profile_locked = student.profile_locked;
    }
    return { student };
  }

  if (path === '/spc/notices' && method === 'GET') {
    requireRoles(account, ['spc'], 'SPC department notices');
    return { notices };
  }
  if (path === '/spc/notices' && method === 'POST') {
    requireRoles(account, ['spc'], 'SPC department notice');
    const message = text(body.message).trim();
    if (!message) throw new Error('Enter a notice message.');
    const notice: SpcNotice = { id: `demo-notice-${Date.now()}`, message, created_at: new Date().toISOString(), drive_id: null, drive_title: null };
    notices.unshift(notice);
    deliveryRecords.unshift({ id: `demo-delivery-${Date.now()}`, title: 'SPC demo notice', channel: 'in_app', status: 'simulated', attempt_count: 0, updated_at: notice.created_at });
    return { notice };
  }

  if (path === '/companies' && method === 'GET') {
    requireRoles(account, ['pcc', 'admin', 'placement_dean'], 'Company directory');
    return { companies };
  }
  if (path === '/pcc/companies' && method === 'POST') {
    requireRoles(account, ['pcc', 'admin', 'placement_dean'], 'Company creation');
    const name = text(body.name).trim();
    if (!name) throw new Error('Enter a fictional company name.');
    const company: PlacementCompany = {
      id: `demo-company-${Date.now()}`,
      name,
      industry: text(body.industry) || 'Fictional demo',
      website: text(body.website) || 'https://example.invalid',
    };
    companies.push(company);
    return { company };
  }
  if (path === '/pcc/drives' && method === 'GET') {
    requireRoles(account, ['pcc', 'admin', 'placement_dean'], 'Placement drive management');
    return { drives };
  }
  if (path === '/pcc/drives' && method === 'POST') {
    requireRoles(account, ['pcc', 'admin', 'placement_dean'], 'Placement drive creation');
    const company = companies.find(item => item.id === text(body.companyId));
    if (!company) throw new Error('Choose or create a demo company first.');
    const title = text(body.title).trim();
    const drive: DemoDrive = {
      id: `demo-drive-${Date.now()}`,
      title,
      description: text(body.description),
      venue: text(body.venue),
      campus: text(body.campus),
      registration_opens_at: text(body.registrationOpensAt),
      registration_deadline: text(body.registrationDeadline),
      timezone: text(body.timezone) || 'Asia/Kolkata',
      min_cgpa: String(body.minCgpa ?? 0),
      max_active_backlogs: Number(body.maxActiveBacklogs ?? 0),
      company_id: company.id,
      company_name: company.name,
      questions: Array.isArray(body.questions)
        ? body.questions.map((question, index) => {
            const item = question as Record<string, unknown>;
            return {
              id: `demo-question-${Date.now()}-${index}`,
              prompt: text(item.prompt),
              answer_type: 'text',
              required: item.required === true,
              options: [],
            };
          })
        : [],
      registration_id: null,
      registration_status: null,
      application_locked: null,
      targetedDepartments: Array.isArray(body.departmentCodes) ? body.departmentCodes as string[] : [],
      eligible: true,
      registrationOpen: true,
      status: text(body.status) || 'draft',
      reminder_count: 0,
    };
    if (!title || !drive.registration_deadline) throw new Error('A title and registration deadline are required.');
    drives.unshift(drive);
    return { drive };
  }
  const reminder = path.match(/^\/pcc\/drives\/([^/]+)\/reminder-policy$/);
  if (reminder && method === 'PUT') {
    requireRoles(account, ['pcc', 'admin', 'placement_dean'], 'Reminder tracking');
    const drive = drives.find(item => item.id === decodeURIComponent(reminder[1]));
    const count = Number(body.reminderCount);
    if (!drive || !Number.isInteger(count) || count < 0 || count > 3) throw new Error('Choose zero to three reminders.');
    drive.reminder_count = count;
    return undefined;
  }
  const driveRegistrations = path.match(/^\/pcc\/drives\/([^/]+)\/registrations$/);
  if (driveRegistrations && method === 'GET') {
    requireRoles(account, ['pcc', 'admin', 'placement_dean'], 'Drive registration list');
    const driveId = decodeURIComponent(driveRegistrations[1]);
    return {
      registrations: registrations.filter(item => item.drive_id === driveId).map(item => ({
        ...item,
        display_name: studentProfile.display_name,
        student_number: studentProfile.student_number,
        department_code: studentProfile.department_code,
      })),
    };
  }
  const pccRegistration = path.match(/^\/pcc\/registrations\/([^/]+)$/);
  if (pccRegistration && method === 'PATCH') {
    requireRoles(account, ['pcc', 'admin', 'placement_dean'], 'Application review');
    const registration = registrations.find(item => item.id === decodeURIComponent(pccRegistration[1]));
    if (!registration) throw new Error('The demo registration was not found.');
    if (typeof body.status === 'string') registration.status = body.status;
    if (typeof body.applicationLocked === 'boolean') registration.application_locked = body.applicationLocked;
    return { registration };
  }
  if (path === '/pcc/analytics' && method === 'GET') {
    requireRoles(account, ['pcc', 'admin', 'placement_dean', 'faculty_mgmt', 'principal'], 'Placement analytics');
    return {
      drives: [
        { status: 'published', count: drives.filter(item => item.status === 'published').length },
        { status: 'draft', count: drives.filter(item => item.status === 'draft').length },
      ],
      studentsByDepartment: [{ department_code: 'CSE', count: 2, verified: studentProfile.verification_status === 'verified' ? 1 : 0 }],
      registrationsByDrive: drives.map(drive => ({
        drive_id: drive.id,
        title: drive.title,
        company_name: drive.company_name,
        registrations: registrations.filter(item => item.drive_id === drive.id).length,
        selected: registrations.filter(item => item.drive_id === drive.id && item.status === 'selected').length,
      })),
    };
  }
  if (path === '/pcc/notification-deliveries' && method === 'GET') {
    requireRoles(account, ['pcc'], 'Notification audit');
    return { deliveries: deliveryRecords };
  }

  if (path === '/hr/screening-reports' && method === 'GET') {
    requireRoles(account, ['hr'], 'HR screening reports');
    return { reports: [{ id: 'demo-report-1', title: 'Demo rule-based screening summary', created_at: nowIso }] };
  }
  if (path === '/mock/hr/candidates' && method === 'GET') {
    requireRoles(account, ['hr'], 'HR candidate review');
    return { candidates: mockHrCandidates, source: 'local in-memory synthetic data; deterministic rules; no AI service' };
  }
  if (path === '/mock/hr/jobs' && method === 'GET') {
    requireRoles(account, ['hr'], 'HR job descriptions');
    return { jobs: mockHrJobs, source: 'local in-memory synthetic data' };
  }
  if (path === '/mock/hr/jobs' && method === 'POST') {
    requireRoles(account, ['hr'], 'HR job creation');
    const title = text(body.title).trim();
    const description = text(body.description).trim();
    if (!title || !description) throw new Error('Enter a demo job title and description.');
    const job: MockHrJob = {
      id: `demo-job-${Date.now()}`,
      title,
      description,
      requiredSkills: Array.isArray(body.requiredSkills) ? body.requiredSkills as string[] : [],
      minimumCgpa: Number(body.minimumCgpa ?? 0),
      createdAt: new Date().toISOString(),
      createdBy: account.user.identifier,
      mockData: true,
    };
    mockHrJobs.unshift(job);
    return { job, source: 'local in-memory synthetic data' };
  }
  const evaluation = path.match(/^\/mock\/hr\/candidates\/([^/]+)\/evaluations$/);
  if (evaluation && method === 'POST') {
    requireRoles(account, ['hr'], 'Candidate evaluation');
    const candidate = mockHrCandidates.find(item => item.id === decodeURIComponent(evaluation[1]));
    const job = mockHrJobs.find(item => item.id === text(body.jobDescriptionId));
    if (!candidate || !job) throw new Error('Choose an available demo candidate and job.');
    const matchedSkills = job.requiredSkills.filter(skill =>
      candidate.skills.some(item => item.toLowerCase() === skill.toLowerCase()),
    );
    const evaluationResult: MockHrCandidate['evaluations'][number] = {
      id: `demo-evaluation-${Date.now()}`,
      jobDescriptionId: job.id,
      evaluatedAt: new Date().toISOString(),
      evaluatedBy: account.user.identifier,
      method: 'deterministic_mock_rules',
      aiGenerated: false,
      eligible: candidate.cgpa >= job.minimumCgpa,
      totalScore: Math.round((matchedSkills.length / Math.max(1, job.requiredSkills.length)) * 70 + Math.min(candidate.cgpa / 10, 1) * 30),
      categoryScores: {
        skillMatch: Math.min(5, matchedSkills.length),
        academics: candidate.cgpa >= job.minimumCgpa ? 5 : 2,
        internships: Math.min(5, candidate.internships),
        projects: Math.min(5, candidate.projects.length),
        certifications: Math.min(5, candidate.certifications.length),
      },
      matchedSkills,
      missingSkills: job.requiredSkills.filter(skill => !matchedSkills.includes(skill)),
    };
    const next = { ...candidate, evaluations: [...candidate.evaluations, evaluationResult] };
    mockHrCandidates = mockHrCandidates.map(item => item.id === next.id ? next : item);
    return { evaluation: evaluationResult, source: 'deterministic demo rules; not AI generated' };
  }
  const candidateStage = path.match(/^\/mock\/hr\/candidates\/([^/]+)\/stage$/);
  if (candidateStage && method === 'PATCH') {
    requireRoles(account, ['hr'], 'Candidate ATS stage');
    const candidate = mockHrCandidates.find(item => item.id === decodeURIComponent(candidateStage[1]));
    const validStages: MockAtsStage[] = [
      'application_received', 'profile_verified', 'resume_reviewed', 'eligible', 'shortlisted',
      'assessment_scheduled', 'interview_scheduled', 'selected', 'rejected', 'offer_released',
      'offer_accepted', 'offer_declined',
    ];
    if (!candidate || !validStages.includes(body.stage as MockAtsStage)) throw new Error('The demo ATS stage is invalid.');
    const updated: MockHrCandidate = {
      ...candidate,
      stage: body.stage as MockAtsStage,
      stageHistory: [...candidate.stageHistory, {
        stage: body.stage as MockAtsStage,
        changedAt: new Date().toISOString(),
        changedBy: account.user.identifier,
      }],
    };
    mockHrCandidates = mockHrCandidates.map(item => item.id === updated.id ? updated : item);
    return { candidate: updated, source: 'local in-memory synthetic data' };
  }

  if (path === '/mock/attendance/drives' && method === 'GET') {
    requireRoles(account, ['admin', 'placement_dean', 'pcc', 'hod', 'principal'], 'Mock attendance');
    return { drives: attendanceDrives, source: 'local in-memory synthetic data' };
  }
  const attendanceList = path.match(/^\/mock\/attendance\/drives\/([^/]+)\/attendance$/);
  if (attendanceList && method === 'GET') {
    requireRoles(account, ['admin', 'placement_dean', 'pcc', 'hod', 'principal'], 'Mock attendance');
    const driveId = decodeURIComponent(attendanceList[1]);
    const records = attendanceRecords.filter(item => item.driveId === driveId);
    return {
      records: role === 'hod' ? records.filter(item => item.department === department) : records,
      source: 'local in-memory synthetic data',
    };
  }
  const attendanceScan = path.match(/^\/mock\/attendance\/drives\/([^/]+)\/attendance\/scans$/);
  if (attendanceScan && method === 'POST') {
    requireRoles(account, ['pcc', 'admin', 'placement_dean'], 'Mock attendance scan');
    const barcode = text(body.barcode).trim().toUpperCase();
    const record = attendanceRecords.find(item => item.barcode === barcode && item.driveId === decodeURIComponent(attendanceScan[1]));
    if (!record) throw new Error('The fictional barcode does not match a demo attendance record.');
    if (record.status === 'yes') throw new Error('This synthetic attendance record is already checked in.');
    record.status = 'yes';
    record.scannedAt = new Date().toISOString();
    record.updatedAt = record.scannedAt;
    record.updatedBy = account.user.identifier;
    record.history.push({ status: 'yes', at: record.scannedAt, actorId: account.user.identifier, reason: 'Demo barcode check-in' });
    return { record, source: 'local in-memory synthetic data' };
  }
  const attendanceUpdate = path.match(/^\/mock\/attendance\/attendance\/([^/]+)$/);
  if (attendanceUpdate && method === 'PATCH') {
    requireRoles(account, ['hod', 'pcc', 'admin', 'placement_dean'], 'Attendance correction');
    const record = attendanceRecords.find(item => item.id === decodeURIComponent(attendanceUpdate[1]));
    if (!record || (role === 'hod' && record.department !== department)) {
      throw new Error('This attendance record is outside the HOD demo account department.');
    }
    if ((body.status !== 'yes' && body.status !== 'no') || text(body.reason).trim().length < 5) {
      throw new Error('Provide an attendance status and a correction reason of at least five characters.');
    }
    record.status = body.status;
    record.updatedAt = new Date().toISOString();
    record.updatedBy = account.user.identifier;
    record.history.push({ status: body.status, at: record.updatedAt, actorId: account.user.identifier, reason: text(body.reason) });
    return { record, source: 'local in-memory synthetic data' };
  }

  throw new Error(`The local demo API does not implement ${method} ${path}.`);
}

export const demoPlacementApi = {
  async request<T>(token: string, path: string, options: RequestInit = {}): Promise<T> {
    const account = accountFromToken(token);
    const result = execute(account, path, options);
    return result as T;
  },
};
