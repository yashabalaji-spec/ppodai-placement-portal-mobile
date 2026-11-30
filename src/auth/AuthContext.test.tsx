import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import { ApiError } from '../api/ApiError';
import { AuthProvider, useAuth } from './AuthContext';
import { authApi } from './AuthApi';
import { secureSessionStore } from './secureSessionStore';

jest.mock('./AuthApi', () => ({
  authApi: {
    login: jest.fn(),
    refresh: jest.fn(),
    currentUser: jest.fn(),
    logout: jest.fn(),
    requestPasswordReset: jest.fn(),
    completePasswordReset: jest.fn(),
  },
}));

jest.mock('./secureSessionStore', () => ({
  secureSessionStore: {
    readRefreshToken: jest.fn(),
    writeRefreshToken: jest.fn(),
    clear: jest.fn(),
  },
}));

const user = {
  id: 'user-id',
  identifier: 'ADMIN-01',
  email: 'admin@example.invalid',
  displayName: 'Admin',
  role: 'admin' as const,
  departmentCodes: [],
  permissions: ['auth:read:self' as const],
};

function AuthStatusProbe() {
  const { status, user: authenticatedUser } = useAuth();
  return (
    <Text>
      {authenticatedUser ? `${status}:${authenticatedUser.role}` : status}
    </Text>
  );
}

function SignInProbe() {
  const { signIn, status, user: authenticatedUser } = useAuth();
  return (
    <Text
      onPress={() =>
        signIn({
          identifier: 'ADMIN-01',
          password: 'never-store-this-password',
          rememberMe: true,
        })
      }
    >
      {authenticatedUser ? `${status}:${authenticatedUser.role}` : status}
    </Text>
  );
}

describe('AuthProvider session restoration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(secureSessionStore.readRefreshToken).mockResolvedValue('stored-refresh');
    jest.mocked(secureSessionStore.writeRefreshToken).mockResolvedValue(undefined);
    jest.mocked(secureSessionStore.clear).mockResolvedValue(undefined);
  });

  it('rotates a secure refresh token and restores the server-assigned role', async () => {
    jest.mocked(authApi.refresh).mockResolvedValue({
      accessToken: 'access-rotated',
      refreshToken: 'refresh-rotated',
      expiresIn: 900,
      user,
    });
    jest.mocked(authApi.currentUser).mockResolvedValue(user);
    let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <AuthProvider>
          <AuthStatusProbe />
        </AuthProvider>,
      );
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });

    expect(renderer?.root.findByProps({ children: 'signed-in:admin' })).toBeTruthy();
    expect(authApi.refresh).toHaveBeenCalledWith('stored-refresh');
    expect(secureSessionStore.writeRefreshToken).toHaveBeenCalledWith('refresh-rotated');
    expect(authApi.currentUser).toHaveBeenCalledWith('access-rotated');
  });

  it('clears a revoked refresh token and returns to signed out', async () => {
    jest
      .mocked(authApi.refresh)
      .mockRejectedValue(new ApiError(401, 'refresh_invalid', 'Session expired.'));
    let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <AuthProvider>
          <AuthStatusProbe />
        </AuthProvider>,
      );
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });

    expect(renderer?.root.findByProps({ children: 'signed-out' })).toBeTruthy();
    expect(secureSessionStore.clear).toHaveBeenCalledTimes(1);
  });

  it('preserves the secure token and offers retry after a network failure', async () => {
    jest
      .mocked(authApi.refresh)
      .mockRejectedValue(new ApiError(0, 'network_error', 'Unable to connect.'));
    let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <AuthProvider>
          <AuthStatusProbe />
        </AuthProvider>,
      );
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });

    expect(renderer?.root.findByProps({ children: 'restore-error' })).toBeTruthy();
    expect(secureSessionStore.clear).not.toHaveBeenCalled();
  });

  it('stores the rotated session token securely and signs in with the server user', async () => {
    jest.mocked(secureSessionStore.readRefreshToken).mockResolvedValue(null);
    jest.mocked(authApi.login).mockResolvedValue({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresIn: 900,
      user,
    });
    jest.mocked(authApi.currentUser).mockResolvedValue(user);
    let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <AuthProvider>
          <SignInProbe />
        </AuthProvider>,
      );
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
    await ReactTestRenderer.act(async () => {
      await renderer?.root.findByProps({ children: 'signed-out' }).props.onPress();
    });

    expect(renderer?.root.findByProps({ children: 'signed-in:admin' })).toBeTruthy();
    expect(authApi.login).toHaveBeenCalledWith({
      identifier: 'ADMIN-01',
      password: 'never-store-this-password',
      rememberMe: true,
    });
    expect(secureSessionStore.writeRefreshToken).toHaveBeenCalledWith('refresh-token');
    expect(secureSessionStore.writeRefreshToken).not.toHaveBeenCalledWith(
      'never-store-this-password',
    );
    expect(authApi.currentUser).toHaveBeenCalledWith('access-token');
  });
});
