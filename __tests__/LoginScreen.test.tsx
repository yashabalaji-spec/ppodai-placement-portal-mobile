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

  it('submits the assigned credentials and opens password recovery', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = renderLogin();
    });
    const root = renderer!.root;
    act(() => {
      root.findByProps({ accessibilityLabel: 'Login ID or email' })
        .props.onChangeText('1GA23CS001');
      root.findByProps({ accessibilityLabel: 'Password' })
        .props.onChangeText('secure-password');
    });
    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Sign in' }).props.onPress();
      await Promise.resolve();
    });
    expect(mockSignIn).toHaveBeenCalledWith({
      identifier: '1GA23CS001',
      password: 'secure-password',
      rememberMe: false,
    });

    await act(async () => {
      root.findByProps({ accessibilityLabel: 'Forgot password?' }).props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('ForgotPassword');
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
