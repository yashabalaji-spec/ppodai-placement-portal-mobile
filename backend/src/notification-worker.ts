import type { Pool } from 'pg';
import type { Transporter } from 'nodemailer';

type PendingDelivery = {
  id: string;
  email: string;
  title: string;
  body: string;
  attempt_count: number;
};

export async function runNotificationWorker(
  pool: Pool,
  transporter: Transporter,
  from: string,
  signal: AbortSignal,
): Promise<void> {
  while (!signal.aborted) {
    await pool.query(
      `UPDATE notification_deliveries
       SET status = 'failed', safe_error_code = 'delivery_failed',
           claimed_at = NULL, updated_at = NOW()
       WHERE channel = 'email' AND status = 'processing'
         AND claimed_at < NOW() - INTERVAL '5 minutes'
         AND attempt_count >= 5`,
    );
    await scheduleDriveReminders(pool);
    const delivery = await claimEmailDelivery(pool);
    if (!delivery) {
      await delay(30_000, signal);
      continue;
    }

    try {
      await transporter.sendMail({
        from,
        to: delivery.email,
        subject: delivery.title,
        text: delivery.body,
      });
    } catch {
      const backoffSeconds = Math.min(60 * 2 ** (delivery.attempt_count - 1), 900);
      await pool.query(
        `UPDATE notification_deliveries
         SET status = CASE WHEN attempt_count >= 5 THEN 'failed' ELSE 'queued' END,
             safe_error_code = 'delivery_failed',
             available_at = NOW() + ($2 * INTERVAL '1 second'),
             claimed_at = NULL,
             updated_at = NOW()
         WHERE id = $1`,
        [delivery.id, backoffSeconds],
      );
      continue;
    }

    await pool.query(
      `UPDATE notification_deliveries
       SET status = 'sent', safe_error_code = NULL,
           claimed_at = NULL, updated_at = NOW()
       WHERE id = $1`,
      [delivery.id],
    );
  }
}

async function scheduleDriveReminders(pool: Pool): Promise<void> {
  await pool.query(
    `WITH candidates AS (
       SELECT DISTINCT drive.id AS drive_id, profile.user_id, reminder.offset_hours
       FROM placement_drives drive
       JOIN drive_reminder_policies policy ON policy.drive_id = drive.id
       JOIN student_profiles profile
         ON profile.cgpa >= drive.min_cgpa
        AND profile.current_backlogs <= drive.max_active_backlogs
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
       CROSS JOIN LATERAL unnest(policy.reminder_offsets_hours) AS reminder(offset_hours)
       LEFT JOIN drive_registrations registration
         ON registration.drive_id = drive.id
        AND registration.user_id = profile.user_id
        AND registration.status <> 'withdrawn'
       LEFT JOIN notification_preferences preference
         ON preference.user_id = profile.user_id
       WHERE drive.status = 'published'
         AND drive.registration_opens_at <= NOW()
         AND drive.registration_deadline > NOW()
         AND drive.registration_deadline - reminder.offset_hours * INTERVAL '1 hour' <= NOW()
         AND registration.id IS NULL
         AND (
           COALESCE(preference.in_app_enabled, TRUE)
           OR COALESCE(preference.email_enabled, TRUE)
         )
     ),
     claimed AS (
       INSERT INTO drive_reminder_claims (drive_id, user_id, offset_hours)
       SELECT drive_id, user_id, offset_hours FROM candidates
       ON CONFLICT (drive_id, user_id, offset_hours) DO NOTHING
       RETURNING drive_id, user_id, offset_hours
     ),
     created AS (
       INSERT INTO mobile_notifications (user_id, category, title, body, data)
       SELECT claimed.user_id,
              'drive_registration_reminder',
              company.name || ' registration closes soon',
              'The registration deadline for ' || drive.title || ' is ' ||
                to_char(drive.registration_deadline AT TIME ZONE drive.timezone, 'YYYY-MM-DD HH24:MI') ||
                ' (' || drive.timezone || ').',
              jsonb_build_object(
                'driveId', drive.id,
                'companyId', company.id,
                'reminderOffsetHours', claimed.offset_hours
              )
       FROM claimed
       JOIN placement_drives drive ON drive.id = claimed.drive_id
       JOIN placement_companies company ON company.id = drive.company_id
       RETURNING id, user_id
     ),
     in_app AS (
       INSERT INTO notification_deliveries (notification_id, channel, status)
       SELECT created.id, 'in_app', 'delivered'
       FROM created
       LEFT JOIN notification_preferences preference ON preference.user_id = created.user_id
       WHERE COALESCE(preference.in_app_enabled, TRUE)
       RETURNING id
     )
     INSERT INTO notification_deliveries (notification_id, channel, status)
     SELECT created.id, 'email', 'queued'
     FROM created
     JOIN mobile_users account ON account.id = created.user_id
     LEFT JOIN notification_preferences preference ON preference.user_id = created.user_id
     WHERE COALESCE(preference.email_enabled, TRUE)
       AND account.email <> ''`,
  );
}

async function claimEmailDelivery(pool: Pool): Promise<PendingDelivery | null> {
  const result = await pool.query<PendingDelivery>(
    `WITH next_delivery AS (
       SELECT delivery.id
       FROM notification_deliveries delivery
       WHERE delivery.channel = 'email'
         AND delivery.attempt_count < 5
         AND (
           (delivery.status = 'queued' AND delivery.available_at <= NOW())
           OR (delivery.status = 'processing' AND delivery.claimed_at < NOW() - INTERVAL '5 minutes')
         )
       ORDER BY delivery.available_at, delivery.created_at
       FOR UPDATE SKIP LOCKED
       LIMIT 1
     )
     UPDATE notification_deliveries delivery
     SET status = 'processing',
         attempt_count = attempt_count + 1,
         claimed_at = NOW(),
         updated_at = NOW()
     FROM next_delivery, mobile_notifications notification, mobile_users account
     WHERE delivery.id = next_delivery.id
       AND notification.id = delivery.notification_id
       AND account.id = notification.user_id
     RETURNING delivery.id, account.email, notification.title, notification.body,
               delivery.attempt_count`,
  );
  return result.rows[0] ?? null;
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
