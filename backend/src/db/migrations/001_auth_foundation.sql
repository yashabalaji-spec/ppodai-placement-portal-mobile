CREATE TABLE roles (
  code TEXT PRIMARY KEY CHECK (
    code IN (
      'admin',
      'faculty_mgmt',
      'principal',
      'placement_dean',
      'hod',
      'pcc',
      'fpc',
      'spc',
      'student',
      'hr'
    )
  ),
  display_name TEXT NOT NULL UNIQUE
);

CREATE TABLE departments (
  code TEXT PRIMARY KEY CHECK (
    code IN (
      'CSE',
      'ISE',
      'AIML',
      'AIDS',
      'ECE',
      'EEE',
      'ME',
      'CV',
      'CS-AIML',
      'AE',
      'MBA',
      'M.Tech'
    )
  ),
  display_name TEXT NOT NULL UNIQUE
);

INSERT INTO roles (code, display_name) VALUES
  ('admin', 'Admin'),
  ('faculty_mgmt', 'Faculty Management'),
  ('principal', 'Principal'),
  ('placement_dean', 'Placement Dean'),
  ('hod', 'HOD'),
  ('pcc', 'PCC'),
  ('fpc', 'FPC'),
  ('spc', 'SPC'),
  ('student', 'Student'),
  ('hr', 'HR');

INSERT INTO departments (code, display_name) VALUES
  ('CSE', 'CSE'),
  ('ISE', 'ISE'),
  ('AIML', 'AIML'),
  ('AIDS', 'AIDS'),
  ('ECE', 'ECE'),
  ('EEE', 'EEE'),
  ('ME', 'ME'),
  ('CV', 'CV'),
  ('CS-AIML', 'CS-AIML'),
  ('AE', 'AE'),
  ('MBA', 'MBA'),
  ('M.Tech', 'M.Tech');

CREATE TABLE users (
  id UUID PRIMARY KEY,
  identifier TEXT NOT NULL,
  email TEXT,
  display_name TEXT NOT NULL,
  account_status TEXT NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'disabled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_credentials (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL,
  password_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX users_identifier_ci_unique
  ON users (LOWER(identifier));

CREATE UNIQUE INDEX users_email_ci_unique
  ON users (LOWER(email))
  WHERE email IS NOT NULL;

CREATE TABLE user_role_assignments (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  role_code TEXT NOT NULL REFERENCES roles(code),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE user_role_departments (
  assignment_id UUID NOT NULL REFERENCES user_role_assignments(id) ON DELETE CASCADE,
  department_code TEXT NOT NULL REFERENCES departments(code),
  PRIMARY KEY (assignment_id, department_code)
);

CREATE TABLE auth_sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  current_refresh_token_hash CHAR(64) NOT NULL,
  remember_me BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE INDEX auth_sessions_user_active_idx
  ON auth_sessions (user_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE auth_refresh_token_history (
  session_id UUID NOT NULL REFERENCES auth_sessions(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  consumed_at TIMESTAMPTZ,
  PRIMARY KEY (session_id, token_hash)
);

CREATE TABLE password_reset_requests (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);

CREATE INDEX password_reset_requests_user_idx
  ON password_reset_requests (user_id, expires_at)
  WHERE used_at IS NULL;

CREATE TABLE auth_audit_events (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  request_id TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX auth_audit_events_user_time_idx
  ON auth_audit_events (user_id, occurred_at DESC);

CREATE TABLE auth_rate_limits (
  bucket_hash CHAR(64) PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0)
);

CREATE INDEX auth_rate_limits_window_started_idx
  ON auth_rate_limits (window_started_at);
