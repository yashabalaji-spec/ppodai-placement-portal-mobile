import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { AppConfig } from '../config/env.js';
import type { ResetEmailSender } from './types.js';

export function createSmtpTransport(
  config: AppConfig,
  createTransportImplementation: typeof nodemailer.createTransport = nodemailer.createTransport,
): Transporter | undefined {
  if (!config.smtp) return undefined;
  return createTransportImplementation({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    requireTLS: config.smtp.requireTls,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.password,
    },
    tls: {
      minVersion: 'TLSv1.2',
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
}

export function createResetEmailSender(
  config: AppConfig,
  transport: Transporter | undefined = createSmtpTransport(config),
): ResetEmailSender | undefined {
  if (!config.smtp || !transport) return undefined;
  const from = config.smtp.from;
  return {
    async sendPasswordReset({ to, displayName, token, expiresAt }) {
      await transport.sendMail({
        from,
        to,
        subject: 'Reset your GAT PPODAI mobile password',
        text: [
          `Hello ${displayName},`,
          '',
          'Use this one-time reset token in the PPODAI mobile app:',
          token,
          '',
          `The token expires at ${expiresAt.toISOString()}.`,
          'If you did not request this, you can ignore this message.',
        ].join('\n'),
      });
    },
  };
}

export function createStudentEmailOtpSender(
  config: AppConfig,
  transport: Transporter | undefined = createSmtpTransport(config),
): ((email: string, otp: string) => Promise<void>) | undefined {
  if (!config.smtp || !transport) return undefined;
  const from = config.smtp.from;

  return async (email, otp) => {
    await transport.sendMail({
      from,
      to: email,
      subject: 'GAT PPODAI student account verification',
      text: [
        'Use this one-time code to verify your college email address:',
        otp,
        'The code expires in 10 minutes.',
        'If you did not request this, ignore this message.',
      ].join('\n\n'),
    });
  };
}
