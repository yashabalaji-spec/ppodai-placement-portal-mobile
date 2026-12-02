import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { createApp } from './app.js';
import {
  createResetEmailSender,
  createStudentEmailOtpSender,
} from './auth/mailer.js';
import { AuthService } from './auth/service.js';
import { PgAuthRepository } from './auth/pgRepository.js';
import { loadConfig } from './config/env.js';
import { createPool } from './db/pool.js';
import type { StudentWorkflowRepository, StudentProfileRecord, DriveRecord } from './workflows/types.js';
import type { DepartmentCode } from './auth/roles.js';
import { HttpError } from './errors.js';
import {
  MockSmsOtpProvider,
  Msg91OtpProvider,
} from './domain/smsOtpProvider.js';
import type { SmsOtpProvider } from './domain/smsOtpProvider.js';
import { StudentRegistrationService } from './student-registration-service.js';
import { runStudentRegistrationCleanupWorker } from './student-registration-cleanup.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config);
  const repository = new PgAuthRepository(pool);
  const authService = new AuthService(
    repository,
    config,
    createResetEmailSender(config),
  );
  const workflowProfiles = new Map<string, StudentProfileRecord>();
  const workflowRepository: StudentWorkflowRepository = {
    getProfile: async userId => {
      const cachedProfile = workflowProfiles.get(userId);
      if (cachedProfile) return cachedProfile;

      const result = await pool.query<{
        usn: string;
        full_name: string;
        college_email: string | null;
        personal_email: string | null;
        mobile: string | null;
        department_code: string;
        batch: string;
        admission_year: number;
        graduation_year: number | null;
        ug_degree: string | null;
        masters_degree: string | null;
        masters_specialization: string | null;
        cgpa: string | number | null;
        active_backlogs: number;
        verification_status: StudentProfileRecord['verificationStatus'];
        profile_locked: boolean;
      }>(
        `SELECT usn, full_name, college_email, personal_email, mobile,
                department_code, batch, admission_year, graduation_year,
                ug_degree, masters_degree, masters_specialization, cgpa,
                active_backlogs, verification_status, profile_locked
         FROM student_profiles
         WHERE user_id = $1`,
        [userId],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        userId,
        usn: row.usn,
        fullName: row.full_name,
        collegeEmail: row.college_email ?? '',
        personalEmail: row.personal_email ?? undefined,
        mobile: row.mobile ?? '',
        departmentCode: row.department_code as DepartmentCode,
        batch: row.batch,
        admissionYear: row.admission_year,
        graduationYear: row.graduation_year ?? undefined,
        ugDegree: row.ug_degree ?? '',
        mastersDegree: row.masters_degree ?? undefined,
        mastersSpecialization: row.masters_specialization ?? undefined,
        cgpa: Number(row.cgpa ?? 0),
        activeBacklogs: row.active_backlogs,
        verificationStatus: row.verification_status,
        profileLocked: row.profile_locked,
      };
    },
    upsertProfile: async profile => {
      await pool.query(
        `INSERT INTO student_profiles (
           user_id, usn, full_name, college_email, personal_email, mobile,
           department_code, batch, admission_year, graduation_year, ug_degree,
           masters_degree, masters_specialization, cgpa, active_backlogs,
           verification_status
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16
         )
         ON CONFLICT (user_id) DO UPDATE SET
           usn = EXCLUDED.usn,
           full_name = EXCLUDED.full_name,
           college_email = EXCLUDED.college_email,
           personal_email = EXCLUDED.personal_email,
           mobile = EXCLUDED.mobile,
           department_code = EXCLUDED.department_code,
           batch = EXCLUDED.batch,
           admission_year = EXCLUDED.admission_year,
           graduation_year = EXCLUDED.graduation_year,
           ug_degree = EXCLUDED.ug_degree,
           masters_degree = EXCLUDED.masters_degree,
           masters_specialization = EXCLUDED.masters_specialization,
           cgpa = EXCLUDED.cgpa,
           active_backlogs = EXCLUDED.active_backlogs,
           updated_at = NOW()`,
        [
          profile.userId,
          profile.usn,
          profile.fullName,
          profile.collegeEmail,
          profile.personalEmail ?? null,
          profile.mobile,
          profile.departmentCode,
          profile.batch,
          profile.admissionYear,
          profile.graduationYear ?? null,
          profile.ugDegree,
          profile.mastersDegree ?? null,
          profile.mastersSpecialization ?? null,
          profile.cgpa,
          profile.activeBacklogs,
          profile.verificationStatus,
        ],
      );
      workflowProfiles.set(profile.userId, profile);
      return profile;
    },
    reviewStudentVerification: async input => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const profileResult = await client.query<{
          college_email_verified_at: Date | null;
          phone_verified_at: Date | null;
        }>(
          `SELECT college_email_verified_at, phone_verified_at
           FROM student_profiles
           WHERE user_id = $1
           FOR UPDATE`,
          [input.userId],
        );
        const profile = profileResult.rows[0];
        if (!profile) {
          throw new HttpError(404, 'student_profile_not_found', 'Student profile was not found.');
        }
        if (
          input.status === 'verified' &&
          (!profile.college_email_verified_at || !profile.phone_verified_at)
        ) {
          throw new HttpError(
            409,
            'contact_verification_required',
            'Both college email and phone must be verified before profile approval.',
          );
        }
        const requestResult = await client.query<{ id: string }>(
          `SELECT id
           FROM student_verification_requests
           WHERE user_id = $1 AND status = 'submitted'
           ORDER BY submitted_at DESC
           LIMIT 1
           FOR UPDATE`,
          [input.userId],
        );
        const verificationRequest = requestResult.rows[0];
        if (!verificationRequest) {
          throw new HttpError(409, 'verification_not_pending', 'No pending profile verification request was found.');
        }
        await client.query(
          `UPDATE student_profiles
           SET verification_status = $2,
               profile_locked = $3,
               updated_at = NOW()
           WHERE user_id = $1`,
          [
            input.userId,
            input.status,
            input.status !== 'verified',
          ],
        );
        await client.query(
          `UPDATE student_verification_requests
           SET status = $2,
               reviewer_user_id = $3,
               remarks = $4,
               reviewed_at = NOW()
           WHERE id = $1`,
          [
            verificationRequest.id,
            input.status === 'verified' ? 'approved' : 'rejected',
            input.reviewerUserId,
            input.remarks,
          ],
        );
        await client.query(
          `INSERT INTO placement_audit_events (
             id, actor_user_id, action, entity_type, entity_id, metadata
           )
           VALUES ($1, $2, $3, 'student_profile', $4, $5::jsonb)`,
          [
            randomUUID(),
            input.reviewerUserId,
            `student_profile_${input.status}`,
            input.userId,
            JSON.stringify({ remarks: input.remarks }),
          ],
        );
        await client.query('COMMIT');
        workflowProfiles.delete(input.userId);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    listDrives: async (): Promise<DriveRecord[]> => [
      {
        id: '00000000-0000-4000-8000-000000000001',
        companyName: 'Amazon',
        roleTitle: 'SDE I',
        ctcLpa: 18,
        departments: ['CSE', 'ISE', 'AIML', 'AIDS'],
        minCgpa: 7.5,
        maxActiveBacklogs: 0,
        opensAt: '2026-11-20T09:00:00Z',
        closesAt: '2026-12-10T23:59:00Z',
        eligibleDepartments: ['CSE', 'ISE', 'AIML', 'AIDS'],
      },
    ],
    registerForDrive: async input => ({
      registered: !workflowProfiles.has(input.userId) ||
        (workflowProfiles.get(input.userId)?.cgpa ?? 0) >= 7.5,
      reason: workflowProfiles.has(input.userId) ? undefined : 'Profile is required.',
    }),
    submitCorrection: async () => ({ id: '00000000-0000-4000-8000-000000000002' }),
    updateNotificationPreferences: async () => undefined,
  };
  let smsOtpProvider: SmsOtpProvider = new MockSmsOtpProvider();
  if (config.smsOtpProvider === 'msg91') {
    if (!config.msg91AuthKey || !config.msg91OtpTemplateId) {
      throw new Error('MSG91 OTP configuration is incomplete.');
    }
    smsOtpProvider = new Msg91OtpProvider(
      config.msg91AuthKey,
      config.msg91OtpTemplateId,
    );
  }
  const studentEmailOtpSender = createStudentEmailOtpSender(config);
  const studentRegistrationService = config.studentRegistrationOtpHmacKey
    ? new StudentRegistrationService(
        pool,
        smsOtpProvider,
        config.studentRegistrationOtpHmacKey,
        config.studentCollegeEmailDomains,
        studentEmailOtpSender ?? (async () => {
          throw new HttpError(
            503,
            'email_provider_unavailable',
            'Student email verification delivery is not configured.',
          );
        }),
      )
    : undefined;
  const app = createApp({
    config,
    authService,
    repository,
    workflowRepository,
    ...(studentRegistrationService ? { studentRegistrationService } : {}),
  });
  const registrationCleanupController = new AbortController();
  if (studentRegistrationService) {
    void runStudentRegistrationCleanupWorker(
      pool,
      registrationCleanupController.signal,
    ).catch(error => {
      console.error(JSON.stringify({
        event: 'student_registration_cleanup_failed',
        errorType: error instanceof Error ? error.name : 'UnknownError',
      }));
    });
  }
  const rateLimitCleanup = setInterval(async () => {
    try {
      await repository.pruneRateLimits(new Date(Date.now() - 24 * 60 * 60 * 1000));
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'rate_limit_cleanup_failed',
          errorType: error instanceof Error ? error.name : 'UnknownError',
        }),
      );
    }
  }, 6 * 60 * 60 * 1000);
  rateLimitCleanup.unref();
  const server = app.listen(config.port, '0.0.0.0', () => {
    console.info(JSON.stringify({ event: 'api_started', port: config.port }));
  });

  const shutdown = (signal: string) => {
    console.info(JSON.stringify({ event: 'api_shutdown_started', signal }));
    registrationCleanupController.abort();
    clearInterval(rateLimitCleanup);
    server.close(error => {
      if (error) {
        console.error(
          JSON.stringify({ event: 'api_shutdown_failed', errorType: error.name }),
        );
        process.exitCode = 1;
      }
      void pool.end();
    });
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch(error => {
  console.error(
    JSON.stringify({
      event: 'api_start_failed',
      errorType: error instanceof Error ? error.name : 'UnknownError',
      message: error instanceof Error ? error.message : 'Unknown failure',
    }),
  );
  process.exitCode = 1;
});
