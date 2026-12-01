import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { errors as joseErrors, SignJWT, jwtVerify } from 'jose';
import type { Pool } from 'pg';
import type { AppConfig } from './config.js';
import {
  hashResetCode,
  createResetCode,
  encryptResetCode,
  matchesResetCode,
} from './domain/otp.js';
import {
  matchesProvisionedRoleAndDepartment,
  hasRequiredStudentContactVerification,
  resolvePortalRole,
  type PortalMode,
  type Role,
} from './domain/authPolicy.js';
import { hashPassword, verifyPassword } from './domain/password.js';

export class AuthError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

type UserRecord = {
  id: string;
  identifier: string;
  email: string;
  display_name: string;
  password_hash: string;
  role_code: Role;
  department_code: string | null;
  is_active: boolean;
  email_verified_at: Date | null;
  phone_verified_at: Date | null;
};

export type AuthUser = {
  id: string;
  identifier: string;
  displayName: string;
  role: Role;
  departmentCode: string | null;
};

export type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthUser;
};

const ACCESS_TOKEN_TTL_SECONDS = 600;
const SHORT_SESSION_DAYS = 1;
const REMEMBERED_SESSION_DAYS = 30;
const RESET_CODE_TTL_MINUTES = 10;
const MAX_RESET_ATTEMPTS = 5;

function normalizedIdentifier(identifier: string): string {
  return identifier.trim().toLocaleLowerCase('en-US');
}

function refreshTokenHash(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function secureEqualHex(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, 'hex');
  const rightBuffer = Buffer.from(right, 'hex');
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

function parseRefreshToken(token: string): { sessionId: string; secret: string } | null {
  const separator = token.indexOf('.');
  if (separator <= 0) {
    return null;
  }
  const sessionId = token.slice(0, separator);
  const secret = token.slice(separator + 1);
  if (
    !/^[0-9a-f-]{36}$/i.test(sessionId) ||
    !/^[A-Za-z0-9_-]{43}$/.test(secret)
  ) {
    return null;
  }
  return { sessionId, secret };
}

function toAuthUser(user: UserRecord): AuthUser {
  return {
    id: user.id,
    identifier: user.identifier,
    displayName: user.display_name,
    role: user.role_code,
    departmentCode: user.department_code,
  };
}

export class AuthService {
  constructor(
    private readonly pool: Pool,
    private readonly config: AppConfig,
  ) {}

  async login(input: {
    identifier: string;
    password: string;
    portalMode: PortalMode;
    selectedRole?: Role;
    departmentCode?: string;
    rememberMe: boolean;
  }): Promise<SessionTokens> {
    const result = await this.pool.query<UserRecord>(
      `SELECT id, identifier, email, display_name, password_hash,
              role_code, department_code, is_active, email_verified_at,
              phone_verified_at
       FROM mobile_users
       WHERE identifier_normalized = $1`,
      [normalizedIdentifier(input.identifier)],
    );
    const user = result.rows[0] ?? null;
    const validPassword = await verifyPassword(
      input.password,
      user?.password_hash ?? null,
    );

    let requestedRole: Role;
    try {
      requestedRole = resolvePortalRole(input.portalMode, input.selectedRole);
    } catch {
      throw new AuthError(401, 'invalid_credentials', 'Unable to sign in with those credentials.');
    }

    if (
      !user ||
      !user.is_active ||
      !validPassword ||
      !hasRequiredStudentContactVerification(
        user.role_code,
        user.email_verified_at,
        user.phone_verified_at,
      ) ||
      !matchesProvisionedRoleAndDepartment(
        user.role_code,
        user.department_code,
        requestedRole,
        input.departmentCode,
      )
    ) {
      throw new AuthError(401, 'invalid_credentials', 'Unable to sign in with those credentials.');
    }

    return this.createSession(user, input.rememberMe);
  }

  async refresh(refreshToken: string): Promise<SessionTokens> {
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) {
      throw new AuthError(401, 'invalid_session', 'Your session has expired. Sign in again.');
    }

    const client = await this.pool.connect();
    let user: UserRecord | undefined;
    let newRefreshToken = '';
    try {
      await client.query('BEGIN');
      const result = await client.query<
        UserRecord & {
          session_id: string;
          refresh_token_hash: string;
          remember_me: boolean;
          revoked_at: Date | null;
          expires_at: Date;
        }
      >(
        `SELECT s.id AS session_id, s.refresh_token_hash, s.remember_me,
                s.revoked_at, s.expires_at, u.id, u.identifier, u.email,
                u.display_name, u.password_hash, u.role_code,
                u.department_code, u.is_active, u.email_verified_at,
                u.phone_verified_at
         FROM auth_sessions AS s
         JOIN mobile_users AS u ON u.id = s.user_id
         WHERE s.id = $1 AND s.expires_at > NOW()
           AND (u.role_code <> 'student' OR (
             u.email_verified_at IS NOT NULL AND u.phone_verified_at IS NOT NULL
           ))
         FOR UPDATE OF s`,
        [parsed.sessionId],
      );
      const session = result.rows[0];
      if (!session) {
        await client.query('ROLLBACK');
        throw new AuthError(401, 'invalid_session', 'Your session has expired. Sign in again.');
      }

      const suppliedHash = refreshTokenHash(parsed.secret);
      const tokenMatches = secureEqualHex(
        session.refresh_token_hash,
        suppliedHash,
      );
      if (!tokenMatches) {
        await client.query(
          `UPDATE auth_sessions SET revoked_at = NOW()
           WHERE id = $1 AND revoked_at IS NULL`,
          [parsed.sessionId],
        );
        await client.query('COMMIT');
        throw new AuthError(401, 'invalid_session', 'Your session has expired. Sign in again.');
      }
      if (
        session.revoked_at ||
        !session.is_active
      ) {
        await client.query('ROLLBACK');
        throw new AuthError(401, 'invalid_session', 'Your session has expired. Sign in again.');
      }

      newRefreshToken = randomBytes(32).toString('base64url');
      await client.query(
        `UPDATE auth_sessions
         SET refresh_token_hash = $2, last_used_at = NOW()
         WHERE id = $1`,
        [parsed.sessionId, refreshTokenHash(newRefreshToken)],
      );
      await client.query('COMMIT');
      user = session;
    } catch (error) {
      if (!(error instanceof AuthError)) {
        await client.query('ROLLBACK');
      }
      throw error;
    } finally {
      client.release();
    }

    if (!user) {
      throw new AuthError(401, 'invalid_session', 'Your session has expired. Sign in again.');
    }
    return {
      accessToken: await this.createAccessToken(user, parsed.sessionId),
      refreshToken: `${parsed.sessionId}.${newRefreshToken}`,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: toAuthUser(user),
    };
  }

  async logout(refreshToken: string): Promise<void> {
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) {
      return;
    }
    const result = await this.pool.query<{ user_id: string }>(
      `UPDATE auth_sessions
       SET revoked_at = NOW()
       WHERE id = $1
         AND refresh_token_hash = $2
         AND revoked_at IS NULL
       RETURNING user_id`,
      [parsed.sessionId, refreshTokenHash(parsed.secret)],
    );
    const session = result.rows[0];
    if (session) {
      await this.pool.query(
        `INSERT INTO security_audit_events (user_id, event_type)
         VALUES ($1, 'session_revoked')`,
        [session.user_id],
      );
    }
  }

  async authenticate(accessToken: string): Promise<AuthUser> {
    let payload: { sub?: string; sid?: string };
    try {
      const result = await jwtVerify(accessToken, this.config.jwtSecret, {
        algorithms: ['HS256'],
        issuer: 'ppodai-mobile-auth',
        audience: 'ppodai-mobile',
      });
      payload = result.payload;
    } catch (error) {
      if (error instanceof joseErrors.JOSEError) {
        throw new AuthError(401, 'invalid_session', 'Your session has expired. Sign in again.');
      }
      throw error;
    }

    if (!payload.sub || !payload.sid) {
      throw new AuthError(401, 'invalid_session', 'Your session has expired. Sign in again.');
    }
    const result = await this.pool.query<UserRecord>(
      `SELECT u.id, u.identifier, u.email, u.display_name, u.password_hash,
              u.role_code, u.department_code, u.is_active, u.email_verified_at,
              u.phone_verified_at
       FROM auth_sessions AS s
       JOIN mobile_users AS u ON u.id = s.user_id
       WHERE s.id = $1 AND u.id = $2 AND s.revoked_at IS NULL
         AND s.expires_at > NOW() AND u.is_active = TRUE
         AND (u.role_code <> 'student' OR (
           u.email_verified_at IS NOT NULL AND u.phone_verified_at IS NOT NULL
         ))`,
      [payload.sid, payload.sub],
    );
    const user = result.rows[0];
    if (!user) {
      throw new AuthError(401, 'invalid_session', 'Your session has expired. Sign in again.');
    }
    return toAuthUser(user);
  }

  async requestPasswordReset(identifier: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const userResult = await client.query<{ id: string; email: string }>(
        `SELECT id, email FROM mobile_users
         WHERE identifier_normalized = $1 AND is_active = TRUE
           AND email_verified_at IS NOT NULL
         FOR UPDATE`,
        [normalizedIdentifier(identifier)],
      );
      const user = userResult.rows[0];
      if (!user) {
        await client.query('COMMIT');
        return;
      }

      const recentChallenge = await client.query<{ id: string }>(
        `SELECT id FROM password_reset_challenges
         WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 minute'
         ORDER BY created_at DESC
         LIMIT 1`,
        [user.id],
      );
      if (recentChallenge.rows.length > 0) {
        await client.query('COMMIT');
        return;
      }

      const code = createResetCode();
      const encryptedCode = encryptResetCode(
        code,
        this.config.resetOtpEncryptionKey,
      );
      await client.query(
        `UPDATE password_reset_challenges
         SET consumed_at = NOW()
         WHERE user_id = $1 AND consumed_at IS NULL`,
        [user.id],
      );
      const challengeResult = await client.query<{ id: string }>(
        `INSERT INTO password_reset_challenges
         (user_id, code_hmac, expires_at)
         VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 minute'))
         RETURNING id`,
        [
          user.id,
          hashResetCode(user.id, code, this.config.resetOtpHmacKey),
          RESET_CODE_TTL_MINUTES,
        ],
      );
      const challengeId = challengeResult.rows[0]?.id;
      if (!challengeId) {
        throw new Error('Password reset challenge was not created.');
      }
      await client.query(
        `INSERT INTO auth_email_outbox
         (challenge_id, recipient_email, encrypted_code, nonce, auth_tag)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          challengeId,
          user.email,
          encryptedCode.ciphertext,
          encryptedCode.nonce,
          encryptedCode.tag,
        ],
      );
      await client.query(
        `INSERT INTO security_audit_events (user_id, event_type)
         VALUES ($1, 'password_reset_requested')`,
        [user.id],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async completePasswordReset(input: {
    identifier: string;
    code: string;
    newPassword: string;
  }): Promise<void> {
    const userResult = await this.pool.query<{ id: string }>(
      `SELECT id FROM mobile_users
       WHERE identifier_normalized = $1 AND is_active = TRUE`,
      [normalizedIdentifier(input.identifier)],
    );
    const userId = userResult.rows[0]?.id;
    if (!userId) {
      throw new AuthError(400, 'invalid_reset_code', 'The reset code is invalid or expired.');
    }

    const client = await this.pool.connect();
    let passwordHash = '';
    try {
      await client.query('BEGIN');
      const challengeResult = await client.query<{
        id: string;
        code_hmac: string;
        attempts: number;
      }>(
        `SELECT id, code_hmac, attempts
         FROM password_reset_challenges
         WHERE user_id = $1 AND consumed_at IS NULL AND expires_at > NOW()
         ORDER BY created_at DESC
         LIMIT 1
         FOR UPDATE`,
        [userId],
      );
      const challenge = challengeResult.rows[0];
      const valid =
        challenge !== undefined &&
        challenge.attempts < MAX_RESET_ATTEMPTS &&
        matchesResetCode(
          challenge.code_hmac,
          userId,
          input.code,
          this.config.resetOtpHmacKey,
        );

      if (!challenge || !valid) {
        if (challenge) {
          await client.query(
            `UPDATE password_reset_challenges
             SET attempts = attempts + 1,
                 consumed_at = CASE WHEN attempts + 1 >= $2 THEN NOW() ELSE consumed_at END
             WHERE id = $1`,
            [challenge.id, MAX_RESET_ATTEMPTS],
          );
        }
        await client.query('COMMIT');
        throw new AuthError(400, 'invalid_reset_code', 'The reset code is invalid or expired.');
      }

      passwordHash = await hashPassword(input.newPassword);
      await client.query(
        `UPDATE mobile_users SET password_hash = $2, updated_at = NOW()
         WHERE id = $1`,
        [userId, passwordHash],
      );
      await client.query(
        `UPDATE password_reset_challenges SET consumed_at = NOW()
         WHERE user_id = $1 AND consumed_at IS NULL`,
        [userId],
      );
      await client.query(
        `UPDATE auth_sessions SET revoked_at = NOW()
         WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId],
      );
      await client.query(
        `INSERT INTO security_audit_events (user_id, event_type)
         VALUES ($1, 'password_reset_completed')`,
        [userId],
      );
      await client.query('COMMIT');
    } catch (error) {
      if (!(error instanceof AuthError)) {
        await client.query('ROLLBACK');
      }
      throw error;
    } finally {
      client.release();
    }
  }

  private async createSession(
    user: UserRecord,
    rememberMe: boolean,
  ): Promise<SessionTokens> {
    const sessionId = randomUUID();
    const refreshSecret = randomBytes(32).toString('base64url');
    const lifetimeDays = rememberMe
      ? REMEMBERED_SESSION_DAYS
      : SHORT_SESSION_DAYS;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO auth_sessions
         (id, user_id, refresh_token_hash, remember_me, expires_at)
         VALUES ($1, $2, $3, $4, NOW() + ($5 * INTERVAL '1 day'))`,
        [
          sessionId,
          user.id,
          refreshTokenHash(refreshSecret),
          rememberMe,
          lifetimeDays,
        ],
      );
      await client.query(
        `INSERT INTO security_audit_events (user_id, event_type)
         VALUES ($1, 'session_created')`,
        [user.id],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    return {
      accessToken: await this.createAccessToken(user, sessionId),
      refreshToken: `${sessionId}.${refreshSecret}`,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: toAuthUser(user),
    };
  }

  private createAccessToken(user: UserRecord, sessionId: string): Promise<string> {
    return new SignJWT({
      role: user.role_code,
      departmentCode: user.department_code,
      sid: sessionId,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuer('ppodai-mobile-auth')
      .setAudience('ppodai-mobile')
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(this.config.jwtSecret);
  }
}
