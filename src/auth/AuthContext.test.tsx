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

const activeRenderers: ReactTestRenderer.ReactTestRenderer[] = [];

afterEach(() => {
  activeRenderers.splice(0).forEach(renderer => {
    ReactTestRenderer.act(() => renderer.unmount());
  });
});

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

function DemoSignInProbe() {
  const { signIn, signOut, status, user: authenticatedUser, isDemoSession } = useAuth();
  return (
    <Text
      onPress={() =>
        signIn({
          identifier: 'DEMO-ADMIN',
          password: 'DemoPass-2026',
          rememberMe: true,
        })
      }
      onLongPress={() => signOut()}
    >
      {authenticatedUser
        ? `${status}:${authenticatedUser.role}:${isDemoSession}`
        : status}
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
      activeRenderers.push(renderer);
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
      activeRenderers.push(renderer);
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
      activeRenderers.push(renderer);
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
      activeRenderers.push(renderer);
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

  it('keeps local demo sign-in and logout away from the production auth and secure stores', async () => {
    jest.mocked(secureSessionStore.readRefreshToken).mockResolvedValue(null);
    let demoRenderer: ReactTestRenderer.ReactTestRenderer | undefined;

    await ReactTestRenderer.act(async () => {
      demoRenderer = ReactTestRenderer.create(
        <AuthProvider>
          <DemoSignInProbe />
        </AuthProvider>,
      );
      activeRenderers.push(demoRenderer);
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
    await ReactTestRenderer.act(async () => {
      await demoRenderer?.root.findByProps({ children: 'signed-out' }).props.onPress();
    });

    expect(demoRenderer?.root.findByProps({ children: 'signed-in:admin:true' })).toBeTruthy();
    expect(authApi.login).not.toHaveBeenCalled();
    expect(secureSessionStore.writeRefreshToken).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => {
      await demoRenderer?.root.findByProps({ children: 'signed-in:admin:true' }).props.onLongPress();
    });

    expect(demoRenderer?.root.findByProps({ children: 'signed-out' })).toBeTruthy();
    expect(authApi.logout).not.toHaveBeenCalled();
    expect(secureSessionStore.clear).not.toHaveBeenCalled();
  });

  it('rotates the refresh token before the active access token expires', async () => {
    jest.useFakeTimers();
    try {
      let storedRefreshToken: string | null = null;
      jest.mocked(secureSessionStore.readRefreshToken).mockImplementation(
        async () => storedRefreshToken,
      );
      jest.mocked(secureSessionStore.writeRefreshToken).mockImplementation(
        async token => {
          storedRefreshToken = token;
        },
      );
      jest.mocked(authApi.login).mockResolvedValue({
        accessToken: 'access-initial',
        refreshToken: 'refresh-initial',
        expiresIn: 61,
        user,
      });
      jest.mocked(authApi.currentUser).mockResolvedValue(user);
      jest.mocked(authApi.refresh).mockResolvedValue({
        accessToken: 'access-renewed',
        refreshToken: 'refresh-renewed',
        expiresIn: 900,
        user,
      });
      let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(
          <AuthProvider>
            <SignInProbe />
          </AuthProvider>,
        );
        activeRenderers.push(renderer);
        await Promise.resolve();
      });
      await ReactTestRenderer.act(async () => {
        await renderer?.root.findByProps({ children: 'signed-out' }).props.onPress();
      });
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(1000);
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(authApi.refresh).toHaveBeenCalledWith('refresh-initial');
      expect(secureSessionStore.writeRefreshToken).toHaveBeenLastCalledWith(
        'refresh-renewed',
      );
      expect(renderer?.root.findByProps({ children: 'signed-in:admin' })).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
});
