import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { AuthService } from '../src/auth/service.js';
import type { AuthContext } from '../src/auth/types.js';
import { signAccessToken } from '../src/auth/tokens.js';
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
  patchProfile: async () => { throw new Error('Not implemented in test fixture.'); },
  listDrives: async () => [],
  listStudentDrives: async () => [],
  listStudentRegistrations: async () => [],
  listCompanies: async () => [],
  createCompany: async () => ({ id: '00000000-0000-4000-8000-000000000006' }),
  createDrive: async () => ({ id: '00000000-0000-4000-8000-000000000007' }),
  createResume: async () => ({ id: '00000000-0000-4000-8000-000000000003' }),
  listStudentResumes: async () => [],
  getStudentResume: async () => null,
  generateStudentResume: async () => ({}),
  listVerificationQueue: async () => [],
  saveReminderPolicy: async () => undefined,
  queueReminders: async () => 0,
  getNotificationAudit: async () => [],
  getDriveRegistrationExport: async () => [],
  getAnalytics: async () => ({}),
  registerForDrive: async () => ({ registered: false, reason: 'Test fixture.' }),
  submitOffCampusOffer: async () => ({ id: '00000000-0000-4000-8000-000000000004' }),
  submitOptOut: async () => ({ id: '00000000-0000-4000-8000-000000000005', status: 'submitted' }),
  listStudentOptOuts: async () => [],
  listOffCampusOffers: async () => [],
  listStudentBonds: async () => [],
  acceptStudentBond: async () => ({}),
  getCurrentCorrection: async () => null,
  listCorrectionRequests: async () => [],
  reviewCorrection: async () => undefined,
  submitCorrection: async () => ({ id: '00000000-0000-4000-8000-000000000002' }),
  updateNotificationPreferences: async () => undefined,
  getNotificationPreferences: async () => null,
  listStudentNotifications: async () => [],
  markNotificationRead: async () => false,
  listPccDrives: async () => [],
  listDriveRegistrations: async () => [],
  updateDriveRegistration: async () => ({}),
  listSpcNotices: async () => [],
  createSpcNotice: async () => ({}),
  listAttendanceDrives: async () => [],
  listAttendanceRecords: async () => [],
  scanAttendance: async () => ({}),
  correctAttendance: async () => ({}),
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

describe('attendance API authorization and department scope', () => {
  const driveId = '00000000-0000-4000-8000-000000000011';
  const recordId = '00000000-0000-4000-8000-000000000012';

  function createAuthenticatedApp(context: AuthContext) {
    const scopedAuthRepository: AuthRepository = {
      ...authRepository,
      getAuthContext: async () => context,
    };
    const authService = new AuthService(scopedAuthRepository, config);
    const app = createApp({
      config,
      authService,
      repository: scopedAuthRepository,
      workflowRepository,
    });
    const token = signAccessToken(
      context.id,
      context.sessionId,
      config.jwtAccessSecret,
      new Date(),
    );
    return { app, token };
  }

  function makeContext(
    role: AuthContext['role'],
    departmentCodes: AuthContext['departmentCodes'] = [],
  ): AuthContext {
    return {
      id: '00000000-0000-4000-8000-000000000013',
      identifier: 'workflow-test',
      email: null,
      displayName: 'Workflow Test',
      role,
      departmentCodes,
      permissions: [],
      sessionId: '00000000-0000-4000-8000-000000000014',
    };
  }

  it('denies attendance access to students and makes principal attendance read-only', async () => {
    const scanAttendance = vi.spyOn(workflowRepository, 'scanAttendance');
    const correctAttendance = vi.spyOn(workflowRepository, 'correctAttendance');
    const student = createAuthenticatedApp(makeContext('student', ['CSE']));
    expect((await request(student.app)
      .get('/api/v1/attendance/drives')
      .set('Authorization', `Bearer ${student.token}`)).status).toBe(403);

    const principal = createAuthenticatedApp(makeContext('principal'));
    const read = await request(principal.app)
      .get('/api/v1/attendance/drives')
      .set('Authorization', `Bearer ${principal.token}`);
    expect(read.status).toBe(200);

    const scan = await request(principal.app)
      .post(`/api/v1/attendance/drives/${driveId}/scans`)
      .set('Authorization', `Bearer ${principal.token}`)
      .send({ barcode: '1GA21CS001' });
    expect(scan.status).toBe(403);

    const correction = await request(principal.app)
      .patch(`/api/v1/attendance/records/${recordId}`)
      .set('Authorization', `Bearer ${principal.token}`)
      .send({ status: 'yes', reason: 'Verified against entry log' });
    expect(correction.status).toBe(403);
    expect(scanAttendance).not.toHaveBeenCalled();
    expect(correctAttendance).not.toHaveBeenCalled();
    scanAttendance.mockRestore();
    correctAttendance.mockRestore();
  });

  it('passes only the HOD assigned department to attendance reads and writes', async () => {
    const appContext = createAuthenticatedApp(makeContext('hod', ['CSE']));
    const listDrives = vi.spyOn(workflowRepository, 'listAttendanceDrives');
    const listRecords = vi.spyOn(workflowRepository, 'listAttendanceRecords');
    const scanAttendance = vi.spyOn(workflowRepository, 'scanAttendance');
    const correctAttendance = vi.spyOn(workflowRepository, 'correctAttendance');
    const headers = { Authorization: `Bearer ${appContext.token}` };

    expect((await request(appContext.app)
      .get('/api/v1/attendance/drives').set(headers)).status).toBe(200);
    expect((await request(appContext.app)
      .get(`/api/v1/attendance/drives/${driveId}/records`).set(headers)).status).toBe(200);
    expect((await request(appContext.app)
      .post(`/api/v1/attendance/drives/${driveId}/scans`)
      .set(headers).send({ barcode: '1GA21CS001' })).status).toBe(200);
    expect((await request(appContext.app)
      .patch(`/api/v1/attendance/records/${recordId}`)
      .set(headers).send({ status: 'yes', reason: 'Verified against entry log' })).status).toBe(200);

    expect(listDrives).toHaveBeenCalledWith(['CSE']);
    expect(listRecords).toHaveBeenCalledWith(driveId, ['CSE']);
    expect(scanAttendance).toHaveBeenCalledWith(expect.objectContaining({
      driveId,
      departmentCodes: ['CSE'],
    }));
    expect(correctAttendance).toHaveBeenCalledWith(expect.objectContaining({
      recordId,
      departmentCodes: ['CSE'],
    }));
    listDrives.mockRestore();
    listRecords.mockRestore();
    scanAttendance.mockRestore();
    correctAttendance.mockRestore();
  });
});
