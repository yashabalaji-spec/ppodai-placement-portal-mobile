import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { RoleWorkspaceScreen } from '../src/screens/role/RoleWorkspaceScreen';

const mockUseAuth = jest.fn();
jest.mock('../src/contexts/AuthContext', () => ({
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
    getMockHrCandidates: jest.fn(),
    getMockHrJobs: jest.fn(),
    createMockHrJob: jest.fn(),
    evaluateMockHrCandidate: jest.fn(),
    updateMockHrCandidateStage: jest.fn(),
    getMockAttendanceDrives: jest.fn(),
    getMockAttendanceRecords: jest.fn(),
    scanMockAttendance: jest.fn(),
    correctMockAttendance: jest.fn(),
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
  session: {
    accessToken: 'test-access-token',
    user: {
      id: 'student-1',
      identifier: '1GA-TEST',
      displayName: 'Test Student',
      role: 'student',
      departmentCode: 'CSE',
    },
  },
  sessionError: null,
  retrySession: jest.fn(),
  signOut: jest.fn(),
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
        company_id: 'company-1',
        questions: [],
        registration_id: null,
        registration_status: null,
        application_locked: null,
        targetedDepartments: ['CSE'],
        eligible: true,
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
        company_id: 'company-1',
        questions: [],
        registration_id: null,
        registration_status: null,
        application_locked: null,
        targetedDepartments: ['CSE'],
        eligible: true,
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
    );
  });

  test('loads HOD correction reviews from the authenticated department workspace', async () => {
    mockUseAuth.mockReturnValue({
      ...studentAuth,
      session: {
        ...studentAuth.session,
        user: { ...studentAuth.session.user, role: 'hod' },
      },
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

  test('shows synthetic HR candidate work only in the HR workspace', async () => {
    mockUseAuth.mockReturnValue({
      ...studentAuth,
      session: {
        ...studentAuth.session,
        user: { ...studentAuth.session.user, role: 'hr' },
      },
    });
    mockPlacementApi.getMockHrCandidates.mockResolvedValue({
      source: 'mock_fixtures',
      candidates: [{
        id: 'candidate-1',
        displayName: 'Demo Candidate',
        studentNumber: 'DEMO-CSE-001',
        department: 'CSE',
        degree: 'BE',
        semester: 7,
        cgpa: 8.4,
        skills: ['TypeScript'],
        internships: 1,
        projects: [{ name: 'Demo project', description: 'Fixture', proofUrl: '' }],
        certifications: [],
        resumeSnapshot: {
          filename: 'DEMO-CSE-001_DEMO.pdf',
          status: 'mock_profile_snapshot',
          content: ['Demo Candidate'],
        },
        stage: 'application_received',
        stageHistory: [],
        evaluations: [],
        mockData: true,
      }],
    });
    mockPlacementApi.getMockHrJobs.mockResolvedValue({ source: 'in_memory_mock_repository', jobs: [] });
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
    expect(mockPlacementApi.getMockHrCandidates).toHaveBeenCalledWith('test-access-token');
    expect(
      root.findAllByType(Text).some((item) =>
        React.Children.toArray(item.props.children).join('').includes('SYNTHETIC DEMO PROFILE'),
      ),
    ).toBe(true);
    expect(
      root.findAllByType(Text).some((item) =>
        React.Children.toArray(item.props.children).join('').includes('Resume snapshot:'),
      ),
    ).toBe(true);
  });

  test('PCC can submit a barcode through the mock attendance API', async () => {
    mockUseAuth.mockReturnValue({
      ...studentAuth,
      session: {
        ...studentAuth.session,
        user: { ...studentAuth.session.user, role: 'pcc' },
      },
    });
    mockPlacementApi.getMockAttendanceDrives.mockResolvedValue({
      source: 'mock_fixtures',
      drives: [{ id: 'DEMO-DRIVE-001', title: 'Mock drive', mockData: true }],
    });
    mockPlacementApi.getMockAttendanceRecords.mockResolvedValue({
      source: 'in_memory_mock_repository',
      records: [],
    });
    mockPlacementApi.scanMockAttendance.mockResolvedValue({
      source: 'in_memory_mock_repository',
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
      root.findByProps({ accessibilityLabel: 'Student barcode identifier' })
        .props.onChangeText('GAT-DEMO-CSE-001');
    });
    await act(async () => {
      pressText(root, 'Scan / mark attended');
      await Promise.resolve();
    });
    expect(mockPlacementApi.scanMockAttendance).toHaveBeenCalledWith(
      'test-access-token',
      'DEMO-DRIVE-001',
      'GAT-DEMO-CSE-001',
    );
  });
});
