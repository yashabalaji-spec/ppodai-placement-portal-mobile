import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { loadConfig } from '../config.js';

function validEnvironment(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://test:test@localhost:5432/mobile_test',
    DATABASE_SSL: 'false',
    ACCESS_TOKEN_SECRET: 'test-secret-with-more-than-thirty-two-bytes',
    RESET_OTP_HMAC_KEY: randomBytes(32).toString('base64'),
    RESET_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    STUDENT_REGISTRATION_OTP_HMAC_KEY: randomBytes(32).toString('base64'),
    STUDENT_COLLEGE_EMAIL_DOMAINS: 'college.edu, students.college.edu',
    SMTP_HOST: 'localhost',
    SMTP_PORT: '1025',
    SMTP_SECURE: 'false',
    SMTP_USER: 'test',
    SMTP_PASSWORD: 'test',
    SMTP_FROM: 'PPODAI Test <test@example.edu>',
    ...overrides,
  };
}

test('local config defaults to the non-production mock SMS provider', () => {
  assert.equal(loadConfig(validEnvironment()).smsOtpProvider, 'mock');
});

test('production rejects mock SMS verification and requires MSG91 credentials', () => {
  const productionBase = validEnvironment({
    NODE_ENV: 'production',
    DATABASE_SSL: 'true',
    SMTP_SECURE: 'true',
  });

  assert.throws(
    () => loadConfig({ ...productionBase, SMS_OTP_PROVIDER: 'mock' }),
    /Production requires the MSG91 OTP provider/,
  );
  assert.throws(
    () => loadConfig({ ...productionBase, SMS_OTP_PROVIDER: 'msg91' }),
    /MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID are required/,
  );
});

test('MSG91 is enabled only with both backend configuration values', () => {
  const config = loadConfig(validEnvironment({
    SMS_OTP_PROVIDER: 'msg91',
    MSG91_AUTH_KEY: 'test-auth-key',
    MSG91_OTP_TEMPLATE_ID: 'test-template',
  }));
  assert.equal(config.smsOtpProvider, 'msg91');
  assert.equal(config.msg91AuthKey, 'test-auth-key');
  assert.equal(config.msg91OtpTemplateId, 'test-template');
});

test('college email domains are normalized, deduplicated and validated', () => {
  const config = loadConfig(validEnvironment({
    STUDENT_COLLEGE_EMAIL_DOMAINS: 'College.edu, college.edu, students.college.edu',
  }));
  assert.deepEqual(config.studentCollegeEmailDomains, [
    'college.edu',
    'students.college.edu',
  ]);
  assert.throws(
    () => loadConfig(validEnvironment({ STUDENT_COLLEGE_EMAIL_DOMAINS: 'not a domain' })),
    /STUDENT_COLLEGE_EMAIL_DOMAINS/,
  );
});
