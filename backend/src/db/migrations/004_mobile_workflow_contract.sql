ALTER TABLE student_profiles
  ADD COLUMN IF NOT EXISTS github_url TEXT,
  ADD COLUMN IF NOT EXISTS linkedin_url TEXT;

CREATE TABLE IF NOT EXISTS student_profile_portfolio_items (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES student_profiles(user_id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL
    CHECK (entry_type IN ('skill', 'project', 'internship', 'research', 'achievement', 'certification')),
  data JSONB NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS student_profile_portfolio_owner_type_idx
  ON student_profile_portfolio_items (user_id, entry_type, created_at);

ALTER TABLE placement_drives
  ADD COLUMN IF NOT EXISTS campus TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata';

ALTER TABLE placement_drive_questions
  ADD COLUMN IF NOT EXISTS answer_mode TEXT NOT NULL DEFAULT 'multiple_choice'
    CHECK (answer_mode IN ('text', 'number', 'boolean', 'single_choice', 'multiple_choice'));

UPDATE placement_drive_questions
SET answer_mode = 'text'
WHERE question_type = 'text';

UPDATE placement_drive_questions
SET answer_mode = 'boolean'
WHERE question_type = 'yes_no';

ALTER TABLE resumes
  ADD COLUMN IF NOT EXISTS content JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id);

CREATE INDEX IF NOT EXISTS notifications_audience_created_idx
  ON notifications (audience_key, created_at DESC)
  WHERE audience_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS notification_reads (
  notification_id UUID NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (notification_id, user_id)
);

CREATE INDEX IF NOT EXISTS notification_reads_user_idx
  ON notification_reads (user_id, read_at DESC);

CREATE TABLE IF NOT EXISTS placement_attendance_records (
  registration_id UUID PRIMARY KEY REFERENCES placement_registrations(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('yes', 'no')),
  scanned_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NOT NULL REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS placement_attendance_history (
  id UUID PRIMARY KEY,
  registration_id UUID NOT NULL REFERENCES placement_registrations(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('yes', 'no')),
  action TEXT NOT NULL CHECK (action IN ('scan', 'correction')),
  reason TEXT NOT NULL,
  actor_user_id UUID NOT NULL REFERENCES users(id),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS placement_attendance_history_registration_idx
  ON placement_attendance_history (registration_id, occurred_at DESC);
