import { apiClient } from '../api/client';
import type { StudentRegistrationInput } from '../domain/studentRegistration';
import type { AuthTokens, AuthUser } from './types';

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

export class AuthApi {
  async login(input: {
    identifier: string;
    password: string;
    rememberMe: boolean;
  }): Promise<AuthTokens> {
    return apiClient.request<AuthTokens>('auth/login', {
      method: 'POST',
      body: input,
    });
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    return apiClient.request<AuthTokens>('auth/refresh', {
      method: 'POST',
      body: { refreshToken },
    });
  }

  async currentUser(accessToken: string): Promise<AuthUser> {
    const response = await apiClient.request<{ user: AuthUser }>('me', {
      accessToken,
    });
    return response.user;
  }

  async logout(refreshToken: string): Promise<void> {
    await apiClient.request<void>('auth/logout', {
      method: 'POST',
      body: { refreshToken },
    });
  }

  async requestPasswordReset(identifier: string): Promise<void> {
    await apiClient.request<{ message: string }>('auth/password-reset/requests', {
      method: 'POST',
      body: { identifier },
    });
  }

  async completePasswordReset(input: {
    token: string;
    newPassword: string;
  }): Promise<void> {
    await apiClient.request<{ message: string }>(
      'auth/password-reset/completions',
      { method: 'POST', body: input },
    );
  }

  async startStudentRegistration(
    input: StudentRegistrationInput,
  ): Promise<StudentRegistrationStart> {
    const response = await apiClient.request<unknown>('auth/student-registrations', {
      method: 'POST',
      body: {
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
      },
    });

    if (
      !isRecord(response) ||
      typeof response.registrationId !== 'string' ||
      typeof response.emailSent !== 'boolean' ||
      typeof response.phoneSent !== 'boolean'
    ) {
      throw new Error('The authentication server returned invalid registration status.');
    }

    return {
      registrationId: response.registrationId,
      emailSent: response.emailSent,
      phoneSent: response.phoneSent,
    };
  }

  async getStudentRegistrationProgress(
    registrationId: string,
  ): Promise<StudentRegistrationProgress> {
    const response = await apiClient.request<unknown>(
      `auth/student-registrations/${encodeURIComponent(registrationId)}`,
    );

    if (!isRecord(response)) {
      throw new Error('The authentication server returned invalid registration status.');
    }

    return this.parseStudentRegistrationProgress(response.verification);
  }

  async verifyStudentRegistrationEmail(
    registrationId: string,
    code: string,
  ): Promise<StudentRegistrationProgress> {
    const response = await apiClient.request<unknown>(
      `auth/student-registrations/${encodeURIComponent(registrationId)}/verify-email`,
      { method: 'POST', body: { code } },
    );

    if (!isRecord(response)) {
      throw new Error('The authentication server returned invalid registration status.');
    }
    return this.parseStudentRegistrationProgress(response.verification);
  }

  async verifyStudentRegistrationPhone(
    registrationId: string,
    code: string,
  ): Promise<StudentRegistrationProgress> {
    const response = await apiClient.request<unknown>(
      `auth/student-registrations/${encodeURIComponent(registrationId)}/verify-phone`,
      { method: 'POST', body: { code } },
    );

    if (!isRecord(response)) {
      throw new Error('The authentication server returned invalid registration status.');
    }

    return this.parseStudentRegistrationProgress(response.verification);
  }

  async resendStudentRegistrationCode(
    registrationId: string,
    channel: 'email' | 'phone' = 'email',
  ): Promise<void> {
    await apiClient.request<void>(
      `auth/student-registrations/${encodeURIComponent(registrationId)}/resend`,
      { method: 'POST', body: { channel } },
    );
  }

  private parseStudentRegistrationProgress(
    value: unknown,
  ): StudentRegistrationProgress {
    if (
      !isRecord(value) ||
      typeof value.emailVerified !== 'boolean' ||
      typeof value.phoneVerified !== 'boolean' ||
      typeof value.activated !== 'boolean' ||
      (value.identifier !== undefined && typeof value.identifier !== 'string')
    ) {
      throw new Error('The authentication server returned invalid registration status.');
    }

    return {
      emailVerified: value.emailVerified,
      phoneVerified: value.phoneVerified,
      activated: value.activated,
      ...(typeof value.identifier === 'string'
        ? { identifier: value.identifier }
        : {}),
    };
  }
}

export const authApi = new AuthApi();