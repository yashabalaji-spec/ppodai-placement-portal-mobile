BEGIN;

ALTER TABLE student_profiles
  ADD COLUMN IF NOT EXISTS semester SMALLINT
    CHECK (semester IS NULL OR semester BETWEEN 1 AND 12),
  ADD COLUMN IF NOT EXISTS student_registration_id UUID UNIQUE,
  ADD COLUMN IF NOT EXISTS college_email_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ;

CREATE TABLE student_registration_requests (
  id UUID PRIMARY KEY,
  identifier TEXT NOT NULL,
  identifier_normalized TEXT NOT NULL,
  full_name TEXT NOT NULL,
  college_email TEXT NOT NULL,
  college_email_normalized TEXT NOT NULL,
  personal_email TEXT NOT NULL,
  phone TEXT NOT NULL,
  department_code TEXT NOT NULL REFERENCES departments(code),
  degree TEXT NOT NULL,
  batch_year SMALLINT NOT NULL CHECK (batch_year BETWEEN 2000 AND 2100),
  semester SMALLINT NOT NULL CHECK (semester BETWEEN 1 AND 12),
  password_hash TEXT NOT NULL,
  email_code_hmac CHAR(64),
  email_otp_expires_at TIMESTAMPTZ,
  email_verification_attempts SMALLINT NOT NULL DEFAULT 0
    CHECK (email_verification_attempts BETWEEN 0 AND 5),
  email_sent_at TIMESTAMPTZ,
  email_resend_count SMALLINT NOT NULL DEFAULT 0
    CHECK (email_resend_count BETWEEN 0 AND 3),
  email_verified_at TIMESTAMPTZ,
  phone_otp_expires_at TIMESTAMPTZ,
  phone_verification_attempts SMALLINT NOT NULL DEFAULT 0
    CHECK (phone_verification_attempts BETWEEN 0 AND 5),
  phone_sent_at TIMESTAMPTZ,
  phone_resend_count SMALLINT NOT NULL DEFAULT 0
    CHECK (phone_resend_count BETWEEN 0 AND 3),
  phone_verified_at TIMESTAMPTZ,
  request_expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT student_registration_identifier_normalized CHECK (
    identifier_normalized = LOWER(BTRIM(identifier))
  ),
  CONSTRAINT student_registration_email_normalized CHECK (
    college_email_normalized = LOWER(BTRIM(college_email))
  ),
  CONSTRAINT student_registration_phone_e164 CHECK (
    phone ~ '^\+[1-9][0-9]{9,14}$'
  )
);

CREATE UNIQUE INDEX student_registration_pending_identifier_unique
  ON student_registration_requests (identifier_normalized);

CREATE UNIQUE INDEX student_registration_pending_email_unique
  ON student_registration_requests (college_email_normalized);

CREATE INDEX student_registration_expiry_idx
  ON student_registration_requests (request_expires_at);

CREATE TABLE student_registration_delivery_limits (
  channel TEXT NOT NULL CHECK (channel IN ('email', 'phone')),
  destination_hmac CHAR(64) NOT NULL,
  window_started_at TIMESTAMPTZ NOT NULL,
  last_sent_at TIMESTAMPTZ NOT NULL,
  send_count SMALLINT NOT NULL CHECK (send_count BETWEEN 1 AND 5),
  PRIMARY KEY (channel, destination_hmac)
);

CREATE INDEX student_registration_delivery_limits_last_sent_idx
  ON student_registration_delivery_limits (last_sent_at);

COMMIT;
