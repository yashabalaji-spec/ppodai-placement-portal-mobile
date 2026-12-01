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
  },
}));

const mockUseAuth = jest.requireMock('../src/contexts/AuthContext').useAuth as jest.Mock;
const mockAuthApi = jest.requireMock('../src/services/authApi').authApi as {
  requestPasswordReset: jest.Mock;
  completePasswordReset: jest.Mock;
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

  test('opens the clearly labelled mock student registration workflow', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(<LoginScreen />);
    });
    const root = renderer!.root;
    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Create a student account' }).props.onPress();
    });
    expect(hasText(root, 'Student account registration')).toBe(true);
    expect(hasText(root, 'Development mock workflow · no account login is created')).toBe(true);
    expect(root.findByProps({ accessibilityLabel: 'Student name *' })).toBeTruthy();
  });
});
