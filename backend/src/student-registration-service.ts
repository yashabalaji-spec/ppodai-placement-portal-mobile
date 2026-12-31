import { createHmac, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { HttpError as AuthError } from './errors.js';
import {
  createResetCode,
  hashOtp,
  matchesOtp,
} from './domain/otp.js';
import { hashPassword, verifyPassword } from './auth/password.js';
import { isAllowedCollegeEmail } from './domain/studentRegistrationPolicy.js';
import type { SmsOtpProvider } from './domain/smsOtpProvider.js';

const EMAIL_OTP_LIFETIME_MINUTES = 10;
const PHONE_OTP_LIFETIME_MINUTES = 10;
const REGISTRATION_LIFETIME_MINUTES = 30;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_RESENDS = 3;
const MAX_VERIFICATION_ATTEMPTS = 5;
const MAX_DESTINATION_SENDS_PER_HOUR = 5;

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
    private readonly studentCollegeEmailDomains: readonly string[],
    private readonly sendCollegeEmailOtp: CollegeEmailOtpSender,
    private readonly now: () => number = Date.now,
  ) {}

  async start(input: StudentRegistrationInput): Promise<StudentRegistrationDelivery> {
    const id = randomUUID();
    const identifier = input.usn.trim().toUpperCase();
    const collegeEmail = input.collegeEmail.trim().toLowerCase();
    if (!isAllowedCollegeEmail(collegeEmail, this.studentCollegeEmailDomains)) {
      throw new AuthError(
        400,
        'college_email_domain_not_allowed',
        'Use an approved college email address.',
      );
    }
    const personalEmail = input.personalEmail.trim().toLowerCase();
    const phone = normalizedPhone(input.phone);
    const emailOtp = createResetCode();
    const passwordHash = await hashPassword(input.password);
    const emailCodeHmac = hashOtp(id, emailOtp, this.otpHmacKey);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `DELETE FROM student_registration_requests
         WHERE request_expires_at <= NOW()`,
      );
      const pendingResult = await client.query<PendingRegistration>(
        `SELECT *
        FROM student_registration_requests
        WHERE LOWER(BTRIM(identifier)) = $1
            OR LOWER(BTRIM(college_email)) = $2
        LIMIT 1
        FOR UPDATE`,
        [identifier.toLowerCase(), collegeEmail],
      );

      const pending = pendingResult.rows[0];

      if (pending) {
        const sameDetails =
          pending.identifier.toUpperCase() === identifier &&
          pending.college_email.toLowerCase() === collegeEmail;

        const samePassword = await verifyPassword(
          input.password,
          pending.password_hash,
        );

        if (!sameDetails || !samePassword) {
          throw new AuthError(
            409,
            'registration_conflict',
            'An account or registration request already uses this USN or college email.',
          );
        }

        await client.query('COMMIT');

        return {
          registrationId: pending.id,
          emailSent: Boolean(pending.email_sent_at),
          phoneSent: Boolean(pending.phone_sent_at),
        };
      }
      const existing = await client.query(
        `SELECT 1
         FROM users account
         WHERE LOWER(BTRIM(account.identifier)) = $1
            OR LOWER(BTRIM(COALESCE(account.email, ''))) = $2
            OR EXISTS (
              SELECT 1 FROM student_profiles profile
              WHERE LOWER(BTRIM(profile.usn)) = $3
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
      this.sendEmailOtp(collegeEmail, emailOtp),
      this.sendPhoneOtp(phone, false),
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
      const matches = matchesOtp(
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
      await this.pool.query(
        `UPDATE student_registration_requests
         SET phone_verification_attempts = GREATEST(phone_verification_attempts - 1, 0),
             updated_at = NOW()
         WHERE id = $1 AND phone_verified_at IS NULL
           AND request_expires_at > NOW()`,
        [registrationId],
      );
      throw new AuthError(
        503,
        'sms_provider_unavailable',
        'Phone verification is temporarily unavailable. Try again later.',
      );
    }
    if (!matches) {
      if (registration.phone_verification_attempts + 1 >= MAX_VERIFICATION_ATTEMPTS) {
        await this.pool.query(
          'DELETE FROM student_registration_requests WHERE id = $1',
          [registrationId],
        );
        throw new AuthError(
          429,
          'verification_attempts_exceeded',
          'Too many verification attempts. Start again.',
        );
      }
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
            hashOtp(registrationId, emailOtp, this.otpHmacKey),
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
        await this.sendEmailOtp(registration.college_email, emailOtp);
      } else if (channel === 'phone') {
        await this.sendPhoneOtp(registration.phone, resendPhone);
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
      } else {
        await this.pool.query(
          `UPDATE student_registration_requests
           SET phone_sent_at = $2, phone_otp_expires_at = $3,
               phone_resend_count = $4, updated_at = NOW()
           WHERE id = $1 AND phone_resend_count = $5
             AND phone_verified_at IS NULL`,
          [
            registrationId,
            registration.phone_sent_at,
            registration.phone_otp_expires_at,
            registration.phone_resend_count,
            registration.phone_resend_count + 1,
          ],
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

  private async sendEmailOtp(email: string, otp: string): Promise<void> {
    await this.reserveDelivery('email', email);
    await this.sendCollegeEmailOtp(email, otp);
  }

  private async sendPhoneOtp(phone: string, resend: boolean): Promise<void> {
    await this.reserveDelivery('phone', phone);
    if (resend) {
      await this.smsProvider.resendOtp(phone);
    } else {
      await this.smsProvider.sendOtp(phone);
    }
  }

  private async reserveDelivery(
    channel: 'email' | 'phone',
    destination: string,
  ): Promise<void> {
    const destinationHmac = createHmac('sha256', this.otpHmacKey)
      .update(`${channel}:${destination.toLowerCase()}`)
      .digest('hex');
    const result = await this.pool.query(
      `INSERT INTO student_registration_delivery_limits (
         channel, destination_hmac, window_started_at, last_sent_at, send_count
       )
       VALUES ($1, $2, NOW(), NOW(), 1)
       ON CONFLICT (channel, destination_hmac) DO UPDATE
       SET window_started_at = CASE
             WHEN student_registration_delivery_limits.window_started_at
               <= NOW() - INTERVAL '1 hour' THEN NOW()
             ELSE student_registration_delivery_limits.window_started_at
           END,
           send_count = CASE
             WHEN student_registration_delivery_limits.window_started_at
               <= NOW() - INTERVAL '1 hour' THEN 1
             ELSE student_registration_delivery_limits.send_count + 1
           END,
           last_sent_at = NOW()
       WHERE (
           student_registration_delivery_limits.window_started_at
             <= NOW() - INTERVAL '1 hour'
           OR student_registration_delivery_limits.send_count < $3
         )
         AND student_registration_delivery_limits.last_sent_at
           <= NOW() - ($4 * INTERVAL '1 second')
       RETURNING send_count`,
      [
        channel,
        destinationHmac,
        MAX_DESTINATION_SENDS_PER_HOUR,
        RESEND_COOLDOWN_SECONDS,
      ],
    );
    if (result.rows.length === 0) {
      throw new AuthError(
        429,
        'delivery_rate_limited',
        'Too many verification code requests. Wait before trying again.',
      );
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

      const userId = randomUUID();
      const roleAssignmentId = randomUUID();
      const verificationRequestId = randomUUID();
      await client.query(
        `INSERT INTO users (
           id, identifier, email, display_name, account_status
         )
         VALUES ($1, $2, $3, $4, 'active')`,
        [
          userId,
          registration.identifier,
          registration.college_email,
          registration.full_name,
        ],
      );
      await client.query(
        `INSERT INTO user_credentials (user_id, password_hash)
         VALUES ($1, $2)`,
        [userId, registration.password_hash],
      );
      await client.query(
        `INSERT INTO user_role_assignments (
           id, user_id, role_code, assigned_by
         )
         VALUES ($1, $2, 'student', NULL)`,
        [roleAssignmentId, userId],
      );
      await client.query(
        `INSERT INTO user_role_departments (assignment_id, department_code)
         VALUES ($1, $2)`,
        [roleAssignmentId, registration.department_code],
      );
      await client.query(
        `INSERT INTO student_profiles (
           user_id, student_registration_id, usn, full_name, college_email,
           personal_email, mobile, department_code, batch, admission_year,
           ug_degree, semester, college_email_verified_at, phone_verified_at,
           profile_locked, verification_status
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
           NOW(), NOW(), TRUE, 'submitted'
         )`,
        [
          userId,
          registrationId,
          registration.identifier,
          registration.full_name,
          registration.college_email,
          registration.personal_email,
          registration.phone,
          registration.department_code,
          String(registration.batch_year),
          registration.batch_year,
          registration.degree,
          registration.semester,
        ],
      );
      await client.query(
        `INSERT INTO student_verification_requests (
           id, user_id, requested_by, status
         )
         VALUES ($1, $2, $2, 'submitted')`,
        [verificationRequestId, userId],
      );
      await client.query(
        `INSERT INTO auth_audit_events (
           id, user_id, event_type, request_id, metadata
         )
         VALUES ($1, $2, 'student_registration_activated', $3, $4::jsonb)`,
        [
          randomUUID(),
          userId,
          registrationId,
          JSON.stringify({ departmentCode: registration.department_code }),
        ],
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
      `SELECT account.identifier
       FROM student_profiles profile
       JOIN users account ON account.id = profile.user_id
       WHERE profile.student_registration_id = $1
         AND profile.college_email_verified_at IS NOT NULL
         AND profile.phone_verified_at IS NOT NULL
         AND account.account_status = 'active'`,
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
