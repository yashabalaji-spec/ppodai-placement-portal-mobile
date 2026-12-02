import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import { LoginScreen } from '../src/screens/auth/LoginScreen';

jest.mock('react-native-safe-area-context', () => {
  const ReactForMock = jest.requireActual('react');
  const actual = jest.requireActual('react-native-safe-area-context');
  return {
    ...actual,
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) =>
      ReactForMock.createElement(
        actual.SafeAreaInsetsContext.Provider,
        {
          value: {
            frame: { x: 0, y: 0, width: 1, height: 1 },
            insets: { top: 0, bottom: 0, left: 0, right: 0 },
          },
        },
        children,
      ),
    SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  };
});

jest.mock('react-native-config', () => ({
  __esModule: true,
  default: { API_BASE_URL: 'http://127.0.0.1:4000/api/v1' },
}));

jest.mock('../src/auth/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({
    status: 'signed-out',
    logoutNotice: null,
    signIn: jest.fn(),
  }),
}));

jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'unlocked' },
  getGenericPassword: jest.fn().mockResolvedValue(false),
  resetGenericPassword: jest.fn().mockResolvedValue(true),
  setGenericPassword: jest.fn().mockResolvedValue(true),
}));

test('renders the common login screen without offering role selection', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<App />);
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  });

  expect(renderer?.root.findAllByType(LoginScreen)).toHaveLength(1);
  expect(
    renderer?.root.findByProps({ accessibilityLabel: 'Login ID / USN / Email' }),
  ).toBeTruthy();
  expect(
    renderer?.root.findByProps({ accessibilityLabel: 'Password' }).props.secureTextEntry,
  ).toBe(true);
  const showPasswordButton = renderer?.root.findByProps({
    accessibilityLabel: 'Show',
  });
  await ReactTestRenderer.act(async () => {
    showPasswordButton?.props.onPress();
  });
  expect(
    renderer?.root.findByProps({ accessibilityLabel: 'Password' }).props.secureTextEntry,
  ).toBe(false);
  expect(renderer?.root.findAllByProps({ children: 'Admin' })).toHaveLength(0);
});
