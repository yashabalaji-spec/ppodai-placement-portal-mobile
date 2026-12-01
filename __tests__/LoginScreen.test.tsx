import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Text, TextInput } from 'react-native';
import { LoginScreen } from '../src/screens/auth/LoginScreen';

const mockSignIn = jest.fn();

jest.mock('../src/contexts/AuthContext', () => ({
  useAuth: jest.fn(() => ({
    signIn: jest.fn(),
    restoreError: null,
    retryRestore: jest.fn(),
  })),
}));
jest.mock('../src/services/authApi', () => ({
  authApi: {
    requestPasswordReset: jest.fn(),
    completePasswordReset: jest.fn(),
    startStudentRegistration: jest.fn(),
    verifyStudentRegistrationEmail: jest.fn(),
    verifyStudentRegistrationPhone: jest.fn(),
    resendStudentRegistrationCode: jest.fn(),
  },
}));

const mockUseAuth = jest.requireMock('../src/contexts/AuthContext').useAuth as jest.Mock;
const mockAuthApi = jest.requireMock('../src/services/authApi').authApi as {
  requestPasswordReset: jest.Mock;
  completePasswordReset: jest.Mock;
  startStudentRegistration: jest.Mock;
  verifyStudentRegistrationEmail: jest.Mock;
  verifyStudentRegistrationPhone: jest.Mock;
  resendStudentRegistrationCode: jest.Mock;
};
mockUseAuth.mockImplementation(() => ({
  signIn: mockSignIn,
  restoreError: null,
  retryRestore: jest.fn(),
}));

function hasText(
  root: ReactTestRenderer.ReactTestInstance,
  value: string,
): boolean {
  return root.findAllByType(Text).some((item) => item.props.children === value);
}

function pressButton(
  root: ReactTestRenderer.ReactTestInstance,
  value: string,
): void {
  root.findByProps({ accessibilityLabel: value }).props.onPress();
}

describe('website-matched native login', () => {
  beforeEach(() => {
    mockSignIn.mockReset();
    mockSignIn.mockResolvedValue(undefined);
    mockAuthApi.requestPasswordReset.mockReset();
    mockAuthApi.requestPasswordReset.mockResolvedValue({
      message: 'If the account can receive a reset code, it will arrive by email shortly.',
    });
    mockAuthApi.completePasswordReset.mockReset();
    mockAuthApi.completePasswordReset.mockResolvedValue(undefined);
    mockAuthApi.startStudentRegistration.mockReset();
    mockAuthApi.startStudentRegistration.mockResolvedValue({
      registrationId: '4a8607e1-2db1-4320-bc9f-655933a7ac01',
      emailSent: true,
      phoneSent: true,
    });
    mockAuthApi.verifyStudentRegistrationEmail.mockReset();
    mockAuthApi.verifyStudentRegistrationPhone.mockReset();
    mockAuthApi.resendStudentRegistrationCode.mockReset();
  });

  test('shows all four portal modes and submits the actual selected credentials', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(<LoginScreen />);
    });
    const root = renderer!.root;
    expect(hasText(root, 'Student Login')).toBe(true);

    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Placement Cell login' }).props.onPress();
    });
    expect(hasText(root, 'Placement Cell Login')).toBe(true);
    for (const portal of ['Student', 'Placement Cell', 'HR / Recruiter', 'Admin']) {
      expect(hasText(root, portal)).toBe(true);
    }

    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Student login' }).props.onPress();
    });
    const identifier = root.findByProps({ accessibilityLabel: 'USN / ID *' });
    const password = root.findByProps({ accessibilityLabel: 'Password *' });
    act(() => identifier.props.onChangeText('  1GA-USER  '));
    act(() => password.props.onChangeText('correct horse battery staple'));
    await act(async () => {
      pressButton(root, 'Sign In');
      await Promise.resolve();
    });

    expect(mockSignIn).toHaveBeenCalledWith({
      identifier: '1GA-USER',
      password: 'correct horse battery staple',
      portalMode: 'student',
      selectedRole: 'student',
      rememberMe: false,
    });
  });

  test('presents the seven Placement Cell roles and all HOD departments', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(<LoginScreen />);
    });
    const root = renderer!.root;
    expect(hasText(root, 'HR / Recruiter')).toBe(true);
    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Placement Cell login' }).props.onPress();
    });
    for (const role of [
      'PCC (PO)',
      'FPC (Faculty)',
      'SPC (Student)',
      'HOD',
      'Placement Dean',
      'Principal',
      'Management',
    ]) {
      expect(hasText(root, role)).toBe(true);
    }

    await act(async () => {
      pressButton(root, 'HOD');
    });
    await act(async () => {
      root.findByProps({
        accessibilityLabel: 'Select department. Current department CSE',
      }).props.onPress();
    });
    expect(hasText(root, 'M.Tech')).toBe(true);
    expect(hasText(root, 'CS-AIML')).toBe(true);
  });

  test('toggles password visibility and opens the reset-code form', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(<LoginScreen />);
    });
    const root = renderer!.root;
    expect(root.findByProps({ accessibilityLabel: 'Password *' }).props.secureTextEntry).toBe(true);

    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Show password' }).props.onPress();
    });
    expect(root.findByProps({ accessibilityLabel: 'Password *' }).props.secureTextEntry).toBe(false);

    await act(async () => {
      pressButton(root, 'Forgot Password?');
    });
    expect(hasText(root, 'Reset Password')).toBe(true);
    const resetIdentifier = root.findByProps({
      accessibilityLabel: 'Registered ID / USN / Email',
    });
    act(() => resetIdentifier.props.onChangeText('1GA-USER'));
    await act(async () => {
      pressButton(root, 'Request OTP');
      await Promise.resolve();
    });
    expect(mockAuthApi.requestPasswordReset).toHaveBeenCalledWith('1GA-USER');
    expect(
      root.findAllByType(TextInput).some(
        (input) => input.props.accessibilityLabel === 'Enter 6-digit OTP',
      ),
    ).toBe(true);
    act(() =>
      root
        .findByProps({ accessibilityLabel: 'Enter 6-digit OTP' })
        .props.onChangeText('123456'),
    );
    act(() =>
      root
        .findByProps({ accessibilityLabel: 'New Password' })
        .props.onChangeText('new secure passphrase'),
    );
    act(() =>
      root
        .findByProps({ accessibilityLabel: 'Confirm New Password' })
        .props.onChangeText('new secure passphrase'),
    );
    await act(async () => {
      pressButton(root, 'Reset Password');
      await Promise.resolve();
    });
    expect(mockAuthApi.completePasswordReset).toHaveBeenCalledWith({
      identifier: '1GA-USER',
      code: '123456',
      newPassword: 'new secure passphrase',
    });
    expect(
      root.findAllByType(TextInput).some(
        (input) => input.props.accessibilityLabel === 'Enter 6-digit OTP',
      ),
    ).toBe(false);
  });

  test('starts server-backed student registration with both contact verification channels', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(<LoginScreen />);
    });
    const root = renderer!.root;
    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Create a student account' }).props.onPress();
    });
    expect(hasText(root, 'Student account registration')).toBe(true);
    for (const field of [
      'Student name *',
      'USN *',
      'Personal email *',
      'College email *',
      'Phone number *',
      'Degree *',
      'Batch year *',
      'Semester *',
      'Password *',
      'Confirm password *',
    ]) {
      expect(root.findAllByProps({ accessibilityLabel: field }).length).toBeGreaterThan(0);
    }

    const values: Record<string, string> = {
      'Student name *': 'Test Student',
      'USN *': '1GA23CS001',
      'Personal email *': 'student@example.com',
      'College email *': 'student@college.edu',
      'Phone number *': '+919876543210',
      'Degree *': 'BE',
      'Batch year *': '2027',
      'Semester *': '6',
      'Password *': 'secure-passphrase-1',
      'Confirm password *': 'secure-passphrase-1',
    };
    for (const [label, value] of Object.entries(values)) {
      const field = root.findAllByProps({ accessibilityLabel: label }).slice(-1)[0];
      act(() => field.props.onChangeText(value));
    }
    await act(async () => {
      pressButton(root, 'Create account and send verification codes');
      await Promise.resolve();
    });

    expect(mockAuthApi.startStudentRegistration).toHaveBeenCalledWith({
      fullName: 'Test Student',
      usn: '1GA23CS001',
      personalEmail: 'student@example.com',
      collegeEmail: 'student@college.edu',
      phone: '+919876543210',
      department: 'CSE',
      degree: 'BE',
      batch: '2027',
      semester: '6',
      password: 'secure-passphrase-1',
      confirmPassword: 'secure-passphrase-1',
    });
    expect(hasText(root, 'Verify your college email and phone')).toBe(true);
    expect(root.findByProps({ accessibilityLabel: 'College email OTP' })).toBeTruthy();
    expect(root.findByProps({ accessibilityLabel: 'Phone number OTP' })).toBeTruthy();
  });
});
