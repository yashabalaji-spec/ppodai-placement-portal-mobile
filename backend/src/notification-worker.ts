import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { Transporter } from 'nodemailer';
import { enqueueEmailDelivery } from './emailQueue.js';

type PendingDelivery = {
  id: string;
  email: string;
  title: string;
  body: string;
  attempt_count: number;
};

type DueReminder = {
  drive_id: string;
  user_id: string;
  company_name: string;
  role_title: string;
  closes_at: Date;
  reminder_hours: 24 | 6 | 2;
  email_enabled: boolean;
  in_app_enabled: boolean;
  email: string | null;
};

type WorkerPool = Pick<Pool, 'query' | 'connect'>;

const MAX_DELIVERY_ATTEMPTS = 5;
const CLAIM_TIMEOUT_MINUTES = 5;
const DEFAULT_POLL_INTERVAL_MS = 30_000;

export async function runNotificationWorker(
  pool: WorkerPool,
  transporter: Transporter,
  from: string,
  signal: AbortSignal,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
): Promise<void> {
  while (!signal.aborted) {
    try {
      await scheduleDriveReminders(pool);
      while (!signal.aborted && await processNextEmailDelivery(pool, transporter, from)) {
        continue;
      }
    } catch (error) {
      console.error(JSON.stringify({
        event: 'notification_worker_iteration_failed',
        errorType: error instanceof Error ? error.name : 'UnknownError',
      }));
    }
    if (!signal.aborted) {
      await delay(pollIntervalMs, signal);
    }
  }
}

export function startNotificationWorker(
  pool: WorkerPool,
  transporter: Transporter | undefined,
  from: string | undefined,
): { stop: () => Promise<void>; completion: Promise<void> } | undefined {
  if (!transporter || !from) return undefined;
  const controller = new AbortController();
  const completion = runNotificationWorker(
    pool,
    transporter,
    from,
    controller.signal,
  ).catch(error => {
    console.error(JSON.stringify({
      event: 'notification_worker_stopped_with_error',
      errorType: error instanceof Error ? error.name : 'UnknownError',
    }));
  });
  return {
    stop: async () => {
      controller.abort();
      await completion;
    },
    completion,
  };
}

export async function processNextEmailDelivery(
  pool: Pick<Pool, 'query'>,
  transporter: Transporter,
  from: string,
): Promise<boolean> {
  const result = await pool.query<PendingDelivery>(
    `WITH exhausted_deliveries AS (
       UPDATE notification_deliveries
       SET status = 'failed', error_code = 'delivery_failed', claimed_at = NULL
       WHERE channel = 'email'
         AND status = 'processing'
         AND claimed_at < NOW() - ($2 * INTERVAL '1 minute')
         AND attempt_count >= $1
       RETURNING id
     ),
     next_delivery AS (
       SELECT delivery.id
       FROM notification_deliveries delivery
       JOIN notifications notification
         ON notification.id = delivery.notification_id
       JOIN users account
         ON account.id = COALESCE(delivery.recipient_user_id, notification.user_id)
       WHERE delivery.channel = 'email'
         AND delivery.attempt_count < $1
         AND account.email IS NOT NULL
         AND BTRIM(account.email) <> ''
         AND (
           (delivery.status = 'queued' AND delivery.available_at <= NOW())
           OR (delivery.status = 'processing'
             AND delivery.claimed_at < NOW() - ($2 * INTERVAL '1 minute'))
         )
       ORDER BY delivery.available_at, delivery.created_at
       FOR UPDATE OF delivery SKIP LOCKED
       LIMIT 1
     )
     UPDATE notification_deliveries delivery
     SET status = 'processing',
         attempt_count = attempt_count + 1,
         attempted_at = NOW(),
         claimed_at = NOW()
     FROM next_delivery, notifications notification,
          users account
     WHERE delivery.id = next_delivery.id
       AND notification.id = delivery.notification_id
       AND account.id = COALESCE(delivery.recipient_user_id, notification.user_id)
     RETURNING delivery.id, delivery.attempt_count, account.email,
               notification.title, notification.body`,
    [MAX_DELIVERY_ATTEMPTS, CLAIM_TIMEOUT_MINUTES],
  );
  const delivery = result.rows[0];
  if (!delivery) return false;

  try {
    const sent = await transporter.sendMail({
      from,
      to: delivery.email,
      subject: delivery.title,
      text: delivery.body,
    });
    await pool.query(
      `UPDATE notification_deliveries
       SET status = 'sent', provider_message_id = $2, error_code = NULL,
           claimed_at = NULL
       WHERE id = $1 AND status = 'processing'`,
      [delivery.id, typeof sent.messageId === 'string' ? sent.messageId : null],
    );
  } catch (error) {
    const terminal = delivery.attempt_count >= MAX_DELIVERY_ATTEMPTS;
    const backoffSeconds = Math.min(60 * 2 ** (delivery.attempt_count - 1), 900);
    await pool.query(
      `UPDATE notification_deliveries
       SET status = $2,
           error_code = 'delivery_failed',
           available_at = CASE WHEN $2 = 'queued'
             THEN NOW() + ($3 * INTERVAL '1 second')
             ELSE available_at
           END,
           claimed_at = NULL
       WHERE id = $1 AND status = 'processing'`,
      [delivery.id, terminal ? 'failed' : 'queued', backoffSeconds],
    );
    console.error(JSON.stringify({
      event: 'notification_email_delivery_failed',
      deliveryId: delivery.id,
      attempt: delivery.attempt_count,
      terminal,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    }));
  }
  return true;
}

export async function scheduleDriveReminders(pool: WorkerPool): Promise<number> {
  const result = await pool.query<DueReminder>(
    `SELECT DISTINCT drive.id AS drive_id,
            profile.user_id,
            company.name AS company_name,
            drive.role_title,
            drive.registration_closes_at AS closes_at,
            reminder.hours_before::integer AS reminder_hours,
            COALESCE(preference.email_enabled, TRUE) AS email_enabled,
            COALESCE(preference.in_app_enabled, TRUE) AS in_app_enabled,
            account.email
     FROM placement_drives drive
     JOIN companies company ON company.id = drive.company_id
     JOIN reminder_policies policy ON policy.drive_id = drive.id
     JOIN LATERAL jsonb_array_elements_text(policy.hours_before)
       WITH ORDINALITY AS reminder(hours_before, position)
       ON reminder.position <= policy.max_reminders
     JOIN student_profiles profile
       ON profile.verification_status = 'verified'
      AND profile.profile_locked = FALSE
      AND profile.cgpa >= drive.min_cgpa
      AND profile.active_backlogs <= drive.max_active_backlogs
      AND (drive.min_tenth_percentage IS NULL
        OR profile.tenth_percentage >= drive.min_tenth_percentage)
      AND (drive.min_twelfth_percentage IS NULL
        OR profile.twelfth_percentage >= drive.min_twelfth_percentage)
      AND (
        NOT EXISTS (
          SELECT 1 FROM placement_drive_departments target
          WHERE target.drive_id = drive.id
        )
        OR EXISTS (
          SELECT 1 FROM placement_drive_departments target
          WHERE target.drive_id = drive.id
            AND target.department_code = profile.department_code
        )
      )
     JOIN users account ON account.id = profile.user_id
     LEFT JOIN notification_preferences preference
       ON preference.user_id = profile.user_id
     WHERE policy.enabled = TRUE
       AND drive.status = 'open'
       AND drive.registration_opens_at <= NOW()
       AND drive.registration_closes_at > NOW()
       AND drive.registration_closes_at
         - reminder.hours_before::integer * INTERVAL '1 hour' <= NOW()
       AND (COALESCE(preference.email_enabled, TRUE)
         OR COALESCE(preference.in_app_enabled, TRUE))
       AND (NOT COALESCE(preference.email_enabled, TRUE)
         OR NULLIF(BTRIM(account.email), '') IS NOT NULL)
       AND NOT EXISTS (
         SELECT 1 FROM placement_registrations registration
         WHERE registration.drive_id = drive.id
           AND registration.student_user_id = profile.user_id
           AND registration.status NOT IN ('withdrawn', 'rejected')
       )`,
  );

  let queued = 0;
  for (const reminder of result.rows) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const claim = await client.query(
        `INSERT INTO reminder_deliveries
           (id, drive_id, student_user_id, reminder_hours, channel, status)
         VALUES ($1, $2, $3, $4, $5, 'pending')
         ON CONFLICT (drive_id, student_user_id, reminder_hours) DO NOTHING
         RETURNING id`,
        [
          randomUUID(),
          reminder.drive_id,
          reminder.user_id,
          reminder.reminder_hours,
          reminder.email_enabled ? 'email' : 'in_app',
        ],
      );
      if (claim.rowCount) {
        const notificationId = randomUUID();
        await client.query(
          `INSERT INTO notifications
             (id, user_id, title, body, type, metadata)
           VALUES ($1, $2, $3, $4, 'drive_registration_reminder', $5::jsonb)`,
          [
            notificationId,
            reminder.user_id,
            `${reminder.company_name} registration closes soon`,
            `The registration deadline for ${reminder.role_title} is ${new Date(reminder.closes_at).toISOString()}.`,
            JSON.stringify({
              driveId: reminder.drive_id,
              reminderOffsetHours: reminder.reminder_hours,
            }),
          ],
        );
        if (reminder.in_app_enabled) {
          await client.query(
            `INSERT INTO notification_deliveries
               (id, notification_id, channel, status)
             VALUES ($1, $2, 'in_app', 'delivered')`,
            [randomUUID(), notificationId],
          );
        }
        if (reminder.email_enabled && reminder.email) {
          await enqueueEmailDelivery(client, notificationId, reminder.user_id);
        }
        queued += 1;
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  return queued;
}

function delay(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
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
