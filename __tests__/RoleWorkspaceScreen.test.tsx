import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { RoleWorkspaceScreen } from '../src/screens/role/RoleWorkspaceScreen';

const mockUseAuth = jest.fn();
jest.mock('../src/auth/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));
jest.mock('../src/services/placementApi', () => ({
  placementApi: {
    getStudentProfile: jest.fn(),
    updateStudentProfile: jest.fn(),
    getStudentDrives: jest.fn(),
    registerForDrive: jest.fn(),
    getStudentRegistrations: jest.fn(),
    getStudentResumes: jest.fn(),
    generateStudentResume: jest.fn(),
    getStudentResume: jest.fn(),
    getCorrectionRequest: jest.fn(),
    requestProfileCorrection: jest.fn(),
    getNotifications: jest.fn(),
    markNotificationRead: jest.fn(),
    updateNotificationPreferences: jest.fn(),
    getHodCorrections: jest.fn(),
    reviewHodCorrection: jest.fn(),
    getPccDrives: jest.fn(),
    getCompanies: jest.fn(),
    saveCompany: jest.fn(),
    createPccDrive: jest.fn(),
    updateReminderCount: jest.fn(),
    getDriveRegistrations: jest.fn(),
    updateDriveRegistration: jest.fn(),
    getPccAnalytics: jest.fn(),
    getHrScreeningReports: jest.fn(),
    getHrCandidateSources: jest.fn(),
    getHrCandidates: jest.fn(),
    getHrJobs: jest.fn(),
    createHrCandidate: jest.fn(),
    createHrJob: jest.fn(),
    evaluateHrCandidate: jest.fn(),
    updateHrCandidateStage: jest.fn(),
    getAttendanceDrives: jest.fn(),
    getAttendanceRecords: jest.fn(),
    scanAttendance: jest.fn(),
    correctAttendance: jest.fn(),
    getFpcStudents: jest.fn(),
    verifyFpcStudent: jest.fn(),
    getSpcNotices: jest.fn(),
    createSpcNotice: jest.fn(),
    getOptOuts: jest.fn(),
    submitOptOut: jest.fn(),
    getOffCampusOffers: jest.fn(),
    submitOffCampusOffer: jest.fn(),
    getBonds: jest.fn(),
    acceptBond: jest.fn(),
  },
}));

const mockPlacementApi = jest.requireMock('../src/services/placementApi').placementApi as Record<string, jest.Mock>;
const studentAuth = {
  status: 'signed-in',
  accessToken: 'test-access-token',
  logoutNotice: null,
  user: {
    id: 'student-1',
    identifier: '1GA-TEST',
    displayName: 'Test Student',
    role: 'student',
    departmentCodes: ['CSE'],
    permissions: [],
  },
  signOut: jest.fn(),
  retrySessionRestore: jest.fn(),
};

function pressText(root: ReactTestRenderer.ReactTestInstance, label: string) {
  root.findByProps({ accessibilityLabel: label }).props.onPress();
}

describe('role-specific placement workspace', () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseAuth.mockReturnValue(studentAuth);
    Object.values(mockPlacementApi).forEach((method) => {
      method.mockReset();
    });
  });

  test('loads eligible drives and submits registration to the mobile API', async () => {
    mockPlacementApi.getStudentDrives.mockResolvedValue({
      drives: [{
        id: 'drive-1',
        title: 'Graduate Engineer',
        company_name: 'Example Company',
        description: '',
        venue: 'Campus',
        campus: 'Main',
        registration_opens_at: '2026-12-01T10:00:00Z',
        registration_deadline: '2026-12-02T10:00:00Z',
        timezone: 'Asia/Kolkata',
        min_cgpa: '7',
        max_active_backlogs: 0,
        min_tenth_percentage: null,
        min_twelfth_percentage: null,
        bond_required: false,
        bond_details: null,
        bond_accepted: false,
        company_id: 'company-1',
        questions: [],
        registration_id: null,
        registration_status: null,
        application_locked: null,
        targetedDepartments: ['CSE'],
        eligible: true,
        ineligibleReasons: [],
        registrationOpen: true,
      }],
    });
    mockPlacementApi.registerForDrive.mockResolvedValue({
      registration: { id: 'registration-1', status: 'registered' },
    });
    mockPlacementApi.getStudentDrives.mockResolvedValueOnce({
      drives: [{
        id: 'drive-1',
        title: 'Graduate Engineer',
        company_name: 'Example Company',
        description: '',
        venue: 'Campus',
        campus: 'Main',
        registration_opens_at: '2026-12-01T10:00:00Z',
        registration_deadline: '2026-12-02T10:00:00Z',
        timezone: 'Asia/Kolkata',
        min_cgpa: '7',
        max_active_backlogs: 0,
        min_tenth_percentage: null,
        min_twelfth_percentage: null,
        bond_required: false,
        bond_details: null,
        bond_accepted: false,
        company_id: 'company-1',
        questions: [],
        registration_id: null,
        registration_status: null,
        application_locked: null,
        targetedDepartments: ['CSE'],
        eligible: true,
        ineligibleReasons: [],
        registrationOpen: true,
      }],
    });
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(<RoleWorkspaceScreen />);
    });
    const root = renderer!.root;
    await act(async () => {
      pressText(root, 'Eligible drives');
      await Promise.resolve();
    });
    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Refresh data' }).props.onPress();
      await Promise.resolve();
    });
    expect(
      root.findAllByType(Text).some(
        (item) => React.Children.toArray(item.props.children).join('') === 'Example Company — Graduate Engineer',
      ),
    ).toBe(true);

    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Register for drive' }).props.onPress();
      await Promise.resolve();
    });
    expect(mockPlacementApi.registerForDrive).toHaveBeenCalledWith(
      'test-access-token',
      'drive-1',
      {},
      false,
    );
  });

  test('loads HOD correction reviews from the authenticated department workspace', async () => {
    mockUseAuth.mockReturnValue({
      ...studentAuth,
      user: { ...studentAuth.user, role: 'hod' },
    });
    mockPlacementApi.getHodCorrections.mockResolvedValue({ requests: [] });
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(<RoleWorkspaceScreen />);
    });
    await act(async () => {
      pressText(renderer!.root, 'Profile correction requests');
      await Promise.resolve();
    });
    await act(async () => {
      renderer!.root.findByProps({ accessibilityLabel: 'Refresh data' }).props.onPress();
      await Promise.resolve();
    });
    expect(mockPlacementApi.getHodCorrections).toHaveBeenCalledWith('test-access-token');
    expect(
      renderer!.root.findAllByType(Text).some(
        (item) => item.props.children === 'No pending correction requests for your department.',
      ),
    ).toBe(true);
  });

  test('loads persisted HR ATS records through the HR APIs', async () => {
    mockUseAuth.mockReturnValue({
      ...studentAuth,
      user: { ...studentAuth.user, role: 'hr' },
    });
    mockPlacementApi.getHrCandidates.mockResolvedValue({
      source: 'mongodb',
      candidates: [{
        id: 'candidate-1',
        sourceStudentUserId: 'student-1',
        displayName: 'Demo Candidate',
        studentNumber: '1GA-TEST',
        department: 'CSE',
        degree: 'BE',
        semester: 7,
        cgpa: 8.4,
        skills: ['TypeScript'],
        internships: 1,
        projects: [{ name: 'Demo project', description: 'Project details', proofUrl: '' }],
        certifications: [],
        resumeSnapshot: {
          filename: '1GA-TEST_resume_snapshot.txt',
          status: 'profile_snapshot',
          content: ['Demo Candidate'],
        },
        stage: 'application_received',
        stageHistory: [],
        evaluations: [],
        snapshotAt: '2026-01-01T00:00:00Z',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      }],
    });
    mockPlacementApi.getHrJobs.mockResolvedValue({ source: 'mongodb', jobs: [] });
    mockPlacementApi.getHrCandidateSources.mockResolvedValue({ source: 'postgresql', students: [] });
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(<RoleWorkspaceScreen />);
    });
    const root = renderer!.root;
    expect(() => root.findByProps({ accessibilityLabel: 'Candidate review & ATS' })).not.toThrow();
    await act(async () => {
      pressText(root, 'Candidate review & ATS');
      await Promise.resolve();
    });
    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Refresh data' }).props.onPress();
      await Promise.resolve();
    });
    expect(mockPlacementApi.getHrCandidates).toHaveBeenCalledWith('test-access-token');
    expect(mockPlacementApi.getHrJobs).toHaveBeenCalledWith('test-access-token');
    expect(mockPlacementApi.getHrCandidateSources).toHaveBeenCalledWith('test-access-token');
    expect(
      root.findAllByType(Text).some((item) =>
        React.Children.toArray(item.props.children).join('').includes('Demo Candidate · 1GA-TEST'),
      ),
    ).toBe(true);
    expect(
      root.findAllByType(Text).some((item) =>
        React.Children.toArray(item.props.children).join('').includes('Resume snapshot:'),
      ),
    ).toBe(true);
  });

  test('PCC can submit attendance through the persistent attendance API', async () => {
    mockUseAuth.mockReturnValue({
      ...studentAuth,
      user: { ...studentAuth.user, role: 'pcc' },
    });
    mockPlacementApi.getAttendanceDrives.mockResolvedValue({
      source: 'postgresql',
      drives: [{ id: 'drive-1', title: 'Development drive' }],
    });
    mockPlacementApi.getAttendanceRecords.mockResolvedValue({
      source: 'postgresql',
      records: [],
    });
    mockPlacementApi.scanAttendance.mockResolvedValue({
      source: 'postgresql',
      record: {},
    });
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(<RoleWorkspaceScreen />);
    });
    const root = renderer!.root;
    await act(async () => {
      pressText(root, 'Attendance check-in');
      await Promise.resolve();
    });
    act(() => {
      root.findByProps({ accessibilityLabel: 'Student USN or barcode' })
        .props.onChangeText('1GA21CS001');
    });
    await act(async () => {
      pressText(root, 'Scan / mark attended');
      await Promise.resolve();
    });
    expect(mockPlacementApi.scanAttendance).toHaveBeenCalledWith(
      'test-access-token',
      'drive-1',
      '1GA21CS001',
    );
  });

  test.each([
    ['admin', 'Manage drives'],
    ['faculty_mgmt', 'Placement overview'],
    ['principal', 'Attendance records'],
    ['placement_dean', 'Manage drives'],
    ['hod', 'Profile correction requests'],
    ['pcc', 'Placement analytics'],
    ['fpc', 'Student verification'],
    ['spc', 'Department notices'],
    ['student', 'Eligible drives'],
  ])('%s receives its role-specific workflow navigation', async (role, menuItem) => {
    mockUseAuth.mockReturnValue({
      ...studentAuth,
      user: { ...studentAuth.user, role },
    });
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(<RoleWorkspaceScreen />);
    });
    expect(() => renderer!.root.findByProps({ accessibilityLabel: menuItem })).not.toThrow();
    await act(async () => {
      renderer!.unmount();
    });
  });
});
