BEGIN;

CREATE TABLE IF NOT EXISTS student_profiles (
  user_id UUID PRIMARY KEY REFERENCES mobile_users(id) ON DELETE CASCADE,
  student_number TEXT NOT NULL UNIQUE,
  department_code TEXT NOT NULL REFERENCES auth_departments(code),
  section TEXT NOT NULL DEFAULT '',
  semester SMALLINT CHECK (semester BETWEEN 1 AND 12),
  batch_year SMALLINT,
  cgpa NUMERIC(4, 2) NOT NULL DEFAULT 0 CHECK (cgpa BETWEEN 0 AND 10),
  current_backlogs SMALLINT NOT NULL DEFAULT 0 CHECK (current_backlogs >= 0),
  backlog_history SMALLINT NOT NULL DEFAULT 0 CHECK (backlog_history >= 0),
  phone TEXT NOT NULL DEFAULT '',
  date_of_birth DATE,
  gender TEXT NOT NULL DEFAULT '',
  academic_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  personal_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  profile_locked BOOLEAN NOT NULL DEFAULT TRUE,
  verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'correction_required')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_portfolio_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES student_profiles(user_id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL
    CHECK (entry_type IN ('skill', 'project', 'internship', 'research', 'achievement', 'certification')),
  data JSONB NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS student_portfolio_entries_owner_type_idx
  ON student_portfolio_entries (user_id, entry_type, created_at);

CREATE TABLE IF NOT EXISTS student_professional_links (
  user_id UUID NOT NULL REFERENCES student_profiles(user_id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('github', 'linkedin', 'portfolio')),
  url TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, provider)
);

CREATE TABLE IF NOT EXISTS student_resumes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES student_profiles(user_id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content JSONB NOT NULL,
  file_object_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement_companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  industry TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  contact_person TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  created_by UUID NOT NULL REFERENCES mobile_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement_drives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES placement_companies(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  venue TEXT NOT NULL DEFAULT '',
  campus TEXT NOT NULL DEFAULT '',
  registration_opens_at TIMESTAMPTZ NOT NULL,
  registration_deadline TIMESTAMPTZ NOT NULL,
  timezone TEXT NOT NULL,
  min_cgpa NUMERIC(4, 2) NOT NULL DEFAULT 0 CHECK (min_cgpa BETWEEN 0 AND 10),
  max_active_backlogs SMALLINT NOT NULL DEFAULT 0 CHECK (max_active_backlogs >= 0),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'closed', 'cancelled')),
  created_by UUID NOT NULL REFERENCES mobile_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (registration_deadline > registration_opens_at)
);

CREATE INDEX IF NOT EXISTS placement_drives_status_deadline_idx
  ON placement_drives (status, registration_deadline);

CREATE TABLE IF NOT EXISTS placement_drive_departments (
  drive_id UUID NOT NULL REFERENCES placement_drives(id) ON DELETE CASCADE,
  department_code TEXT NOT NULL REFERENCES auth_departments(code),
  PRIMARY KEY (drive_id, department_code)
);

CREATE TABLE IF NOT EXISTS placement_drive_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_id UUID NOT NULL REFERENCES placement_drives(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL,
  answer_type TEXT NOT NULL CHECK (answer_type IN ('text', 'number', 'boolean', 'single_choice', 'multiple_choice')),
  required BOOLEAN NOT NULL DEFAULT FALSE,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS drive_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_id UUID NOT NULL REFERENCES placement_drives(id),
  user_id UUID NOT NULL REFERENCES student_profiles(user_id),
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'registered'
    CHECK (status IN ('registered', 'withdrawn', 'shortlisted', 'rejected', 'selected')),
  application_locked BOOLEAN NOT NULL DEFAULT FALSE,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (drive_id, user_id)
);

CREATE INDEX IF NOT EXISTS drive_registrations_drive_status_idx
  ON drive_registrations (drive_id, status);

CREATE TABLE IF NOT EXISTS student_profile_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES student_profiles(user_id),
  department_code TEXT NOT NULL REFERENCES auth_departments(code),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewer_user_id UUID REFERENCES mobile_users(id),
  reviewer_remarks TEXT NOT NULL DEFAULT '',
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS student_profile_corrections_department_status_idx
  ON student_profile_corrections (department_code, status, requested_at);

CREATE UNIQUE INDEX IF NOT EXISTS student_profile_corrections_one_pending_idx
  ON student_profile_corrections (user_id)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS placement_opt_outs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES student_profiles(user_id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'withdrawn', 'reviewed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS off_campus_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES student_profiles(user_id),
  company_name TEXT NOT NULL,
  role_title TEXT NOT NULL,
  package_lpa NUMERIC(8, 2) NOT NULL CHECK (package_lpa >= 0),
  offer_date DATE,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'verified', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement_bonds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_id UUID NOT NULL REFERENCES placement_drives(id),
  terms TEXT NOT NULL,
  duration_months SMALLINT CHECK (duration_months > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement_bond_acceptances (
  bond_id UUID NOT NULL REFERENCES placement_bonds(id),
  user_id UUID NOT NULL REFERENCES student_profiles(user_id),
  accepted BOOLEAN NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (bond_id, user_id)
);

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES mobile_users(id) ON DELETE CASCADE,
  email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  whatsapp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mobile_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES mobile_users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS mobile_notifications_user_created_idx
  ON mobile_notifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS mobile_announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_user_id UUID NOT NULL REFERENCES mobile_users(id),
  target_department_code TEXT NOT NULL REFERENCES auth_departments(code),
  message TEXT NOT NULL,
  drive_id UUID REFERENCES placement_drives(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS mobile_announcements_department_created_idx
  ON mobile_announcements (target_department_code, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID NOT NULL REFERENCES mobile_notifications(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'push', 'in_app')),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'processing', 'sent', 'delivered', 'failed', 'read')),
  provider_reference TEXT,
  safe_error_code TEXT,
  attempt_count SMALLINT NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS notification_deliveries_email_queue_idx
  ON notification_deliveries (available_at, created_at)
  WHERE channel = 'email' AND status = 'queued';

CREATE TABLE IF NOT EXISTS drive_reminder_claims (
  drive_id UUID NOT NULL REFERENCES placement_drives(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES student_profiles(user_id) ON DELETE CASCADE,
  offset_hours SMALLINT NOT NULL CHECK (offset_hours IN (24, 6, 2)),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (drive_id, user_id, offset_hours)
);

CREATE TABLE IF NOT EXISTS drive_reminder_policies (
  drive_id UUID PRIMARY KEY REFERENCES placement_drives(id) ON DELETE CASCADE,
  reminder_count SMALLINT NOT NULL DEFAULT 3 CHECK (reminder_count BETWEEN 0 AND 3),
  reminder_offsets_hours SMALLINT[] NOT NULL DEFAULT ARRAY[24, 6, 2],
  updated_by UUID NOT NULL REFERENCES mobile_users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (cardinality(reminder_offsets_hours) = reminder_count),
  CHECK (reminder_offsets_hours <@ ARRAY[24, 6, 2]::SMALLINT[])
);

CREATE TABLE IF NOT EXISTS placement_audit_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id UUID REFERENCES mobile_users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS placement_audit_events_entity_idx
  ON placement_audit_events (entity_type, entity_id, created_at DESC);

CREATE TABLE IF NOT EXISTS hr_screening_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID NOT NULL REFERENCES mobile_users(id),
  title TEXT NOT NULL,
  input_summary JSONB NOT NULL,
  results JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
