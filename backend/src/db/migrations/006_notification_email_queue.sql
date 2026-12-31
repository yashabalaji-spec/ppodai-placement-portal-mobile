ALTER TABLE notification_deliveries
  ADD COLUMN IF NOT EXISTS recipient_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS attempt_count SMALLINT NOT NULL DEFAULT 0
    CHECK (attempt_count BETWEEN 0 AND 5),
  ADD COLUMN IF NOT EXISTS available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;

ALTER TABLE notification_deliveries
  DROP CONSTRAINT IF EXISTS notification_deliveries_status_check;

ALTER TABLE notification_deliveries
  ADD CONSTRAINT notification_deliveries_status_check
  CHECK (status IN ('queued', 'processing', 'sent', 'delivered', 'failed'));

CREATE UNIQUE INDEX IF NOT EXISTS notification_email_recipient_unique_idx
  ON notification_deliveries (notification_id, recipient_user_id)
  WHERE channel = 'email' AND recipient_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS notification_email_queue_claim_idx
  ON notification_deliveries (available_at, created_at)
  WHERE channel = 'email' AND status IN ('queued', 'processing');
