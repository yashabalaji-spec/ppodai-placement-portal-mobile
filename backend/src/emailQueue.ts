import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';

export async function enqueueEmailDelivery(
  client: Pick<PoolClient, 'query'>,
  notificationId: string,
  recipientUserId: string,
): Promise<void> {
  await client.query(
    `INSERT INTO notification_deliveries
       (id, notification_id, channel, status, recipient_user_id)
     VALUES ($1, $2, 'email', 'queued', $3)
     ON CONFLICT (notification_id, recipient_user_id)
       WHERE channel = 'email' AND recipient_user_id IS NOT NULL
     DO NOTHING`,
    [randomUUID(), notificationId, recipientUserId],
  );
}
