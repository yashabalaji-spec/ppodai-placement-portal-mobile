import { getApiBaseUrl } from '../config/api';
import { ROLES } from '../types/auth';
import type { AuthUser, LoginInput, Role, SessionTokens } from '../types/auth';

export class AuthApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AuthApiError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseUser(value: unknown): AuthUser {
  if (!isRecord(value)) {
    throw new Error('The authentication server returned an invalid account.');
  }
  const { id, identifier, displayName, role, departmentCode } = value;
  if (
    typeof id !== 'string' ||
    typeof identifier !== 'string' ||
    typeof displayName !== 'string' ||
    typeof role !== 'string' ||
    !ROLES.includes(role as Role) ||
    !(typeof departmentCode === 'string' || departmentCode === null)
  ) {
    throw new Error('The authentication server returned an invalid account.');
  }
  return {
    id,
    identifier,
    displayName,
    role: role as Role,
    departmentCode,
  };
}

function parseSessionTokens(value: unknown): SessionTokens {
  if (!isRecord(value)) {
    throw new Error('The authentication server returned an invalid session.');
  }
  const { accessToken, refreshToken, expiresIn, user } = value;
  if (
    typeof accessToken !== 'string' ||
    typeof refreshToken !== 'string' ||
    typeof expiresIn !== 'number' ||
    !Number.isInteger(expiresIn) ||
    expiresIn <= 0
  ) {
    throw new Error('The authentication server returned an invalid session.');
  }
  return {
    accessToken,
    refreshToken,
    expiresIn,
    user: parseUser(user),
  };
}

async function request(
  path: string,
  options: RequestInit,
): Promise<unknown> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...options,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  if (response.status === 204) {
    return undefined;
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (response.ok) {
      throw new Error('The authentication server returned an invalid response.');
    }
    throw new AuthApiError(
      response.status,
      'request_failed',
      'The request could not be completed. Try again.',
    );
  }

  if (!response.ok) {
    const body = isRecord(payload) ? payload : {};
    throw new AuthApiError(
      response.status,
      typeof body.code === 'string' ? body.code : 'request_failed',
      typeof body.message === 'string'
        ? body.message
        : 'The request could not be completed. Try again.',
    );
  }

  return payload;
}

export const authApi = {
  login(input: LoginInput): Promise<SessionTokens> {
    return request('/auth/sessions', {
      method: 'POST',
      body: JSON.stringify(input),
    }).then(parseSessionTokens);
  },

  refresh(refreshToken: string): Promise<SessionTokens> {
    return request('/auth/sessions/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    }).then(parseSessionTokens);
  },

  logout(refreshToken: string): Promise<void> {
    return request('/auth/sessions/current', {
      method: 'DELETE',
      body: JSON.stringify({ refreshToken }),
    }).then(() => undefined);
  },

  requestPasswordReset(identifier: string): Promise<{ message: string }> {
    return request('/auth/password-resets', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    }).then((payload) => {
      if (!isRecord(payload) || typeof payload.message !== 'string') {
        throw new Error('The authentication server returned an invalid response.');
      }
      return { message: payload.message };
    });
  },

  completePasswordReset(input: {
    identifier: string;
    code: string;
    newPassword: string;
  }): Promise<void> {
    return request('/auth/password-resets/complete', {
      method: 'POST',
      body: JSON.stringify(input),
    }).then(() => undefined);
  },
};
