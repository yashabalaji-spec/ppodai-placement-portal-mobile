import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import type { AppConfig } from '../config/env.js';
import { HttpError } from '../errors.js';
import type {
  AuthContext,
  AuthRepository,
  LoginResult,
  PublicUser,
  ResetEmailSender,
} from './types.js';
import {
  createOpaqueRefreshToken,
  hashOpaqueToken,
  parseRefreshToken,
  signAccessToken,
  verifyAccessToken,
} from './tokens.js';
import { DEPARTMENT_SCOPED_ROLES, permissionsForRole } from './roles.js';
import { hashPassword, validatePassword, verifyPassword } from './password.js';

const SESSION_TTL_MS = {
  standard: 12 * 60 * 60 * 1000,
  remembered: 30 * 24 * 60 * 60 * 1000,
} as const;

export class AuthService {
  private readonly dummyPasswordHash: Promise<string>;

  constructor(
    private readonly repository: AuthRepository,
    private readonly config: AppConfig,
    private readonly resetEmailSender?: ResetEmailSender,
    private readonly clock: () => Date = () => new Date(),
  ) {
    this.dummyPasswordHash = bcrypt.hash(randomUUID(), 12);
  }

  async login(
    input: { identifier: string; password: string; rememberMe: boolean },
    requestId: string,
  ): Promise<LoginResult> {
    const normalizedIdentifier = input.identifier.trim();
    const account = await this.repository.findUserByIdentifier(normalizedIdentifier);
    const passwordMatches = await verifyPassword(
      input.password,
      account?.passwordHash ?? (await this.dummyPasswordHash),
    );

    const departmentScopeReady =
      !account ||
      !DEPARTMENT_SCOPED_ROLES.has(account.role) ||
      account.departmentCodes.length > 0;
    if (
      !account ||
      account.accountStatus !== 'active' ||
      !passwordMatches ||
      !departmentScopeReady
    ) {
      await this.repository.recordAudit({
        userId: account?.id ?? null,
        eventType: 'login_failed',
        requestId,
        metadata: { reason: 'invalid_credentials_or_inactive_account' },
      });
      throw new HttpError(401, 'invalid_credentials', 'Invalid ID or password, or account is inactive.');
    }

    const now = this.clock();
    const sessionId = randomUUID();
    const refreshToken = createOpaqueRefreshToken(sessionId);
    const expiresAt = new Date(
      now.getTime() +
        (input.rememberMe ? SESSION_TTL_MS.remembered : SESSION_TTL_MS.standard),
    );

    await this.repository.createSession({
      sessionId,
      userId: account.id,
      refreshTokenHash: hashOpaqueToken(refreshToken, this.config.tokenHashSecret),
      rememberMe: input.rememberMe,
      expiresAt,
    });
    await this.repository.recordAudit({
      userId: account.id,
      eventType: 'login_succeeded',
      requestId,
      metadata: { rememberMe: input.rememberMe },
    });

    const context = await this.repository.getAuthContext(account.id, sessionId);
    if (!context) {
      throw new HttpError(503, 'session_unavailable', 'Unable to establish a session. Try again.');
    }

    return this.createTokenResponse(context, refreshToken, now);
  }

  async authenticate(accessToken: string): Promise<AuthContext> {
    const claims = verifyAccessToken(
      accessToken,
      this.config.jwtAccessSecret,
      this.clock(),
    );
    const context = await this.repository.getAuthContext(claims.userId, claims.sessionId);
    if (!context) {
      throw new HttpError(401, 'session_invalid', 'Session is invalid or expired. Sign in again.');
    }
    return context;
  }

  publicUser(context: AuthContext): PublicUser {
    return this.toPublicUser(context);
  }

  async refresh(refreshToken: string, requestId: string): Promise<LoginResult> {
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) {
      throw new HttpError(401, 'refresh_invalid', 'Session is invalid or expired. Sign in again.');
    }

    const now = this.clock();
    const nextRefreshToken = createOpaqueRefreshToken(parsed.sessionId);
    const result = await this.repository.rotateRefreshToken({
      sessionId: parsed.sessionId,
      currentTokenHash: hashOpaqueToken(refreshToken, this.config.tokenHashSecret),
      nextTokenHash: hashOpaqueToken(nextRefreshToken, this.config.tokenHashSecret),
      now,
    });

    if (result.status !== 'rotated') {
      await this.repository.recordAudit({
        userId: null,
        eventType:
          result.status === 'replay' ? 'refresh_reuse_detected' : 'refresh_failed',
        requestId,
        metadata: { reason: result.status },
      });
      throw new HttpError(401, 'refresh_invalid', 'Session is invalid or expired. Sign in again.');
    }

    const context = await this.repository.getAuthContext(result.userId, parsed.sessionId);
    if (!context) {
      throw new HttpError(401, 'session_invalid', 'Session is invalid or expired. Sign in again.');
    }

    await this.repository.recordAudit({
      userId: context.id,
      eventType: 'refresh_succeeded',
      requestId,
    });
    return this.createTokenResponse(context, nextRefreshToken, now);
  }

  async logout(refreshToken: string | undefined, requestId: string): Promise<void> {
    if (!refreshToken) return;
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) return;

    const userId = await this.repository.revokeByRefreshToken(
      parsed.sessionId,
      hashOpaqueToken(refreshToken, this.config.tokenHashSecret),
    );
    if (userId) {
      await this.repository.recordAudit({
        userId,
        eventType: 'logout_succeeded',
        requestId,
      });
    }
  }

  async requestPasswordReset(identifier: string, requestId: string): Promise<boolean> {
    if (!this.resetEmailSender) {
      throw new HttpError(
        503,
        'password_reset_unavailable',
        'Password reset delivery is not configured.',
      );
    }

    const account = await this.repository.findUserByIdentifier(identifier.trim());
    if (!account || account.accountStatus !== 'active' || !account.email) return false;

    const token = randomUUID() + randomUUID();
    const tokenHash = hashOpaqueToken(token, this.config.tokenHashSecret);
    const requestIdForReset = randomUUID();
    const expiresAt = new Date(this.clock().getTime() + 15 * 60 * 1000);
    await this.repository.createPasswordReset({
      requestId: requestIdForReset,
      userId: account.id,
      tokenHash,
      expiresAt,
    });

    try {
      await this.resetEmailSender.sendPasswordReset({
        to: account.email,
        displayName: account.displayName,
        token,
        expiresAt,
      });
      await this.repository.recordAudit({
        userId: account.id,
        eventType: 'password_reset_requested',
        requestId,
      });
      return true;
    } catch {
      await this.repository.invalidatePasswordReset(tokenHash);
      await this.repository.recordAudit({
        userId: account.id,
        eventType: 'password_reset_delivery_failed',
        requestId,
        metadata: { reason: 'email_provider_delivery_failed' },
      });
      return false;
    }
  }

  async completePasswordReset(
    token: string,
    newPassword: string,
    requestId: string,
  ): Promise<void> {
    validatePassword(newPassword);
    const passwordHash = await hashPassword(newPassword);
    const userId = await this.repository.completePasswordReset({
      tokenHash: hashOpaqueToken(token, this.config.tokenHashSecret),
      passwordHash,
      now: this.clock(),
    });

    if (!userId) {
      await this.repository.recordAudit({
        userId: null,
        eventType: 'password_reset_failed',
        requestId,
        metadata: { reason: 'invalid_or_expired_token' },
      });
      throw new HttpError(400, 'reset_token_invalid', 'Reset token is invalid, expired or already used.');
    }

    await this.repository.recordAudit({
      userId,
      eventType: 'password_reset_succeeded',
      requestId,
    });
  }

  private createTokenResponse(
    context: AuthContext,
    refreshToken: string,
    now: Date,
  ): LoginResult {
    return {
      accessToken: signAccessToken(
        context.id,
        context.sessionId,
        this.config.jwtAccessSecret,
        now,
      ),
      refreshToken,
      expiresIn: 15 * 60,
      user: this.toPublicUser(context),
    };
  }

  private toPublicUser(context: AuthContext): PublicUser {
    return {
      id: context.id,
      identifier: context.identifier,
      email: context.email,
      displayName: context.displayName,
      role: context.role,
      departmentCodes: context.departmentCodes,
      permissions: permissionsForRole(context.role),
    };
  }
}
