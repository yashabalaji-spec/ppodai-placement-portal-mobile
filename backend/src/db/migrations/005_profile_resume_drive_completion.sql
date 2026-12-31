ALTER TABLE student_profiles
  ADD COLUMN IF NOT EXISTS career_summary TEXT,
  ADD COLUMN IF NOT EXISTS tenth_percentage NUMERIC(5,2)
    CHECK (tenth_percentage IS NULL OR tenth_percentage BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS twelfth_percentage NUMERIC(5,2)
    CHECK (twelfth_percentage IS NULL OR twelfth_percentage BETWEEN 0 AND 100);

ALTER TABLE placement_drives
  ADD COLUMN IF NOT EXISTS min_tenth_percentage NUMERIC(5,2)
    CHECK (min_tenth_percentage IS NULL OR min_tenth_percentage BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS min_twelfth_percentage NUMERIC(5,2)
    CHECK (min_twelfth_percentage IS NULL OR min_twelfth_percentage BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS bond_required BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS bond_details TEXT;

ALTER TABLE placement_registrations
  ADD COLUMN IF NOT EXISTS bond_accepted_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS resume_download_tokens (
  token_hash CHAR(64) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS resume_download_tokens_user_created_idx
  ON resume_download_tokens (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS resume_download_tokens_expiry_idx
  ON resume_download_tokens (expires_at)
  WHERE used_at IS NULL;
