import { getApiBaseUrl } from '../config/api';
import type { StudentRegistrationInput } from '../domain/studentRegistration';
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

export type StudentRegistrationProgress = {
  emailVerified: boolean;
  phoneVerified: boolean;
  activated: boolean;
  identifier?: string;
};

export type StudentRegistrationStart = {
  registrationId: string;
  emailSent: boolean;
  phoneSent: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseRegistrationProgress(value: unknown): StudentRegistrationProgress {
  if (!isRecord(value) ||
      typeof value.emailVerified !== 'boolean' ||
      typeof value.phoneVerified !== 'boolean' ||
      typeof value.activated !== 'boolean' ||
      (value.identifier !== undefined && typeof value.identifier !== 'string')) {
    throw new Error('The authentication server returned invalid registration status.');
  }
  return {
    emailVerified: value.emailVerified,
    phoneVerified: value.phoneVerified,
    activated: value.activated,
    ...(typeof value.identifier === 'string' ? { identifier: value.identifier } : {}),
  };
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

  startStudentRegistration(input: StudentRegistrationInput): Promise<StudentRegistrationStart> {
    return request('/auth/student-registrations', {
      method: 'POST',
      body: JSON.stringify({
        fullName: input.fullName,
        usn: input.usn,
        personalEmail: input.personalEmail,
        collegeEmail: input.collegeEmail,
        phone: input.phone,
        departmentCode: input.department,
        degree: input.degree,
        batchYear: Number(input.batch),
        semester: Number(input.semester),
        password: input.password,
      }),
    }).then((payload) => {
      if (!isRecord(payload) ||
          typeof payload.registrationId !== 'string' ||
          typeof payload.emailSent !== 'boolean' ||
          typeof payload.phoneSent !== 'boolean') {
        throw new Error('The authentication server returned invalid registration status.');
      }
      return {
        registrationId: payload.registrationId,
        emailSent: payload.emailSent,
        phoneSent: payload.phoneSent,
      };
    });
  },

  getStudentRegistrationProgress(registrationId: string): Promise<StudentRegistrationProgress> {
    return request(`/auth/student-registrations/${encodeURIComponent(registrationId)}`, {
      method: 'GET',
    }).then((payload) => {
      if (!isRecord(payload)) {
        throw new Error('The authentication server returned invalid registration status.');
      }
      return parseRegistrationProgress(payload.verification);
    });
  },

  verifyStudentRegistrationEmail(
    registrationId: string,
    code: string,
  ): Promise<StudentRegistrationProgress> {
    return this.verifyStudentRegistrationChannel(registrationId, 'email', code);
  },

  verifyStudentRegistrationPhone(
    registrationId: string,
    code: string,
  ): Promise<StudentRegistrationProgress> {
    return this.verifyStudentRegistrationChannel(registrationId, 'phone', code);
  },

  async verifyStudentRegistrationChannel(
    registrationId: string,
    channel: 'email' | 'phone',
    code: string,
  ): Promise<StudentRegistrationProgress> {
    const payload = await request(
      `/auth/student-registrations/${encodeURIComponent(registrationId)}/verify-${channel}`,
      { method: 'POST', body: JSON.stringify({ code }) },
    );
    if (!isRecord(payload)) {
      throw new Error('The authentication server returned invalid registration status.');
    }
    return parseRegistrationProgress(payload.verification);
  },

  async resendStudentRegistrationCode(
    registrationId: string,
    channel: 'email' | 'phone',
  ): Promise<void> {
    await request(
      `/auth/student-registrations/${encodeURIComponent(registrationId)}/resend`,
      { method: 'POST', body: JSON.stringify({ channel }) },
    );
  },
};
