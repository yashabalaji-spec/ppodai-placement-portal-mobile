import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { AuthService } from '../src/auth/service.js';
import type { StudentRegistrationServicePort } from '../src/auth/studentRegistrationRoutes.js';
import type { AuthRepository } from '../src/auth/types.js';
import type { AppConfig } from '../src/config/env.js';
import type { StudentRegistrationInput } from '../src/student-registration-service.js';
import type { StudentWorkflowRepository } from '../src/workflows/types.js';

const config = {
  nodeEnv: 'test',
  port: 4000,
  databaseUrl: 'postgresql://invalid.invalid/unused',
  databaseSsl: false,
  jwtAccessSecret: 'x'.repeat(32),
  tokenHashSecret: 'y'.repeat(32),
  corsOrigins: [],
  trustProxy: false,
  authLoginRateLimit: 10,
  authResetRateLimit: 5,
  smtp: null,
} satisfies AppConfig;

const authRepository = {
  ping: async () => undefined,
  consumeRateLimit: async () => ({ allowed: true, retryAfterSeconds: 0 }),
  pruneRateLimits: async () => undefined,
  findUserByIdentifier: async () => null,
  createSession: async () => undefined,
  getAuthContext: async () => null,
  rotateRefreshToken: async () => ({ status: 'invalid' as const }),
  revokeByRefreshToken: async () => null,
  createPasswordReset: async () => undefined,
  invalidatePasswordReset: async () => undefined,
  completePasswordReset: async () => null,
  getDepartment: async () => null,
  recordAudit: async () => undefined,
} satisfies AuthRepository;

const workflowRepository = {
  getProfile: async () => null,
  upsertProfile: async (profile: never) => profile,
  listDrives: async () => [],
  registerForDrive: async () => ({ registered: false, reason: 'Test fixture.' }),
  submitCorrection: async () => ({ id: '00000000-0000-4000-8000-000000000002' }),
  updateNotificationPreferences: async () => undefined,
} satisfies StudentWorkflowRepository;

function createRegistrationService(): StudentRegistrationServicePort {
  return {
    start: vi.fn(async (_input: StudentRegistrationInput) => ({
      registrationId: '4a8607e1-2db1-4320-bc9f-655933a7ac01',
      emailSent: true,
      phoneSent: true,
    })),
    getProgress: async () => ({
      emailVerified: false,
      phoneVerified: false,
      activated: false,
    }),
    verifyEmail: async () => ({
      emailVerified: true,
      phoneVerified: false,
      activated: false,
    }),
    verifyPhone: async () => ({
      emailVerified: false,
      phoneVerified: true,
      activated: false,
    }),
    resend: async () => undefined,
  };
}

describe('student registration API validation', () => {
  it('rejects invalid student registration', async () => {
    const authService = new AuthService(authRepository, config);
    const app = createApp({
      config,
      authService,
      repository: authRepository,
      workflowRepository,
      studentRegistrationService: createRegistrationService(),
    });
    const response = await request(app)
      .post('/api/v1/auth/student-registrations')
      .send({ fullName: 'A', usn: '', password: 'short', departmentCode: 'BAD' });
    expect(response.status).toBe(400);
  });

  it('accepts valid details and starts both contact-verification channels', async () => {
    const authService = new AuthService(authRepository, config);
    const service = createRegistrationService();
    const app = createApp({
      config,
      authService,
      repository: authRepository,
      workflowRepository,
      studentRegistrationService: service,
    });
    const response = await request(app)
      .post('/api/v1/auth/student-registrations')
      .send({
        fullName: 'Test Student',
        usn: '1GA21CS042',
        personalEmail: 'student@example.com',
        collegeEmail: 'student@gat.ac.in',
        phone: '+919876543210',
        departmentCode: 'CSE',
        degree: 'BE',
        batchYear: 2026,
        semester: 7,
        password: 'A secure student password 2026',
      });
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      registrationId: '4a8607e1-2db1-4320-bc9f-655933a7ac01',
      emailSent: true,
      phoneSent: true,
    });
    expect(service.start).toHaveBeenCalledTimes(1);
  });

  it('requires authentication for profile and drive registration routes', async () => {
    const authService = new AuthService(authRepository, config);
    const app = createApp({ config, authService, repository: authRepository, workflowRepository });
    expect((await request(app).get('/api/v1/student/profile')).status).toBe(401);
    expect((await request(app).post('/api/v1/drives/registrations').send({
      driveId: '00000000-0000-4000-8000-000000000001',
      answers: {},
    })).status).toBe(401);
  });

  it('requires authorization for PCC analytics and exports', async () => {
    const authService = new AuthService(authRepository, config);
    const app = createApp({ config, authService, repository: authRepository, workflowRepository });
    expect((await request(app).get('/api/v1/pcc/analytics')).status).toBe(401);
    expect((await request(app).post('/api/v1/pcc/exports/registrations').send({
      driveId: '00000000-0000-4000-8000-000000000001',
      rows: [],
    })).status).toBe(401);
  });
});
