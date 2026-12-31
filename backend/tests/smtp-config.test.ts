import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';

function environment(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://test:test@localhost:5432/mobile_test',
    DATABASE_SSL: 'true',
    JWT_ACCESS_SECRET: 'test-jwt-secret-with-at-least-thirty-two-bytes',
    TOKEN_HASH_SECRET: 'test-token-hash-secret-with-at-least-32-bytes',
    STUDENT_REGISTRATION_OTP_HMAC_KEY: 'test-registration-key-with-at-least-32',
    STUDENT_COLLEGE_EMAIL_DOMAINS: 'college.edu',
    SMS_OTP_PROVIDER: 'msg91',
    MSG91_AUTH_KEY: 'test-auth-key',
    MSG91_OTP_TEMPLATE_ID: 'test-template',
    SMTP_HOST: 'smtp.example.invalid',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_REQUIRE_TLS: 'true',
    SMTP_USER: 'smtp-user',
    SMTP_PASSWORD: 'smtp-password',
    SMTP_FROM: 'noreply@example.invalid',
    ...overrides,
  };
}

describe('active SMTP configuration', () => {
  it('accepts STARTTLS settings and exposes the configured transport requirements', () => {
    const config = loadConfig(environment());
    expect(config.smtp).toMatchObject({
      host: 'smtp.example.invalid',
      port: 587,
      secure: false,
      requireTls: true,
      user: 'smtp-user',
      from: 'noreply@example.invalid',
    });
  });

  it('rejects production SMTP configurations that do not require TLS', () => {
    expect(() => loadConfig(environment({ SMTP_REQUIRE_TLS: 'false' })))
      .toThrow('SMTP_REQUIRE_TLS must be true in production.');
  });

  it('requires all SMTP credentials and sender settings when SMTP is partly configured', () => {
    expect(() => loadConfig(environment({ SMTP_PASSWORD: '' })))
      .toThrow(/SMTP_HOST, SMTP_USER, SMTP_PASSWORD and SMTP_FROM/);
  });

  it('allows SMTP to remain unconfigured in non-production environments', () => {
    const config = loadConfig(environment({
      NODE_ENV: 'development',
      SMTP_HOST: '',
      SMTP_USER: '',
      SMTP_PASSWORD: '',
      SMTP_FROM: '',
    }));
    expect(config.smtp).toBeUndefined();
  });
});
