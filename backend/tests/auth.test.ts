import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AuthService } from '../src/auth/service.js';
import { DEPARTMENT_SCOPED_ROLES, ROLE_CODES } from '../src/auth/roles.js';
import type { DepartmentCode } from '../src/auth/roles.js';
import type {
  AuthAuditEvent,
  AuthContext,
  AuthRepository,
  AuthUserRecord,
  ResetEmailSender,
  SessionRotationResult,
} from '../src/auth/types.js';
import type { AppConfig } from '../src/config/env.js';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import {  signAccessToken } from '../src/auth/tokens.js';

const INITIAL_PASSWORD = 'A secure long password 2026';
const RESET_PASSWORD = 'A different secure password 2026';

type TestUser = AuthUserRecord & { departmentCodes: DepartmentCode[] };

class MemoryAuthRepository implements AuthRepository {
  readonly users = new Map<string, TestUser>();
  readonly sessions = new Map<
    string,
    {
      userId: string;
      currentHash: string;
      history: Set<string>;
      consumed: Set<string>;
      expiresAt: Date;
      revoked: boolean;
    }
  >();
  readonly resets = new Map<
    string,
    { userId: string; expiresAt: Date; used: boolean }
  >();
  readonly audit: AuthAuditEvent[] = [];
  readonly rateLimitBuckets = new Map<string, { startedAt: Date; count: number }>();
  pingFailure = false;
  rateLimitFailure = false;

  async ping(): Promise<void> {
    if (this.pingFailure) throw new Error('test database unavailable');
  }

  async consumeRateLimit(
    bucketHash: string,
    maxRequests: number,
    windowMs: number,
    now: Date,
  ) {
    if (this.rateLimitFailure) throw new Error('test rate-limit database unavailable');
    const bucket = this.rateLimitBuckets.get(bucketHash);
    if (!bucket || now.getTime() - bucket.startedAt.getTime() >= windowMs) {
      this.rateLimitBuckets.set(bucketHash, { startedAt: now, count: 1 });
      return { allowed: true, retryAfterSeconds: Math.ceil(windowMs / 1000) };
    }
    bucket.count += 1;
    return {
      allowed: bucket.count <= maxRequests,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((bucket.startedAt.getTime() + windowMs - now.getTime()) / 1000),
      ),
    };
  }

  async pruneRateLimits(olderThan: Date): Promise<void> {
    for (const [key, bucket] of this.rateLimitBuckets) {
      if (bucket.startedAt < olderThan) this.rateLimitBuckets.delete(key);
    }
  }

  async findUserByIdentifier(identifier: string): Promise<AuthUserRecord | null> {
    const normalized = identifier.toLowerCase();
    return (
      [...this.users.values()].find(
        user =>
          user.identifier.toLowerCase() === normalized ||
          user.email?.toLowerCase() === normalized,
      ) ?? null
    );
  }

  async createSession(input: {
    sessionId: string;
    userId: string;
    refreshTokenHash: string;
    rememberMe: boolean;
    expiresAt: Date;
  }): Promise<void> {
    this.sessions.set(input.sessionId, {
      userId: input.userId,
      currentHash: input.refreshTokenHash,
      history: new Set([input.refreshTokenHash]),
      consumed: new Set(),
      expiresAt: input.expiresAt,
      revoked: false,
    });
  }

  async getAuthContext(userId: string, sessionId: string): Promise<AuthContext | null> {
    const user = [...this.users.values()].find(candidate => candidate.id === userId);
    const session = this.sessions.get(sessionId);
    if (
      !user ||
      user.accountStatus !== 'active' ||
      !session ||
      session.userId !== userId ||
      session.revoked ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      return null;
    }
    return {
      id: user.id,
      identifier: user.identifier,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      departmentCodes: user.departmentCodes,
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
    const session = this.sessions.get(input.sessionId);
    if (!session) return { status: 'invalid' };
    if (session.revoked) return { status: 'revoked' };
    if (session.expiresAt <= input.now) {
      session.revoked = true;
      return { status: 'expired' };
    }
    const user = [...this.users.values()].find(candidate => candidate.id === session.userId);
    if (!user || user.accountStatus !== 'active') {
      session.revoked = true;
      return { status: 'disabled' };
    }
    if (session.currentHash === input.currentTokenHash) {
      session.consumed.add(input.currentTokenHash);
      session.history.add(input.nextTokenHash);
      session.currentHash = input.nextTokenHash;
      return { status: 'rotated', userId: session.userId };
    }
    if (session.consumed.has(input.currentTokenHash)) {
      session.revoked = true;
      return { status: 'replay' };
    }
    return { status: 'invalid' };
  }

  async revokeByRefreshToken(sessionId: string, tokenHash: string): Promise<string | null> {
    const session = this.sessions.get(sessionId);
    if (!session || session.revoked || !session.history.has(tokenHash)) return null;
    session.revoked = true;
    return session.userId;
  }

  async createPasswordReset(input: {
    requestId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    for (const reset of this.resets.values()) {
      if (reset.userId === input.userId) reset.used = true;
    }
    this.resets.set(input.tokenHash, {
      userId: input.userId,
      expiresAt: input.expiresAt,
      used: false,
    });
  }

  async invalidatePasswordReset(tokenHash: string): Promise<void> {
    const reset = this.resets.get(tokenHash);
    if (reset) reset.used = true;
  }

  async completePasswordReset(input: {
    tokenHash: string;
    passwordHash: string;
    now: Date;
  }): Promise<string | null> {
    const reset = this.resets.get(input.tokenHash);
    if (!reset || reset.used || reset.expiresAt <= input.now) return null;
    const user = [...this.users.values()].find(candidate => candidate.id === reset.userId);
    if (!user || user.accountStatus !== 'active') return null;
    reset.used = true;
    user.passwordHash = input.passwordHash;
    for (const session of this.sessions.values()) {
      if (session.userId === user.id) session.revoked = true;
    }
    return user.id;
  }

  async getDepartment(code: DepartmentCode) {
    return { code, name: code };
  }

  async recordAudit(event: AuthAuditEvent): Promise<void> {
    this.audit.push(event);
  }
}

function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: 'test',
    port: 4000,
    databaseUrl: 'postgresql://test:test@localhost:5432/test',
    databaseSsl: false,
    jwtAccessSecret: 'test-access-secret-that-is-long-enough-123456',
    tokenHashSecret: 'test-token-hash-secret-that-is-long-enough-123456',
    corsOrigins: [],
    trustProxy: false,
    loginRateLimit: 10,
    resetRateLimit: 5,
    smtp: undefined,
    ...overrides,
  };
}

async function createFixture(
  configOverrides: Partial<AppConfig> = {},
  enableResetEmail = true,
  failResetDelivery = false,
) {
  const repository = new MemoryAuthRepository();
  const adminPasswordHash = await hashPassword(INITIAL_PASSWORD);
  const hodPasswordHash = await hashPassword(INITIAL_PASSWORD);
  const disabledPasswordHash = await hashPassword(INITIAL_PASSWORD);
  const adminId = randomUUID();
  const hodId = randomUUID();
  const disabledId = randomUUID();
  repository.users.set(adminId, {
    id: adminId,
    identifier: 'ADMIN-TEST',
    email: 'admin@example.invalid',
    displayName: 'Test Admin',
    passwordHash: adminPasswordHash,
    accountStatus: 'active',
    role: 'admin',
    departmentCodes: [],
  });
  repository.users.set(hodId, {
    id: hodId,
    identifier: 'HOD-CSE',
    email: 'hod@example.invalid',
    displayName: 'Test HOD',
    passwordHash: hodPasswordHash,
    accountStatus: 'active',
    role: 'hod',
    departmentCodes: ['CSE'],
  });
  repository.users.set(disabledId, {
    id: disabledId,
    identifier: 'DISABLED-USER',
    email: 'disabled@example.invalid',
    displayName: 'Disabled User',
    passwordHash: disabledPasswordHash,
    accountStatus: 'disabled',
    role: 'student',
    departmentCodes: ['ISE'],
  });
  const studentId = randomUUID();
  repository.users.set(studentId, {
    id: studentId,
    identifier: '1GA23CS001',
    email: 'student@example.invalid',
    displayName: 'Test Student',
    passwordHash: adminPasswordHash,
    accountStatus: 'active',
    role: 'student',
    departmentCodes: ['CSE'],
  });
  const staffId = randomUUID();
  repository.users.set(staffId, {
    id: staffId,
    identifier: 'PCC-CSE',
    email: 'pcc@example.invalid',
    displayName: 'Test Placement Coordinator',
    passwordHash: adminPasswordHash,
    accountStatus: 'active',
    role: 'pcc',
    departmentCodes: ['CSE'],
  });

  const sentResetTokens: string[] = [];
  const mailer: ResetEmailSender = {
    async sendPasswordReset({ token }) {
      if (failResetDelivery) throw new Error('mail transport failed');
      sentResetTokens.push(token);
    },
  };
  const config = testConfig(configOverrides);
  let now = new Date();
  const service = new AuthService(
    repository,
    config,
    enableResetEmail ? mailer : undefined,
    () => new Date(now),
  );
  const workflowRepository = {
    getProfile: async () => null,
    upsertProfile: async (profile: never) => profile,
    listDrives: async () => [],
    registerForDrive: async () => ({ registered: false, reason: 'Test fixture.' }),
    submitCorrection: async () => ({ id: '00000000-0000-4000-8000-000000000002' }),
    updateNotificationPreferences: async () => undefined,
  };
  const app = createApp({
    config,
    authService: service,
    repository,
    workflowRepository,
  });
  return {
    app,
    repository,
    sentResetTokens,
    config,
    adminId,
    hodId,
    advanceClock: (milliseconds: number) => {
      now = new Date(now.getTime() + milliseconds);
    },
  };
}

async function login(
  app: ReturnType<typeof createApp>,
  identifier = 'ADMIN-TEST',
  password = INITIAL_PASSWORD,
) {
  return request(app)
    .post('/api/v1/auth/login')
    .send({ identifier, password, rememberMe: false });
}

describe('mobile authentication API', () => {
  it('authenticates using the stored password hash and derives the assigned role', async () => {
    const { app, repository } = await createFixture();
    const response = await login(app);

    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe('admin');
    expect(response.body.user.permissions).toContain('departments:read:any');
    expect(response.body.refreshToken).toBeTruthy();
    expect(repository.users.get(response.body.user.id)?.passwordHash).not.toBe(INITIAL_PASSWORD);
    expect(await verifyPassword(INITIAL_PASSWORD, repository.users.get(response.body.user.id)!.passwordHash)).toBe(true);
  });

  it.each([
    ['student USN', '1GA23CS001', 'student'],
    ['student email', 'student@example.invalid', 'student'],
    ['staff login ID', 'PCC-CSE', 'pcc'],
    ['staff email', 'pcc@example.invalid', 'pcc'],
    ['admin email', 'admin@example.invalid', 'admin'],
  ])('authenticates with a %s and derives the assigned role', async (_kind, identifier, role) => {
    const { app } = await createFixture();
    const response = await login(app, identifier);

    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe(role);
  });

  it('authenticates accounts for all ten server-assigned roles', async () => {
    const { app, repository, adminId } = await createFixture();
    const passwordHash = repository.users.get(adminId)!.passwordHash;

    for (const role of ROLE_CODES) {
      const id = randomUUID();
      repository.users.set(id, {
        id,
        identifier: `ROLE-${role.toUpperCase()}`,
        email: null,
        displayName: role,
        passwordHash,
        accountStatus: 'active',
        role,
        departmentCodes: DEPARTMENT_SCOPED_ROLES.has(role) ? ['CSE'] : [],
      });

      const response = await login(app, `ROLE-${role.toUpperCase()}`);
      expect(response.status).toBe(200);
      expect(response.body.user.role).toBe(role);
    }
  });

  it('rejects invalid credentials and disabled accounts without revealing account state', async () => {
    const { app } = await createFixture();
    const badPassword = await login(app, 'ADMIN-TEST', 'wrong password 2026');
    const disabled = await login(app, 'DISABLED-USER');

    expect(badPassword.status).toBe(401);
    expect(disabled.status).toBe(401);
    expect(badPassword.body.error.message).toBe(disabled.body.error.message);
  });

  it('rejects role selection and invalid login bodies', async () => {
    const { app } = await createFixture();
    const escalation = await request(app)
      .post('/api/v1/auth/login')
      .send({
        identifier: 'ADMIN-TEST',
        password: INITIAL_PASSWORD,
        role: 'admin',
      });
    const invalid = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: ' ' });

    expect(escalation.status).toBe(400);
    expect(invalid.status).toBe(400);
  });

  it('requires a valid, unexpired access token and restores server-derived roles', async () => {
    const { app, config } = await createFixture();
    const anonymous = await request(app).get('/api/v1/me');
    const signedIn = await login(app);
    const currentUser = await request(app)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${signedIn.body.accessToken}`);
    const expiredToken = signAccessToken(
      signedIn.body.user.id,
      'f8a5fbdf-6c77-4ed7-a185-b39b4a1f2c08',
      config.jwtAccessSecret,
      new Date(Date.now() - 20 * 60 * 1000),
    );
    const expired = await request(app)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${expiredToken}`);

    expect(anonymous.status).toBe(401);
    expect(currentUser.status).toBe(200);
    expect(currentUser.body.user.role).toBe('admin');
    expect(expired.status).toBe(401);
  });

  it('uses a bounded longer server session when remember-me is selected', async () => {
    const { app, repository } = await createFixture();
    const signedIn = await request(app)
      .post('/api/v1/auth/login')
      .send({
        identifier: 'ADMIN-TEST',
        password: INITIAL_PASSWORD,
        rememberMe: true,
      });
    const session = [...repository.sessions.values()][0];

    expect(signedIn.status).toBe(200);
    expect(session?.expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 60 * 60 * 1000);
    expect(session?.expiresAt.getTime()).toBeLessThan(Date.now() + 31 * 24 * 60 * 60 * 1000);
  });

  it('rotates refresh tokens and revokes a session when a consumed token is reused', async () => {
    const { app } = await createFixture();
    const initial = await login(app);
    const rotated = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: initial.body.refreshToken });
    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: initial.body.refreshToken });
    const afterReplay = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rotated.body.refreshToken });

    expect(rotated.status).toBe(200);
    expect(rotated.body.refreshToken).not.toBe(initial.body.refreshToken);
    expect(replay.status).toBe(401);
    expect(afterReplay.status).toBe(401);
  });

  it('rejects a refresh token after its server session expires', async () => {
    const { app, advanceClock } = await createFixture();
    const initial = await login(app);
    advanceClock(13 * 60 * 60 * 1000);
    const expired = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: initial.body.refreshToken });

    expect(expired.status).toBe(401);
  });

  it('revokes the server session on logout', async () => {
    const { app } = await createFixture();
    const tokens = await login(app);
    const logout = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: tokens.body.refreshToken });
    const protectedRequest = await request(app)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${tokens.body.accessToken}`);

    expect(logout.status).toBe(204);
    expect(protectedRequest.status).toBe(401);
  });

  it('sends one-time reset tokens, expires them, and invalidates sessions on password reset', async () => {
    const { app, sentResetTokens } = await createFixture();
    const beforeReset = await login(app);
    const requested = await request(app)
      .post('/api/v1/auth/password-reset/requests')
      .send({ identifier: 'admin@example.invalid' });
    expect(requested.status).toBe(202);
    expect(sentResetTokens).toHaveLength(1);

    const completed = await request(app)
      .post('/api/v1/auth/password-reset/completions')
      .send({ token: sentResetTokens[0], newPassword: RESET_PASSWORD });
    const replay = await request(app)
      .post('/api/v1/auth/password-reset/completions')
      .send({ token: sentResetTokens[0], newPassword: INITIAL_PASSWORD });
    const invalidatedSession = await request(app)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${beforeReset.body.accessToken}`);
    const oldPassword = await login(app, 'ADMIN-TEST', INITIAL_PASSWORD);
    const newPassword = await login(app, 'ADMIN-TEST', RESET_PASSWORD);

    expect(completed.status).toBe(200);
    expect(replay.status).toBe(400);
    expect(invalidatedSession.status).toBe(401);
    expect(oldPassword.status).toBe(401);
    expect(newPassword.status).toBe(200);
  });

  it('does not accept an expired password reset token', async () => {
    const { app, sentResetTokens, advanceClock } = await createFixture();
    await request(app)
      .post('/api/v1/auth/password-reset/requests')
      .send({ identifier: 'ADMIN-TEST' });
    advanceClock(16 * 60 * 1000);
    const reset = await request(app)
      .post('/api/v1/auth/password-reset/completions')
      .send({ token: sentResetTokens[0], newPassword: RESET_PASSWORD });
    expect(reset.status).toBe(400);
  });

  it('keeps password-reset delivery errors indistinguishable and audits the failure', async () => {
    const { app, repository } = await createFixture({}, true, true);
    const failedDelivery = await request(app)
      .post('/api/v1/auth/password-reset/requests')
      .send({ identifier: 'ADMIN-TEST' });
    const unknownAccount = await request(app)
      .post('/api/v1/auth/password-reset/requests')
      .send({ identifier: 'missing-user' });

    expect(failedDelivery.status).toBe(202);
    expect(failedDelivery.body).toEqual(unknownAccount.body);
    expect(repository.audit.some(event => event.eventType === 'password_reset_delivery_failed')).toBe(true);
    expect([...repository.resets.values()].every(reset => reset.used)).toBe(true);
  });

  it('limits authentication attempts and handles database readiness failures', async () => {
    const { app, repository } = await createFixture({ loginRateLimit: 2 });
    const first = await login(app, 'missing-user');
    const second = await login(app, 'missing-user');
    const limited = await login(app, 'missing-user');
    repository.pingFailure = true;
    const unhealthy = await request(app).get('/api/v1/health');

    expect(first.status).toBe(401);
    expect(second.status).toBe(401);
    expect(limited.status).toBe(429);
    expect(unhealthy.status).toBe(503);
  });

  it('fails authentication closed when the persistent rate limiter is unavailable', async () => {
    const { app, repository } = await createFixture();
    repository.rateLimitFailure = true;
    const response = await login(app);

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('auth_unavailable');
  });

  it('restricts HOD department access to the assigned department', async () => {
    const { app, repository, hodId } = await createFixture();
    const unassignedHodId = randomUUID();
    const assignedHod = repository.users.get(hodId);
    if (!assignedHod) throw new Error('Test HOD fixture is missing.');
    repository.users.set(unassignedHodId, {
      ...assignedHod,
      id: unassignedHodId,
      identifier: 'HOD-UNASSIGNED',
      role: 'hod',
      departmentCodes: [],
    });
    const signedIn = await login(app, 'HOD-CSE');
    const unassignedSignIn = await login(app, 'HOD-UNASSIGNED');
    const ownDepartment = await request(app)
      .get('/api/v1/departments/CSE')
      .set('Authorization', `Bearer ${signedIn.body.accessToken}`);
    const otherDepartment = await request(app)
      .get('/api/v1/departments/ECE')
      .set('Authorization', `Bearer ${signedIn.body.accessToken}`);

    expect(signedIn.body.user.role).toBe('hod');
    expect(unassignedSignIn.status).toBe(401);
    expect(ownDepartment.status).toBe(200);
    expect(otherDepartment.status).toBe(403);
  });

  it('reports reset delivery as unavailable when SMTP is not configured', async () => {
    const { app } = await createFixture({}, false);
    const unavailable = await request(app)
      .post('/api/v1/auth/password-reset/requests')
      .send({ identifier: 'ADMIN-TEST' });

    expect(unavailable.status).toBe(503);
    expect(unavailable.body.error.code).toBe('password_reset_unavailable');
  });
});
