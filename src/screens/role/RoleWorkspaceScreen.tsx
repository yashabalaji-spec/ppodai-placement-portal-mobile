import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useAuth } from '../../contexts/AuthContext';
import { useAuth as useModernAuth } from '../../auth/AuthContext';
import {
  createLocalDemoAccessToken,
  DEMO_ROLE_LABELS,
  LOCAL_DEMO_ACCESS_TOKEN_PREFIX,
} from '../../demo/demoAccounts';
import { colors } from '../../theme/colors';
import { DEPARTMENTS, ROLE_LABELS, type Role } from '../../types/auth';
import { validateProfileLinks } from '../../domain/profileValidation';
import {
  placementApi,
  type FpcStudent,
  type MockAtsStage,
  type MockAttendanceDrive,
  type MockAttendanceRecord,
  type MockHrCandidate,
  type MockHrJob,
  type MobileNotification,
  type NotificationPreferences,
  type PlacementDrive,
  type PlacementCompany,
  type PlacementRegistration,
  type ProfileCorrection,
  type StudentResume,
  type SpcNotice,
  type StudentProfile,
} from '../../services/placementApi';

type Section =
  | 'home'
  | 'profile'
  | 'drives'
  | 'company-drives'
  | 'resume'
  | 'registrations'
  | 'corrections'
  | 'opt-outs'
  | 'offers'
  | 'bonds'
  | 'notifications'
  | 'analytics'
  | 'notification-audit'
  | 'attendance'
  | 'hod-review'
  | 'fpc-verification'
  | 'spc-notices'
  | 'hr-ats'
  | 'hr-reports';

type MenuItem = { key: Section; title: string };

const ROLE_MENUS: Record<Role, MenuItem[]> = {
  student: [
    { key: 'profile', title: 'My profile' },
    { key: 'drives', title: 'Eligible drives' },
    { key: 'registrations', title: 'Applications' },
    { key: 'resume', title: 'Resume' },
    { key: 'corrections', title: 'Profile corrections' },
    { key: 'opt-outs', title: 'Placement opt-out' },
    { key: 'offers', title: 'Off-campus offers' },
    { key: 'bonds', title: 'Bond acceptance' },
    { key: 'notifications', title: 'Notifications' },
  ],
  admin: [
    { key: 'analytics', title: 'Placement overview' },
    { key: 'company-drives', title: 'Manage drives' },
    { key: 'attendance', title: 'Attendance check-in' },
  ],
  faculty_mgmt: [{ key: 'analytics', title: 'Placement overview' }],
  principal: [
    { key: 'analytics', title: 'Placement overview' },
    { key: 'attendance', title: 'Attendance records' },
  ],
  placement_dean: [
    { key: 'analytics', title: 'Placement overview' },
    { key: 'company-drives', title: 'Manage drives' },
    { key: 'attendance', title: 'Attendance check-in' },
  ],
  hod: [
    { key: 'hod-review', title: 'Profile correction requests' },
    { key: 'attendance', title: 'Department attendance' },
  ],
  pcc: [
    { key: 'analytics', title: 'Placement analytics' },
    { key: 'company-drives', title: 'Manage drives' },
    { key: 'attendance', title: 'Attendance check-in' },
    { key: 'notification-audit', title: 'Notification audit' },
  ],
  fpc: [{ key: 'fpc-verification', title: 'Student verification' }],
  spc: [{ key: 'spc-notices', title: 'Department notices' }],
  hr: [
    { key: 'hr-ats', title: 'Candidate review & ATS' },
    { key: 'hr-reports', title: 'Screening reports' },
  ],
};

const DEFAULT_PREFERENCES: NotificationPreferences = {
  email_enabled: true,
  whatsapp_enabled: false,
  in_app_enabled: true,
  push_enabled: false,
};

const NEXT_MOCK_ATS_STAGE: Partial<Record<MockAtsStage, MockAtsStage>> = {
  application_received: 'profile_verified',
  profile_verified: 'resume_reviewed',
  resume_reviewed: 'eligible',
  eligible: 'shortlisted',
  shortlisted: 'assessment_scheduled',
  assessment_scheduled: 'interview_scheduled',
  interview_scheduled: 'selected',
  selected: 'offer_released',
  offer_released: 'offer_accepted',
};

function display(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  return String(value);
}

function dateTime(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export function RoleWorkspaceScreen() {
  const auth = useAuth();
  if (!auth.session) {
    return null;
  }
  return (
    <AuthenticatedRoleWorkspace
      session={auth.session}
      sessionError={auth.sessionError}
      retrySession={auth.retrySession}
      signOut={auth.signOut}
    />
  );
}

export function DemoRoleWorkspaceScreen() {
  const { user, signOut, isDemoSession } = useModernAuth();
  if (!__DEV__ || !isDemoSession || !user) return null;

  return (
    <AuthenticatedRoleWorkspace
      session={{
        accessToken: createLocalDemoAccessToken(user.id),
        user: {
          identifier: user.identifier,
          displayName: user.displayName,
          role: user.role,
          departmentCode: user.departmentCodes[0] ?? null,
        },
      }}
      sessionError={null}
      retrySession={async () => undefined}
      signOut={signOut}
    />
  );
}

type WorkspaceSession = {
  accessToken: string;
  user: {
    identifier: string;
    displayName: string;
    role: Role;
    departmentCode: string | null;
  };
};

type AuthenticatedWorkspaceProps = {
  session: WorkspaceSession;
  sessionError: string | null;
  retrySession: () => Promise<void>;
  signOut: () => Promise<void>;
};

function AuthenticatedRoleWorkspace({
  session,
  sessionError,
  retrySession,
  signOut,
}: AuthenticatedWorkspaceProps) {
  const accessToken = session.accessToken;
  const isDemoMode = __DEV__ && accessToken.startsWith(LOCAL_DEMO_ACCESS_TOKEN_PREFIX);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeSection, setActiveSection] = useState<Section>('home');
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [drives, setDrives] = useState<PlacementDrive[]>([]);
  const [pccDrives, setPccDrives] = useState<Array<Record<string, unknown>>>([]);
  const [companies, setCompanies] = useState<PlacementCompany[]>([]);
  const [driveRegistrations, setDriveRegistrations] = useState<Record<string, Array<Record<string, unknown>>>>({});
  const [registrations, setRegistrations] = useState<PlacementRegistration[]>([]);
  const [resumes, setResumes] = useState<Array<Omit<StudentResume, 'content'>>>([]);
  const [generatedResume, setGeneratedResume] = useState<StudentResume | null>(null);
  const [correction, setCorrection] = useState<ProfileCorrection | null>(null);
  const [correctionRequests, setCorrectionRequests] = useState<Array<Record<string, unknown>>>([]);
  const [fpcStudents, setFpcStudents] = useState<FpcStudent[]>([]);
  const [notices, setNotices] = useState<SpcNotice[]>([]);
  const [notifications, setNotifications] = useState<MobileNotification[]>([]);
  const [optOuts, setOptOuts] = useState<Array<Record<string, unknown>>>([]);
  const [offers, setOffers] = useState<Array<Record<string, unknown>>>([]);
  const [bonds, setBonds] = useState<Array<Record<string, unknown>>>([]);
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_PREFERENCES);
  const [analytics, setAnalytics] = useState<{
    drives: Array<{ status: string; count: number }>;
    studentsByDepartment: Array<{ department_code: string; count: number; verified: number }>;
    registrationsByDrive: Array<{
      drive_id: string;
      title: string;
      company_name: string;
      registrations: number;
      selected: number;
    }>;
  } | null>(null);
  const [hrReports, setHrReports] = useState<Array<Record<string, unknown>>>([]);
  const [mockHrCandidates, setMockHrCandidates] = useState<MockHrCandidate[]>([]);
  const [mockHrJobs, setMockHrJobs] = useState<MockHrJob[]>([]);
  const [hrJobTitle, setHrJobTitle] = useState(isDemoMode ? 'Demo QA Associate' : '');
  const [hrJobDescription, setHrJobDescription] = useState(
    isDemoMode ? 'Fictional role for local walkthrough.' : '',
  );
  const [hrJobSkills, setHrJobSkills] = useState(
    isDemoMode ? 'TypeScript, React Native' : '',
  );
  const [hrMinimumCgpa, setHrMinimumCgpa] = useState(isDemoMode ? '7' : '0');
  const [deliveryRecords, setDeliveryRecords] = useState<Array<Record<string, unknown>>>([]);
  const [attendanceDrives, setAttendanceDrives] = useState<MockAttendanceDrive[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<MockAttendanceRecord[]>([]);
  const [selectedAttendanceDrive, setSelectedAttendanceDrive] = useState('');
  const [barcodeValue, setBarcodeValue] = useState(
    isDemoMode ? 'GAT-DEMO-CSE-001' : '',
  );
  const [attendanceCorrectionReason, setAttendanceCorrectionReason] = useState(
    isDemoMode ? 'Fictional demo attendance correction.' : '',
  );
  const [profilePhone, setProfilePhone] = useState('');
  const [profileCgpa, setProfileCgpa] = useState('');
  const [profileSemester, setProfileSemester] = useState('');
  const [masterDetails, setMasterDetails] = useState('');
  const [technicalSkills, setTechnicalSkills] = useState('');
  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [projectProofUrl, setProjectProofUrl] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [correctionReason, setCorrectionReason] = useState(
    isDemoMode ? 'Please review the fictional sample academic record.' : '',
  );
  const [noticeMessage, setNoticeMessage] = useState(
    isDemoMode ? 'Demo-only CSE placement preparation session.' : '',
  );
  const [optOutReason, setOptOutReason] = useState(
    isDemoMode ? 'Demonstration only; keep my sample profile active.' : '',
  );
  const [offerCompany, setOfferCompany] = useState(
    isDemoMode ? 'Fictional Demo Studio' : '',
  );
  const [offerRole, setOfferRole] = useState(
    isDemoMode ? 'Associate Developer' : '',
  );
  const [offerPackage, setOfferPackage] = useState(isDemoMode ? '8' : '');
  const [offerDate, setOfferDate] = useState(isDemoMode ? '2026-12-02' : '');
  const [resumeTitle, setResumeTitle] = useState('Placement Resume');
  const [companyName, setCompanyName] = useState(
    isDemoMode ? 'Bluebird Demo Works' : '',
  );
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [driveTitle, setDriveTitle] = useState(isDemoMode ? 'Demo Mobile Associate' : '');
  const [driveDescription, setDriveDescription] = useState(
    isDemoMode ? 'Fictional campus placement drive.' : '',
  );
  const [driveVenue, setDriveVenue] = useState(isDemoMode ? 'Demo Hall B' : '');
  const [driveCampus, setDriveCampus] = useState(
    isDemoMode ? 'GAT Demo Campus' : '',
  );
  const [registrationOpensAt, setRegistrationOpensAt] = useState(
    isDemoMode ? new Date(Date.now() - 60_000).toISOString() : '',
  );
  const [registrationDeadline, setRegistrationDeadline] = useState(
    isDemoMode ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() : '',
  );
  const [minCgpa, setMinCgpa] = useState(isDemoMode ? '7' : '0');
  const [maxBacklogs, setMaxBacklogs] = useState('0');
  const [driveDepartmentCodes, setDriveDepartmentCodes] = useState<string[]>(
    isDemoMode ? ['CSE'] : [],
  );
  const [driveQuestion, setDriveQuestion] = useState(
    isDemoMode ? 'Which project are you most proud of?' : '',
  );
  const [timezone, setTimezone] = useState(
    isDemoMode
      ? 'Asia/Kolkata'
      : Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
  );
  const [driveAnswers, setDriveAnswers] = useState<Record<string, Record<string, unknown>>>({});
  const [isSigningOut, setIsSigningOut] = useState(false);

  const role = session.user.role;
  const roleTitle = isDemoMode ? DEMO_ROLE_LABELS[role] : ROLE_LABELS[role];
  const menus = ROLE_MENUS[role];

  const loadSection = useCallback(async (section: Section) => {
    setLoadError(null);
    setActionError(null);
    setIsLoading(true);
    try {
      switch (section) {
        case 'profile': {
          const result = await placementApi.getStudentProfile(accessToken);
          setProfile(result.profile);
          setProfilePhone(result.profile.phone);
          setProfileCgpa(String(result.profile.cgpa ?? ''));
          setProfileSemester(String(result.profile.semester ?? ''));
          setMasterDetails(String(result.profile.academic_data.masterDegree ?? ''));
          setGithubUrl(result.profile.links.github ?? '');
          setLinkedinUrl(result.profile.links.linkedin ?? '');
          const skillEntries = result.profile.portfolio_entries.filter((entry) => entry.type === 'skill');
          const skills = skillEntries.flatMap((entry) => {
            const value = entry.data.skills ?? entry.data.name;
            return Array.isArray(value)
              ? value.filter((skill): skill is string => typeof skill === 'string')
              : typeof value === 'string'
                ? [value]
                : [];
          });

          setTechnicalSkills(skills.join(', '));
          const firstProject = result.profile.portfolio_entries.find((entry) => entry.type === 'project');
          setProjectName(String(firstProject?.data.name ?? ''));
          setProjectDescription(String(firstProject?.data.description ?? ''));
          setProjectProofUrl(String(firstProject?.data.proofUrl ?? ''));
          break;
        }
        case 'drives': {
          if (role === 'pcc' || role === 'admin' || role === 'placement_dean') {
            const result = await placementApi.getPccDrives(accessToken);
            setPccDrives(result.drives);
          } else {
            const result = await placementApi.getStudentDrives(accessToken);
            setDrives(result.drives);
            if (isDemoMode) {
              setDriveAnswers((current) => {
                const next = { ...current };
                result.drives.forEach((drive) => {
                  const answers = { ...(next[drive.id] ?? {}) };
                  drive.questions.forEach((question) => {
                    if (answers[question.id] !== undefined) return;
                    if (question.answer_type === 'boolean') answers[question.id] = true;
                    else if (
                      question.answer_type === 'single_choice' ||
                      question.answer_type === 'multiple_choice'
                    ) answers[question.id] = question.options[0] ?? '';
                    else if (question.answer_type === 'number') answers[question.id] = 1;
                    else answers[question.id] = 'Campus Planner Demo';
                  });
                  next[drive.id] = answers;
                });
                return next;
              });
            }
          }
          break;
        }
        case 'company-drives': {
          const [driveResult, companyResult] = await Promise.all([
            placementApi.getPccDrives(accessToken),
            placementApi.getCompanies(accessToken),
          ]);
          setPccDrives(driveResult.drives);
          setCompanies(companyResult.companies);
          break;
        }
        case 'registrations': {
          const result = await placementApi.getStudentRegistrations(accessToken);
          setRegistrations(result.registrations);
          break;
        }
        case 'resume': {
          const result = await placementApi.getStudentResumes(accessToken);
          setResumes(result.resumes);
          break;
        }
        case 'corrections': {
          const result = await placementApi.getCorrectionRequest(accessToken);
          setCorrection(result.request);
          break;
        }
        case 'notifications': {
          const result = await placementApi.getNotifications(accessToken);
          setNotifications(result.notifications);
          setPreferences(result.preferences ?? DEFAULT_PREFERENCES);
          break;
        }
        case 'opt-outs': {
          const result = await placementApi.getOptOuts(accessToken);
          setOptOuts(result.optOuts);
          break;
        }
        case 'offers': {
          const result = await placementApi.getOffCampusOffers(accessToken);
          setOffers(result.offers);
          break;
        }
        case 'bonds': {
          const result = await placementApi.getBonds(accessToken);
          setBonds(result.bonds);
          break;
        }
        case 'hod-review': {
          const result = await placementApi.getHodCorrections(accessToken);
          setCorrectionRequests(result.requests);
          break;
        }
        case 'fpc-verification': {
          const result = await placementApi.getFpcStudents(accessToken);
          setFpcStudents(result.students);
          break;
        }
        case 'spc-notices': {
          const result = await placementApi.getSpcNotices(accessToken);
          setNotices(result.notices);
          break;
        }
        case 'analytics': {
          const result = await placementApi.getPccAnalytics(accessToken);
          setAnalytics(result);
          break;
        }
        case 'notification-audit': {
          const result = await placementApi.getNotificationDeliveries(accessToken);
          setDeliveryRecords(result.deliveries);
          break;
        }
        case 'attendance': {
          const result = await placementApi.getMockAttendanceDrives(accessToken);
          setAttendanceDrives(result.drives);
          const selectedDrive = result.drives.some((drive) => drive.id === selectedAttendanceDrive)
            ? selectedAttendanceDrive
            : result.drives[0]?.id ?? '';
          setSelectedAttendanceDrive(selectedDrive);
          if (selectedDrive) {
            const records = await placementApi.getMockAttendanceRecords(accessToken, selectedDrive);
            setAttendanceRecords(records.records);
          } else {
            setAttendanceRecords([]);
          }
          break;
        }
        case 'hr-reports': {
          const result = await placementApi.getHrScreeningReports(accessToken);
          setHrReports(result.reports);
          break;
        }
        case 'hr-ats': {
          const [candidateResult, jobResult] = await Promise.all([
            placementApi.getMockHrCandidates(accessToken),
            placementApi.getMockHrJobs(accessToken),
          ]);
          setMockHrCandidates(candidateResult.candidates);
          setMockHrJobs(jobResult.jobs);
          break;
        }
        default:
          break;
      }
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load this workspace section.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [accessToken, role, selectedAttendanceDrive]);

  useEffect(() => {
    if (activeSection !== 'home') {
      loadSection(activeSection).catch(() => undefined);
    }
  }, [activeSection, loadSection]);

  const handleSignOut = async () => {
    setLogoutError(null);
    setIsSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      setLogoutError(
        error instanceof Error
          ? error.message
          : 'Unable to securely end this session. Try again.',
      );
    } finally {
      setIsSigningOut(false);
    }
  };

  const runAction = async (action: () => Promise<void>) => {
    setActionError(null);
    setIsSubmitting(true);
    try {
      await action();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'The requested action failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitCorrection = () => runAction(async () => {
    const result = await placementApi.requestProfileCorrection(accessToken, correctionReason);
    setCorrection(result.request);
    setCorrectionReason('');
  });

  const saveProfile = () => runAction(async () => {
    const linkError = validateProfileLinks({
      github: githubUrl,
      linkedin: linkedinUrl,
      projectProof: projectProofUrl,
    });
    if (linkError) throw new Error(linkError);
    const updates: Record<string, unknown> = {
      phone: profilePhone,
      academicData: { masterDegree: masterDetails },
    };
    if (profileCgpa.trim()) {
      updates.cgpa = Number(profileCgpa);
    }
    if (profileSemester.trim()) {
      updates.semester = Number(profileSemester);
    }
    updates.links = {
      github: githubUrl.trim(),
      linkedin: linkedinUrl.trim(),
    };
    const entries: Array<{ id?: string; type: string; data: Record<string, unknown> }> =
      (profile?.portfolio_entries ?? []).map(({ id, type, data }) => ({
      id,
      type,
      data,
      }));
    const skillEntry = entries.find((entry) => entry.type === 'skill');
    const skills = technicalSkills.split(',').map((skill) => skill.trim()).filter(Boolean);
    if (skillEntry) {
      skillEntry.data = { ...skillEntry.data, skills };
    } else if (skills.length) {
      entries.push({ type: 'skill', data: { skills } });
    }
    const projectEntry = entries.find((entry) => entry.type === 'project');
    const projectData = {
      name: projectName.trim(),
      description: projectDescription.trim(),
      proofUrl: projectProofUrl.trim(),
    };
    if (projectEntry) {
      projectEntry.data = { ...projectEntry.data, ...projectData };
    } else if (projectData.name || projectData.description || projectData.proofUrl) {
      entries.push({ type: 'project', data: projectData });
    }
    updates.portfolioEntries = entries;
    const result = await placementApi.updateStudentProfile(accessToken, updates);
    setProfile(result.profile);
  });

  const register = (drive: PlacementDrive) => runAction(async () => {
    await placementApi.registerForDrive(
      accessToken,
      drive.id,
      driveAnswers[drive.id] ?? {},
    );
    await loadSection('drives');
  });

  const createDrive = () => runAction(async () => {
    if (!companyName.trim() || !driveTitle.trim() || !registrationOpensAt.trim() || !registrationDeadline.trim()) {
      throw new Error('Enter a company, drive title, registration start, and deadline.');
    }
    let companyId = selectedCompanyId;
    if (!companyId) {
      const companyResult = await placementApi.saveCompany(accessToken, { name: companyName.trim() });
      companyId = companyResult.company.id;
    }
    await placementApi.createPccDrive(accessToken, {
      companyId,
      title: driveTitle.trim(),
      description: driveDescription,
      venue: driveVenue,
      campus: driveCampus,
      registrationOpensAt,
      registrationDeadline,
      timezone,
      minCgpa: Number(minCgpa),
      maxActiveBacklogs: Number(maxBacklogs),
      departmentCodes: driveDepartmentCodes,
      status: 'published',
      questions: driveQuestion.trim()
        ? [{ prompt: driveQuestion.trim(), answerType: 'text', required: true, options: [] }]
        : [],
    });
    setDriveTitle('');
    setDriveDescription('');
    setDriveVenue('');
    setDriveCampus('');
    setRegistrationOpensAt('');
    setRegistrationDeadline('');
    setDriveQuestion('');
    setSelectedCompanyId('');
    await loadSection('company-drives');
  });

  const setReminderCount = (driveId: string, count: number) => runAction(async () => {
    await placementApi.updateReminderCount(accessToken, driveId, count);
    await loadSection('company-drives');
  });

  const loadDriveRegistrations = (driveId: string) => runAction(async () => {
    const result = await placementApi.getDriveRegistrations(accessToken, driveId);
    setDriveRegistrations((current) => ({ ...current, [driveId]: result.registrations }));
  });

  const updateAnswer = (driveId: string, questionId: string, value: unknown) => {
    setDriveAnswers((current) => ({
      ...current,
      [driveId]: { ...(current[driveId] ?? {}), [questionId]: value },
    }));
  };

  const updatePreference = (key: keyof NotificationPreferences, value: boolean) => {
    const next = { ...preferences, [key]: value };
    setPreferences(next);
    runAction(async () => {
      const result = await placementApi.updateNotificationPreferences(accessToken, next);
      setPreferences(result.preferences);
    });
  };

  const createHrJob = () => runAction(async () => {
    const minimum = Number(hrMinimumCgpa);
    if (!hrJobTitle.trim() || !hrJobDescription.trim()) {
      throw new Error('Enter a job title and description.');
    }
    if (!Number.isFinite(minimum) || minimum < 0 || minimum > 10) {
      throw new Error('Minimum CGPA must be between 0 and 10.');
    }
    await placementApi.createMockHrJob(accessToken, {
      title: hrJobTitle.trim(),
      description: hrJobDescription.trim(),
      requiredSkills: hrJobSkills.split(',').map((skill) => skill.trim()).filter(Boolean),
      minimumCgpa: minimum,
    });
    setHrJobTitle('');
    setHrJobDescription('');
    setHrJobSkills('');
    await loadSection('hr-ats');
  });

  const evaluateHrCandidate = (
    candidateId: string,
    jobDescriptionId: string,
  ) => runAction(async () => {
    const result = await placementApi.evaluateMockHrCandidate(
      accessToken,
      candidateId,
      jobDescriptionId,
    );
    setMockHrCandidates((current) => current.map((candidate) =>
      candidate.id === candidateId
        ? { ...candidate, evaluations: [...candidate.evaluations, result.evaluation] }
        : candidate,
    ));
  });

  const advanceHrCandidate = (
    candidateId: string,
    stage: MockAtsStage,
  ) => runAction(async () => {
    const result = await placementApi.updateMockHrCandidateStage(accessToken, candidateId, stage);
    setMockHrCandidates((current) => current.map((candidate) =>
      candidate.id === candidateId ? result.candidate : candidate,
    ));
  });

  const submitMockAttendanceScan = () => runAction(async () => {
    if (!selectedAttendanceDrive || !barcodeValue.trim()) {
      throw new Error('Choose a mock drive and enter a barcode identifier.');
    }
    await placementApi.scanMockAttendance(accessToken, selectedAttendanceDrive, barcodeValue);
    setBarcodeValue('');
    await loadSection('attendance');
  });

  const correctMockAttendance = (
    recordId: string,
    status: 'yes' | 'no',
  ) => runAction(async () => {
    await placementApi.correctMockAttendance(
      accessToken,
      recordId,
      status,
      attendanceCorrectionReason,
    );
    setAttendanceCorrectionReason('');
    await loadSection('attendance');
  });

  const menusBySection = useMemo(
    () => new Map(menus.map((item) => [item.key, item.title])),
    [menus],
  );

  const renderProfile = () => (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{profile?.display_name ?? 'Student profile'}</Text>
      <Text style={styles.muted}>
        {display(profile?.student_number)} · {display(profile?.department_code)}
      </Text>
      <Text style={styles.detail}>Email: {display(profile?.email)}</Text>
      <Text style={styles.detail}>
        Academic record: CGPA {display(profile?.cgpa)}, current backlogs {display(profile?.current_backlogs)}
      </Text>
      <Text style={styles.detail}>Verification: {display(profile?.verification_status)}</Text>
      <Text style={styles.detail}>
        Profile editing: {profile?.profile_locked ? 'Locked' : 'Open'}
      </Text>
      <Text style={styles.label}>Phone number</Text>
      <TextInput
        accessibilityLabel="Profile phone number"
        editable={!profile?.profile_locked}
        keyboardType="phone-pad"
        onChangeText={setProfilePhone}
        style={styles.input}
        value={profilePhone}
      />
      <Text style={styles.label}>CGPA</Text>
      <TextInput
        accessibilityLabel="Profile CGPA"
        editable={!profile?.profile_locked}
        keyboardType="decimal-pad"
        onChangeText={setProfileCgpa}
        style={styles.input}
        value={profileCgpa}
      />
      <Text style={styles.label}>Semester</Text>
      <TextInput
        accessibilityLabel="Profile semester"
        editable={!profile?.profile_locked}
        keyboardType="number-pad"
        onChangeText={setProfileSemester}
        style={styles.input}
        value={profileSemester}
      />
      <Text style={styles.label}>Master's degree details</Text>
      <TextInput
        accessibilityLabel="Master's degree details"
        editable={!profile?.profile_locked}
        onChangeText={setMasterDetails}
        placeholder="Degree, institution, year and result"
        style={styles.input}
        value={masterDetails}
      />
      <Text style={styles.label}>GitHub profile</Text>
      <TextInput
        accessibilityLabel="GitHub profile URL"
        autoCapitalize="none"
        editable={!profile?.profile_locked}
        keyboardType="url"
        onChangeText={setGithubUrl}
        placeholder="https://github.com/..."
        style={styles.input}
        value={githubUrl}
      />
      <Text style={styles.label}>LinkedIn profile</Text>
      <TextInput
        accessibilityLabel="LinkedIn profile URL"
        autoCapitalize="none"
        editable={!profile?.profile_locked}
        keyboardType="url"
        onChangeText={setLinkedinUrl}
        placeholder="https://linkedin.com/in/..."
        style={styles.input}
        value={linkedinUrl}
      />
      <Text style={styles.label}>Technical skills (comma separated)</Text>
      <TextInput
        accessibilityLabel="Technical skills"
        editable={!profile?.profile_locked}
        onChangeText={setTechnicalSkills}
        placeholder="TypeScript, PostgreSQL, React Native"
        style={styles.input}
        value={technicalSkills}
      />
      <Text style={styles.label}>Featured project</Text>
      <TextInput
        accessibilityLabel="Project name"
        editable={!profile?.profile_locked}
        onChangeText={setProjectName}
        placeholder="Project name"
        style={styles.input}
        value={projectName}
      />
      <TextInput
        accessibilityLabel="Project description"
        editable={!profile?.profile_locked}
        multiline
        onChangeText={setProjectDescription}
        placeholder="Project description and your contribution"
        style={[styles.input, styles.multiline]}
        value={projectDescription}
      />
      <TextInput
        accessibilityLabel="Project proof URL"
        autoCapitalize="none"
        editable={!profile?.profile_locked}
        keyboardType="url"
        onChangeText={setProjectProofUrl}
        placeholder="https://... project proof"
        style={styles.input}
        value={projectProofUrl}
      />
      {profile?.profile_locked ? (
        <Text style={styles.muted}>This profile is locked. Submit a correction request for HOD review.</Text>
      ) : (
        <PrimaryButton disabled={isSubmitting} loading={isSubmitting} onPress={saveProfile} title="Save profile" />
      )}
      {profile?.portfolio_entries?.length ? (
        <Text style={styles.detail}>Portfolio items: {profile.portfolio_entries.length}</Text>
      ) : null}
      {profile?.links ? (
        <>
          <Text style={styles.detail}>GitHub: {display(profile.links.github)}</Text>
          <Text style={styles.detail}>LinkedIn: {display(profile.links.linkedin)}</Text>
        </>
      ) : null}
    </View>
  );

  const renderDrive = (drive: PlacementDrive) => (
    <View key={drive.id} style={styles.card}>
      <Text style={styles.cardTitle}>{drive.company_name} — {drive.title}</Text>
      <Text style={styles.detail}>{drive.description || 'No description provided.'}</Text>
      <Text style={styles.detail}>Venue: {display(drive.venue)} · {display(drive.campus)}</Text>
      <Text style={styles.detail}>Deadline: {dateTime(drive.registration_deadline)}</Text>
      <Text style={styles.detail}>
        Eligibility: {drive.eligible ? 'Eligible' : 'Not eligible'} ·{' '}
        {drive.registrationOpen ? 'Registration open' : 'Registration closed'}
      </Text>
      {drive.registration_id ? (
        <Text style={styles.status}>Application: {display(drive.registration_status)}</Text>
      ) : null}
      {drive.questions?.map((question) => {
        const answer = driveAnswers[drive.id]?.[question.id];
        if (question.answer_type === 'boolean') {
          return (
            <View key={question.id} style={styles.question}>
              <Text style={styles.label}>{question.prompt}{question.required ? ' *' : ''}</Text>
              <View style={styles.inline}>
                {[true, false].map((choice) => (
                  <Pressable
                    accessibilityRole="button"
                    key={String(choice)}
                    onPress={() => updateAnswer(drive.id, question.id, choice)}
                    style={[styles.choice, answer === choice && styles.choiceSelected]}
                  >
                    <Text style={answer === choice ? styles.choiceSelectedText : styles.choiceText}>
                      {choice ? 'Yes' : 'No'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          );
        }
        if (question.answer_type === 'single_choice' || question.answer_type === 'multiple_choice') {
          const selected = Array.isArray(answer) ? answer : [];
          return (
            <View key={question.id} style={styles.question}>
              <Text style={styles.label}>{question.prompt}{question.required ? ' *' : ''}</Text>
              <View style={styles.inline}>
                {question.options.map((option) => {
                  const isSelected = question.answer_type === 'single_choice'
                    ? answer === option
                    : selected.includes(option);
                  return (
                    <Pressable
                      accessibilityRole="button"
                      key={option}
                      onPress={() => {
                        if (question.answer_type === 'single_choice') {
                          updateAnswer(drive.id, question.id, option);
                        } else {
                          updateAnswer(
                            drive.id,
                            question.id,
                            isSelected
                              ? selected.filter((item) => item !== option)
                              : [...selected, option],
                          );
                        }
                      }}
                      style={[styles.choice, isSelected && styles.choiceSelected]}
                    >
                      <Text style={isSelected ? styles.choiceSelectedText : styles.choiceText}>{option}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        }
        return (
          <View key={question.id} style={styles.question}>
            <Text style={styles.label}>{question.prompt}{question.required ? ' *' : ''}</Text>
            <TextInput
              accessibilityLabel={question.prompt}
              keyboardType={question.answer_type === 'number' ? 'decimal-pad' : 'default'}
              onChangeText={(text) => updateAnswer(
                drive.id,
                question.id,
                question.answer_type === 'number' ? Number(text) : text,
              )}
              style={styles.input}
              value={answer === undefined ? '' : String(answer)}
            />
          </View>
        );
      })}
      {role === 'student' && drive.eligible && drive.registrationOpen && !drive.registration_id ? (
        <PrimaryButton
          disabled={isSubmitting}
          loading={isSubmitting}
          onPress={() => register(drive)}
          title="Register for drive"
        />
      ) : null}
    </View>
  );

  const renderAnalytics = () => (
    <>
      {analytics?.drives.map((item) => (
        <View key={item.status} style={styles.card}>
          <Text style={styles.cardTitle}>{item.status} drives</Text>
          <Text style={styles.metric}>{item.count}</Text>
        </View>
      ))}
      {analytics?.studentsByDepartment.map((item) => (
        <View key={item.department_code} style={styles.card}>
          <Text style={styles.cardTitle}>{item.department_code}</Text>
          <Text style={styles.detail}>Students: {item.count} · Verified: {item.verified}</Text>
        </View>
      ))}
      {analytics?.registrationsByDrive.map((item) => (
        <View key={item.drive_id} style={styles.card}>
          <Text style={styles.cardTitle}>{item.company_name} — {item.title}</Text>
          <Text style={styles.detail}>Applications: {item.registrations} · Selected: {item.selected}</Text>
        </View>
      ))}
    </>
  );

  const renderContent = () => {
    if (activeSection === 'home') {
      return (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Welcome, {session.user.displayName}</Text>
          <Text style={styles.detail}>Signed in as {roleTitle}</Text>
          <Text style={styles.detail}>Account: {session.user.identifier}</Text>
          {session.user.departmentCode ? (
            <Text style={styles.detail}>Department: {session.user.departmentCode}</Text>
          ) : null}
          <Text style={styles.muted}>
            {isDemoMode
              ? 'DEMO MODE: synthetic data is held in local memory. No production service is contacted.'
              : 'Workspace data is loaded from the independent mobile service.'}
          </Text>
        </View>
      );
    }
    if (activeSection === 'profile') {
      return profile ? renderProfile() : <Text style={styles.muted}>No profile data is available.</Text>;
    }
    if (activeSection === 'drives') {
      if (role !== 'student') {
        return pccDrives.length ? pccDrives.map((drive, index) => (
          <View key={String(drive.id ?? index)} style={styles.card}>
            <Text style={styles.cardTitle}>{display(drive.company_name)} — {display(drive.title)}</Text>
            <Text style={styles.detail}>Status: {display(drive.status)}</Text>
            <Text style={styles.detail}>Registration deadline: {display(drive.registration_deadline)}</Text>
          </View>
        )) : <Text style={styles.muted}>No placement drives have been created.</Text>;
      }
      return drives.length ? drives.map(renderDrive) : <Text style={styles.muted}>No placement drives are available.</Text>;
    }
    if (activeSection === 'company-drives') {
      return (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Create placement drive</Text>
            <Text style={styles.label}>Choose an existing company or enter a new name</Text>
            <View style={styles.inline}>
              {companies.map((company) => (
                <Pressable
                  accessibilityRole="button"
                  key={company.id}
                  onPress={() => {
                    setSelectedCompanyId(company.id);
                    setCompanyName(company.name);
                  }}
                  style={[styles.choice, selectedCompanyId === company.id && styles.choiceSelected]}
                >
                  <Text style={selectedCompanyId === company.id ? styles.choiceSelectedText : styles.choiceText}>
                    {company.name}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              accessibilityLabel="Drive company name"
              onChangeText={(value) => {
                setCompanyName(value);
                setSelectedCompanyId('');
              }}
              placeholder="Company name"
              style={styles.input}
              value={companyName}
            />
            <TextInput accessibilityLabel="Drive title" onChangeText={setDriveTitle} placeholder="Job title / drive name" style={styles.input} value={driveTitle} />
            <TextInput accessibilityLabel="Drive description" multiline onChangeText={setDriveDescription} placeholder="Job description" style={[styles.input, styles.multiline]} value={driveDescription} />
            <TextInput accessibilityLabel="Drive venue" onChangeText={setDriveVenue} placeholder="Venue" style={styles.input} value={driveVenue} />
            <TextInput accessibilityLabel="Drive campus" onChangeText={setDriveCampus} placeholder="Campus" style={styles.input} value={driveCampus} />
            <TextInput
              accessibilityLabel="Registration opens at"
              onChangeText={setRegistrationOpensAt}
              placeholder="Registration start ISO date-time, e.g. 2026-12-01T10:00:00+05:30"
              style={styles.input}
              value={registrationOpensAt}
            />
            <TextInput
              accessibilityLabel="Registration deadline"
              onChangeText={setRegistrationDeadline}
              placeholder="Deadline ISO date-time, e.g. 2026-12-02T18:00:00+05:30"
              style={styles.input}
              value={registrationDeadline}
            />
            <TextInput accessibilityLabel="Drive timezone" onChangeText={setTimezone} placeholder="IANA timezone" style={styles.input} value={timezone} />
            <TextInput accessibilityLabel="Minimum CGPA" keyboardType="decimal-pad" onChangeText={setMinCgpa} placeholder="Minimum CGPA" style={styles.input} value={minCgpa} />
            <TextInput accessibilityLabel="Maximum active backlogs" keyboardType="number-pad" onChangeText={setMaxBacklogs} placeholder="Maximum active backlogs" style={styles.input} value={maxBacklogs} />
            <Text style={styles.label}>Eligible departments (none selected means all departments)</Text>
            <View style={styles.inline}>
              {DEPARTMENTS.map((department) => {
                const selected = driveDepartmentCodes.includes(department.code);
                return (
                  <Pressable
                    accessibilityRole="button"
                    key={department.code}
                    onPress={() => setDriveDepartmentCodes((current) => (
                      selected
                        ? current.filter((code) => code !== department.code)
                        : [...current, department.code]
                    ))}
                    style={[styles.choice, selected && styles.choiceSelected]}
                  >
                    <Text style={selected ? styles.choiceSelectedText : styles.choiceText}>
                      {department.code}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              accessibilityLabel="Custom application question"
              onChangeText={setDriveQuestion}
              placeholder="Optional required application question"
              style={styles.input}
              value={driveQuestion}
            />
            <PrimaryButton disabled={isSubmitting} loading={isSubmitting} onPress={createDrive} title="Publish drive" />
          </View>
          {pccDrives.map((drive, index) => {
            const driveId = String(drive.id ?? '');
            const reminderCount = Number(drive.reminder_count ?? 0);
            return (
              <View key={driveId || String(index)} style={styles.card}>
                <Text style={styles.cardTitle}>{display(drive.company_name)} — {display(drive.title)}</Text>
                <Text style={styles.detail}>Status: {display(drive.status)}</Text>
                <Text style={styles.detail}>Deadline: {display(drive.registration_deadline)}</Text>
                <Text style={styles.label}>Reminders (24h, 6h, 2h): {reminderCount}</Text>
                <View style={styles.inline}>
                  {[0, 1, 2, 3].map((count) => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Set reminder count to ${count}`}
                      key={count}
                      onPress={() => setReminderCount(driveId, count)}
                      style={[styles.choice, reminderCount === count && styles.choiceSelected]}
                    >
                      <Text style={reminderCount === count ? styles.choiceSelectedText : styles.choiceText}>
                        {count}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <PrimaryButton
                  onPress={() => loadDriveRegistrations(driveId)}
                  title="View registered students"
                />
                {(driveRegistrations[driveId] ?? []).map((registration, registrationIndex) => (
                  <View key={String(registration.id ?? registrationIndex)} style={styles.registration}>
                    <Text style={styles.detail}>
                      {display(registration.display_name)} · {display(registration.student_number)} · {display(registration.department_code)}
                    </Text>
                    <Text style={styles.muted}>Status: {display(registration.status)}</Text>
                    <View style={styles.inline}>
                      <PrimaryButton
                        onPress={() => runAction(async () => {
                          await placementApi.updateDriveRegistration(accessToken, String(registration.id), {
                            applicationLocked: registration.application_locked !== true,
                          });
                          await loadDriveRegistrations(driveId);
                        })}
                        title={registration.application_locked ? 'Unlock application' : 'Lock application'}
                      />
                      <PrimaryButton
                        onPress={() => runAction(async () => {
                          await placementApi.updateDriveRegistration(accessToken, String(registration.id), { status: 'shortlisted' });
                          await loadDriveRegistrations(driveId);
                        })}
                        title="Shortlist"
                        color={colors.teal}
                      />
                    </View>
                  </View>
                ))}
              </View>
            );
          })}
        </>
      );
    }
    if (activeSection === 'registrations') {
      return registrations.length ? registrations.map((item) => (
        <View key={item.id} style={styles.card}>
          <Text style={styles.cardTitle}>{item.company_name} — {item.drive_title}</Text>
          <Text style={styles.detail}>Status: {item.status}</Text>
          <Text style={styles.detail}>Submitted: {dateTime(item.registered_at)}</Text>
          <Text style={styles.detail}>Application locked: {item.application_locked ? 'Yes' : 'No'}</Text>
        </View>
      )) : <Text style={styles.muted}>No placement applications yet.</Text>;
    }
    if (activeSection === 'resume') {
      return (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Generate resume from verified profile data</Text>
            <TextInput
              accessibilityLabel="Resume title"
              onChangeText={setResumeTitle}
              style={styles.input}
              value={resumeTitle}
            />
            <PrimaryButton
              disabled={isSubmitting}
              loading={isSubmitting}
              onPress={() => runAction(async () => {
                const result = await placementApi.generateStudentResume(accessToken, resumeTitle);
                setGeneratedResume(result.resume);
                await loadSection('resume');
              })}
              title="Generate resume draft"
            />
            <Text style={styles.muted}>
              This creates a server-stored resume draft. PDF download and sharing need file-storage and native document support.
            </Text>
          </View>
          {generatedResume ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{generatedResume.title}</Text>
              <Text style={styles.detail}>
                {JSON.stringify(generatedResume.content, null, 2)}
              </Text>
            </View>
          ) : null}
          {resumes.map((resume) => (
            <View key={resume.id} style={styles.card}>
              <Text style={styles.cardTitle}>{resume.title}</Text>
              <Text style={styles.muted}>Updated {dateTime(resume.updated_at)}</Text>
              <PrimaryButton
                onPress={() => runAction(async () => {
                  const result = await placementApi.getStudentResume(accessToken, resume.id);
                  setGeneratedResume(result.resume);
                })}
                title="Preview resume"
              />
            </View>
          ))}
        </>
      );
    }
    if (activeSection === 'opt-outs') {
      return (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Placement assistance opt-out</Text>
            <TextInput
              accessibilityLabel="Opt-out reason"
              multiline
              onChangeText={setOptOutReason}
              placeholder="Explain why you are opting out"
              style={[styles.input, styles.multiline]}
              value={optOutReason}
            />
            <PrimaryButton
              disabled={isSubmitting}
              loading={isSubmitting}
              onPress={() => runAction(async () => {
                await placementApi.submitOptOut(accessToken, optOutReason);
                setOptOutReason('');
                await loadSection('opt-outs');
              })}
              title="Submit opt-out form"
            />
          </View>
          {optOuts.map((item, index) => (
            <View key={String(item.id ?? index)} style={styles.card}>
              <Text style={styles.cardTitle}>Submission: {display(item.status)}</Text>
              <Text style={styles.detail}>{display(item.reason)}</Text>
              <Text style={styles.muted}>{display(item.created_at)}</Text>
            </View>
          ))}
        </>
      );
    }
    if (activeSection === 'offers') {
      return (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Submit an off-campus offer</Text>
            <TextInput accessibilityLabel="Offer company name" onChangeText={setOfferCompany} placeholder="Company" style={styles.input} value={offerCompany} />
            <TextInput accessibilityLabel="Offer role title" onChangeText={setOfferRole} placeholder="Role title" style={styles.input} value={offerRole} />
            <TextInput accessibilityLabel="Offer package in LPA" keyboardType="decimal-pad" onChangeText={setOfferPackage} placeholder="Package (LPA)" style={styles.input} value={offerPackage} />
            <TextInput accessibilityLabel="Offer date" onChangeText={setOfferDate} placeholder="Offer date (YYYY-MM-DD)" style={styles.input} value={offerDate} />
            <PrimaryButton
              disabled={isSubmitting}
              loading={isSubmitting}
              onPress={() => runAction(async () => {
                await placementApi.submitOffCampusOffer(accessToken, {
                  companyName: offerCompany,
                  roleTitle: offerRole,
                  packageLpa: Number(offerPackage),
                  offerDate: offerDate || null,
                });
                setOfferCompany('');
                setOfferRole('');
                setOfferPackage('');
                setOfferDate('');
                await loadSection('offers');
              })}
              title="Submit offer"
            />
          </View>
          {offers.map((offer, index) => (
            <View key={String(offer.id ?? index)} style={styles.card}>
              <Text style={styles.cardTitle}>{display(offer.company_name)} — {display(offer.role_title)}</Text>
              <Text style={styles.detail}>Package: {display(offer.package_lpa)} LPA · Status: {display(offer.status)}</Text>
            </View>
          ))}
        </>
      );
    }
    if (activeSection === 'bonds') {
      return bonds.length ? bonds.map((bond, index) => (
        <View key={String(bond.id ?? index)} style={styles.card}>
          <Text style={styles.cardTitle}>{display(bond.company_name)} — {display(bond.drive_title)}</Text>
          <Text style={styles.detail}>{display(bond.terms)}</Text>
          <Text style={styles.muted}>Duration: {display(bond.duration_months)} months</Text>
          {bond.accepted ? (
            <Text style={styles.status}>Accepted on {display(bond.accepted_at)}</Text>
          ) : (
            <PrimaryButton
              disabled={isSubmitting}
              onPress={() => runAction(async () => {
                await placementApi.acceptBond(accessToken, String(bond.id));
                await loadSection('bonds');
              })}
              title="Accept bond terms"
            />
          )}
        </View>
      )) : <Text style={styles.muted}>No bond terms are available for your registered drives.</Text>;
    }
    if (activeSection === 'corrections') {
      return (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Profile correction request</Text>
          {correction ? (
            <>
              <Text style={styles.detail}>Status: {correction.status}</Text>
              <Text style={styles.detail}>Reason: {correction.reason}</Text>
              {correction.reviewer_remarks ? <Text style={styles.detail}>HOD remarks: {correction.reviewer_remarks}</Text> : null}
            </>
          ) : (
            <>
              <Text style={styles.muted}>Ask your HOD to unlock your profile for correction.</Text>
              <TextInput
                accessibilityLabel="Correction reason"
                multiline
                onChangeText={setCorrectionReason}
                placeholder="Describe what needs correction"
                style={[styles.input, styles.multiline]}
                value={correctionReason}
              />
              <PrimaryButton
                disabled={isSubmitting}
                loading={isSubmitting}
                onPress={submitCorrection}
                title="Submit correction request"
              />
            </>
          )}
        </View>
      );
    }
    if (activeSection === 'notifications') {
      return (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Notification preferences</Text>
            <Text style={styles.muted}>Email and in-app delivery are available. WhatsApp and push require provider configuration.</Text>
            {([
              ['email_enabled', 'Email'],
              ['whatsapp_enabled', 'WhatsApp'],
              ['in_app_enabled', 'In-app'],
              ['push_enabled', 'Push'],
            ] as const).map(([key, title]) => (
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{
                  checked: preferences[key],
                  disabled: key === 'whatsapp_enabled' || key === 'push_enabled',
                }}
                disabled={key === 'whatsapp_enabled' || key === 'push_enabled'}
                key={key}
                onPress={() => updatePreference(key, !preferences[key])}
                style={styles.preferenceRow}
              >
                <Text style={styles.detail}>{title}</Text>
                <Text style={styles.status}>
                  {key === 'whatsapp_enabled' || key === 'push_enabled'
                    ? 'Not configured'
                    : preferences[key] ? 'On' : 'Off'}
                </Text>
              </Pressable>
            ))}
          </View>
          {notifications.map((item) => (
            <View key={item.id} style={styles.card}>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.detail}>{item.body}</Text>
              <Text style={styles.muted}>{dateTime(item.created_at)}</Text>
              {!item.read_at ? (
                <PrimaryButton
                  disabled={isSubmitting}
                  onPress={() => runAction(async () => {
                    await placementApi.markNotificationRead(accessToken, item.id);
                    await loadSection('notifications');
                  })}
                  title="Mark as read"
                />
              ) : <Text style={styles.status}>Read</Text>}
            </View>
          ))}
        </>
      );
    }
    if (activeSection === 'hod-review') {
      return correctionRequests.length ? correctionRequests.map((item) => (
        <View key={String(item.id)} style={styles.card}>
          <Text style={styles.cardTitle}>{display(item.display_name)} · {display(item.student_number)}</Text>
          <Text style={styles.detail}>{display(item.department_code)} · Section {display(item.section)} · CGPA {display(item.cgpa)}</Text>
          <Text style={styles.detail}>{display(item.reason)}</Text>
          <View style={styles.inline}>
            {(['approved', 'rejected'] as const).map((status) => (
              <PrimaryButton
                key={status}
                disabled={isSubmitting}
                onPress={() => runAction(async () => {
                  await placementApi.reviewHodCorrection(accessToken, String(item.id), status, '');
                  await loadSection('hod-review');
                })}
                title={status === 'approved' ? 'Approve & unlock' : 'Reject'}
                color={status === 'approved' ? colors.teal : colors.danger}
              />
            ))}
          </View>
        </View>
      )) : <Text style={styles.muted}>No pending correction requests for your department.</Text>;
    }
    if (activeSection === 'fpc-verification') {
      return fpcStudents.length ? fpcStudents.map((student) => (
        <View key={student.user_id} style={styles.card}>
          <Text style={styles.cardTitle}>{student.display_name} · {student.student_number}</Text>
          <Text style={styles.detail}>{student.department_code} · CGPA {student.cgpa} · {student.verification_status}</Text>
          <View style={styles.inline}>
            <PrimaryButton
              disabled={isSubmitting}
              onPress={() => runAction(async () => {
                await placementApi.verifyFpcStudent(accessToken, student.user_id, 'verified');
                await loadSection('fpc-verification');
              })}
              title="Verify"
            />
            <PrimaryButton
              disabled={isSubmitting}
              onPress={() => runAction(async () => {
                await placementApi.verifyFpcStudent(accessToken, student.user_id, 'correction_required');
                await loadSection('fpc-verification');
              })}
              title="Needs correction"
              color={colors.amber}
            />
          </View>
        </View>
      )) : <Text style={styles.muted}>No student profiles are assigned to your department.</Text>;
    }
    if (activeSection === 'spc-notices') {
      return (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Send department notice</Text>
            <TextInput
              accessibilityLabel="Department notice"
              multiline
              onChangeText={setNoticeMessage}
              placeholder="Write an announcement for students in your department"
              style={[styles.input, styles.multiline]}
              value={noticeMessage}
            />
            <PrimaryButton
              disabled={isSubmitting}
              loading={isSubmitting}
              onPress={() => runAction(async () => {
                await placementApi.createSpcNotice(accessToken, noticeMessage);
                setNoticeMessage('');
                await loadSection('spc-notices');
              })}
              title="Send notice"
            />
          </View>
          {notices.map((notice) => (
            <View key={notice.id} style={styles.card}>
              <Text style={styles.cardTitle}>Department notice</Text>
              <Text style={styles.detail}>{notice.message}</Text>
              <Text style={styles.muted}>{dateTime(notice.created_at)}</Text>
            </View>
          ))}
        </>
      );
    }
    if (activeSection === 'analytics') {
      return analytics ? renderAnalytics() : <Text style={styles.muted}>No analytics are available.</Text>;
    }
    if (activeSection === 'notification-audit') {
      return deliveryRecords.length ? deliveryRecords.map((record, index) => (
        <View key={String(record.id ?? index)} style={styles.card}>
          <Text style={styles.cardTitle}>{display(record.title)}</Text>
          <Text style={styles.detail}>Channel: {display(record.channel)} · Status: {display(record.status)}</Text>
          <Text style={styles.muted}>Attempts: {display(record.attempt_count)} · Updated: {display(record.updated_at)}</Text>
        </View>
      )) : <Text style={styles.muted}>No notification delivery records are available.</Text>;
    }
    if (activeSection === 'attendance') {
      const canManageAttendance = ['admin', 'placement_dean', 'pcc', 'hod'].includes(role);
      return (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Mock barcode attendance</Text>
            <Text style={styles.muted}>
              Synthetic records only. Camera permission and live camera scanning are not configured.
              Enter a mock barcode or use a compatible scanner in keyboard-entry mode.
            </Text>
            <View style={styles.inline}>
              {attendanceDrives.map((drive) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedAttendanceDrive === drive.id }}
                  key={drive.id}
                  onPress={() => setSelectedAttendanceDrive(drive.id)}
                  style={[styles.choice, selectedAttendanceDrive === drive.id && styles.choiceSelected]}
                >
                  <Text style={selectedAttendanceDrive === drive.id ? styles.choiceSelectedText : styles.choiceText}>
                    {drive.title}
                  </Text>
                </Pressable>
              ))}
            </View>
            {canManageAttendance ? (
              <>
                <TextInput
                  accessibilityLabel="Student barcode identifier"
                  autoCapitalize="characters"
                  onChangeText={setBarcodeValue}
                  placeholder="GAT-DEMO-CSE-001"
                  style={styles.input}
                  value={barcodeValue}
                />
                <PrimaryButton
                  disabled={isSubmitting}
                  loading={isSubmitting}
                  onPress={submitMockAttendanceScan}
                  title="Scan / mark attended"
                />
                <TextInput
                  accessibilityLabel="Attendance correction reason"
                  onChangeText={setAttendanceCorrectionReason}
                  placeholder="Correction reason (minimum 5 characters)"
                  style={styles.input}
                  value={attendanceCorrectionReason}
                />
              </>
            ) : null}
          </View>
          {attendanceRecords.length ? attendanceRecords.map((record) => (
            <View key={record.id} style={styles.card}>
              <Text style={styles.cardTitle}>{record.displayName} · {record.studentNumber}</Text>
              <Text style={styles.detail}>{record.department} · Attendance: {record.status.toUpperCase()}</Text>
              <Text style={styles.muted}>Mock barcode: {record.barcode}</Text>
              {record.scannedAt ? <Text style={styles.muted}>Scanned: {dateTime(record.scannedAt)}</Text> : null}
              {record.history.map((entry, index) => (
                <Text key={`${record.id}-${index}`} style={styles.muted}>
                  {entry.status.toUpperCase()} · {entry.reason} · {dateTime(entry.at)}
                </Text>
              ))}
              {canManageAttendance && record.status !== 'no' ? (
                <PrimaryButton
                  color={colors.amber}
                  disabled={isSubmitting || attendanceCorrectionReason.trim().length < 5}
                  onPress={() => correctMockAttendance(record.id, 'no')}
                  title="Correct: mark absent"
                />
              ) : null}
              {canManageAttendance && record.status !== 'yes' ? (
                <PrimaryButton
                  disabled={isSubmitting || attendanceCorrectionReason.trim().length < 5}
                  onPress={() => correctMockAttendance(record.id, 'yes')}
                  title="Correct: mark attended"
                />
              ) : null}
            </View>
          )) : <Text style={styles.muted}>No mock attendance rows are available for this drive or department.</Text>}
        </>
      );
    }
    if (activeSection === 'hr-ats') {
      return (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Mock HR workspace</Text>
            <Text style={styles.muted}>
              Data is synthetic and stored only in backend process memory. Scoring uses deterministic rules;
              no Gemini or external AI service is called.
            </Text>
            <TextInput accessibilityLabel="HR job title" onChangeText={setHrJobTitle} placeholder="Job title" style={styles.input} value={hrJobTitle} />
            <TextInput accessibilityLabel="HR job description" multiline onChangeText={setHrJobDescription} placeholder="Job description" style={[styles.input, styles.multiline]} value={hrJobDescription} />
            <TextInput accessibilityLabel="HR required skills" onChangeText={setHrJobSkills} placeholder="Required skills, comma separated" style={styles.input} value={hrJobSkills} />
            <TextInput accessibilityLabel="HR minimum CGPA" keyboardType="decimal-pad" onChangeText={setHrMinimumCgpa} placeholder="Minimum CGPA (0–10)" style={styles.input} value={hrMinimumCgpa} />
            <PrimaryButton disabled={isSubmitting} loading={isSubmitting} onPress={createHrJob} title="Create mock job description" />
          </View>
          {mockHrJobs.map((job) => (
            <View key={job.id} style={styles.card}>
              <Text style={styles.cardTitle}>{job.title} · MOCK</Text>
              <Text style={styles.detail}>{job.description}</Text>
              <Text style={styles.muted}>Minimum CGPA {job.minimumCgpa} · Skills: {job.requiredSkills.join(', ') || 'None specified'}</Text>
            </View>
          ))}
          {mockHrCandidates.length ? mockHrCandidates.map((candidate) => {
            const latestEvaluation = candidate.evaluations[candidate.evaluations.length - 1];
            const nextStage = NEXT_MOCK_ATS_STAGE[candidate.stage];
            return (
              <View key={candidate.id} style={styles.card}>
                <Text style={styles.cardTitle}>{candidate.displayName} · {candidate.studentNumber}</Text>
                <Text style={styles.status}>SYNTHETIC DEMO PROFILE · {candidate.department}</Text>
                <Text style={styles.detail}>
                  {candidate.degree} · Semester {candidate.semester} · CGPA {candidate.cgpa}
                </Text>
                <Text style={styles.detail}>Skills: {candidate.skills.join(', ')}</Text>
                <Text style={styles.detail}>
                  Internships: {candidate.internships} · Projects: {candidate.projects.length} · Certifications: {candidate.certifications.length}
                </Text>
                <Text style={styles.detail}>ATS stage: {candidate.stage.replace(/_/g, ' ')}</Text>
                <Text style={styles.muted}>
                  Resume snapshot: {candidate.resumeSnapshot.filename} · {candidate.resumeSnapshot.status}; PDF download is unavailable.
                </Text>
                {candidate.resumeSnapshot.content.map((line) => (
                  <Text key={line} style={styles.muted}>{line}</Text>
                ))}
                {mockHrJobs.map((job) => (
                  <PrimaryButton
                    key={`${candidate.id}-${job.id}`}
                    disabled={isSubmitting}
                    onPress={() => evaluateHrCandidate(candidate.id, job.id)}
                    title={`Evaluate for ${job.title}`}
                    color={colors.teal}
                  />
                ))}
                {latestEvaluation ? (
                  <View style={styles.registration}>
                    <Text style={styles.detail}>
                      Mock rule score: {latestEvaluation.totalScore}/100 · {latestEvaluation.eligible ? 'Meets CGPA requirement' : 'Below CGPA requirement'}
                    </Text>
                    <Text style={styles.muted}>
                      Skill match {latestEvaluation.categoryScores.skillMatch}/5 · Academics {latestEvaluation.categoryScores.academics}/5 ·
                      Internships {latestEvaluation.categoryScores.internships}/5 · Projects {latestEvaluation.categoryScores.projects}/5 ·
                      Certifications {latestEvaluation.categoryScores.certifications}/5
                    </Text>
                    <Text style={styles.muted}>
                      Matched: {latestEvaluation.matchedSkills.join(', ') || 'None'} · Missing: {latestEvaluation.missingSkills.join(', ') || 'None'}
                    </Text>
                    <Text style={styles.muted}>Evaluation method: {latestEvaluation.method}; AI-generated: No</Text>
                  </View>
                ) : null}
                {nextStage ? (
                  <PrimaryButton
                    disabled={isSubmitting}
                    onPress={() => advanceHrCandidate(candidate.id, nextStage)}
                    title={`Advance to ${nextStage.replace(/_/g, ' ')}`}
                  />
                ) : null}
                {!['rejected', 'offer_accepted', 'offer_declined'].includes(candidate.stage) ? (
                  <PrimaryButton
                    color={colors.danger}
                    disabled={isSubmitting}
                    onPress={() => advanceHrCandidate(candidate.id, 'rejected')}
                    title="Reject candidate"
                  />
                ) : null}
              </View>
            );
          }) : <Text style={styles.muted}>No candidate records are available in the mock HR service.</Text>}
        </>
      );
    }
    if (activeSection === 'hr-reports') {
      return hrReports.length ? hrReports.map((report, index) => (
        <View key={String(report.id ?? index)} style={styles.card}>
          <Text style={styles.cardTitle}>{display(report.title)}</Text>
          <Text style={styles.detail}>Created: {display(report.created_at)}</Text>
        </View>
      )) : <Text style={styles.muted}>No screening reports are available.</Text>;
    }
    return <Text style={styles.muted}>This section is not available for this account.</Text>;
  };

  const sectionTitle = activeSection === 'home'
    ? 'Overview'
    : menusBySection.get(activeSection) ?? activeSection;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.brand}>GAT PPODAI</Text>
        {isDemoMode ? (
          <Text accessibilityRole="alert" style={styles.demoBanner}>
            DEMO MODE · LOCAL SYNTHETIC DATA · NO LIVE SERVICES
          </Text>
        ) : null}
        <View style={styles.heading}>
          <View>
            <Text style={styles.eyebrow}>{roleTitle.toUpperCase()} WORKSPACE</Text>
            <Text style={styles.title}>{sectionTitle}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => setActiveSection('home')}
            style={styles.homeButton}
          >
            <Text style={styles.homeButtonText}>Home</Text>
          </Pressable>
        </View>

        <View style={styles.menu}>
          {menus.map((item) => (
            <Pressable
              accessibilityLabel={item.title}
              accessibilityRole="button"
              key={item.key}
              onPress={() => setActiveSection(item.key)}
              style={[styles.menuItem, activeSection === item.key && styles.menuItemActive]}
            >
              <Text style={[styles.menuText, activeSection === item.key && styles.menuTextActive]}>
                {item.title}
              </Text>
            </Pressable>
          ))}
        </View>

        {sessionError ? (
          <View style={styles.warning}>
            <Text style={styles.warningText}>
              Your session could not be renewed. Check your connection and try again.
            </Text>
            <PrimaryButton
              color={colors.teal}
              onPress={() => retrySession().catch((error: unknown) => {
                setRetryError(error instanceof Error ? error.message : 'Unable to renew your session.');
              })}
              title="Retry session"
            />
          </View>
        ) : null}
        {retryError ? <Text accessibilityRole="alert" style={styles.error}>{retryError}</Text> : null}
        {loadError ? <Text accessibilityRole="alert" style={styles.error}>{loadError}</Text> : null}
        {actionError ? <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text> : null}
        {logoutError ? <Text accessibilityRole="alert" style={styles.error}>{logoutError}</Text> : null}

        {activeSection !== 'home' ? (
          <Pressable
            accessibilityLabel="Refresh data"
            accessibilityRole="button"
            disabled={isLoading}
            onPress={() => loadSection(activeSection)}
            style={styles.refresh}
          >
            <Text style={styles.refreshText}>{isLoading ? 'Loading…' : 'Refresh data'}</Text>
          </Pressable>
        ) : null}
        {renderContent()}
        <PrimaryButton
          disabled={isSigningOut}
          loading={isSigningOut}
          onPress={handleSignOut}
          title="Sign Out"
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: colors.background,
    flex: 1,
  },
  content: {
    flexGrow: 1,
    padding: 18,
  },
  brand: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 12,
    textAlign: 'center',
  },
  demoBanner: {
    backgroundColor: '#FFF4D6',
    borderRadius: 8,
    color: colors.navy,
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 12,
    padding: 10,
    textAlign: 'center',
  },
  heading: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  eyebrow: {
    color: colors.teal,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    color: colors.navy,
    fontSize: 25,
    fontWeight: '800',
    marginTop: 4,
  },
  homeButton: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  homeButtonText: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '700',
  },
  menu: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  menuItem: {
    backgroundColor: colors.white,
    borderColor: `${colors.mint}99`,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  menuItemActive: {
    backgroundColor: colors.navy,
    borderColor: colors.navy,
  },
  menuText: {
    color: colors.navy,
    fontSize: 11,
    fontWeight: '700',
  },
  menuTextActive: {
    color: colors.white,
  },
  card: {
    backgroundColor: colors.white,
    borderColor: `${colors.mint}99`,
    borderRadius: 14,
    borderWidth: 1,
    gap: 9,
    marginBottom: 12,
    padding: 16,
  },
  cardTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '800',
  },
  detail: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 19,
  },
  muted: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  metric: {
    color: colors.teal,
    fontSize: 30,
    fontWeight: '800',
  },
  label: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 9,
    borderWidth: 1,
    color: colors.text,
    minHeight: 42,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  multiline: {
    minHeight: 90,
    textAlignVertical: 'top',
  },
  question: {
    gap: 6,
    marginTop: 5,
  },
  inline: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choice: {
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  choiceSelected: {
    backgroundColor: colors.navy,
    borderColor: colors.navy,
  },
  choiceText: {
    color: colors.navy,
    fontSize: 12,
  },
  choiceSelectedText: {
    color: colors.white,
    fontSize: 12,
  },
  registration: {
    borderTopColor: colors.border,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 7,
    paddingTop: 10,
  },
  status: {
    color: colors.teal,
    fontSize: 12,
    fontWeight: '700',
  },
  preferenceRow: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 7,
  },
  warning: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
    borderRadius: 10,
    borderWidth: 1,
    gap: 10,
    marginBottom: 14,
    padding: 12,
  },
  warningText: {
    color: '#78350F',
    fontSize: 12,
    lineHeight: 18,
  },
  error: {
    color: colors.danger,
    fontSize: 12,
    marginBottom: 10,
    textAlign: 'center',
  },
  refresh: {
    alignSelf: 'flex-end',
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  refreshText: {
    color: colors.teal,
    fontSize: 12,
    fontWeight: '700',
  },
});
