import { apiClient } from '../api/client';
import type { AuthTokens, AuthUser } from './types';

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
}

export const authApi = new AuthApi();
