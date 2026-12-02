BEGIN;

CREATE TABLE IF NOT EXISTS auth_roles (
  code TEXT PRIMARY KEY,
  display_name TEXT NOT NULL UNIQUE
);

INSERT INTO auth_roles (code, display_name) VALUES
  ('admin', 'Admin'),
  ('faculty_mgmt', 'Faculty Management'),
  ('principal', 'Principal'),
  ('placement_dean', 'Placement Dean'),
  ('hod', 'HOD'),
  ('pcc', 'PCC'),
  ('fpc', 'FPC'),
  ('spc', 'SPC'),
  ('student', 'Student'),
  ('hr', 'HR')
ON CONFLICT (code) DO UPDATE SET display_name = EXCLUDED.display_name;

CREATE TABLE IF NOT EXISTS auth_departments (
  code TEXT PRIMARY KEY,
  display_name TEXT NOT NULL UNIQUE
);

INSERT INTO auth_departments (code, display_name) VALUES
  ('CSE', 'Computer Science and Engineering'),
  ('ISE', 'Information Science and Engineering'),
  ('AIML', 'Artificial Intelligence and Machine Learning'),
  ('AIDS', 'Artificial Intelligence and Data Science'),
  ('ECE', 'Electronics and Communication Engineering'),
  ('EEE', 'Electrical and Electronics Engineering'),
  ('ME', 'Mechanical Engineering'),
  ('CV', 'Civil Engineering'),
  ('CS-AIML', 'Computer Science and Artificial Intelligence and Machine Learning'),
  ('AE', 'Aeronautical Engineering'),
  ('MBA', 'Master of Business Administration'),
  ('M.Tech', 'Master of Technology')
ON CONFLICT (code) DO UPDATE SET display_name = EXCLUDED.display_name;

CREATE TABLE IF NOT EXISTS mobile_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier TEXT NOT NULL,
  identifier_normalized TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role_code TEXT NOT NULL REFERENCES auth_roles(code),
  department_code TEXT REFERENCES auth_departments(code),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  email_verified_at TIMESTAMPTZ,
  phone_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT mobile_users_identifier_normalized CHECK (
    identifier_normalized = LOWER(BTRIM(identifier))
  ),
  CONSTRAINT mobile_users_required_department CHECK (
    role_code NOT IN ('student', 'hod', 'fpc', 'spc')
    OR department_code IS NOT NULL
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS mobile_users_email_normalized_unique
  ON mobile_users (LOWER(email));

CREATE TABLE IF NOT EXISTS auth_sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES mobile_users(id) ON DELETE CASCADE,
  refresh_token_hash CHAR(64) NOT NULL,
  remember_me BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS auth_sessions_user_active_idx
  ON auth_sessions (user_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS password_reset_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES mobile_users(id) ON DELETE CASCADE,
  code_hmac CHAR(64) NOT NULL,
  attempts SMALLINT NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS password_reset_challenges_active_idx
  ON password_reset_challenges (user_id, created_at DESC)
  WHERE consumed_at IS NULL;

CREATE TABLE IF NOT EXISTS auth_email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_email TEXT NOT NULL,
  encrypted_code BYTEA NOT NULL,
  nonce BYTEA NOT NULL,
  auth_tag BYTEA NOT NULL,
  challenge_id UUID NOT NULL REFERENCES password_reset_challenges(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'delivered', 'failed', 'cancelled')),
  attempts SMALLINT NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  claimed_at TIMESTAMPTZ,
  last_error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS auth_email_outbox_pending_idx
  ON auth_email_outbox (available_at, created_at)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS security_audit_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID REFERENCES mobile_users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS security_audit_events_user_created_idx
  ON security_audit_events (user_id, created_at DESC);

COMMIT;
