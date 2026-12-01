import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { AuthError } from './auth-service.js';
import {
  createResetCode,
  hashResetCode,
  matchesResetCode,
} from './domain/otp.js';
import { hashPassword } from './domain/password.js';
import type { SmsOtpProvider } from './domain/smsOtpProvider.js';

const EMAIL_OTP_LIFETIME_MINUTES = 10;
const PHONE_OTP_LIFETIME_MINUTES = 10;
const REGISTRATION_LIFETIME_MINUTES = 30;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_RESENDS = 3;
const MAX_VERIFICATION_ATTEMPTS = 5;

export type StudentRegistrationInput = {
  fullName: string;
  usn: string;
  personalEmail: string;
  collegeEmail: string;
  phone: string;
  departmentCode: string;
  degree: string;
  batchYear: number;
  semester: number;
  password: string;
};

export type StudentRegistrationProgress = {
  emailVerified: boolean;
  phoneVerified: boolean;
  activated: boolean;
  identifier?: string;
};

export type StudentRegistrationDelivery = {
  registrationId: string;
  emailSent: boolean;
  phoneSent: boolean;
};

export type CollegeEmailOtpSender = (
  email: string,
  otp: string,
) => Promise<void>;

type PendingRegistration = {
  id: string;
  identifier: string;
  full_name: string;
  college_email: string;
  personal_email: string;
  phone: string;
  department_code: string;
  degree: string;
  batch_year: number;
  semester: number;
  password_hash: string;
  email_code_hmac: string | null;
  email_otp_expires_at: Date | null;
  email_verification_attempts: number;
  email_sent_at: Date | null;
  email_resend_count: number;
  email_verified_at: Date | null;
  phone_otp_expires_at: Date | null;
  phone_verification_attempts: number;
  phone_sent_at: Date | null;
  phone_resend_count: number;
  phone_verified_at: Date | null;
  request_expires_at: Date;
};

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}

function normalizedPhone(phone: string): string {
  return phone.replace(/[\s()-]/g, '');
}

function isExpired(date: Date | null, now: number): boolean {
  return !date || date.getTime() <= now;
}

export class StudentRegistrationService {
  constructor(
    private readonly pool: Pool,
    private readonly smsProvider: SmsOtpProvider,
    private readonly otpHmacKey: Buffer,
    private readonly sendCollegeEmailOtp: CollegeEmailOtpSender,
    private readonly now: () => number = Date.now,
  ) {}

  async start(input: StudentRegistrationInput): Promise<StudentRegistrationDelivery> {
    const id = randomUUID();
    const identifier = input.usn.trim().toUpperCase();
    const collegeEmail = input.collegeEmail.trim().toLowerCase();
    const personalEmail = input.personalEmail.trim().toLowerCase();
    const phone = normalizedPhone(input.phone);
    const emailOtp = createResetCode();
    const passwordHash = await hashPassword(input.password);
    const emailCodeHmac = hashResetCode(id, emailOtp, this.otpHmacKey);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `DELETE FROM student_registration_requests
         WHERE request_expires_at <= NOW()`,
      );
      const existing = await client.query(
        `SELECT 1
         FROM mobile_users account
         WHERE account.identifier_normalized = $1
            OR LOWER(BTRIM(account.email)) = $2
            OR EXISTS (
              SELECT 1 FROM student_profiles profile
              WHERE profile.student_number = $3
            )
         LIMIT 1`,
        [identifier.toLowerCase(), collegeEmail, identifier],
      );
      if (existing.rows.length > 0) {
        throw new AuthError(
          409,
          'registration_conflict',
          'An account already uses this USN or college email.',
        );
      }

      await client.query(
        `INSERT INTO student_registration_requests (
           id, identifier, identifier_normalized, full_name, college_email,
           college_email_normalized, personal_email, phone, department_code,
           degree, batch_year, semester, password_hash, email_code_hmac,
           email_otp_expires_at, request_expires_at
         )
         VALUES (
           $1, $2, LOWER(BTRIM($2)), $3, $4, LOWER(BTRIM($4)), $5, $6, $7,
           $8, $9, $10, $11, $12,
           NOW() + ($13 * INTERVAL '1 minute'),
           NOW() + ($14 * INTERVAL '1 minute')
         )`,
        [
          id,
          identifier,
          input.fullName.trim(),
          collegeEmail,
          personalEmail,
          phone,
          input.departmentCode,
          input.degree.trim(),
          input.batchYear,
          input.semester,
          passwordHash,
          emailCodeHmac,
          EMAIL_OTP_LIFETIME_MINUTES,
          REGISTRATION_LIFETIME_MINUTES,
        ],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof AuthError) throw error;
      if (isUniqueViolation(error)) {
        throw new AuthError(
          409,
          'registration_conflict',
          'An account or registration request already uses this USN or college email.',
        );
      }
      throw error;
    } finally {
      client.release();
    }

    const [emailResult, phoneResult] = await Promise.allSettled([
      this.sendCollegeEmailOtp(collegeEmail, emailOtp),
      this.smsProvider.sendOtp(phone),
    ]);
    const emailSent = emailResult.status === 'fulfilled';
    const phoneSent = phoneResult.status === 'fulfilled';
    await Promise.all([
      this.pool.query(
        emailSent
          ? `UPDATE student_registration_requests
             SET email_sent_at = NOW(), updated_at = NOW() WHERE id = $1`
          : `UPDATE student_registration_requests
             SET email_code_hmac = NULL, email_otp_expires_at = NULL,
                 updated_at = NOW() WHERE id = $1`,
        [id],
      ),
      this.pool.query(
        phoneSent
          ? `UPDATE student_registration_requests
             SET phone_sent_at = NOW(),
                 phone_otp_expires_at = NOW() + ($2 * INTERVAL '1 minute'),
                 updated_at = NOW() WHERE id = $1`
          : `UPDATE student_registration_requests
             SET updated_at = NOW() WHERE id = $1`,
        [id, PHONE_OTP_LIFETIME_MINUTES],
      ),
    ]);
    return { registrationId: id, emailSent, phoneSent };
  }

  async verifyEmail(
    registrationId: string,
    suppliedOtp: string,
  ): Promise<StudentRegistrationProgress> {
    const client = await this.pool.connect();
    let committed = false;
    try {
      await client.query('BEGIN');
      const result = await client.query<PendingRegistration>(
        `SELECT *
         FROM student_registration_requests
         WHERE id = $1 AND request_expires_at > NOW()
         FOR UPDATE`,
        [registrationId],
      );
      const registration = result.rows[0];
      if (!registration) {
        await client.query('ROLLBACK');
        committed = true;
        return this.activatedProgress(registrationId);
      }
      if (registration.email_verified_at) {
        await client.query('COMMIT');
        committed = true;
        return this.activateIfVerified(registrationId);
      }
      if (isExpired(registration.email_otp_expires_at, this.now()) ||
          !registration.email_code_hmac) {
        throw new AuthError(400, 'verification_expired', 'The email code is expired. Request a new code.');
      }
      if (registration.email_verification_attempts >= MAX_VERIFICATION_ATTEMPTS) {
        await client.query(
          'DELETE FROM student_registration_requests WHERE id = $1',
          [registrationId],
        );
        await client.query('COMMIT');
        committed = true;
        throw new AuthError(429, 'verification_attempts_exceeded', 'Too many verification attempts. Start again.');
      }
      const matches = matchesResetCode(
        registration.email_code_hmac,
        registrationId,
        suppliedOtp,
        this.otpHmacKey,
      );
      if (!matches) {
        const nextAttempts = registration.email_verification_attempts + 1;
        if (nextAttempts >= MAX_VERIFICATION_ATTEMPTS) {
          await client.query(
            'DELETE FROM student_registration_requests WHERE id = $1',
            [registrationId],
          );
        } else {
          await client.query(
            `UPDATE student_registration_requests
             SET email_verification_attempts = $2, updated_at = NOW()
             WHERE id = $1`,
            [registrationId, nextAttempts],
          );
        }
        await client.query('COMMIT');
        committed = true;
        throw new AuthError(
          nextAttempts >= MAX_VERIFICATION_ATTEMPTS ? 429 : 400,
          nextAttempts >= MAX_VERIFICATION_ATTEMPTS
            ? 'verification_attempts_exceeded'
            : 'invalid_verification_code',
          nextAttempts >= MAX_VERIFICATION_ATTEMPTS
            ? 'Too many verification attempts. Start again.'
            : 'The email verification code is invalid.',
        );
      }
      await client.query(
        `UPDATE student_registration_requests
         SET email_verified_at = NOW(), email_code_hmac = NULL,
             email_otp_expires_at = NULL, updated_at = NOW()
         WHERE id = $1`,
        [registrationId],
      );
      await client.query('COMMIT');
      committed = true;
    } catch (error) {
      if (!committed) await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return this.activateIfVerified(registrationId);
  }

  async getProgress(
    registrationId: string,
  ): Promise<StudentRegistrationProgress> {
    const result = await this.pool.query<{
      email_verified_at: Date | null;
      phone_verified_at: Date | null;
    }>(
      `SELECT email_verified_at, phone_verified_at
       FROM student_registration_requests
       WHERE id = $1 AND request_expires_at > NOW()`,
      [registrationId],
    );
    const registration = result.rows[0];
    if (!registration) {
      return this.activatedProgress(registrationId);
    }
    return {
      emailVerified: Boolean(registration.email_verified_at),
      phoneVerified: Boolean(registration.phone_verified_at),
      activated: false,
    };
  }

  async verifyPhone(
    registrationId: string,
    suppliedOtp: string,
  ): Promise<StudentRegistrationProgress> {
    const client = await this.pool.connect();
    let registration: PendingRegistration | undefined;
    try {
      await client.query('BEGIN');
      const result = await client.query<PendingRegistration>(
        `SELECT *
         FROM student_registration_requests
         WHERE id = $1 AND request_expires_at > NOW()
         FOR UPDATE`,
        [registrationId],
      );
      registration = result.rows[0];
      if (!registration) {
        await client.query('ROLLBACK');
        return this.activatedProgress(registrationId);
      }
      if (registration.phone_verified_at) {
        await client.query('COMMIT');
        return this.activateIfVerified(registrationId);
      }
      if (isExpired(registration.phone_otp_expires_at, this.now()) ||
          !registration.phone_sent_at) {
        throw new AuthError(400, 'verification_expired', 'The phone code is expired. Request a new code.');
      }
      if (registration.phone_verification_attempts >= MAX_VERIFICATION_ATTEMPTS) {
        await client.query(
          'DELETE FROM student_registration_requests WHERE id = $1',
          [registrationId],
        );
        await client.query('COMMIT');
        throw new AuthError(429, 'verification_attempts_exceeded', 'Too many verification attempts. Start again.');
      }
      await client.query(
        `UPDATE student_registration_requests
         SET phone_verification_attempts = phone_verification_attempts + 1,
             updated_at = NOW()
         WHERE id = $1`,
        [registrationId],
      );
      await client.query('COMMIT');
    } catch (error) {
      if (!(error instanceof AuthError && error.status === 429)) {
        await client.query('ROLLBACK');
      }
      throw error;
    } finally {
      client.release();
    }

    if (!registration) {
      return this.activatedProgress(registrationId);
    }
    let matches: boolean;
    try {
      matches = await this.smsProvider.verifyOtp(registration.phone, suppliedOtp);
    } catch {
      throw new AuthError(
        503,
        'sms_provider_unavailable',
        'Phone verification is temporarily unavailable. Try again later.',
      );
    }
    if (!matches) {
      throw new AuthError(400, 'invalid_verification_code', 'The phone verification code is invalid.');
    }
    await this.pool.query(
      `UPDATE student_registration_requests
       SET phone_verified_at = NOW(), phone_otp_expires_at = NULL,
           updated_at = NOW()
       WHERE id = $1 AND request_expires_at > NOW()`,
      [registrationId],
    );
    return this.activateIfVerified(registrationId);
  }

  async resend(
    registrationId: string,
    channel: 'email' | 'phone',
  ): Promise<void> {
    const client = await this.pool.connect();
    let registration: PendingRegistration;
    let emailOtp: string | undefined;
    let resendPhone = false;
    try {
      await client.query('BEGIN');
      const result = await client.query<PendingRegistration>(
        `SELECT *
         FROM student_registration_requests
         WHERE id = $1 AND request_expires_at > NOW()
         FOR UPDATE`,
        [registrationId],
      );
      const row = result.rows[0];
      if (!row) {
        throw new AuthError(400, 'registration_expired', 'This registration request is no longer available.');
      }
      registration = row;
      if (channel === 'email') {
        if (row.email_verified_at) {
          throw new AuthError(409, 'already_verified', 'The college email is already verified.');
        }
        this.assertResendAllowed(row.email_sent_at, row.email_resend_count);
        emailOtp = createResetCode();
        await client.query(
          `UPDATE student_registration_requests
           SET email_code_hmac = $2,
               email_otp_expires_at = NOW() + ($3 * INTERVAL '1 minute'),
               email_sent_at = NOW(), email_resend_count = email_resend_count + 1,
               email_verification_attempts = 0, updated_at = NOW()
           WHERE id = $1`,
          [
            registrationId,
            hashResetCode(registrationId, emailOtp, this.otpHmacKey),
            EMAIL_OTP_LIFETIME_MINUTES,
          ],
        );
      } else {
        if (row.phone_verified_at) {
          throw new AuthError(409, 'already_verified', 'The phone number is already verified.');
        }
        this.assertResendAllowed(row.phone_sent_at, row.phone_resend_count);
        resendPhone = Boolean(row.phone_sent_at);
        await client.query(
          `UPDATE student_registration_requests
           SET phone_sent_at = NOW(), phone_otp_expires_at = NOW() + ($2 * INTERVAL '1 minute'),
               phone_resend_count = phone_resend_count + 1, updated_at = NOW()
           WHERE id = $1`,
          [registrationId, PHONE_OTP_LIFETIME_MINUTES],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    try {
      if (channel === 'email' && emailOtp) {
        await this.sendCollegeEmailOtp(registration.college_email, emailOtp);
      } else if (channel === 'phone') {
        if (resendPhone) {
          await this.smsProvider.resendOtp(registration.phone);
        } else {
          await this.smsProvider.sendOtp(registration.phone);
        }
      }
    } catch {
      if (channel === 'email') {
        await this.pool.query(
          `UPDATE student_registration_requests
           SET email_code_hmac = NULL, email_otp_expires_at = NULL,
               email_sent_at = NULL,
               email_resend_count = GREATEST(email_resend_count - 1, 0),
               updated_at = NOW()
           WHERE id = $1`,
          [registrationId],
        );
      }
      throw new AuthError(
        503,
        channel === 'email' ? 'email_provider_unavailable' : 'sms_provider_unavailable',
        `${channel === 'email' ? 'Email' : 'Phone'} verification is temporarily unavailable. Try again later.`,
      );
    }
  }

  private assertResendAllowed(
    sentAt: Date | null,
    resendCount: number,
  ): void {
    if (resendCount >= MAX_RESENDS) {
      throw new AuthError(429, 'resend_limit_exceeded', 'The verification code resend limit has been reached.');
    }
    if (sentAt && this.now() - sentAt.getTime() < RESEND_COOLDOWN_SECONDS * 1000) {
      throw new AuthError(429, 'resend_cooldown', 'Wait before requesting another verification code.');
    }
  }

  private async activateIfVerified(
    registrationId: string,
  ): Promise<StudentRegistrationProgress> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<PendingRegistration>(
        `SELECT *
         FROM student_registration_requests
         WHERE id = $1 AND request_expires_at > NOW()
         FOR UPDATE`,
        [registrationId],
      );
      const registration = result.rows[0];
      if (!registration) {
        await client.query('ROLLBACK');
        return this.activatedProgress(registrationId);
      }
      const emailVerified = Boolean(registration.email_verified_at);
      const phoneVerified = Boolean(registration.phone_verified_at);
      if (!emailVerified || !phoneVerified) {
        await client.query('COMMIT');
        return { emailVerified, phoneVerified, activated: false };
      }

      const user = await client.query<{ id: string }>(
        `INSERT INTO mobile_users (
           identifier, identifier_normalized, email, display_name, password_hash,
           role_code, department_code, is_active, email_verified_at,
           phone_verified_at, student_registration_id
         )
         VALUES (
           $1, LOWER(BTRIM($1)), $2, $3, $4, 'student', $5, TRUE,
           NOW(), NOW(), $6
         )
         RETURNING id`,
        [
          registration.identifier,
          registration.college_email,
          registration.full_name,
          registration.password_hash,
          registration.department_code,
          registrationId,
        ],
      );
      const userId = user.rows[0]?.id;
      if (!userId) {
        throw new Error('Student account activation failed.');
      }
      await client.query(
        `INSERT INTO student_profiles (
           user_id, student_number, department_code, semester, batch_year, phone,
           academic_data, personal_data, profile_locked, verification_status
         )
         VALUES (
           $1, $2, $3, $4, $5, $6,
           jsonb_build_object('degree', $7),
           jsonb_build_object('personalEmail', $8),
           TRUE, 'pending'
         )`,
        [
          userId,
          registration.identifier,
          registration.department_code,
          registration.semester,
          registration.batch_year,
          registration.phone,
          registration.degree,
          registration.personal_email,
        ],
      );
      await client.query(
        `INSERT INTO security_audit_events (user_id, event_type)
         VALUES ($1, 'student_account_activated')`,
        [userId],
      );
      await client.query(
        'DELETE FROM student_registration_requests WHERE id = $1',
        [registrationId],
      );
      await client.query('COMMIT');
      return {
        emailVerified: true,
        phoneVerified: true,
        activated: true,
        identifier: registration.identifier,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      if (isUniqueViolation(error)) {
        throw new AuthError(
          409,
          'registration_conflict',
          'An account already uses this USN or college email.',
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  private async activatedProgress(
    registrationId: string,
  ): Promise<StudentRegistrationProgress> {
    const result = await this.pool.query<{ identifier: string }>(
      `SELECT identifier FROM mobile_users
       WHERE student_registration_id = $1 AND is_active IS TRUE
         AND email_verified_at IS NOT NULL AND phone_verified_at IS NOT NULL`,
      [registrationId],
    );
    const identifier = result.rows[0]?.identifier;
    if (!identifier) {
      throw new AuthError(
        400,
        'registration_expired',
        'This registration request is no longer available.',
      );
    }
    return {
      emailVerified: true,
      phoneVerified: true,
      activated: true,
      identifier,
    };
  }
}
