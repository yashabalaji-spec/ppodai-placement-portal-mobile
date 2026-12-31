import { z } from 'zod';

const booleanFromEnv = z
  .enum(['true', 'false'])
  .default('false')
  .transform(value => value === 'true');

const optionalSetting = z.preprocess(
  value => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().optional(),
);

const optionalEmail = z.preprocess(
  value => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().email().optional(),
);

const optionalOtpKey = z.preprocess(
  value => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(32).optional(),
);

const optionalDomains = z.preprocess(
  value => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().optional(),
);

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1),
  DATABASE_SSL: booleanFromEnv,
  JWT_ACCESS_SECRET: z.string().min(32),
  TOKEN_HASH_SECRET: z.string().min(32),
  CORS_ORIGINS: z.string().default(''),
  TRUST_PROXY: booleanFromEnv,
  AUTH_LOGIN_RATE_LIMIT: z.coerce.number().int().min(1).max(100).default(10),
  AUTH_RESET_RATE_LIMIT: z.coerce.number().int().min(1).max(50).default(5),
  SMTP_HOST: optionalSetting,
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: booleanFromEnv,
  SMTP_REQUIRE_TLS: z.enum(['true', 'false']).default('true').transform(value => value === 'true'),
  SMTP_USER: optionalSetting,
  SMTP_PASSWORD: optionalSetting,
  SMTP_FROM: optionalEmail,
  STUDENT_COLLEGE_EMAIL_DOMAINS: optionalDomains,
  STUDENT_REGISTRATION_OTP_HMAC_KEY: optionalOtpKey,
  SMS_OTP_PROVIDER: z.enum(['mock', 'msg91']).default('mock'),
  MSG91_AUTH_KEY: optionalSetting,
  MSG91_OTP_TEMPLATE_ID: optionalSetting,
  HR_MONGODB_URI: optionalSetting,
  HR_MONGODB_DATABASE: optionalSetting,
});

export type AppConfig = {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  databaseSsl: boolean;
  jwtAccessSecret: string;
  tokenHashSecret: string;
  corsOrigins: string[];
  trustProxy: boolean;
  loginRateLimit: number;
  resetRateLimit: number;
  studentCollegeEmailDomains: string[];
  studentRegistrationOtpHmacKey?: Buffer;
  smsOtpProvider: 'mock' | 'msg91';
  msg91AuthKey?: string;
  msg91OtpTemplateId?: string;
  hrMongo?: {
    uri: string;
    database: string;
  };
  smtp:
    | {
        host: string;
        port: number;
        secure: boolean;
        requireTls: boolean;
        user: string;
        password: string;
        from: string;
      }
    | undefined;
};

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = environmentSchema.safeParse(environment);
  if (!parsed.success) {
    const invalidNames = parsed.error.issues
      .map(issue => issue.path.join('.'))
      .filter((name, index, names) => names.indexOf(name) === index);
    throw new Error(`Invalid backend configuration: ${invalidNames.join(', ')}`);
  }

  const values = parsed.data;
  if (Boolean(values.HR_MONGODB_URI) !== Boolean(values.HR_MONGODB_DATABASE)) {
    throw new Error('HR_MONGODB_URI and HR_MONGODB_DATABASE must be configured together.');
  }
  if (values.HR_MONGODB_URI) {
    let mongoUrl: URL;
    try {
      mongoUrl = new URL(values.HR_MONGODB_URI);
    } catch {
      throw new Error('HR_MONGODB_URI must be a valid MongoDB Atlas URI.');
    }
    if (
      mongoUrl.protocol !== 'mongodb+srv:' ||
      !mongoUrl.hostname ||
      mongoUrl.searchParams.get('tls')?.toLowerCase() === 'false' ||
      mongoUrl.searchParams.get('ssl')?.toLowerCase() === 'false'
    ) {
      throw new Error('HR_MONGODB_URI must use a TLS-enabled mongodb+srv connection.');
    }
    if (!/^[a-zA-Z0-9_-]{1,63}$/.test(values.HR_MONGODB_DATABASE!)) {
      throw new Error('HR_MONGODB_DATABASE must be a valid database name.');
    }
  }
  if (values.NODE_ENV === 'production' && !values.DATABASE_SSL) {
    throw new Error('DATABASE_SSL must be true in production.');
  }

  const studentCollegeEmailDomains = (values.STUDENT_COLLEGE_EMAIL_DOMAINS ?? '')
    .split(',')
    .map(domain => domain.trim().toLowerCase())
    .filter(Boolean);
  const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
  if (studentCollegeEmailDomains.some(domain => !domainPattern.test(domain))) {
    throw new Error('STUDENT_COLLEGE_EMAIL_DOMAINS must contain valid comma-separated domains.');
  }
  const uniqueStudentCollegeEmailDomains = [...new Set(studentCollegeEmailDomains)];
  if (
    values.NODE_ENV === 'production' &&
    (uniqueStudentCollegeEmailDomains.length === 0 ||
      !values.STUDENT_REGISTRATION_OTP_HMAC_KEY)
  ) {
    throw new Error(
      'Student registration domains and STUDENT_REGISTRATION_OTP_HMAC_KEY must be configured in production.',
    );
  }
  if (
    values.SMS_OTP_PROVIDER === 'msg91' &&
    (!values.MSG91_AUTH_KEY || !values.MSG91_OTP_TEMPLATE_ID)
  ) {
    throw new Error(
      'MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID are required for MSG91 OTP delivery.',
    );
  }
  if (
    values.NODE_ENV === 'production' &&
    values.SMS_OTP_PROVIDER !== 'msg91'
  ) {
    throw new Error('Production requires the MSG91 OTP provider.');
  }

  const smtpValues = [
    values.SMTP_HOST,
    values.SMTP_USER,
    values.SMTP_PASSWORD,
    values.SMTP_FROM,
  ];
  const hasAnySmtpSetting = smtpValues.some(Boolean);
  const hasCompleteSmtpSettings = smtpValues.every(value => Boolean(value));
  if (hasAnySmtpSetting && !hasCompleteSmtpSettings) {
    throw new Error('SMTP_HOST, SMTP_USER, SMTP_PASSWORD and SMTP_FROM must be configured together.');
  }
  if (values.NODE_ENV === 'production' && !hasCompleteSmtpSettings) {
    throw new Error('Production requires SMTP delivery for student email verification.');
  }
  if (values.NODE_ENV === 'production' && !values.SMTP_REQUIRE_TLS) {
    throw new Error('SMTP_REQUIRE_TLS must be true in production.');
  }

  return {
    nodeEnv: values.NODE_ENV,
    port: values.API_PORT,
    databaseUrl: values.DATABASE_URL,
    databaseSsl: values.DATABASE_SSL,
    jwtAccessSecret: values.JWT_ACCESS_SECRET,
    tokenHashSecret: values.TOKEN_HASH_SECRET,
    corsOrigins: values.CORS_ORIGINS.split(',')
      .map(origin => origin.trim())
      .filter(Boolean),
    trustProxy: values.TRUST_PROXY,
    loginRateLimit: values.AUTH_LOGIN_RATE_LIMIT,
    resetRateLimit: values.AUTH_RESET_RATE_LIMIT,
    studentCollegeEmailDomains: uniqueStudentCollegeEmailDomains,
    ...(values.STUDENT_REGISTRATION_OTP_HMAC_KEY
      ? {
          studentRegistrationOtpHmacKey: Buffer.from(
            values.STUDENT_REGISTRATION_OTP_HMAC_KEY,
            'utf8',
          ),
        }
      : {}),
    smsOtpProvider: values.SMS_OTP_PROVIDER,
    ...(values.SMS_OTP_PROVIDER === 'msg91'
      ? {
          msg91AuthKey: values.MSG91_AUTH_KEY,
          msg91OtpTemplateId: values.MSG91_OTP_TEMPLATE_ID,
        }
      : {}),
    ...(values.HR_MONGODB_URI && values.HR_MONGODB_DATABASE
      ? {
          hrMongo: {
            uri: values.HR_MONGODB_URI,
            database: values.HR_MONGODB_DATABASE,
          },
        }
      : {}),
    smtp: hasCompleteSmtpSettings
      ? {
          host: values.SMTP_HOST!,
          port: values.SMTP_PORT,
          secure: values.SMTP_SECURE,
          requireTls: values.SMTP_REQUIRE_TLS,
          user: values.SMTP_USER!,
          password: values.SMTP_PASSWORD!,
          from: values.SMTP_FROM!,
        }
      : undefined,
  };
}
