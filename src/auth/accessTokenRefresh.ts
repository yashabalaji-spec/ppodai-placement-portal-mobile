import { ApiError } from '../api/ApiError';

type AccessTokenRefresher = (failedAccessToken: string) => Promise<string>;

let refresher: AccessTokenRefresher | null = null;
let refreshInFlight: Promise<string> | null = null;
let lastRefresh: { failedToken: string; accessToken: string; refreshedAt: number } | null = null;

export function registerAccessTokenRefresher(
  callback: AccessTokenRefresher,
): () => void {
  lastRefresh = null;
  refresher = callback;
  return () => {
    if (refresher === callback) {
      refresher = null;
    }
  };
}

export async function refreshAccessToken(failedAccessToken: string): Promise<string> {
  if (
    lastRefresh?.failedToken === failedAccessToken &&
    Date.now() - lastRefresh.refreshedAt < 30_000
  ) {
    return lastRefresh.accessToken;
  }
  if (refreshInFlight) {
    return refreshInFlight;
  }
  if (!refresher) {
    throw new ApiError(401, 'session_invalid', 'Session is invalid or expired. Sign in again.');
  }

  const callback = refresher;
  const pending = callback(failedAccessToken).then((accessToken) => {
    if (!accessToken || accessToken === failedAccessToken) {
      throw new ApiError(401, 'session_invalid', 'Session could not be refreshed. Sign in again.');
    }
    lastRefresh = {
      failedToken: failedAccessToken,
      accessToken,
      refreshedAt: Date.now(),
    };
    return accessToken;
  });
  refreshInFlight = pending;
  try {
    return await pending;
  } finally {
    if (refreshInFlight === pending) {
      refreshInFlight = null;
    }
  }
}
