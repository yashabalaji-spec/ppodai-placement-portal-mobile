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
  SMTP_USER: optionalSetting,
  SMTP_PASSWORD: optionalSetting,
  SMTP_FROM: optionalEmail,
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
  smtp:
    | {
        host: string;
        port: number;
        secure: boolean;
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
  if (values.NODE_ENV === 'production' && !values.DATABASE_SSL) {
    throw new Error('DATABASE_SSL must be true in production.');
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
    smtp: hasCompleteSmtpSettings
      ? {
          host: values.SMTP_HOST!,
          port: values.SMTP_PORT,
          secure: values.SMTP_SECURE,
          user: values.SMTP_USER!,
          password: values.SMTP_PASSWORD!,
          from: values.SMTP_FROM!,
        }
      : undefined,
  };
}
