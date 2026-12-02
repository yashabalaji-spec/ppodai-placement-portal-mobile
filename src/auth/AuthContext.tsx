import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { ApiError } from '../api/ApiError';
import { authApi } from './AuthApi';
import { secureSessionStore } from './secureSessionStore';
import type { AuthTokens, AuthUser } from './types';
import {
  DEMO_ACCOUNT_PASSWORD,
  findLocalDemoAccount,
} from '../demo/demoAccounts';

type AuthStatus =
  | 'restoring'
  | 'restore-error'
  | 'signed-out'
  | 'signed-in';

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  accessToken: string | null;
  isDemoSession: boolean;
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
  const [isDemoSession, setIsDemoSession] = useState(false);
  const [logoutNotice, setLogoutNotice] = useState<string | null>(null);
  const [accessTokenExpiresAt, setAccessTokenExpiresAt] = useState<number | null>(null);
  const refreshPromiseRef = useRef<Promise<void> | null>(null);

  const refreshActiveSession = useCallback((): Promise<void> => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    const operation = (async () => {
      const refreshToken = await secureSessionStore.readRefreshToken();
      if (!refreshToken) {
        setUser(null);
        setAccessToken(null);
        setIsDemoSession(false);
        setAccessTokenExpiresAt(null);
        setStatus('signed-out');
        return;
      }

      let tokens: AuthTokens;
      try {
        tokens = await authApi.refresh(refreshToken);
      } catch (error) {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
          let cleanupFailed = false;
          try {
            await secureSessionStore.clear();
          } catch {
            cleanupFailed = true;
          }
          setUser(null);
          setAccessToken(null);
          setIsDemoSession(false);
          setAccessTokenExpiresAt(null);
          setLogoutNotice(
            cleanupFailed
              ? 'Your session expired, but its saved credential could not be cleared.'
              : 'Your session expired. Sign in again.',
          );
          setStatus('signed-out');
        }
        throw error;
      }

      try {
        await secureSessionStore.writeRefreshToken(tokens.refreshToken);
      } catch {
        let sessionCleanupFailed = false;
        try {
          await authApi.logout(tokens.refreshToken);
        } catch {
          sessionCleanupFailed = true;
        }
        try {
          await secureSessionStore.clear();
        } catch {
          sessionCleanupFailed = true;
        }
        setUser(null);
        setAccessToken(null);
        setIsDemoSession(false);
        setAccessTokenExpiresAt(null);
        setStatus('signed-out');
        setLogoutNotice(
          sessionCleanupFailed
            ? 'The session could not be stored securely or fully revoked. Sign in again.'
            : 'The session could not be stored securely. Sign in again.',
        );
        throw new Error('The rotated session could not be stored securely.');
      }

      setUser(tokens.user);
      setAccessToken(tokens.accessToken);
      setIsDemoSession(false);
      setAccessTokenExpiresAt(Date.now() + tokens.expiresIn * 1000);
      setLogoutNotice(null);
      setStatus('signed-in');
    })();

    refreshPromiseRef.current = operation;
    operation.then(
      () => {
        if (refreshPromiseRef.current === operation) {
          refreshPromiseRef.current = null;
        }
      },
      () => {
        if (refreshPromiseRef.current === operation) {
          refreshPromiseRef.current = null;
        }
      },
    );
    return operation;
  }, []);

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
      setIsDemoSession(false);
      setAccessTokenExpiresAt(null);
      setStatus('signed-out');
      return;
    }

    try {
      const tokens = await authApi.refresh(refreshToken);
      await secureSessionStore.writeRefreshToken(tokens.refreshToken);
      const authenticatedUser = await authApi.currentUser(tokens.accessToken);
      setUser(authenticatedUser);
      setAccessToken(tokens.accessToken);
      setIsDemoSession(false);
      setAccessTokenExpiresAt(Date.now() + tokens.expiresIn * 1000);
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
        setIsDemoSession(false);
        setAccessTokenExpiresAt(null);
        setStatus('signed-out');
        return;
      }
      setAccessTokenExpiresAt(null);
      setStatus('restore-error');
    }
  }, []);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  const signIn = useCallback(
    async (input: {
      identifier: string;
      password: string;
      rememberMe: boolean;
    }) => {
      const demoAccount = __DEV__ ? findLocalDemoAccount(input.identifier) : undefined;
      if (demoAccount) {
        if (input.password !== DEMO_ACCOUNT_PASSWORD) {
          throw new Error('The local demo password is incorrect.');
        }
        setUser(demoAccount.user);
        setAccessToken(null);
        setAccessTokenExpiresAt(null);
        setIsDemoSession(true);
        setLogoutNotice(null);
        setStatus('signed-in');
        return;
      }

      const tokens = await authApi.login(input);
      try {
        await secureSessionStore.writeRefreshToken(tokens.refreshToken);
        const authenticatedUser = await authApi.currentUser(tokens.accessToken);
        setUser(authenticatedUser);
        setAccessToken(tokens.accessToken);
        setAccessTokenExpiresAt(Date.now() + tokens.expiresIn * 1000);
        setIsDemoSession(false);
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
    if (isDemoSession) {
      setUser(null);
      setAccessToken(null);
      setAccessTokenExpiresAt(null);
      setIsDemoSession(false);
      setLogoutNotice(null);
      setStatus('signed-out');
      return;
    }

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
    setIsDemoSession(false);
    setAccessTokenExpiresAt(null);
    setLogoutNotice(notice);
    setStatus('signed-out');
  }, [isDemoSession]);

  useEffect(() => {
    if (status !== 'signed-in' || accessTokenExpiresAt === null) {
      return undefined;
    }

    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const renew = () => {
      if (!active) return;
      refreshActiveSession().catch(error => {
        if (
          !active ||
          (error instanceof ApiError && error.status >= 400 && error.status < 500)
        ) {
          return;
        }
        setLogoutNotice('Session renewal is temporarily unavailable; retrying.');
        timer = setTimeout(renew, 30_000);
      });
    };

    const refreshDelay = Math.max(0, accessTokenExpiresAt - Date.now() - 60_000);
    timer = setTimeout(renew, refreshDelay);
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'active' && Date.now() >= accessTokenExpiresAt - 60_000) {
        clearTimeout(timer);
        renew();
      }
    });

    return () => {
      active = false;
      clearTimeout(timer);
      subscription.remove();
    };
  }, [accessTokenExpiresAt, refreshActiveSession, status]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      accessToken,
      isDemoSession,
      logoutNotice,
      signIn,
      signOut,
      retrySessionRestore: restoreSession,
    }),
    [accessToken, isDemoSession, logoutNotice, restoreSession, signIn, signOut, status, user],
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
