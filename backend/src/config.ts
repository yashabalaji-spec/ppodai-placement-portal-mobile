export type AppConfig = {
  port: number;
  databaseUrl: string;
  databaseSsl: boolean;
  jwtSecret: Uint8Array;
  resetOtpHmacKey: Buffer;
  resetOtpEncryptionKey: Buffer;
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

  return {
    port,
    databaseUrl,
    databaseSsl,
    jwtSecret: new TextEncoder().encode(jwtSecretText),
    resetOtpHmacKey: decodeKey(env, 'RESET_OTP_HMAC_KEY'),
    resetOtpEncryptionKey: decodeKey(env, 'RESET_OTP_ENCRYPTION_KEY'),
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
