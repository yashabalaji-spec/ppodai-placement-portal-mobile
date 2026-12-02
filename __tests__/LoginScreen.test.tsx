import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { LoginScreen } from '../src/screens/auth/LoginScreen';
import type { RootStackParamList } from '../src/types/navigation';

const mockSignIn = jest.fn();

jest.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({ signIn: mockSignIn, logoutNotice: null }),
}));

jest.mock('../src/auth/AuthApi', () => ({
  authApi: {
    startStudentRegistration: jest.fn(),
    verifyStudentRegistrationEmail: jest.fn(),
    verifyStudentRegistrationPhone: jest.fn(),
    resendStudentRegistrationCode: jest.fn(),
  },
}));

const mockAuthApi = jest.requireMock('../src/auth/AuthApi').authApi as {
  startStudentRegistration: jest.Mock;
  verifyStudentRegistrationEmail: jest.Mock;
  verifyStudentRegistrationPhone: jest.Mock;
  resendStudentRegistrationCode: jest.Mock;
};

type LoginProps = NativeStackScreenProps<RootStackParamList, 'Login'>;
const navigation = { navigate: jest.fn() } as unknown as LoginProps['navigation'];
const route = { key: 'Login', name: 'Login', params: undefined } as LoginProps['route'];

function renderLogin() {
  return ReactTestRenderer.create(
    <LoginScreen navigation={navigation} route={route} />,
  );
}

describe('mobile login and student registration', () => {
  beforeEach(() => {
    mockSignIn.mockReset();
    mockSignIn.mockResolvedValue(undefined);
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

  it.each([
    ['student USN', '1GA23CS001'],
    ['registered email', 'student@gat.ac.in'],
    ['staff login ID', 'PCC-CSE'],
  ])('submits a %s without role selection', async (_kind, identifier) => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = renderLogin();
    });
    const root = renderer!.root;
    act(() => {
      root.findByProps({ accessibilityLabel: 'Login ID / USN / Email' })
        .props.onChangeText(identifier);
      root.findByProps({ accessibilityLabel: 'Password' })
        .props.onChangeText('secure-password');
    });
    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Sign in' }).props.onPress();
      await Promise.resolve();
    });
    expect(mockSignIn).toHaveBeenCalledWith({
      identifier,
      password: 'secure-password',
      rememberMe: false,
    });
  });

  it('opens password recovery from the login screen', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = renderLogin();
    });
    await act(async () => {
      renderer!.root.findByProps({ accessibilityLabel: 'Forgot password?' }).props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('ForgotPassword');
  });

  it('validates missing credentials and displays authentication errors', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = renderLogin();
    });
    const root = renderer!.root;
    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Sign in' }).props.onPress();
      await Promise.resolve();
    });
    expect(mockSignIn).not.toHaveBeenCalled();
    expect(root.findAllByType(Text).some(item =>
      item.props.children === 'Enter your login ID or email and password.',
    )).toBe(true);

    mockSignIn.mockRejectedValueOnce(new Error('Invalid ID or password.'));
    act(() => {
      root.findByProps({ accessibilityLabel: 'Login ID / USN / Email' })
        .props.onChangeText('STAFF-001');
      root.findByProps({ accessibilityLabel: 'Password' })
        .props.onChangeText('incorrect-password');
    });
    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Sign in' }).props.onPress();
      await Promise.resolve();
    });
    expect(root.findAllByType(Text).some(item =>
      item.props.children === 'Invalid ID or password.',
    )).toBe(true);
  });

  it('remembers the session choice and supports password visibility', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = renderLogin();
    });
    const root = renderer!.root;
    expect(root.findByProps({ accessibilityLabel: 'Password' }).props.secureTextEntry).toBe(true);
    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Show' }).props.onPress();
    });
    expect(root.findByProps({ accessibilityLabel: 'Password' }).props.secureTextEntry).toBe(false);
    act(() => {
      root.findByProps({ accessibilityRole: 'checkbox' }).props.onPress();
      root.findByProps({ accessibilityLabel: 'Login ID / USN / Email' })
        .props.onChangeText('STAFF-001');
      root.findByProps({ accessibilityLabel: 'Password' })
        .props.onChangeText('secure-password');
    });
    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Sign in' }).props.onPress();
      await Promise.resolve();
    });
    expect(mockSignIn).toHaveBeenCalledWith({
      identifier: 'STAFF-001',
      password: 'secure-password',
      rememberMe: true,
    });
  });

  it('blocks duplicate login submissions while a request is pending', async () => {
    let resolveSignIn: (() => void) | undefined;
    mockSignIn.mockImplementationOnce(
      () => new Promise<void>(resolve => { resolveSignIn = resolve; }),
    );
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = renderLogin();
    });
    const root = renderer!.root;
    act(() => {
      root.findByProps({ accessibilityLabel: 'Login ID / USN / Email' })
        .props.onChangeText('STAFF-001');
      root.findByProps({ accessibilityLabel: 'Password' })
        .props.onChangeText('secure-password');
    });
    await act(async () => {
      const signInButton = root.findByProps({ accessibilityLabel: 'Sign in' });
      signInButton.props.onPress();
      signInButton.props.onPress();
      await Promise.resolve();
    });
    expect(mockSignIn).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveSignIn?.();
      await Promise.resolve();
    });
  });

  it('requires both email and phone verification before account activation', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = renderLogin();
    });
    const root = renderer!.root;
    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Create a student account' }).props.onPress();
    });

    const fields: Record<string, string> = {
      'Student name *': 'Test Student',
      'USN *': '1GA23CS001',
      'Personal email *': 'student@example.com',
      'College email *': 'student@gat.ac.in',
      'Phone number *': '+919876543210',
      'Degree *': 'BE',
      'Batch year *': '2027',
      'Semester *': '7',
      'Password *': 'secure-password-2027',
      'Confirm password *': 'secure-password-2027',
    };
    act(() => {
      Object.entries(fields).forEach(([label, value]) => {
        root.findByProps({ accessibilityLabel: label }).props.onChangeText(value);
      });
    });
    await act(async () => {
      root.findByProps({
        accessibilityLabel: 'Create account and send verification codes',
      }).props.onPress();
      await Promise.resolve();
    });
    expect(mockAuthApi.startStudentRegistration).toHaveBeenCalledTimes(1);

    act(() => {
      root.findByProps({ accessibilityLabel: 'College email OTP' })
        .props.onChangeText('123456');
    });
    mockAuthApi.verifyStudentRegistrationEmail.mockResolvedValue({
      emailVerified: true,
      phoneVerified: false,
      activated: false,
    });
    await act(async () => {
      root.findAllByProps({ accessibilityLabel: 'Verify' })[0].props.onPress();
      await Promise.resolve();
    });
    expect(mockAuthApi.verifyStudentRegistrationEmail).toHaveBeenCalledWith(
      '4a8607e1-2db1-4320-bc9f-655933a7ac01',
      '123456',
    );

    act(() => {
      root.findByProps({ accessibilityLabel: 'Phone number OTP' })
        .props.onChangeText('654321');
    });
    mockAuthApi.verifyStudentRegistrationPhone.mockResolvedValue({
      emailVerified: true,
      phoneVerified: true,
      activated: true,
      identifier: '1GA23CS001',
    });
    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Verify' }).props.onPress();
      await Promise.resolve();
    });
    expect(mockAuthApi.verifyStudentRegistrationPhone).toHaveBeenCalledWith(
      '4a8607e1-2db1-4320-bc9f-655933a7ac01',
      '654321',
    );
    expect(root.findAllByType(Text).some(
      (item: ReactTestRenderer.ReactTestInstance) =>
        item.props.children === 'Account activated',
    )).toBe(true);
  });
});
