import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { HttpError } from '../src/errors.js';
import type { SmsOtpProvider } from '../src/domain/smsOtpProvider.js';
import { StudentRegistrationService } from '../src/student-registration-service.js';

type TestRegistration = Record<string, unknown> & {
  id: string;
  email_code_hmac: string | null;
  email_sent_at: Date | null;
  email_resend_count: number;
};

function registrationHarness(sendEmail: (email: string, otp: string) => Promise<void>) {
  let now = Date.now();
  let registration: TestRegistration | null = null;
  const sms: SmsOtpProvider = {
    sendOtp: vi.fn().mockResolvedValue(undefined),
    resendOtp: vi.fn().mockResolvedValue(undefined),
    verifyOtp: vi.fn().mockResolvedValue(true),
  };
  const client = {
    async query(sql: string, values: unknown[] = []) {
      const statement = sql.replace(/\s+/g, ' ').trim();
      if (statement.startsWith('SELECT 1 FROM users account')) {
        return { rows: [], rowCount: 0 };
      }
      if (statement.startsWith('INSERT INTO student_registration_requests')) {
        registration = {
          id: values[0],
          identifier: values[1],
          full_name: values[2],
          college_email: values[3],
          personal_email: values[4],
          phone: values[5],
          department_code: values[6],
          degree: values[7],
          batch_year: values[8],
          semester: values[9],
          password_hash: values[10],
          email_code_hmac: values[11],
          email_otp_expires_at: new Date(now + 10 * 60_000),
          email_verification_attempts: 0,
          email_sent_at: null,
          email_resend_count: 0,
          email_verified_at: null,
          phone_otp_expires_at: null,
          phone_verification_attempts: 0,
          phone_sent_at: null,
          phone_resend_count: 0,
          phone_verified_at: null,
          request_expires_at: new Date(now + 30 * 60_000),
        };
        return { rows: [], rowCount: 1 };
      }
      if (statement.startsWith('SELECT * FROM student_registration_requests')) {
        return { rows: registration ? [registration] : [], rowCount: registration ? 1 : 0 };
      }
      if (statement.includes('SET email_code_hmac = $2')) {
        if (registration) {
          registration.email_code_hmac = String(values[1]);
          registration.email_otp_expires_at = new Date(now + Number(values[2]) * 60_000);
          registration.email_sent_at = new Date(now);
          registration.email_resend_count += 1;
          registration.email_verification_attempts = 0;
        }
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const pool = {
    async connect() {
      return client;
    },
    async query(sql: string, values: unknown[] = []) {
      const statement = sql.replace(/\s+/g, ' ').trim();
      if (statement.startsWith('INSERT INTO student_registration_delivery_limits')) {
        return { rows: [{ send_count: 1 }], rowCount: 1 };
      }
      if (registration && statement.includes('SET email_sent_at = NOW()')) {
        registration.email_sent_at = new Date(now);
      }
      if (registration && statement.includes('SET email_code_hmac = NULL')) {
        registration.email_code_hmac = null;
        registration.email_otp_expires_at = null;
        registration.email_sent_at = null;
      }
      void values;
      return { rows: [], rowCount: 1 };
    },
  } as unknown as Pool;
  const service = new StudentRegistrationService(
    pool,
    sms,
    Buffer.alloc(32, 4),
    ['college.edu'],
    sendEmail,
    () => now,
  );
  return {
    service,
    sms,
    advanceTime(milliseconds: number) {
      now += milliseconds;
    },
    get registration() {
      return registration;
    },
  };
}

const validInput = {
  fullName: 'Test Student',
  usn: '1GA21CS001',
  personalEmail: 'student.personal@example.invalid',
  collegeEmail: 'student@college.edu',
  phone: '+919876543210',
  departmentCode: 'CSE',
  degree: 'B.E. Computer Science',
  batchYear: 2025,
  semester: 7,
  password: 'StrongPassword2026',
};

describe('student registration email delivery', () => {
  it('sends an OTP during registration without returning the OTP', async () => {
    const sendEmail = vi.fn().mockResolvedValue(undefined);
    const harness = registrationHarness(sendEmail);
    const result = await harness.service.start(validInput);
    expect(result).toMatchObject({ emailSent: true, phoneSent: true });
    expect(sendEmail).toHaveBeenCalledWith(
      'student@college.edu',
      expect.stringMatching(/^\d{6}$/),
    );
    expect(JSON.stringify(result)).not.toContain(sendEmail.mock.calls[0][1]);
    expect(harness.registration?.email_code_hmac).not.toBe(sendEmail.mock.calls[0][1]);
  });

  it('sends a new OTP when the email channel is resent', async () => {
    const sendEmail = vi.fn().mockResolvedValue(undefined);
    const harness = registrationHarness(sendEmail);
    const result = await harness.service.start(validInput);
    harness.advanceTime(61_000);
    await harness.service.resend(result.registrationId, 'email');
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(sendEmail.mock.calls[0][1]).toMatch(/^\d{6}$/);
    expect(sendEmail.mock.calls[1][1]).toMatch(/^\d{6}$/);
  });

  it('returns a safe unavailable error when a resend fails at SMTP', async () => {
    let sendCount = 0;
    const harness = registrationHarness(async () => {
      sendCount += 1;
      if (sendCount === 2) throw new Error('SMTP password must not surface');
    });
    const result = await harness.service.start(validInput);
    harness.advanceTime(61_000);
    await expect(harness.service.resend(result.registrationId, 'email')).rejects.toMatchObject({
      status: 503,
      code: 'email_provider_unavailable',
    } satisfies Partial<HttpError>);
    expect(harness.registration?.email_code_hmac).toBeNull();
  });
});
