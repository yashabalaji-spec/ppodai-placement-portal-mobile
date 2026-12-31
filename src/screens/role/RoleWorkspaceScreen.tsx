import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useAuth } from '../../auth/AuthContext';
import type { AuthUser } from '../../auth/types';
import { colors } from '../../theme/colors';
import { getApiBaseUrl } from '../../config/api';
import { DEPARTMENTS, ROLE_LABELS, type Role } from '../../types/auth';
import { validateProfileLinks } from '../../domain/profileValidation';
import {
  placementApi,
  type FpcStudent,
  type AtsStage,
  type AttendanceDrive,
  type AttendanceRecord,
  type HrCandidate,
  type HrCandidateSource,
  type HrJob,
  type MobileNotification,
  type NotificationPreferences,
  type PlacementDrive,
  type PlacementCompany,
  type PlacementRegistration,
  type ProfileCorrection,
  type StaffAccount,
  type StaffRole,
  type StudentResume,
  type SpcNotice,
  type StudentProfile,
} from '../../services/placementApi';

type Section =
  | 'home'
  | 'admin-staff'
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
  | 'hr-companies'
  | 'hr-reports';

type MenuItem = { key: Section; title: string };
type EditablePortfolioType = 'project' | 'internship' | 'research' | 'achievement' | 'certification';
type PortfolioDraft = {
  id?: string;
  type: EditablePortfolioType;
  data: Record<string, unknown>;
  title: string;
  description: string;
  organization: string;
  startDate: string;
  endDate: string;
  proofUrl: string;
};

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
    { key: 'admin-staff', title: 'Staff accounts' },
  ],
  faculty_mgmt: [{ key: 'analytics', title: 'Placement overview' }],
  principal: [
    { key: 'analytics', title: 'Placement overview' },
  ],
  placement_dean: [
    { key: 'analytics', title: 'Placement overview' },
    { key: 'company-drives', title: 'Manage drives' },
  ],
  hod: [
    { key: 'hod-review', title: 'Profile correction requests' },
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
    { key: 'hr-companies', title: 'Company directory' },
    { key: 'hr-reports', title: 'Screening reports' },
  ],
};

const DEFAULT_PREFERENCES: NotificationPreferences = {
  email_enabled: true,
  whatsapp_enabled: false,
  in_app_enabled: true,
  push_enabled: false,
};

const NEXT_ATS_STAGE: Partial<Record<AtsStage, AtsStage>> = {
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

function portfolioText(data: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    if (typeof data[key] === 'string') return data[key] as string;
  }
  return '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function RoleWorkspaceScreen() {
  const auth = useAuth();
  if (!auth.user || !auth.accessToken) {
    return null;
  }
  return (
    <AuthenticatedRoleWorkspace
      session={{ user: auth.user, accessToken: auth.accessToken }}
      signOut={auth.signOut}
    />
  );
}

type AuthenticatedWorkspaceProps = {
  session: { user: AuthUser; accessToken: string };
  signOut: () => Promise<void>;
};

function AuthenticatedRoleWorkspace({
  session,
  signOut,
}: AuthenticatedWorkspaceProps) {
  const [logoutError, setLogoutError] = useState<string | null>(null);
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
  const [staffAccounts, setStaffAccounts] = useState<StaffAccount[]>([]);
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
  const [hrCandidates, setHrCandidates] = useState<HrCandidate[]>([]);
  const [hrCandidateSources, setHrCandidateSources] = useState<HrCandidateSource[]>([]);
  const [hrJobs, setHrJobs] = useState<HrJob[]>([]);
  const [hrCompanies, setHrCompanies] = useState<Array<{
    id: string;
    name: string;
    industry: string | null;
    website: string | null;
    tier: string | null;
  }>>([]);
  const [hrJobTitle, setHrJobTitle] = useState('');
  const [hrJobDescription, setHrJobDescription] = useState('');
  const [hrJobSkills, setHrJobSkills] = useState('');
  const [hrMinimumCgpa, setHrMinimumCgpa] = useState('0');
  const [hrCandidateSearch, setHrCandidateSearch] = useState('');
  const [hrReportTitle, setHrReportTitle] = useState('');
  const [deliveryRecords, setDeliveryRecords] = useState<Array<Record<string, unknown>>>([]);
  const [attendanceDrives, setAttendanceDrives] = useState<AttendanceDrive[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [selectedAttendanceDrive, setSelectedAttendanceDrive] = useState('');
  const [barcodeValue, setBarcodeValue] = useState('');
  const [attendanceCorrectionReason, setAttendanceCorrectionReason] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profilePersonalEmail, setProfilePersonalEmail] = useState('');
  const [profileAddress, setProfileAddress] = useState('');
  const [profileDateOfBirth, setProfileDateOfBirth] = useState('');
  const [profileGender, setProfileGender] = useState('');
  const [profileCgpa, setProfileCgpa] = useState('');
  const [profileSemester, setProfileSemester] = useState('');
  const [undergraduateDegree, setUndergraduateDegree] = useState('');
  const [masterDetails, setMasterDetails] = useState('');
  const [mastersSpecialization, setMastersSpecialization] = useState('');
  const [tenthPercentage, setTenthPercentage] = useState('');
  const [twelfthPercentage, setTwelfthPercentage] = useState('');
  const [diplomaQualification, setDiplomaQualification] = useState('');
  const [careerExperience, setCareerExperience] = useState('');
  const [careerSummary, setCareerSummary] = useState('');
  const [technicalSkills, setTechnicalSkills] = useState('');
  const [portfolioDrafts, setPortfolioDrafts] = useState<PortfolioDraft[]>([]);
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionFieldName, setCorrectionFieldName] = useState('mobile');
  const [correctionValue, setCorrectionValue] = useState('');
  const [selectedOptOutDriveId, setSelectedOptOutDriveId] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [optOutReason, setOptOutReason] = useState('');
  const [offerCompany, setOfferCompany] = useState('');
  const [offerRole, setOfferRole] = useState('');
  const [offerPackage, setOfferPackage] = useState('');
  const [offerDate, setOfferDate] = useState('');
  const [resumeTitle, setResumeTitle] = useState('Placement Resume');
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('faculty_mgmt');
  const [staffDepartments, setStaffDepartments] = useState<string[]>([]);
  const [staffInviteNotice, setStaffInviteNotice] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [driveTitle, setDriveTitle] = useState('');
  const [driveDescription, setDriveDescription] = useState('');
  const [driveVenue, setDriveVenue] = useState('');
  const [driveCampus, setDriveCampus] = useState('');
  const [registrationOpensAt, setRegistrationOpensAt] = useState('');
  const [registrationDeadline, setRegistrationDeadline] = useState('');
  const [minCgpa, setMinCgpa] = useState('0');
  const [maxBacklogs, setMaxBacklogs] = useState('0');
  const [minTenthPercentage, setMinTenthPercentage] = useState('');
  const [minTwelfthPercentage, setMinTwelfthPercentage] = useState('');
  const [driveBondRequired, setDriveBondRequired] = useState(false);
  const [driveBondDetails, setDriveBondDetails] = useState('');
  const [driveDepartmentCodes, setDriveDepartmentCodes] = useState<string[]>(
    session.user.role === 'pcc' ? session.user.departmentCodes : [],
  );
  const [driveQuestions, setDriveQuestions] = useState<Array<{
    prompt: string;
    answerType: 'text' | 'number' | 'boolean' | 'single_choice' | 'multiple_choice';
    required: boolean;
    optionsText: string;
  }>>([]);
  const [editingDriveId, setEditingDriveId] = useState('');
  const [resumePreview, setResumePreview] = useState<Awaited<ReturnType<typeof placementApi.getResumePreview>>['resume'] | null>(null);
  const [bondAcceptances, setBondAcceptances] = useState<Record<string, boolean>>({});
  const [timezone, setTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
  );
  const [driveAnswers, setDriveAnswers] = useState<Record<string, Record<string, unknown>>>({});
  const [isSigningOut, setIsSigningOut] = useState(false);

  const role = session.user.role;
  const roleTitle = ROLE_LABELS[role];
  const menus = ROLE_MENUS[role];
  const accessToken = session.accessToken;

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
          setProfilePersonalEmail(String(result.profile.personal_data.personalEmail ?? ''));
          setProfileAddress(String(result.profile.personal_data.address ?? ''));
          setProfileDateOfBirth(result.profile.date_of_birth ?? '');
          setProfileGender(result.profile.gender ?? '');
          setProfileCgpa(String(result.profile.cgpa ?? ''));
          setProfileSemester(String(result.profile.semester ?? ''));
          setUndergraduateDegree(String(result.profile.academic_data.ugDegree ?? ''));
          setMasterDetails(String(result.profile.academic_data.masterDegree ?? ''));
          setMastersSpecialization(String(result.profile.academic_data.mastersSpecialization ?? ''));
          setTenthPercentage(result.profile.tenth_percentage == null ? '' : String(result.profile.tenth_percentage));
          setTwelfthPercentage(result.profile.twelfth_percentage == null ? '' : String(result.profile.twelfth_percentage));
          setDiplomaQualification(String(result.profile.academic_data.diplomaQualification ?? ''));
          setCareerExperience(String(result.profile.personal_data.careerExperience ?? ''));
          setCareerSummary(result.profile.career_summary);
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
          setPortfolioDrafts(result.profile.portfolio_entries
            .filter((entry): entry is typeof entry & { type: EditablePortfolioType } => (
              ['project', 'internship', 'research', 'achievement', 'certification'].includes(entry.type)
            ))
            .map((entry) => ({
              id: entry.id,
              type: entry.type,
              data: entry.data,
              title: portfolioText(entry.data, 'title', 'name', 'role'),
              description: portfolioText(entry.data, 'description', 'details'),
              organization: portfolioText(entry.data, 'organization', 'company', 'issuer'),
              startDate: portfolioText(entry.data, 'startDate', 'start_date'),
              endDate: portfolioText(entry.data, 'endDate', 'end_date'),
              proofUrl: portfolioText(entry.data, 'proofUrl', 'credentialUrl', 'url'),
            })));
          break;
        }
        case 'admin-staff': {
          const result = await placementApi.getStaffAccounts(accessToken);
          setStaffAccounts(result.staff);
          break;
        }
        case 'drives': {
          if (role === 'pcc' || role === 'admin' || role === 'placement_dean') {
            const result = await placementApi.getPccDrives(accessToken);
            setPccDrives(result.drives);
          } else {
            const result = await placementApi.getStudentDrives(accessToken);
            setDrives(result.drives);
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
          const [result, previewResult] = await Promise.all([
            placementApi.getStudentResumes(accessToken),
            placementApi.getResumePreview(accessToken),
          ]);
          setResumes(result.resumes);
          setResumePreview(previewResult.resume);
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
          const [result, driveResult] = await Promise.all([
            placementApi.getOptOuts(accessToken),
            placementApi.getStudentDrives(accessToken),
          ]);
          setOptOuts(result.optOuts);
          setDrives(driveResult.drives);
          const eligibleDrives = driveResult.drives.filter((drive) => drive.eligible);
          setSelectedOptOutDriveId((current) => (
            eligibleDrives.some((drive) => drive.id === current)
              ? current
              : eligibleDrives[0]?.id ?? ''
          ));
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
          const result = await placementApi.getAttendanceDrives(accessToken);
          setAttendanceDrives(result.drives);
          const selectedDrive = result.drives.some((drive) => drive.id === selectedAttendanceDrive)
            ? selectedAttendanceDrive
            : result.drives[0]?.id ?? '';
          setSelectedAttendanceDrive(selectedDrive);
          if (selectedDrive) {
            const records = await placementApi.getAttendanceRecords(accessToken, selectedDrive);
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
          const [candidateResult, jobResult, sourceResult] = await Promise.all([
            placementApi.getHrCandidates(accessToken),
            placementApi.getHrJobs(accessToken),
            placementApi.getHrCandidateSources(accessToken),
          ]);
          setHrCandidates(candidateResult.candidates);
          setHrJobs(jobResult.jobs);
          setHrCandidateSources(sourceResult.students);
          break;
        }
        case 'hr-companies': {
          const result = await placementApi.getCompanies(accessToken);
          setHrCompanies(result.companies.map(company => ({ ...company, tier: null })));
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
    const result = await placementApi.requestProfileCorrection(accessToken, {
      fieldName: correctionFieldName,
      correctedValue: correctionValue,
      reason: correctionReason,
    });
    setCorrection(result.request);
    setCorrectionReason('');
    setCorrectionValue('');
  });

  const submitOptOut = () => runAction(async () => {
    if (!selectedOptOutDriveId) {
      throw new Error('Choose a placement drive before submitting an opt-out.');
    }
    if (optOutReason.trim().length < 10) {
      throw new Error('Enter an opt-out reason of at least 10 characters.');
    }
    await placementApi.submitOptOut(accessToken, selectedOptOutDriveId, optOutReason.trim());
    setOptOutReason('');
    await loadSection('opt-outs');
  });

  const submitOffer = () => runAction(async () => {
    if (!offerCompany.trim() || !offerRole.trim() || !offerPackage.trim() || !offerDate.trim()) {
      throw new Error('Enter the company, role, package and offer date.');
    }
    const packageLpa = Number(offerPackage);
    if (!Number.isFinite(packageLpa) || packageLpa < 0 || packageLpa > 1000) {
      throw new Error('Enter a valid offer package.');
    }
    await placementApi.submitOffCampusOffer(accessToken, {
      companyName: offerCompany.trim(),
      roleTitle: offerRole.trim(),
      packageLpa,
      offerDate: offerDate.trim(),
    });
    setOfferCompany('');
    setOfferRole('');
    setOfferPackage('');
    setOfferDate('');
    await loadSection('offers');
  });

  const confirmBondAcceptance = (bondId: string) => {
    Alert.alert(
      'Accept bond terms?',
      'Accepting records your agreement to these bond terms. Review the terms before continuing.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Accept terms',
          onPress: () => runAction(async () => {
            await placementApi.acceptBond(accessToken, bondId);
            await loadSection('bonds');
          }),
        },
      ],
    );
  };

  const confirmNoticePublication = () => {
    if (noticeMessage.trim().length < 10) {
      setActionError('Enter a department notice of at least 10 characters.');
      return;
    }
    Alert.alert(
      'Publish department notice?',
      `This will be visible to students in ${session.user.departmentCodes.join(', ')}:\n\n${noticeMessage.trim()}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Publish',
          onPress: () => runAction(async () => {
            await placementApi.createSpcNotice(accessToken, noticeMessage.trim());
            setNoticeMessage('');
            await loadSection('spc-notices');
          }),
        },
      ],
    );
  };

  const saveProfile = () => runAction(async () => {
    const linksError = validateProfileLinks({
      github: githubUrl,
      linkedin: linkedinUrl,
      projectProof: '',
    });
    if (linksError) throw new Error(linksError);
    for (const draft of portfolioDrafts) {
      const linkError = validateProfileLinks({
        github: '',
        linkedin: '',
        projectProof: draft.proofUrl,
      });
      if (linkError) throw new Error(linkError);
    }
    const parsePercentage = (value: string, label: string): number | null => {
      if (!value.trim()) return null;
      const parsed = Number(value);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        throw new Error(`${label} must be between 0 and 100.`);
      }
      return parsed;
    };
    const tenth = parsePercentage(tenthPercentage, '10th percentage');
    const twelfth = parsePercentage(twelfthPercentage, '12th percentage');
    if (profileDateOfBirth.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(profileDateOfBirth.trim())) {
      throw new Error('Date of birth must use YYYY-MM-DD format.');
    }
    const updates: Record<string, unknown> = {
      phone: profilePhone,
      personalData: {
        personalEmail: profilePersonalEmail.trim() || null,
        address: profileAddress.trim() || null,
        dateOfBirth: profileDateOfBirth.trim() || null,
        gender: profileGender || null,
      },
      academicData: {
        ugDegree: undergraduateDegree.trim() || null,
        masterDegree: masterDetails.trim() || null,
        mastersSpecialization: mastersSpecialization.trim() || null,
        tenthPercentage: tenth,
        twelfthPercentage: twelfth,
      },
      careerSummary: careerSummary.trim() || null,
      diplomaQualification: { qualification: diplomaQualification.trim() },
      careerExperience: { details: careerExperience.trim() },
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
    const originalEntries = profile?.portfolio_entries ?? [];
    const skillEntry = originalEntries.find((entry) => entry.type === 'skill');
    const skills = technicalSkills.split(',').map((skill) => skill.trim()).filter(Boolean);
    const entries: Array<{ id?: string; type: string; data: Record<string, unknown> }> =
      portfolioDrafts.map((draft) => ({
        ...(draft.id ? { id: draft.id } : {}),
        type: draft.type,
        data: {
          ...draft.data,
          title: draft.title.trim(),
          name: draft.title.trim(),
          description: draft.description.trim(),
          organization: draft.organization.trim(),
          startDate: draft.startDate.trim(),
          endDate: draft.endDate.trim(),
          proofUrl: draft.proofUrl.trim(),
        },
      }));
    if (skillEntry || skills.length) {
      entries.push({
        ...(skillEntry ? { id: skillEntry.id } : {}),
        type: 'skill',
        data: { ...(skillEntry?.data ?? {}), skills },
      });
    }
    updates.portfolioEntries = entries;
    const savedIds = new Set(entries.map((entry) => entry.id).filter(Boolean));
    updates.deletedPortfolioEntryIds = originalEntries
      .filter((entry) => !savedIds.has(entry.id))
      .map((entry) => entry.id);
    const result = await placementApi.updateStudentProfile(accessToken, updates);
    setProfile(result.profile);
  });

  const register = (drive: PlacementDrive) => runAction(async () => {
    const acceptedBond = bondAcceptances[drive.id] ?? drive.bond_accepted;
    if (drive.bond_required && !acceptedBond) {
      throw new Error('Accept the drive bond terms before registering.');
    }
    const answers = driveAnswers[drive.id] ?? {};
    for (const question of drive.questions) {
      const answer = answers[question.id];
      const empty = answer === undefined || answer === null || answer === ''
        || (Array.isArray(answer) && answer.length === 0);
      if (question.required && empty) {
        throw new Error(`Answer the required question: ${question.prompt}`);
      }
      if (!empty && question.answer_type === 'number'
        && (typeof answer !== 'number' || !Number.isFinite(answer))) {
        throw new Error(`Enter a valid number for: ${question.prompt}`);
      }
    }
    await placementApi.registerForDrive(
      accessToken,
      drive.id,
      answers,
      acceptedBond,
    );
    await loadSection('drives');
  });

  const withdraw = (drive: PlacementDrive) => {
    Alert.alert(
      'Withdraw application?',
      `Withdraw your application for ${drive.company_name} - ${drive.title}?`,
      [
        { text: 'Keep application', style: 'cancel' },
        {
          text: 'Withdraw',
          style: 'destructive',
          onPress: () => runAction(async () => {
            await placementApi.withdrawFromDrive(accessToken, drive.id);
            await loadSection('drives');
          }),
        },
      ],
    );
  };

  const resetDriveForm = () => {
    setEditingDriveId('');
    setCompanyName('');
    setSelectedCompanyId('');
    setDriveTitle('');
    setDriveDescription('');
    setDriveVenue('');
    setDriveCampus('');
    setRegistrationOpensAt('');
    setRegistrationDeadline('');
    setMinCgpa('0');
    setMaxBacklogs('0');
    setMinTenthPercentage('');
    setMinTwelfthPercentage('');
    setDriveBondRequired(false);
    setDriveBondDetails('');
    setDriveDepartmentCodes(role === 'pcc' ? session.user.departmentCodes : []);
    setDriveQuestions([]);
  };

  const saveDrive = () => runAction(async () => {
    if (!companyName.trim() || !driveTitle.trim() || !registrationOpensAt.trim() || !registrationDeadline.trim()) {
      throw new Error('Enter a company, drive title, registration start, and deadline.');
    }
    if (driveDepartmentCodes.length === 0) {
      throw new Error('Select at least one eligible department.');
    }
    const numericFields = [
      ['Minimum CGPA', minCgpa, 0, 10],
      ['Maximum active backlogs', maxBacklogs, 0, 100],
      ['Minimum 10th percentage', minTenthPercentage, 0, 100],
      ['Minimum 12th percentage', minTwelfthPercentage, 0, 100],
    ] as const;
    for (const [label, value, minimum, maximum] of numericFields) {
      if (!value.trim()) continue;
      const number = Number(value);
      if (!Number.isFinite(number) || number < minimum || number > maximum) {
        throw new Error(`${label} must be between ${minimum} and ${maximum}.`);
      }
    }
    if (driveBondRequired && !driveBondDetails.trim()) {
      throw new Error('Enter bond terms when a bond is required.');
    }
    const companyId = selectedCompanyId || (
      await placementApi.saveCompany(accessToken, { name: companyName.trim() })
    ).company.id;
    const questions = driveQuestions
      .filter(question => question.prompt.trim())
      .map(question => ({
        prompt: question.prompt.trim(),
        answerType: question.answerType,
        required: question.required,
        options: question.answerType === 'single_choice' || question.answerType === 'multiple_choice'
          ? question.optionsText.split(',').map(option => option.trim()).filter(Boolean)
          : [],
      }));
    if (questions.length > 15) throw new Error('A drive can have at most 15 application questions.');
    for (const question of questions) {
      if (
        (question.answerType === 'single_choice' || question.answerType === 'multiple_choice') &&
        question.options.length === 0
      ) {
        throw new Error('Choice questions need at least one comma-separated option.');
      }
      if (new Set(question.options).size !== question.options.length) {
        throw new Error('Question options must be unique.');
      }
    }
    const driveInput = {
      companyId,
      title: driveTitle.trim(),
      description: driveDescription,
      venue: driveVenue,
      campus: driveCampus,
      registrationOpensAt,
      registrationDeadline,
      timezone,
      minCgpa: minCgpa.trim() ? Number(minCgpa) : 0,
      maxActiveBacklogs: maxBacklogs.trim() ? Number(maxBacklogs) : 0,
      minTenthPercentage: minTenthPercentage.trim() ? Number(minTenthPercentage) : null,
      minTwelfthPercentage: minTwelfthPercentage.trim() ? Number(minTwelfthPercentage) : null,
      bondRequired: driveBondRequired,
      bondDetails: driveBondRequired ? driveBondDetails.trim() : '',
      departmentCodes: driveDepartmentCodes,
      questions,
    };
    if (editingDriveId) {
      await placementApi.updatePccDrive(accessToken, editingDriveId, driveInput);
    } else {
      await placementApi.createPccDrive(accessToken, { ...driveInput, status: 'published' });
    }
    resetDriveForm();
    await loadSection('company-drives');
  });

  const editDrive = (driveId: string) => runAction(async () => {
    const result = await placementApi.getPccDrive(accessToken, driveId);
    const drive = result.drive;
    setEditingDriveId(driveId);
    setSelectedCompanyId(String(drive.company_id ?? ''));
    setCompanyName(String(drive.company_name ?? ''));
    setDriveTitle(String(drive.title ?? ''));
    setDriveDescription(String(drive.description ?? ''));
    setDriveVenue(String(drive.venue ?? ''));
    setDriveCampus(String(drive.campus ?? ''));
    setRegistrationOpensAt(typeof drive.registration_opens_at === 'string'
      ? drive.registration_opens_at
      : '');
    setRegistrationDeadline(typeof drive.registration_deadline === 'string'
      ? drive.registration_deadline
      : '');
    setTimezone(String(drive.timezone ?? 'Asia/Kolkata'));
    setMinCgpa(String(drive.min_cgpa ?? '0'));
    setMaxBacklogs(String(drive.max_active_backlogs ?? '0'));
    setMinTenthPercentage(drive.min_tenth_percentage == null ? '' : String(drive.min_tenth_percentage));
    setMinTwelfthPercentage(drive.min_twelfth_percentage == null ? '' : String(drive.min_twelfth_percentage));
    setDriveBondRequired(drive.bond_required === true);
    setDriveBondDetails(String(drive.bond_details ?? ''));
    setDriveDepartmentCodes(Array.isArray(drive.departments)
      ? drive.departments.filter((code): code is string => typeof code === 'string')
      : []);
    setDriveQuestions(Array.isArray(drive.questions)
      ? drive.questions.filter(isRecord).map(question => ({
        prompt: String(question.prompt ?? ''),
        answerType: question.answerType === 'number' || question.answerType === 'boolean'
          || question.answerType === 'single_choice' || question.answerType === 'multiple_choice'
          ? question.answerType
          : 'text',
        required: question.required === true,
        optionsText: Array.isArray(question.options)
          ? question.options.filter((option): option is string => typeof option === 'string').join(', ')
          : '',
      }))
      : []);
  });

  const updateDriveStatus = (driveId: string, status: 'open' | 'closed' | 'cancelled') => {
    const performUpdate = () => runAction(async () => {
      await placementApi.updatePccDriveStatus(accessToken, driveId, status);
      await loadSection('company-drives');
    });
    if (status === 'cancelled') {
      Alert.alert('Cancel placement drive?', 'Students will no longer be able to apply to this drive.', [
        { text: 'Keep drive', style: 'cancel' },
        { text: 'Cancel drive', style: 'destructive', onPress: performUpdate },
      ]);
      return;
    }
    performUpdate();
  };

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
    await placementApi.createHrJob(accessToken, {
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

  const inviteStaff = () => runAction(async () => {
    if (!staffName.trim() || !staffEmail.trim()) {
      throw new Error('Enter the staff member name and email.');
    }
    if (['hod', 'pcc', 'fpc', 'spc'].includes(staffRole) && staffDepartments.length === 0) {
      throw new Error('Select at least one department for this role.');
    }
    const result = await placementApi.inviteStaff(accessToken, {
      displayName: staffName.trim(),
      email: staffEmail.trim(),
      role: staffRole,
      departmentCodes: staffDepartments,
    });
    setStaffInviteNotice(result.message);
    setStaffName('');
    setStaffEmail('');
    setStaffDepartments([]);
    await loadSection('admin-staff');
  });

  const searchHrCandidateSources = () => runAction(async () => {
    const result = await placementApi.getHrCandidateSources(accessToken, hrCandidateSearch);
    setHrCandidateSources(result.students);
  });

  const addHrCandidate = (studentUserId: string) => runAction(async () => {
    const result = await placementApi.createHrCandidate(accessToken, studentUserId);
    setHrCandidates(current => [result.candidate, ...current]);
    setHrCandidateSources(current => current.filter(
      candidate => candidate.sourceStudentUserId !== studentUserId,
    ));
  });

  const evaluateHrCandidate = (
    candidateId: string,
    jobDescriptionId: string,
  ) => runAction(async () => {
    const result = await placementApi.evaluateHrCandidate(
      accessToken,
      candidateId,
      jobDescriptionId,
    );
    setHrCandidates((current) => current.map((candidate) =>
      candidate.id === candidateId
        ? { ...candidate, evaluations: [result.evaluation, ...candidate.evaluations] }
        : candidate,
    ));
  });

  const advanceHrCandidate = (
    candidateId: string,
    stage: AtsStage,
  ) => runAction(async () => {
    const result = await placementApi.updateHrCandidateStage(accessToken, candidateId, stage);
    setHrCandidates((current) => current.map((candidate) =>
      candidate.id === candidateId ? result.candidate : candidate,
    ));
  });

  const createHrReport = () => runAction(async () => {
    const title = hrReportTitle.trim() ||
      `Screening report ${new Date().toLocaleDateString()}`;
    const result = await placementApi.createHrScreeningReport(accessToken, title);
    setHrReports(current => [result.report, ...current]);
    setHrReportTitle('');
  });

  const downloadHrEvaluations = () => runAction(async () => {
    const link = await placementApi.createHrEvaluationDownloadLink(accessToken);
    if (!/^hr\/exports\/evaluations\.xlsx\/download\/[A-Za-z0-9_-]{43}$/.test(link.path)) {
      throw new Error('The evaluation export service returned an invalid link.');
    }
    await Linking.openURL(new URL(link.path, `${getApiBaseUrl()}/`).toString());
  });

  const updateHrJobStatus = (job: HrJob) => runAction(async () => {
    const result = await placementApi.updateHrJobStatus(
      accessToken,
      job.id,
      job.status === 'active' ? 'closed' : 'active',
    );
    setHrJobs(current => current.map(item => item.id === job.id ? result.job : item));
  });

  const downloadResume = () => runAction(async () => {
    const link = await placementApi.createResumeDownloadLink(accessToken);
    if (!/^downloads\/resume\/[A-Za-z0-9_-]{43}$/.test(link.path)) {
      throw new Error('The resume download service returned an invalid link.');
    }
    const url = new URL(link.path, `${getApiBaseUrl()}/`).toString();
    await Linking.openURL(url);
  });

  const submitAttendanceScan = () => runAction(async () => {
    if (!selectedAttendanceDrive || !barcodeValue.trim()) {
      throw new Error('Choose a drive and enter the registered student USN.');
    }
    await placementApi.scanAttendance(accessToken, selectedAttendanceDrive, barcodeValue);
    setBarcodeValue('');
    await loadSection('attendance');
  });

  const correctAttendance = (
    recordId: string,
    status: 'yes' | 'no',
  ) => runAction(async () => {
    await placementApi.correctAttendance(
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
      <Text style={styles.label}>Personal email</Text>
      <TextInput
        accessibilityLabel="Profile personal email"
        autoCapitalize="none"
        editable={!profile?.profile_locked}
        keyboardType="email-address"
        onChangeText={setProfilePersonalEmail}
        style={styles.input}
        value={profilePersonalEmail}
      />
      <Text style={styles.label}>Address</Text>
      <TextInput
        accessibilityLabel="Profile address"
        editable={!profile?.profile_locked}
        multiline
        onChangeText={setProfileAddress}
        placeholder="Current address"
        style={[styles.input, styles.multiline]}
        value={profileAddress}
      />
      <Text style={styles.label}>Date of birth (YYYY-MM-DD)</Text>
      <TextInput
        accessibilityLabel="Profile date of birth"
        editable={!profile?.profile_locked}
        onChangeText={setProfileDateOfBirth}
        placeholder="YYYY-MM-DD"
        style={styles.input}
        value={profileDateOfBirth}
      />
      <Text style={styles.label}>Gender</Text>
      <View style={styles.inline}>
        {[
          { value: '', label: 'Not specified' },
          { value: 'female', label: 'Female' },
          { value: 'male', label: 'Male' },
          { value: 'non_binary', label: 'Non-binary' },
          { value: 'prefer_not_to_say', label: 'Prefer not to say' },
        ].map((option) => (
          <Pressable
            accessibilityRole="button"
            disabled={profile?.profile_locked}
            key={option.value || 'not-specified'}
            onPress={() => setProfileGender(option.value)}
            style={[styles.choice, profileGender === option.value && styles.choiceSelected]}
          >
            <Text style={profileGender === option.value ? styles.choiceSelectedText : styles.choiceText}>
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>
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
      <Text style={styles.label}>Undergraduate degree</Text>
      <TextInput
        accessibilityLabel="Undergraduate degree"
        editable={!profile?.profile_locked}
        onChangeText={setUndergraduateDegree}
        placeholder="e.g. B.E. in Computer Science"
        style={styles.input}
        value={undergraduateDegree}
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
      <Text style={styles.label}>Master's specialization</Text>
      <TextInput
        accessibilityLabel="Master's specialization"
        editable={!profile?.profile_locked}
        onChangeText={setMastersSpecialization}
        style={styles.input}
        value={mastersSpecialization}
      />
      <Text style={styles.label}>Diploma qualification</Text>
      <TextInput
        accessibilityLabel="Diploma qualification"
        editable={!profile?.profile_locked}
        multiline
        onChangeText={setDiplomaQualification}
        placeholder="Diploma course, institution, year and result"
        style={[styles.input, styles.multiline]}
        value={diplomaQualification}
      />
      <Text style={styles.label}>10th percentage</Text>
      <TextInput
        accessibilityLabel="10th percentage"
        editable={!profile?.profile_locked}
        keyboardType="decimal-pad"
        onChangeText={setTenthPercentage}
        style={styles.input}
        value={tenthPercentage}
      />
      <Text style={styles.label}>12th percentage</Text>
      <TextInput
        accessibilityLabel="12th percentage"
        editable={!profile?.profile_locked}
        keyboardType="decimal-pad"
        onChangeText={setTwelfthPercentage}
        style={styles.input}
        value={twelfthPercentage}
      />
      <Text style={styles.label}>Career summary</Text>
      <TextInput
        accessibilityLabel="Career summary"
        editable={!profile?.profile_locked}
        multiline
        onChangeText={setCareerSummary}
        placeholder="A short summary of your academic and career interests"
        style={[styles.input, styles.multiline]}
        value={careerSummary}
      />
      <Text style={styles.label}>Career experience</Text>
      <TextInput
        accessibilityLabel="Career experience"
        editable={!profile?.profile_locked}
        multiline
        onChangeText={setCareerExperience}
        placeholder="Jobs, internships, project experience and responsibilities"
        style={[styles.input, styles.multiline]}
        value={careerExperience}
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
      <Text style={styles.label}>Portfolio and experience</Text>
      {portfolioDrafts.map((item, index) => (
        <View key={item.id ?? `new-portfolio-${index}`} style={styles.question}>
          <View style={styles.inline}>
            {([
              ['project', 'Project'],
              ['internship', 'Internship'],
              ['research', 'Research'],
              ['achievement', 'Achievement'],
              ['certification', 'Certification'],
            ] as Array<[EditablePortfolioType, string]>).map(([type, label]) => (
              <Pressable
                accessibilityRole="button"
                disabled={profile?.profile_locked}
                key={type}
                onPress={() => setPortfolioDrafts(current => current.map((draft, draftIndex) => (
                  draftIndex === index ? { ...draft, type } : draft
                )))}
                style={[styles.choice, item.type === type && styles.choiceSelected]}
              >
                <Text style={item.type === type ? styles.choiceSelectedText : styles.choiceText}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            accessibilityLabel={`Portfolio item ${index + 1} title`}
            editable={!profile?.profile_locked}
            onChangeText={title => setPortfolioDrafts(current => current.map((draft, draftIndex) => (
              draftIndex === index ? { ...draft, title } : draft
            )))}
            placeholder="Title or role"
            style={styles.input}
            value={item.title}
          />
          <TextInput
            accessibilityLabel={`Portfolio item ${index + 1} organization`}
            editable={!profile?.profile_locked}
            onChangeText={organization => setPortfolioDrafts(current => current.map((draft, draftIndex) => (
              draftIndex === index ? { ...draft, organization } : draft
            )))}
            placeholder="Organization / issuer"
            style={styles.input}
            value={item.organization}
          />
          <TextInput
            accessibilityLabel={`Portfolio item ${index + 1} description`}
            editable={!profile?.profile_locked}
            multiline
            onChangeText={description => setPortfolioDrafts(current => current.map((draft, draftIndex) => (
              draftIndex === index ? { ...draft, description } : draft
            )))}
            placeholder="Description"
            style={[styles.input, styles.multiline]}
            value={item.description}
          />
          <View style={styles.inline}>
            <TextInput
              accessibilityLabel={`Portfolio item ${index + 1} start date`}
              editable={!profile?.profile_locked}
              onChangeText={startDate => setPortfolioDrafts(current => current.map((draft, draftIndex) => (
                draftIndex === index ? { ...draft, startDate } : draft
              )))}
              placeholder="Start date"
              style={[styles.input, styles.inlineInput]}
              value={item.startDate}
            />
            <TextInput
              accessibilityLabel={`Portfolio item ${index + 1} end date`}
              editable={!profile?.profile_locked}
              onChangeText={endDate => setPortfolioDrafts(current => current.map((draft, draftIndex) => (
                draftIndex === index ? { ...draft, endDate } : draft
              )))}
              placeholder="End date"
              style={[styles.input, styles.inlineInput]}
              value={item.endDate}
            />
          </View>
          <TextInput
            accessibilityLabel={`Portfolio item ${index + 1} proof URL`}
            autoCapitalize="none"
            editable={!profile?.profile_locked}
            keyboardType="url"
            onChangeText={proofUrl => setPortfolioDrafts(current => current.map((draft, draftIndex) => (
              draftIndex === index ? { ...draft, proofUrl } : draft
            )))}
            placeholder="Proof or credential URL"
            style={styles.input}
            value={item.proofUrl}
          />
          {!profile?.profile_locked ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setPortfolioDrafts(current => current.filter((_, draftIndex) => draftIndex !== index))}
              style={styles.choice}
            >
              <Text style={styles.choiceText}>Remove item</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      {!profile?.profile_locked ? (
        <PrimaryButton
          onPress={() => setPortfolioDrafts(current => [...current, {
            type: 'project',
            data: {},
            title: '',
            description: '',
            organization: '',
            startDate: '',
            endDate: '',
            proofUrl: '',
          }])}
          title="Add portfolio item"
          color={colors.teal}
        />
      ) : null}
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
      {drive.min_tenth_percentage != null ? (
        <Text style={styles.detail}>Minimum 10th percentage: {drive.min_tenth_percentage}%</Text>
      ) : null}
      {drive.min_twelfth_percentage != null ? (
        <Text style={styles.detail}>Minimum 12th percentage: {drive.min_twelfth_percentage}%</Text>
      ) : null}
      {drive.ineligibleReasons.map((reason) => (
        <Text key={reason} style={styles.muted}>{reason}</Text>
      ))}
      {drive.bond_required && (!drive.registration_id || drive.registration_status === 'withdrawn') ? (
        <View style={styles.question}>
          <Text style={styles.label}>Required bond terms</Text>
          <Text style={styles.detail}>{drive.bond_details}</Text>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: bondAcceptances[drive.id] ?? drive.bond_accepted }}
            onPress={() => setBondAcceptances(current => ({
              ...current,
              [drive.id]: !(current[drive.id] ?? drive.bond_accepted),
            }))}
            style={styles.preferenceRow}
          >
            <Text style={styles.detail}>I accept these bond terms</Text>
            <Text style={styles.status}>
              {(bondAcceptances[drive.id] ?? drive.bond_accepted) ? 'Accepted' : 'Not accepted'}
            </Text>
          </Pressable>
        </View>
      ) : null}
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
                question.answer_type === 'number'
                  ? (text.trim() ? Number(text) : undefined)
                  : text,
              )}
              style={styles.input}
              value={answer === undefined ? '' : String(answer)}
            />
          </View>
        );
      })}
      {role === 'student' && drive.eligible && drive.registrationOpen
        && (!drive.registration_id || drive.registration_status === 'withdrawn') ? (
        <PrimaryButton
          disabled={isSubmitting || (drive.bond_required && !(bondAcceptances[drive.id] ?? drive.bond_accepted))}
          loading={isSubmitting}
          onPress={() => register(drive)}
          title={drive.registration_status === 'withdrawn' ? 'Apply again' : 'Register for drive'}
        />
      ) : null}
      {role === 'student' && drive.registration_status === 'registered'
        && drive.registrationOpen && !drive.application_locked ? (
        <PrimaryButton
          color={colors.danger}
          disabled={isSubmitting}
          onPress={() => withdraw(drive)}
          title="Withdraw application"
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
          {session.user.departmentCodes.length ? (
            <Text style={styles.detail}>Departments: {session.user.departmentCodes.join(', ')}</Text>
          ) : null}
          <Text style={styles.muted}>Placement workflows load persistent data from PostgreSQL.</Text>
        </View>
      );
    }
    if (activeSection === 'admin-staff') {
      const staffRoles: StaffRole[] = [
        'faculty_mgmt',
        'principal',
        'placement_dean',
        'hod',
        'pcc',
        'fpc',
        'spc',
        'hr',
      ];
      const departmentScoped = ['hod', 'pcc', 'fpc', 'spc'].includes(staffRole);
      return (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Invite staff account</Text>
            <TextInput
              accessibilityLabel="Staff member name"
              onChangeText={setStaffName}
              placeholder="Full name"
              style={styles.input}
              value={staffName}
            />
            <TextInput
              accessibilityLabel="Staff member email"
              autoCapitalize="none"
              keyboardType="email-address"
              onChangeText={setStaffEmail}
              placeholder="Email address"
              style={styles.input}
              value={staffEmail}
            />
            <Text style={styles.label}>Role</Text>
            <View style={styles.inline}>
              {staffRoles.map((staffRoleOption) => (
                <Pressable
                  accessibilityRole="button"
                  key={staffRoleOption}
                  onPress={() => {
                    setStaffRole(staffRoleOption);
                    if (!['hod', 'pcc', 'fpc', 'spc'].includes(staffRoleOption)) {
                      setStaffDepartments([]);
                    }
                  }}
                  style={[styles.choice, staffRole === staffRoleOption && styles.choiceSelected]}
                >
                  <Text style={staffRole === staffRoleOption ? styles.choiceSelectedText : styles.choiceText}>
                    {ROLE_LABELS[staffRoleOption]}
                  </Text>
                </Pressable>
              ))}
            </View>
            {departmentScoped ? (
              <>
                <Text style={styles.label}>Assigned departments</Text>
                <View style={styles.inline}>
                  {DEPARTMENTS.map((department) => {
                    const selected = staffDepartments.includes(department.code);
                    return (
                      <Pressable
                        accessibilityRole="button"
                        key={department.code}
                        onPress={() => setStaffDepartments(current => selected
                          ? current.filter(code => code !== department.code)
                          : [...current, department.code])}
                        style={[styles.choice, selected && styles.choiceSelected]}
                      >
                        <Text style={selected ? styles.choiceSelectedText : styles.choiceText}>
                          {department.code}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
            {staffInviteNotice ? <Text style={styles.status}>{staffInviteNotice}</Text> : null}
            <Text style={styles.muted}>
              New accounts receive a random unusable password. Password setup uses the existing reset flow; no password is displayed here.
            </Text>
            <PrimaryButton
              disabled={isSubmitting}
              loading={isSubmitting}
              onPress={inviteStaff}
              title="Create staff account"
            />
          </View>
          {staffAccounts.map((staff) => (
            <View key={staff.id} style={styles.card}>
              <Text style={styles.cardTitle}>{staff.displayName}</Text>
              <Text style={styles.detail}>{staff.email ?? staff.identifier}</Text>
              <Text style={styles.detail}>
                {ROLE_LABELS[staff.role]} · {staff.departmentCodes.join(', ') || 'No department'}
              </Text>
              <Text style={styles.muted}>Account: {staff.accountStatus}</Text>
            </View>
          ))}
        </>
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
            <TextInput accessibilityLabel="Minimum 10th percentage" keyboardType="decimal-pad" onChangeText={setMinTenthPercentage} placeholder="Minimum 10th percentage (optional)" style={styles.input} value={minTenthPercentage} />
            <TextInput accessibilityLabel="Minimum 12th percentage" keyboardType="decimal-pad" onChangeText={setMinTwelfthPercentage} placeholder="Minimum 12th percentage (optional)" style={styles.input} value={minTwelfthPercentage} />
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: driveBondRequired }}
              onPress={() => setDriveBondRequired(current => !current)}
              style={styles.preferenceRow}
            >
              <Text style={styles.detail}>Require bond acceptance</Text>
              <Text style={styles.status}>{driveBondRequired ? 'On' : 'Off'}</Text>
            </Pressable>
            {driveBondRequired ? (
              <TextInput
                accessibilityLabel="Required bond terms"
                multiline
                onChangeText={setDriveBondDetails}
                placeholder="Enter the bond terms students must accept"
                style={[styles.input, styles.multiline]}
                value={driveBondDetails}
              />
            ) : null}
            <Text style={styles.label}>Eligible departments (select at least one)</Text>
            <View style={styles.inline}>
              {DEPARTMENTS.filter((department) => (
                role !== 'pcc' || session.user.departmentCodes.includes(department.code)
              )).map((department) => {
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
            <Text style={styles.label}>Custom application questions</Text>
            {driveQuestions.map((question, index) => (
              <View key={`drive-question-${index}`} style={styles.question}>
                <TextInput
                  accessibilityLabel={`Question ${index + 1}`}
                  onChangeText={prompt => setDriveQuestions(current => current.map((item, questionIndex) => (
                    questionIndex === index ? { ...item, prompt } : item
                  )))}
                  placeholder="Question prompt"
                  style={styles.input}
                  value={question.prompt}
                />
                <View style={styles.inline}>
                  {([
                    ['text', 'Text'],
                    ['number', 'Number'],
                    ['boolean', 'Yes / no'],
                    ['single_choice', 'Single choice'],
                    ['multiple_choice', 'Multiple choice'],
                  ] as const).map(([answerType, label]) => (
                    <Pressable
                      accessibilityRole="button"
                      key={answerType}
                      onPress={() => setDriveQuestions(current => current.map((item, questionIndex) => (
                        questionIndex === index ? { ...item, answerType } : item
                      )))}
                      style={[styles.choice, question.answerType === answerType && styles.choiceSelected]}
                    >
                      <Text style={question.answerType === answerType ? styles.choiceSelectedText : styles.choiceText}>
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {question.answerType === 'single_choice' || question.answerType === 'multiple_choice' ? (
                  <TextInput
                    accessibilityLabel={`Question ${index + 1} options`}
                    onChangeText={optionsText => setDriveQuestions(current => current.map((item, questionIndex) => (
                      questionIndex === index ? { ...item, optionsText } : item
                    )))}
                    placeholder="Comma-separated options"
                    style={styles.input}
                    value={question.optionsText}
                  />
                ) : null}
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: question.required }}
                  onPress={() => setDriveQuestions(current => current.map((item, questionIndex) => (
                    questionIndex === index ? { ...item, required: !item.required } : item
                  )))}
                  style={styles.preferenceRow}
                >
                  <Text style={styles.detail}>Required</Text>
                  <Text style={styles.status}>{question.required ? 'Yes' : 'No'}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setDriveQuestions(current => current.filter((_, questionIndex) => questionIndex !== index))}
                  style={styles.choice}
                >
                  <Text style={styles.choiceText}>Remove question</Text>
                </Pressable>
              </View>
            ))}
            <PrimaryButton
              color={colors.teal}
              disabled={isSubmitting || driveQuestions.length >= 15}
              onPress={() => setDriveQuestions(current => [...current, {
                prompt: '',
                answerType: 'text',
                required: false,
                optionsText: '',
              }])}
              title="Add question"
            />
            <PrimaryButton
              disabled={isSubmitting}
              loading={isSubmitting}
              onPress={saveDrive}
              title={editingDriveId ? 'Save drive changes' : 'Publish drive'}
            />
            {editingDriveId ? (
              <PrimaryButton
                color={colors.teal}
                disabled={isSubmitting}
                onPress={resetDriveForm}
                title="Stop editing"
              />
            ) : null}
          </View>
          {pccDrives.map((drive, index) => {
            const driveId = String(drive.id ?? '');
            const reminderCount = Number(drive.reminder_count ?? 0);
            return (
              <View key={driveId || String(index)} style={styles.card}>
                <Text style={styles.cardTitle}>{display(drive.company_name)} — {display(drive.title)}</Text>
                <Text style={styles.detail}>Status: {display(drive.status)}</Text>
                <Text style={styles.detail}>Deadline: {display(drive.registration_deadline)}</Text>
                <View style={styles.inline}>
                  {role !== 'pcc' || (
                    Array.isArray(drive.departments) &&
                    drive.departments.every(department => session.user.departmentCodes.includes(String(department)))
                  ) ? (
                    <PrimaryButton onPress={() => editDrive(driveId)} title="Edit details" />
                  ) : null}
                  {drive.status === 'draft' ? (
                    <PrimaryButton
                      color={colors.teal}
                      onPress={() => updateDriveStatus(driveId, 'open')}
                      title="Publish"
                    />
                  ) : null}
                  {drive.status === 'open' ? (
                    <PrimaryButton
                      color={colors.teal}
                      onPress={() => updateDriveStatus(driveId, 'closed')}
                      title="Close registration"
                    />
                  ) : null}
                  {drive.status === 'closed' && new Date(String(drive.registration_deadline)).getTime() > Date.now() ? (
                    <PrimaryButton
                      color={colors.teal}
                      onPress={() => updateDriveStatus(driveId, 'open')}
                      title="Reopen registration"
                    />
                  ) : null}
                  {drive.status === 'draft' || drive.status === 'open' || drive.status === 'closed' ? (
                    <PrimaryButton
                      color={colors.danger}
                      onPress={() => updateDriveStatus(driveId, 'cancelled')}
                      title="Cancel drive"
                    />
                  ) : null}
                </View>
                <Text style={styles.label}>Reminders (24h, 6h, 2h): {reminderCount}</Text>
                <View style={styles.inline}>
                  {[0, 1, 2, 3].map((count) => (
                    <Pressable
                      accessibilityRole="button"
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
          {resumePreview ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{resumePreview.fullName}</Text>
              <Text style={styles.detail}>
                {resumePreview.studentNumber} · {resumePreview.department}
              </Text>
              <Text style={styles.detail}>
                {resumePreview.email} · {resumePreview.mobile}
              </Text>
              {resumePreview.github ? <Text style={styles.detail}>GitHub: {resumePreview.github}</Text> : null}
              {resumePreview.linkedin ? <Text style={styles.detail}>LinkedIn: {resumePreview.linkedin}</Text> : null}
              {resumePreview.summary ? (
                <>
                  <Text style={styles.label}>Profile</Text>
                  <Text style={styles.detail}>{resumePreview.summary}</Text>
                </>
              ) : null}
              {([
                ['Education', resumePreview.education],
                ['Skills', resumePreview.skills],
                ['Projects', resumePreview.projects],
                ['Internships', resumePreview.internships],
                ['Research', resumePreview.research],
                ['Certifications', resumePreview.certifications],
                ['Achievements', resumePreview.achievements],
              ] as Array<[string, string[]]>).map(([title, items]) => (
                items.length ? (
                  <View key={title} style={styles.question}>
                    <Text style={styles.label}>{title}</Text>
                    {items.map((item, index) => (
                      <Text key={`${title}-${index}`} style={styles.detail}>- {item}</Text>
                    ))}
                  </View>
                ) : null
              ))}
              {resumePreview.missingSections.length ? (
                <Text style={styles.muted}>
                  Add to your profile for a fuller resume: {resumePreview.missingSections.join(', ')}.
                </Text>
              ) : null}
              <PrimaryButton
                disabled={isSubmitting}
                loading={isSubmitting}
                onPress={downloadResume}
                title="Download PDF"
              />
            </View>
          ) : <Text style={styles.muted}>Resume preview is not available.</Text>}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Save a resume draft</Text>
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
              Saved drafts preserve a snapshot of your PostgreSQL profile and portfolio data.
            </Text>
          </View>
          {generatedResume ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{generatedResume.title}</Text>
              <Text style={styles.detail}>Saved resume snapshot opened. The preview above reflects your current profile.</Text>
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
            <Text style={styles.cardTitle}>Opt out of a placement drive</Text>
            <Text style={styles.label}>Choose a drive</Text>
            <View style={styles.inline}>
              {drives.filter((drive) => drive.eligible).map((drive) => (
                <Pressable
                  accessibilityRole="button"
                  key={drive.id}
                  onPress={() => setSelectedOptOutDriveId(drive.id)}
                  style={[styles.choice, selectedOptOutDriveId === drive.id && styles.choiceSelected]}
                >
                  <Text style={selectedOptOutDriveId === drive.id ? styles.choiceSelectedText : styles.choiceText}>
                    {drive.company_name} — {drive.title}
                  </Text>
                </Pressable>
              ))}
            </View>
            {!drives.some((drive) => drive.eligible) ? (
              <Text style={styles.muted}>No drives are available for an opt-out request.</Text>
            ) : null}
            <TextInput
              accessibilityLabel="Opt-out reason"
              multiline
              onChangeText={setOptOutReason}
              placeholder="Explain why you are opting out"
              style={[styles.input, styles.multiline]}
              value={optOutReason}
            />
            <PrimaryButton
              disabled={isSubmitting || !selectedOptOutDriveId}
              loading={isSubmitting}
              onPress={submitOptOut}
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
              onPress={submitOffer}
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
              onPress={() => confirmBondAcceptance(String(bond.id))}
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
                accessibilityLabel="Correction field"
                onChangeText={setCorrectionFieldName}
                placeholder="Field: mobile, cgpa, semester, etc."
                style={styles.input}
                value={correctionFieldName}
              />
              <TextInput
                accessibilityLabel="Corrected value"
                onChangeText={setCorrectionValue}
                placeholder="Correct value"
                style={styles.input}
                value={correctionValue}
              />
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
                await placementApi.verifyFpcStudent(accessToken, student.user_id, 'rejected');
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
            <Text style={styles.cardTitle}>Publish department notice</Text>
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
              onPress={confirmNoticePublication}
              title="Review and publish notice"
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
      const canManageAttendance = ['admin', 'pcc'].includes(role);
      return (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Placement drive attendance</Text>
            <Text style={styles.muted}>
              Attendance is stored in PostgreSQL. Enter a registered student's USN or use a compatible
              scanner in keyboard-entry mode; camera scanning is not configured.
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
                  accessibilityLabel="Student USN or barcode"
                  autoCapitalize="characters"
                  onChangeText={setBarcodeValue}
                  placeholder="Enter student USN"
                  style={styles.input}
                  value={barcodeValue}
                />
                <PrimaryButton
                  disabled={isSubmitting}
                  loading={isSubmitting}
                  onPress={submitAttendanceScan}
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
              <Text style={styles.muted}>USN / barcode: {record.barcode}</Text>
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
                  onPress={() => correctAttendance(record.id, 'no')}
                  title="Correct: mark absent"
                />
              ) : null}
              {canManageAttendance && record.status !== 'yes' ? (
                <PrimaryButton
                  disabled={isSubmitting || attendanceCorrectionReason.trim().length < 5}
                  onPress={() => correctAttendance(record.id, 'yes')}
                  title="Correct: mark attended"
                />
              ) : null}
            </View>
          )) : <Text style={styles.muted}>No registered students are available for this drive or department.</Text>}
        </>
      );
    }
    if (activeSection === 'hr-ats') {
      return (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>HR candidate screening</Text>
            <Text style={styles.muted}>
              Candidate details are read from verified PostgreSQL student profiles and stored as HR snapshots.
              Evaluations use deterministic rules; no external AI service is called.
            </Text>
            <TextInput accessibilityLabel="HR job title" onChangeText={setHrJobTitle} placeholder="Job title" style={styles.input} value={hrJobTitle} />
            <TextInput accessibilityLabel="HR job description" multiline onChangeText={setHrJobDescription} placeholder="Job description" style={[styles.input, styles.multiline]} value={hrJobDescription} />
            <TextInput accessibilityLabel="HR required skills" onChangeText={setHrJobSkills} placeholder="Required skills, comma separated" style={styles.input} value={hrJobSkills} />
            <TextInput accessibilityLabel="HR minimum CGPA" keyboardType="decimal-pad" onChangeText={setHrMinimumCgpa} placeholder="Minimum CGPA (0–10)" style={styles.input} value={hrMinimumCgpa} />
            <PrimaryButton disabled={isSubmitting} loading={isSubmitting} onPress={createHrJob} title="Create job description" />
          </View>
          {hrJobs.map((job) => (
            <View key={job.id} style={styles.card}>
              <Text style={styles.cardTitle}>{job.title}</Text>
              <Text style={styles.detail}>{job.description}</Text>
              <Text style={styles.muted}>
                {job.status} · Minimum CGPA {job.minimumCgpa} · Skills: {job.requiredSkills.join(', ') || 'None specified'}
              </Text>
              <PrimaryButton
                disabled={isSubmitting}
                onPress={() => updateHrJobStatus(job)}
                title={job.status === 'active' ? 'Close job description' : 'Reopen job description'}
              />
            </View>
          ))}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Add verified student candidate</Text>
            <TextInput
              accessibilityLabel="Search verified students"
              onChangeText={setHrCandidateSearch}
              placeholder="Search by name or USN"
              style={styles.input}
              value={hrCandidateSearch}
            />
            <PrimaryButton
              disabled={isSubmitting}
              onPress={searchHrCandidateSources}
              title="Search verified students"
            />
            {hrCandidateSources.map(candidate => (
              <View key={candidate.sourceStudentUserId} style={styles.registration}>
                <Text style={styles.detail}>
                  {candidate.displayName} · {candidate.studentNumber}
                </Text>
                <Text style={styles.muted}>
                  {candidate.department} · {candidate.degree} · CGPA {candidate.cgpa}
                </Text>
                <PrimaryButton
                  disabled={isSubmitting}
                  onPress={() => addHrCandidate(candidate.sourceStudentUserId)}
                  title="Add to HR candidate records"
                />
              </View>
            ))}
            {!hrCandidateSources.length ? (
              <Text style={styles.muted}>No verified active student profiles are available to add.</Text>
            ) : null}
          </View>
          {hrCandidates.length ? hrCandidates.map((candidate) => {
            const latestEvaluation = candidate.evaluations[0];
            const nextStage = NEXT_ATS_STAGE[candidate.stage];
            return (
              <View key={candidate.id} style={styles.card}>
                <Text style={styles.cardTitle}>{candidate.displayName} · {candidate.studentNumber}</Text>
                <Text style={styles.status}>POSTGRESQL PROFILE SNAPSHOT · {candidate.department}</Text>
                <Text style={styles.detail}>
                  {candidate.degree} · Semester {candidate.semester ?? '—'} · CGPA {candidate.cgpa}
                </Text>
                <Text style={styles.detail}>Skills: {candidate.skills.join(', ')}</Text>
                <Text style={styles.detail}>
                  Internships: {candidate.internships} · Projects: {candidate.projects.length} · Certifications: {candidate.certifications.length}
                </Text>
                <Text style={styles.detail}>ATS stage: {candidate.stage.replace(/_/g, ' ')}</Text>
                <View style={styles.registration}>
                  <Text style={styles.detail}>Stage history</Text>
                  {candidate.stageHistory.map((entry) => (
                    <Text key={entry.id} style={styles.muted}>
                      {entry.fromStage
                        ? `${entry.fromStage.replace(/_/g, ' ')} → ${entry.stage.replace(/_/g, ' ')}`
                        : `Candidate added: ${entry.stage.replace(/_/g, ' ')}`}
                      {' · '}{dateTime(entry.changedAt)} · By {entry.changedBy}
                    </Text>
                  ))}
                </View>
                <Text style={styles.muted}>
                  Resume snapshot: {candidate.resumeSnapshot.filename} · {candidate.resumeSnapshot.status}; PDF download is unavailable.
                </Text>
                {candidate.resumeSnapshot.content.map((line) => (
                  <Text key={line} style={styles.muted}>{line}</Text>
                ))}
                {hrJobs.filter(job => job.status === 'active').map((job) => (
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
                      Screening score: {latestEvaluation.totalScore}/100 · {latestEvaluation.eligible ? 'Meets CGPA requirement' : 'Below CGPA requirement'}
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
          }) : <Text style={styles.muted}>No HR candidate records are available.</Text>}
        </>
      );
    }
    if (activeSection === 'hr-companies') {
      return hrCompanies.length ? hrCompanies.map(company => (
        <View key={company.id} style={styles.card}>
          <Text style={styles.cardTitle}>{company.name}</Text>
          <Text style={styles.detail}>
            {company.industry ?? 'Industry not specified'} · {company.tier ?? 'Tier not set'}
          </Text>
          {company.website ? <Text style={styles.detail}>{company.website}</Text> : null}
        </View>
      )) : <Text style={styles.muted}>No shared company records are available.</Text>;
    }
    if (activeSection === 'hr-reports') {
      return (
        <>
          <View style={styles.card}>
            <TextInput
              accessibilityLabel="Screening report title"
              onChangeText={setHrReportTitle}
              placeholder="Report title"
              style={styles.input}
              value={hrReportTitle}
            />
            <PrimaryButton
              disabled={isSubmitting}
              loading={isSubmitting}
              onPress={createHrReport}
              title="Save screening report"
            />
            <PrimaryButton
              disabled={isSubmitting}
              loading={isSubmitting}
              onPress={downloadHrEvaluations}
              title="Download evaluations as XLSX"
            />
          </View>
          {hrReports.length ? hrReports.map((report, index) => (
            <View key={String(report.id ?? index)} style={styles.card}>
              <Text style={styles.cardTitle}>{display(report.title)}</Text>
              <Text style={styles.detail}>Created: {display(report.created_at)}</Text>
              <Text style={styles.detail}>
                Evaluations: {display((report.input_summary as Record<string, unknown> | undefined)?.evaluationCount)}
              </Text>
            </View>
          )) : <Text style={styles.muted}>No screening reports are available.</Text>}
        </>
      );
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
  inlineInput: {
    flex: 1,
    minWidth: 120,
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
