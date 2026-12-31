import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { ApiError } from '../api/ApiError';
import { registerAccessTokenRefresher } from './accessTokenRefresh';
import { authApi } from './AuthApi';
import { secureSessionStore } from './secureSessionStore';
import type { AuthUser } from './types';

type AuthStatus =
  | 'restoring'
  | 'restore-error'
  | 'signed-out'
  | 'signed-in';

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  accessToken: string | null;
  logoutNotice: string | null;
  signIn: (input: {
    identifier: string;
    password: string;
    rememberMe: boolean;
  }) => Promise<void>;
  signOut: () => Promise<void>;
  retrySessionRestore: () => Promise<void>;
};

const Context = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: React.PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>('restoring');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [logoutNotice, setLogoutNotice] = useState<string | null>(null);

  const restoreSession = useCallback(async () => {
    setStatus('restoring');
    let refreshToken: string | null;
    try {
      refreshToken = await secureSessionStore.readRefreshToken();
    } catch {
      setStatus('restore-error');
      return;
    }

    if (!refreshToken) {
      setStatus('signed-out');
      return;
    }

    try {
      const tokens = await authApi.refresh(refreshToken);
      await secureSessionStore.writeRefreshToken(tokens.refreshToken);
      const authenticatedUser = await authApi.currentUser(tokens.accessToken);
      setUser(authenticatedUser);
      setAccessToken(tokens.accessToken);
      setLogoutNotice(null);
      setStatus('signed-in');
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        try {
          await secureSessionStore.clear();
        } catch {
          setStatus('restore-error');
          return;
        }
        setUser(null);
        setAccessToken(null);
        setStatus('signed-out');
        return;
      }
      setStatus('restore-error');
    }
  }, []);

  const refreshAccessTokenForRequest = useCallback(async (_failedAccessToken: string) => {
    const refreshToken = await secureSessionStore.readRefreshToken();
    if (!refreshToken) {
      throw new ApiError(401, 'session_invalid', 'Session is invalid or expired. Sign in again.');
    }
    try {
      const tokens = await authApi.refresh(refreshToken);
      await secureSessionStore.writeRefreshToken(tokens.refreshToken);
      setUser(tokens.user);
      setAccessToken(tokens.accessToken);
      setLogoutNotice(null);
      setStatus('signed-in');
      return tokens.accessToken;
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        await secureSessionStore.clear();
        setUser(null);
        setAccessToken(null);
        setStatus('signed-out');
      }
      throw error;
    }
  }, []);

  useEffect(
    () => registerAccessTokenRefresher(refreshAccessTokenForRequest),
    [refreshAccessTokenForRequest],
  );

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  const signIn = useCallback(
    async (input: {
      identifier: string;
      password: string;
      rememberMe: boolean;
    }) => {
      const tokens = await authApi.login(input);
      try {
        await secureSessionStore.writeRefreshToken(tokens.refreshToken);
        const authenticatedUser = await authApi.currentUser(tokens.accessToken);
        setUser(authenticatedUser);
        setAccessToken(tokens.accessToken);
        setLogoutNotice(null);
        setStatus('signed-in');
      } catch (error) {
        let cleanupFailed = false;
        try {
          await authApi.logout(tokens.refreshToken);
        } catch {
          cleanupFailed = true;
        }
        try {
          await secureSessionStore.clear();
        } catch {
          cleanupFailed = true;
        }
        if (cleanupFailed) {
          throw new Error(
            'Sign in could not be completed or safely cleaned up. Please retry.',
          );
        }
        throw error;
      }
    },
    [],
  );

  const signOut = useCallback(async () => {
    let refreshToken: string | null = null;
    let notice: string | null = null;
    try {
      refreshToken = await secureSessionStore.readRefreshToken();
    } catch {
      notice = 'Could not read the secure session. The server session may remain active until it expires.';
    }
    if (refreshToken) {
      try {
        await authApi.logout(refreshToken);
      } catch {
        notice =
          'Signed out on this device, but the server could not confirm session revocation.';
      }
    }
    try {
      await secureSessionStore.clear();
    } catch {
      notice =
        'Could not clear the secure session store. Please reopen the app and retry logout.';
    }
    setUser(null);
    setAccessToken(null);
    setLogoutNotice(notice);
    setStatus('signed-out');
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      accessToken,
      logoutNotice,
      signIn,
      signOut,
      retrySessionRestore: restoreSession,
    }),
    [accessToken, logoutNotice, restoreSession, signIn, signOut, status, user],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(Context);
  if (!value) {
    throw new Error('useAuth must be used within AuthProvider.');
  }
  return value;
}
