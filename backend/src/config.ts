export type AppConfig = {
  port: number;
  databaseUrl: string;
  databaseSsl: boolean;
  jwtSecret: Uint8Array;
  resetOtpHmacKey: Buffer;
  resetOtpEncryptionKey: Buffer;
  studentRegistrationOtpHmacKey: Buffer;
  studentCollegeEmailDomains: string[];
  smsOtpProvider: 'msg91' | 'mock';
  msg91AuthKey?: string;
  msg91OtpTemplateId?: string;
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    password: string;
    from: string;
  };
  production: boolean;
};

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function decodeKey(env: NodeJS.ProcessEnv, name: string): Buffer {
  const value = required(env, name);
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32 || key.toString('base64') !== value) {
    throw new Error(`${name} must be a base64-encoded 32-byte key.`);
  }
  return key;
}

function parseBoolean(env: NodeJS.ProcessEnv, name: string): boolean {
  const value = required(env, name).toLowerCase();
  if (value !== 'true' && value !== 'false') {
    throw new Error(`${name} must be true or false.`);
  }
  return value === 'true';
}

function parseStudentCollegeEmailDomains(env: NodeJS.ProcessEnv): string[] {
  const domains = required(env, 'STUDENT_COLLEGE_EMAIL_DOMAINS')
    .split(',')
    .map((domain) => domain.trim().toLowerCase())
    .filter(Boolean);
  const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
  if (domains.length === 0 || domains.some((domain) => !domainPattern.test(domain))) {
    throw new Error('STUDENT_COLLEGE_EMAIL_DOMAINS must contain comma-separated email domains.');
  }
  return [...new Set(domains)];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const production = env.NODE_ENV === 'production';
  const databaseUrl = required(env, 'DATABASE_URL');
  if (!databaseUrl.startsWith('postgres://') && !databaseUrl.startsWith('postgresql://')) {
    throw new Error('DATABASE_URL must use PostgreSQL.');
  }

  const databaseSsl = parseBoolean(env, 'DATABASE_SSL');
  const smtpSecure = parseBoolean(env, 'SMTP_SECURE');
  if (production && (!databaseSsl || !smtpSecure)) {
    throw new Error('Production requires verified PostgreSQL TLS and SMTP TLS.');
  }

  const jwtSecretText = required(env, 'ACCESS_TOKEN_SECRET');
  if (Buffer.byteLength(jwtSecretText, 'utf8') < 32) {
    throw new Error('ACCESS_TOKEN_SECRET must be at least 32 bytes.');
  }

  const smtpPort = Number(required(env, 'SMTP_PORT'));
  const port = Number(env.PORT ?? '4000');
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65_535) {
    throw new Error('SMTP_PORT must be a valid TCP port.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('PORT must be a valid TCP port.');
  }

  const smsOtpProvider = env.SMS_OTP_PROVIDER?.trim() || (production ? 'msg91' : 'mock');
  if (smsOtpProvider !== 'msg91' && smsOtpProvider !== 'mock') {
    throw new Error('SMS_OTP_PROVIDER must be msg91 or mock.');
  }
  if (production && smsOtpProvider !== 'msg91') {
    throw new Error('Production requires the MSG91 OTP provider.');
  }
  const msg91AuthKey = env.MSG91_AUTH_KEY?.trim();
  const msg91OtpTemplateId = env.MSG91_OTP_TEMPLATE_ID?.trim();
  if (smsOtpProvider === 'msg91' && (!msg91AuthKey || !msg91OtpTemplateId)) {
    throw new Error('MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID are required for MSG91 OTP delivery.');
  }

  return {
    port,
    databaseUrl,
    databaseSsl,
    jwtSecret: new TextEncoder().encode(jwtSecretText),
    resetOtpHmacKey: decodeKey(env, 'RESET_OTP_HMAC_KEY'),
    resetOtpEncryptionKey: decodeKey(env, 'RESET_OTP_ENCRYPTION_KEY'),
    studentRegistrationOtpHmacKey: decodeKey(env, 'STUDENT_REGISTRATION_OTP_HMAC_KEY'),
    studentCollegeEmailDomains: parseStudentCollegeEmailDomains(env),
    smsOtpProvider,
    ...(smsOtpProvider === 'msg91'
      ? { msg91AuthKey, msg91OtpTemplateId }
      : {}),
    smtp: {
      host: required(env, 'SMTP_HOST'),
      port: smtpPort,
      secure: smtpSecure,
      user: required(env, 'SMTP_USER'),
      password: required(env, 'SMTP_PASSWORD'),
      from: required(env, 'SMTP_FROM'),
    },
    production,
  };
}
