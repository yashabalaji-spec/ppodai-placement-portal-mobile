import * as Keychain from 'react-native-keychain';
import {
  AppState,
  type AppStateStatus,
} from 'react-native';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { authApi, AuthApiError } from '../services/authApi';
import type { LoginInput, SessionTokens } from '../types/auth';

const KEYCHAIN_SERVICE = 'com.gatppodaimobile.auth.refresh-token';
const REFRESH_EARLY_MS = 8 * 60 * 1000;
const RETRY_DELAY_MS = 30 * 1000;

type AuthStatus = 'restoring' | 'signedOut' | 'signedIn';

type AuthContextValue = {
  session: Omit<SessionTokens, 'refreshToken'> | null;
  status: AuthStatus;
  restoreError: string | null;
  sessionError: string | null;
  signIn: (input: LoginInput) => Promise<void>;
  signOut: () => Promise<void>;
  retryRestore: () => Promise<void>;
  retrySession: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof AuthApiError && error.status === 401;
}

async function storeRefreshToken(token: string): Promise<void> {
  const result = await Keychain.setGenericPassword(
    'refresh-token',
    token,
    {
      service: KEYCHAIN_SERVICE,
      accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    },
  );
  if (!result) {
    throw new Error('The secure credential store refused the session token.');
  }
}

async function clearStoredRefreshToken(): Promise<void> {
  await Keychain.resetGenericPassword({ service: KEYCHAIN_SERVICE });
}

function withoutRefreshToken(
  tokens: SessionTokens,
): Omit<SessionTokens, 'refreshToken'> {
  return {
    accessToken: tokens.accessToken,
    expiresIn: tokens.expiresIn,
    user: tokens.user,
  };
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<
    Omit<SessionTokens, 'refreshToken'> | null
  >(null);
  const [status, setStatus] = useState<AuthStatus>('restoring');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const refreshPromiseRef = useRef<Promise<void> | null>(null);
  const refreshedAtRef = useRef(0);

  const restore = useCallback(async () => {
    setStatus('restoring');
    setRestoreError(null);
    try {
      const saved = await Keychain.getGenericPassword({
        service: KEYCHAIN_SERVICE,
      });
      if (!saved) {
        refreshTokenRef.current = null;
        setSession(null);
        setStatus('signedOut');
        return;
      }

      refreshTokenRef.current = saved.password;
      const refreshed = await authApi.refresh(saved.password);
      await storeRefreshToken(refreshed.refreshToken);
      refreshTokenRef.current = refreshed.refreshToken;
      refreshedAtRef.current = Date.now();
      setSession(withoutRefreshToken(refreshed));
      setSessionError(null);
      setStatus('signedIn');
    } catch (error) {
      let cleanupError: string | null = null;
      if (isUnauthorized(error)) {
        try {
          await clearStoredRefreshToken();
        } catch {
          cleanupError =
            'The saved session expired, but its local credential could not be cleared.';
        }
        refreshTokenRef.current = null;
      }
      setSession(null);
      setStatus('signedOut');
      setRestoreError(
        cleanupError ??
          (isUnauthorized(error)
            ? null
            : messageFrom(error, 'Could not restore the previous session.')),
      );
    }
  }, []);

  const signIn = useCallback(async (input: LoginInput) => {
    setRestoreError(null);
    setSessionError(null);
    const tokens = await authApi.login(input);
    try {
      await storeRefreshToken(tokens.refreshToken);
    } catch {
      let serverSessionRevoked = true;
      try {
        await authApi.logout(tokens.refreshToken);
      } catch {
        serverSessionRevoked = false;
      }
      throw new Error(
        serverSessionRevoked
          ? 'Sign-in was stopped because secure session storage is unavailable.'
          : 'Sign-in was stopped because secure storage is unavailable; the server session could not be revoked and will expire automatically.',
      );
    }
    refreshTokenRef.current = tokens.refreshToken;
    refreshedAtRef.current = Date.now();
    setSession(withoutRefreshToken(tokens));
    setStatus('signedIn');
  }, []);

  const refreshSession = useCallback((): Promise<void> => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }
    const currentRefreshToken = refreshTokenRef.current;
    if (!currentRefreshToken) {
      return Promise.reject(
        new Error('No stored session is available to refresh.'),
      );
    }

    const refreshPromise = (async () => {
      try {
        const refreshed = await authApi.refresh(currentRefreshToken);
        await storeRefreshToken(refreshed.refreshToken);
        refreshTokenRef.current = refreshed.refreshToken;
        refreshedAtRef.current = Date.now();
        setSession(withoutRefreshToken(refreshed));
        setSessionError(null);
        setStatus('signedIn');
      } catch (error) {
        if (isUnauthorized(error)) {
          refreshTokenRef.current = null;
          setSession(null);
          setStatus('signedOut');
          try {
            await clearStoredRefreshToken();
          } catch {
            setSessionError(
              'The server session expired, but the saved credential could not be removed from this device.',
            );
          }
        } else {
          setSessionError(
            messageFrom(error, 'Could not renew your session.'),
          );
        }
        throw error;
      }
    })();

    refreshPromiseRef.current = refreshPromise;
    refreshPromise.then(
      () => {
        if (refreshPromiseRef.current === refreshPromise) {
          refreshPromiseRef.current = null;
        }
      },
      () => {
        if (refreshPromiseRef.current === refreshPromise) {
          refreshPromiseRef.current = null;
        }
      },
    );
    return refreshPromise;
  }, []);

  const signOut = useCallback(async () => {
    const refreshToken = refreshTokenRef.current;
    if (refreshToken) {
      await authApi.logout(refreshToken);
    }
    refreshTokenRef.current = null;
    setSession(null);
    setStatus('signedOut');
    setSessionError(null);
    await clearStoredRefreshToken();
  }, []);

  useEffect(() => {
    restore().catch((error: unknown) => {
      setSession(null);
      setStatus('signedOut');
      setRestoreError(
        messageFrom(error, 'Could not restore the previous session.'),
      );
    });
  }, [restore]);

  useEffect(() => {
    if (!session) {
      return undefined;
    }

    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const renew = async () => {
      if (!active) {
        return;
      }
      try {
        await refreshSession();
      } catch (error) {
        if (active && !isUnauthorized(error)) {
          timer = setTimeout(() => {
            renew();
          }, RETRY_DELAY_MS);
        }
      }
    };

    timer = setTimeout(() => {
      renew();
    }, REFRESH_EARLY_MS);

    const onAppStateChange = (nextState: AppStateStatus) => {
      if (
        nextState === 'active' &&
        Date.now() - refreshedAtRef.current >= REFRESH_EARLY_MS
      ) {
        clearTimeout(timer);
        renew();
      }
    };
    const subscription = AppState.addEventListener('change', onAppStateChange);

    return () => {
      active = false;
      clearTimeout(timer);
      subscription.remove();
    };
  }, [refreshSession, session]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      status,
      restoreError,
      sessionError,
      signIn,
      signOut,
      retryRestore: restore,
      retrySession: refreshSession,
    }),
    [
      refreshSession,
      restore,
      restoreError,
      session,
      sessionError,
      signIn,
      signOut,
      status,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth must be used within AuthProvider.');
  }
  return value;
}
