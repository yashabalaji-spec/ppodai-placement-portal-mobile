import nodemailer from 'nodemailer';
import type { AppConfig } from '../config/env.js';
import type { ResetEmailSender } from './types.js';

export function createResetEmailSender(config: AppConfig): ResetEmailSender | undefined {
  if (!config.smtp) return undefined;

  const transport = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.password,
    },
  });

  return {
    async sendPasswordReset({ to, displayName, token, expiresAt }) {
      await transport.sendMail({
        from: config.smtp!.from,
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
