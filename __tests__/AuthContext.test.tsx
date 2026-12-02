import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { AuthProvider, useAuth } from '../src/contexts/AuthContext';
import type { LoginInput, SessionTokens } from '../src/types/auth';

jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only' },
  getGenericPassword: jest.fn(),
  setGenericPassword: jest.fn(),
  resetGenericPassword: jest.fn(),
}));
jest.mock('../src/services/authApi', () => {
  const actual = jest.requireActual('../src/services/authApi');
  return {
    ...actual,
    authApi: {
      login: jest.fn(),
      refresh: jest.fn(),
      logout: jest.fn(),
    },
  };
});

const mockKeychain = jest.requireMock('react-native-keychain') as {
  getGenericPassword: jest.Mock;
  setGenericPassword: jest.Mock;
  resetGenericPassword: jest.Mock;
};
const mockAuthApi = jest.requireMock('../src/services/authApi').authApi as {
  login: jest.Mock;
  refresh: jest.Mock;
  logout: jest.Mock;
};

const loginInput: LoginInput = {
  identifier: 'student-id',
  password: 'a test password',
  portalMode: 'student',
  selectedRole: 'student',
  rememberMe: false,
};

const loginTokens: SessionTokens = {
  accessToken: 'access-token-test',
  refreshToken: 'refresh-token-test',
  expiresIn: 600,
  user: {
    id: 'user-id',
    identifier: 'student-id',
    displayName: 'Test Student',
    role: 'student',
    departmentCode: 'CSE',
  },
};

let latest: ReturnType<typeof useAuth> | null;
let activeRenderer: ReactTestRenderer.ReactTestRenderer | null = null;

function AuthProbe() {
  latest = useAuth();
  return <Text>{latest.status}</Text>;
}

async function renderAuthProvider(): Promise<ReactTestRenderer.ReactTestRenderer> {
  let renderer: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );
    await Promise.resolve();
  });
  activeRenderer = renderer!;
  return renderer!;
}

describe('secure mobile session handling', () => {
  beforeEach(() => {
    latest = null;
    mockKeychain.getGenericPassword.mockReset();
    mockKeychain.getGenericPassword.mockResolvedValue(false);
    mockKeychain.setGenericPassword.mockReset();
    mockKeychain.setGenericPassword.mockResolvedValue({ service: 'auth' });
    mockKeychain.resetGenericPassword.mockReset();
    mockKeychain.resetGenericPassword.mockResolvedValue(true);
    mockAuthApi.login.mockReset();
    mockAuthApi.refresh.mockReset();
    mockAuthApi.logout.mockReset();
  });

  afterEach(() => {
    if (activeRenderer) {
      act(() => activeRenderer?.unmount());
      activeRenderer = null;
    }
  });

  test('stores only the refresh token in Keychain and keeps access in memory', async () => {
    mockAuthApi.login.mockResolvedValue(loginTokens);
    await renderAuthProvider();

    await act(async () => {
      await latest!.signIn(loginInput);
    });

    expect(mockKeychain.setGenericPassword).toHaveBeenCalledWith(
      'refresh-token',
      'refresh-token-test',
      expect.objectContaining({
        accessible: 'device-only',
      }),
    );
    expect(latest?.session?.accessToken).toBe('access-token-test');
    expect(latest?.session).not.toHaveProperty('refreshToken');
  });

  test('rotates a saved refresh token at startup and revokes it on logout', async () => {
    mockKeychain.getGenericPassword.mockResolvedValue({
      username: 'refresh-token',
      password: 'old-refresh-token',
    });
    const refreshedTokens = {
      ...loginTokens,
      accessToken: 'refreshed-access-token',
      refreshToken: 'rotated-refresh-token',
    };
    mockAuthApi.refresh.mockResolvedValue(refreshedTokens);
    mockAuthApi.logout.mockResolvedValue(undefined);

    await renderAuthProvider();

    expect(latest?.status).toBe('signedIn');
    expect(mockKeychain.setGenericPassword).toHaveBeenCalledWith(
      'refresh-token',
      'rotated-refresh-token',
      expect.any(Object),
    );

    await act(async () => {
      await latest!.signOut();
    });

    expect(mockAuthApi.logout).toHaveBeenCalledWith('rotated-refresh-token');
    expect(mockKeychain.resetGenericPassword).toHaveBeenCalled();
    expect(latest?.status).toBe('signedOut');
  });
});
