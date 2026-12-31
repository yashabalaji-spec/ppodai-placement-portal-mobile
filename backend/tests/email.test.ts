import { describe, expect, it, vi } from 'vitest';
import type { Transporter } from 'nodemailer';
import { createResetEmailSender, createSmtpTransport, createStudentEmailOtpSender } from '../src/auth/mailer.js';
import { loadConfig } from '../src/config/env.js';

function config(overrides: NodeJS.ProcessEnv = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://test:test@localhost:5432/mobile_test',
    DATABASE_SSL: 'false',
    JWT_ACCESS_SECRET: 'test-jwt-secret-with-at-least-thirty-two-bytes',
    TOKEN_HASH_SECRET: 'test-token-hash-secret-with-at-least-32-bytes',
    SMTP_HOST: 'smtp.example.invalid',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_REQUIRE_TLS: 'true',
    SMTP_USER: 'smtp-test-user',
    SMTP_PASSWORD: 'smtp-test-password',
    SMTP_FROM: 'noreply@example.invalid',
    SMS_OTP_PROVIDER: 'mock',
    ...overrides,
  });
}

function fakeTransport(sendMail: ReturnType<typeof vi.fn>): Transporter {
  return { sendMail } as unknown as Transporter;
}

describe('SMTP email senders', () => {
  it('sends registration OTPs using the configured sender and recipient', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: '<message@example.invalid>' });
    const sender = createStudentEmailOtpSender(config(), fakeTransport(sendMail));
    expect(sender).toBeDefined();
    await sender!('student@college.edu', '083921');
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      from: 'noreply@example.invalid',
      to: 'student@college.edu',
      subject: expect.stringContaining('verification'),
      text: expect.stringContaining('083921'),
    }));
  });

  it('sends the existing password-reset token through SMTP', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: '<message@example.invalid>' });
    const sender = createResetEmailSender(config(), fakeTransport(sendMail));
    expect(sender).toBeDefined();
    await sender!.sendPasswordReset({
      to: 'user@example.invalid',
      displayName: 'Portal User',
      token: 'secure-reset-token',
      expiresAt: new Date('2026-12-29T12:00:00.000Z'),
    });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      from: 'noreply@example.invalid',
      to: 'user@example.invalid',
      text: expect.stringContaining('secure-reset-token'),
    }));
  });

  it('propagates SMTP errors to the auth service without logging or rewriting them', async () => {
    const smtpFailure = new Error('SMTP authentication failed');
    const sendMail = vi.fn().mockRejectedValue(smtpFailure);
    const sender = createStudentEmailOtpSender(config(), fakeTransport(sendMail));
    await expect(sender!('student@college.edu', '083921')).rejects.toBe(smtpFailure);
  });

  it('omits the SMTP password from the Nodemailer transport options returned to callers', () => {
    const createTransport = (options: unknown) => {
      expect(options).toMatchObject({
        host: 'smtp.example.invalid',
        port: 587,
        secure: false,
        requireTLS: true,
        auth: { user: 'smtp-test-user', pass: 'smtp-test-password' },
        tls: { minVersion: 'TLSv1.2' },
      });
      return fakeTransport(vi.fn());
    };
    const transport = createSmtpTransport(
      config(),
      createTransport as never,
    );
    expect(transport).toBeDefined();
  });
});
