import type { Pool } from 'pg';
import type { Transporter } from 'nodemailer';
import {
  decryptResetCode,
  type EncryptedValue,
} from './domain/otp.js';

type OutboxRecord = {
  id: string;
  recipient_email: string;
  encrypted_code: Buffer;
  nonce: Buffer;
  auth_tag: Buffer;
  attempts: number;
};

export async function runEmailOutboxWorker(
  pool: Pool,
  transporter: Transporter,
  from: string,
  encryptionKey: Buffer,
  signal: AbortSignal,
): Promise<void> {
  while (!signal.aborted) {
    await pool.query(
      `UPDATE auth_email_outbox
       SET status = CASE WHEN attempts >= 5 THEN 'failed' ELSE 'cancelled' END,
           claimed_at = NULL,
           last_error_code = CASE WHEN attempts >= 5 THEN 'delivery_failed' ELSE last_error_code END,
           recipient_email = '',
           encrypted_code = decode('', 'hex'),
           nonce = decode('', 'hex'),
           auth_tag = decode('', 'hex')
       WHERE status = 'processing'
         AND claimed_at < NOW() - INTERVAL '5 minutes'
         AND (
           attempts >= 5
           OR challenge_id IN (
             SELECT id FROM password_reset_challenges
             WHERE consumed_at IS NOT NULL OR expires_at <= NOW()
           )
         )`,
    );
    await pool.query(
      `UPDATE auth_email_outbox AS outbox
       SET status = 'cancelled', recipient_email = '',
           encrypted_code = decode('', 'hex'),
           nonce = decode('', 'hex'),
           auth_tag = decode('', 'hex')
       FROM password_reset_challenges AS challenge
       WHERE outbox.challenge_id = challenge.id
         AND outbox.status = 'pending'
         AND (challenge.consumed_at IS NOT NULL OR challenge.expires_at <= NOW())`,
    );
    const result = await pool.query<OutboxRecord>(
      `WITH next_message AS (
         SELECT auth_email_outbox.id
         FROM auth_email_outbox
         JOIN password_reset_challenges
           ON password_reset_challenges.id = auth_email_outbox.challenge_id
         WHERE (
             (auth_email_outbox.status = 'pending' AND auth_email_outbox.available_at <= NOW())
             OR (auth_email_outbox.status = 'processing' AND auth_email_outbox.claimed_at < NOW() - INTERVAL '5 minutes')
           )
           AND auth_email_outbox.attempts < 5
           AND password_reset_challenges.consumed_at IS NULL
           AND password_reset_challenges.expires_at > NOW()
         ORDER BY auth_email_outbox.created_at
         FOR UPDATE SKIP LOCKED
         LIMIT 1
       )
       UPDATE auth_email_outbox AS outbox
       SET status = 'processing', attempts = attempts + 1, claimed_at = NOW()
       FROM next_message
       WHERE outbox.id = next_message.id
       RETURNING outbox.id, outbox.recipient_email, outbox.encrypted_code,
                 outbox.nonce, outbox.auth_tag, outbox.attempts`,
    );

    const message = result.rows[0];
    if (!message) {
      await delay(1_500, signal);
      continue;
    }

    try {
      const code = decryptResetCode(
        {
          ciphertext: message.encrypted_code,
          nonce: message.nonce,
          tag: message.auth_tag,
        } satisfies EncryptedValue,
        encryptionKey,
      );
      await transporter.sendMail({
        from,
        to: message.recipient_email,
        subject: 'GAT PPODAI password reset',
        text: `Your password reset code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
      });
      await pool.query(
        `UPDATE auth_email_outbox
         SET status = 'delivered', delivered_at = NOW(), claimed_at = NULL,
             recipient_email = '',
             encrypted_code = decode('', 'hex'),
             nonce = decode('', 'hex'),
             auth_tag = decode('', 'hex')
         WHERE id = $1`,
        [message.id],
      );
    } catch {
      const delaySeconds = Math.min(60 * 2 ** (message.attempts - 1), 900);
      await pool.query(
        `UPDATE auth_email_outbox
         SET status = CASE WHEN attempts >= 5 THEN 'failed' ELSE 'pending' END,
             claimed_at = NULL,
             available_at = NOW() + ($2 * INTERVAL '1 second'),
             last_error_code = 'delivery_failed',
             recipient_email = CASE WHEN attempts >= 5 THEN '' ELSE recipient_email END,
             encrypted_code = CASE WHEN attempts >= 5 THEN decode('', 'hex') ELSE encrypted_code END,
             nonce = CASE WHEN attempts >= 5 THEN decode('', 'hex') ELSE nonce END,
             auth_tag = CASE WHEN attempts >= 5 THEN decode('', 'hex') ELSE auth_tag END
         WHERE id = $1`,
        [message.id, delaySeconds],
      );
    }
  }
}

function delay(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, milliseconds);
    signal.addEventListener('abort', finish, { once: true });
  });
}
