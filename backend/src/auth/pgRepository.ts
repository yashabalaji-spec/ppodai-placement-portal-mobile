import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { HttpError } from '../errors.js';
import { DEPARTMENT_SCOPED_ROLES } from './roles.js';
import type { DepartmentCode } from './roles.js';
import type {
  AuthAuditEvent,
  AuthContext,
  AuthRepository,
  AuthUserRecord,
  StaffRecord,
  StaffRole,
  SessionRotationResult,
} from './types.js';

type UserQueryRow = {
  id: string;
  identifier: string;
  email: string | null;
  display_name: string;
  password_hash: string;
  account_status: 'active' | 'disabled';
  role_code: AuthUserRecord['role'];
  department_codes: DepartmentCode[] | null;
};

function mapUser(row: UserQueryRow): AuthUserRecord {
  return {
    id: row.id,
    identifier: row.identifier,
    email: row.email,
    displayName: row.display_name,
    passwordHash: row.password_hash,
    accountStatus: row.account_status,
    role: row.role_code,
    departmentCodes: row.department_codes ?? [],
  };
}

const USER_BY_IDENTIFIER = `
  SELECT
    u.id,
    u.identifier,
    u.email,
    u.display_name,
    credential.password_hash,
    u.account_status,
    assignment.role_code,
    COALESCE(
      array_agg(scope.department_code ORDER BY scope.department_code)
        FILTER (WHERE scope.department_code IS NOT NULL),
      ARRAY[]::TEXT[]
    ) AS department_codes
  FROM users u
  JOIN user_credentials credential ON credential.user_id = u.id
  JOIN user_role_assignments assignment ON assignment.user_id = u.id
  LEFT JOIN user_role_departments scope ON scope.assignment_id = assignment.id
  WHERE LOWER(u.identifier) = LOWER($1)
     OR LOWER(COALESCE(u.email, '')) = LOWER($1)
  GROUP BY u.id, credential.password_hash, assignment.role_code
  LIMIT 1
`;

export class PgAuthRepository implements AuthRepository {
  constructor(private readonly pool: Pool) {}

  async ping(): Promise<void> {
    await this.pool.query('SELECT 1');
  }

  async consumeRateLimit(
    bucketHash: string,
    maxRequests: number,
    windowMs: number,
    now: Date,
  ): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
    const result = await this.pool.query(
      `INSERT INTO auth_rate_limits (bucket_hash, window_started_at, request_count)
       VALUES ($1, $2, 1)
       ON CONFLICT (bucket_hash) DO UPDATE
       SET
         request_count = CASE
           WHEN auth_rate_limits.window_started_at <=
             $2 - ($3::bigint * INTERVAL '1 millisecond')
           THEN 1
           ELSE auth_rate_limits.request_count + 1
         END,
         window_started_at = CASE
           WHEN auth_rate_limits.window_started_at <=
             $2 - ($3::bigint * INTERVAL '1 millisecond')
           THEN $2
           ELSE auth_rate_limits.window_started_at
         END
       RETURNING request_count, window_started_at`,
      [bucketHash, now, windowMs],
    );
    const count = Number(result.rows[0].request_count);
    const windowStartedAt = new Date(result.rows[0].window_started_at as Date);
    return {
      allowed: count <= maxRequests,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((windowStartedAt.getTime() + windowMs - now.getTime()) / 1000),
      ),
    };
  }

  async pruneRateLimits(olderThan: Date): Promise<void> {
    await this.pool.query(
      'DELETE FROM auth_rate_limits WHERE window_started_at < $1',
      [olderThan],
    );
  }

  async findUserByIdentifier(identifier: string): Promise<AuthUserRecord | null> {
    const result = await this.pool.query<UserQueryRow>(USER_BY_IDENTIFIER, [identifier]);
    return result.rows[0] ? mapUser(result.rows[0]) : null;
  }

  async createSession(input: {
    sessionId: string;
    userId: string;
    refreshTokenHash: string;
    rememberMe: boolean;
    expiresAt: Date;
  }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO auth_sessions
          (id, user_id, current_refresh_token_hash, remember_me, expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          input.sessionId,
          input.userId,
          input.refreshTokenHash,
          input.rememberMe,
          input.expiresAt,
        ],
      );
      await client.query(
        `INSERT INTO auth_refresh_token_history (session_id, token_hash)
         VALUES ($1, $2)`,
        [input.sessionId, input.refreshTokenHash],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getAuthContext(userId: string, sessionId: string): Promise<AuthContext | null> {
    const result = await this.pool.query(
      `SELECT
        u.id,
        u.identifier,
        u.email,
        u.display_name,
        assignment.role_code,
        COALESCE(
          array_agg(scope.department_code ORDER BY scope.department_code)
            FILTER (WHERE scope.department_code IS NOT NULL),
          ARRAY[]::TEXT[]
        ) AS department_codes
       FROM users u
       JOIN user_role_assignments assignment ON assignment.user_id = u.id
       JOIN auth_sessions session ON session.user_id = u.id
       LEFT JOIN user_role_departments scope ON scope.assignment_id = assignment.id
       WHERE u.id = $1
         AND session.id = $2
         AND u.account_status = 'active'
         AND session.revoked_at IS NULL
         AND session.expires_at > NOW()
       GROUP BY u.id, assignment.role_code
       LIMIT 1`,
      [userId, sessionId],
    );
    const row = result.rows[0];
    if (!row) return null;
    const role = row.role_code as AuthContext['role'];
    const departmentCodes = (row.department_codes as DepartmentCode[]) ?? [];
    if (DEPARTMENT_SCOPED_ROLES.has(role) && departmentCodes.length === 0) {
      return null;
    }

    return {
      id: row.id as string,
      identifier: row.identifier as string,
      email: (row.email as string | null) ?? null,
      displayName: row.display_name as string,
      role,
      departmentCodes,
      permissions: [],
      sessionId,
    };
  }

  async rotateRefreshToken(input: {
    sessionId: string;
    currentTokenHash: string;
    nextTokenHash: string;
    now: Date;
  }): Promise<SessionRotationResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const sessionResult = await client.query(
        `SELECT session.user_id, session.current_refresh_token_hash,
                session.expires_at, session.revoked_at, user_account.account_status
         FROM auth_sessions session
         JOIN users user_account ON user_account.id = session.user_id
         WHERE session.id = $1
         FOR UPDATE OF session`,
        [input.sessionId],
      );
      const session = sessionResult.rows[0];
      if (!session) {
        await client.query('COMMIT');
        return { status: 'invalid' };
      }
      if (session.revoked_at) {
        await client.query('COMMIT');
        return { status: 'revoked' };
      }
      if (new Date(session.expires_at).getTime() <= input.now.getTime()) {
        await client.query(
          'UPDATE auth_sessions SET revoked_at = $2 WHERE id = $1',
          [input.sessionId, input.now],
        );
        await client.query('COMMIT');
        return { status: 'expired' };
      }
      if (session.account_status !== 'active') {
        await client.query(
          'UPDATE auth_sessions SET revoked_at = $2 WHERE id = $1',
          [input.sessionId, input.now],
        );
        await client.query('COMMIT');
        return { status: 'disabled' };
      }

      if (session.current_refresh_token_hash === input.currentTokenHash) {
        await client.query(
          `UPDATE auth_refresh_token_history
           SET consumed_at = $3
           WHERE session_id = $1 AND token_hash = $2`,
          [input.sessionId, input.currentTokenHash, input.now],
        );
        await client.query(
          `INSERT INTO auth_refresh_token_history (session_id, token_hash, issued_at)
           VALUES ($1, $2, $3)`,
          [input.sessionId, input.nextTokenHash, input.now],
        );
        await client.query(
          `UPDATE auth_sessions
           SET current_refresh_token_hash = $2, last_used_at = $3
           WHERE id = $1`,
          [input.sessionId, input.nextTokenHash, input.now],
        );
        await client.query('COMMIT');
        return { status: 'rotated', userId: session.user_id as string };
      }

      const reuseResult = await client.query(
        `SELECT 1
         FROM auth_refresh_token_history
         WHERE session_id = $1
           AND token_hash = $2
           AND consumed_at IS NOT NULL
         LIMIT 1`,
        [input.sessionId, input.currentTokenHash],
      );
      if (reuseResult.rowCount) {
        await client.query(
          'UPDATE auth_sessions SET revoked_at = $2 WHERE id = $1',
          [input.sessionId, input.now],
        );
        await client.query('COMMIT');
        return { status: 'replay' };
      }

      await client.query('COMMIT');
      return { status: 'invalid' };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async revokeByRefreshToken(sessionId: string, tokenHash: string): Promise<string | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const sessionResult = await client.query(
        `SELECT user_id, revoked_at
         FROM auth_sessions
         WHERE id = $1
         FOR UPDATE`,
        [sessionId],
      );
      const session = sessionResult.rows[0];
      if (!session || session.revoked_at) {
        await client.query('COMMIT');
        return null;
      }
      const tokenResult = await client.query(
        `SELECT 1 FROM auth_refresh_token_history
         WHERE session_id = $1 AND token_hash = $2 LIMIT 1`,
        [sessionId, tokenHash],
      );
      if (!tokenResult.rowCount) {
        await client.query('COMMIT');
        return null;
      }

      await client.query(
        'UPDATE auth_sessions SET revoked_at = NOW() WHERE id = $1',
        [sessionId],
      );
      await client.query('COMMIT');
      return session.user_id as string;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async createPasswordReset(input: {
    requestId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE password_reset_requests
         SET used_at = NOW()
         WHERE user_id = $1 AND used_at IS NULL`,
        [input.userId],
      );
      await client.query(
        `INSERT INTO password_reset_requests (id, user_id, token_hash, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [input.requestId, input.userId, input.tokenHash, input.expiresAt],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async invalidatePasswordReset(tokenHash: string): Promise<void> {
    await this.pool.query(
      `UPDATE password_reset_requests
       SET used_at = NOW()
       WHERE token_hash = $1 AND used_at IS NULL`,
      [tokenHash],
    );
  }

  async completePasswordReset(input: {
    tokenHash: string;
    passwordHash: string;
    now: Date;
  }): Promise<string | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const resetResult = await client.query(
        `SELECT reset.id, reset.user_id
         FROM password_reset_requests reset
         JOIN users user_account ON user_account.id = reset.user_id
         WHERE reset.token_hash = $1
           AND reset.used_at IS NULL
           AND reset.expires_at > $2
           AND user_account.account_status = 'active'
         FOR UPDATE OF reset`,
        [input.tokenHash, input.now],
      );
      const reset = resetResult.rows[0];
      if (!reset) {
        await client.query('COMMIT');
        return null;
      }

      await client.query(
        `UPDATE password_reset_requests SET used_at = $2 WHERE id = $1`,
        [reset.id, input.now],
      );
      await client.query(
        `UPDATE user_credentials
         SET password_hash = $2, password_updated_at = $3
         WHERE user_id = $1`,
        [reset.user_id, input.passwordHash, input.now],
      );
      await client.query(
        'UPDATE users SET updated_at = $2 WHERE id = $1',
        [reset.user_id, input.now],
      );
      await client.query(
        `UPDATE auth_sessions
         SET revoked_at = $2
         WHERE user_id = $1 AND revoked_at IS NULL`,
        [reset.user_id, input.now],
      );
      await client.query('COMMIT');
      return reset.user_id as string;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getDepartment(
    code: DepartmentCode,
  ): Promise<{ code: DepartmentCode; name: string } | null> {
    const result = await this.pool.query(
      'SELECT code, display_name FROM departments WHERE code = $1',
      [code],
    );
    const row = result.rows[0];
    return row
      ? { code: row.code as DepartmentCode, name: row.display_name as string }
      : null;
  }

  async listStaff(): Promise<StaffRecord[]> {
    const result = await this.pool.query(`
      SELECT u.id, u.identifier, u.email, u.display_name, u.account_status,
             assignment.role_code,
             COALESCE(
               array_agg(scope.department_code ORDER BY scope.department_code)
                 FILTER (WHERE scope.department_code IS NOT NULL),
               ARRAY[]::TEXT[]
             ) AS department_codes
      FROM users u
      JOIN user_role_assignments assignment ON assignment.user_id = u.id
      LEFT JOIN user_role_departments scope ON scope.assignment_id = assignment.id
      WHERE assignment.role_code <> 'student'
      GROUP BY u.id, assignment.role_code
      ORDER BY assignment.role_code, u.display_name
    `);
    return result.rows.map(row => ({
      id: row.id,
      identifier: row.identifier,
      email: row.email,
      displayName: row.display_name,
      role: row.role_code,
      departmentCodes: row.department_codes ?? [],
      accountStatus: row.account_status,
    }));
  }

  async inviteStaff(input: {
    userId: string;
    email: string;
    displayName: string;
    role: StaffRole;
    departmentCodes: DepartmentCode[];
    passwordHash: string;
    actorUserId: string;
    requestId: string;
  }): Promise<StaffRecord> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const departments = await client.query<{ code: DepartmentCode }>(
        'SELECT code FROM departments WHERE code = ANY($1::text[])',
        [input.departmentCodes],
      );
      if (departments.rowCount !== new Set(input.departmentCodes).size) {
        throw new HttpError(400, 'invalid_department', 'One or more selected departments do not exist.');
      }
      await client.query(`
        INSERT INTO users (id, identifier, email, display_name)
        VALUES ($1, $2, $3, $4)
      `, [input.userId, input.email, input.email, input.displayName]);
      await client.query(
        'INSERT INTO user_credentials (user_id, password_hash) VALUES ($1, $2)',
        [input.userId, input.passwordHash],
      );
      const assignmentId = randomUUID();
      await client.query(`
        INSERT INTO user_role_assignments (id, user_id, role_code, assigned_by)
        VALUES ($1, $2, $3, $4)
      `, [assignmentId, input.userId, input.role, input.actorUserId]);
      for (const department of departments.rows) {
        await client.query(`
          INSERT INTO user_role_departments (assignment_id, department_code)
          VALUES ($1, $2)
        `, [assignmentId, department.code]);
      }
      await client.query(`
        INSERT INTO auth_audit_events (id, user_id, event_type, request_id, metadata)
        VALUES ($1, $2, 'staff_invited', $3, $4::jsonb)
      `, [
        randomUUID(),
        input.actorUserId,
        input.requestId,
        JSON.stringify({
          staffUserId: input.userId,
          role: input.role,
          departments: input.departmentCodes,
        }),
      ]);
      await client.query('COMMIT');
      return {
        id: input.userId,
        identifier: input.email,
        email: input.email,
        displayName: input.displayName,
        role: input.role,
        departmentCodes: input.departmentCodes,
        accountStatus: 'active',
      };
    } catch (error) {
      await client.query('ROLLBACK');
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
        throw new HttpError(409, 'staff_account_exists', 'An account with this email or identifier already exists.');
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async recordAudit(event: AuthAuditEvent): Promise<void> {
    await this.pool.query(
      `INSERT INTO auth_audit_events
        (id, user_id, event_type, request_id, metadata)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [
        randomUUID(),
        event.userId,
        event.eventType,
        event.requestId,
        JSON.stringify(event.metadata ?? {}),
      ],
    );
  }
}
