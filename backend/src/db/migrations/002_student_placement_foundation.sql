CREATE TABLE student_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  usn TEXT NOT NULL,
  full_name TEXT NOT NULL,
  date_of_birth DATE,
  gender TEXT CHECK (gender IS NULL OR gender IN ('female', 'male', 'non_binary', 'prefer_not_to_say')),
  college_email TEXT,
  personal_email TEXT,
  mobile TEXT,
  department_code TEXT NOT NULL REFERENCES departments(code),
  batch TEXT NOT NULL,
  admission_year INTEGER NOT NULL CHECK (admission_year BETWEEN 2000 AND 2100),
  graduation_year INTEGER CHECK (graduation_year BETWEEN 2000 AND 2100),
  ug_degree TEXT,
  masters_degree TEXT,
  masters_specialization TEXT,
  address TEXT,
  cgpa NUMERIC(4,2) CHECK (cgpa BETWEEN 0 AND 10),
  active_backlogs INTEGER NOT NULL DEFAULT 0 CHECK (active_backlogs >= 0),
  previous_backlogs INTEGER NOT NULL DEFAULT 0 CHECK (previous_backlogs >= 0),
  completion_percent INTEGER NOT NULL DEFAULT 0 CHECK (completion_percent BETWEEN 0 AND 100),
  verification_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (verification_status IN ('draft', 'submitted', 'verified', 'rejected')),
  profile_locked BOOLEAN NOT NULL DEFAULT FALSE,
  profile_photo_object_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX student_profiles_usn_ci_unique ON student_profiles (LOWER(usn));
CREATE UNIQUE INDEX student_profiles_college_email_ci_unique
  ON student_profiles (LOWER(college_email)) WHERE college_email IS NOT NULL;
CREATE INDEX student_profiles_department_idx ON student_profiles (department_code, verification_status);

CREATE TABLE student_verification_requests (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES users(id),
  reviewer_user_id UUID REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'approved', 'rejected')),
  remarks TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  UNIQUE (id)
);

CREATE UNIQUE INDEX student_verification_one_pending_idx
  ON student_verification_requests (user_id) WHERE status = 'submitted';

CREATE TABLE email_verification_requests (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  challenge_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX email_verification_active_idx
  ON email_verification_requests (user_id, expires_at) WHERE consumed_at IS NULL;

CREATE TABLE phone_verification_requests (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mobile TEXT NOT NULL,
  challenge_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE profile_correction_requests (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  field_name TEXT NOT NULL,
  corrected_value TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewer_user_id UUID REFERENCES users(id),
  reviewer_remarks TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

CREATE INDEX profile_correction_status_idx
  ON profile_correction_requests (status, submitted_at DESC);
CREATE UNIQUE INDEX profile_correction_one_pending_idx
  ON profile_correction_requests (user_id) WHERE status = 'pending';

CREATE TABLE student_skills (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('technical', 'soft')),
  UNIQUE (user_id, skill_name)
);

CREATE TABLE student_projects (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  technology_stack TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  github_url TEXT,
  live_url TEXT,
  demo_url TEXT,
  proof_url TEXT
);

CREATE TABLE student_certifications (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  issuer TEXT,
  issued_at DATE,
  credential_url TEXT
);

CREATE TABLE student_internships (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_name TEXT NOT NULL,
  role_title TEXT,
  start_date DATE,
  end_date DATE,
  description TEXT,
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

CREATE TABLE student_achievements (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  achieved_at DATE
);

CREATE TABLE resumes (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  template_code TEXT NOT NULL CHECK (template_code IN ('professional', 'modern')),
  summary TEXT,
  section_order JSONB NOT NULL DEFAULT '["education","skills","projects","experience","certifications","achievements"]'::jsonb,
  github_url TEXT,
  linkedin_url TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version > 0),
  pdf_object_key TEXT,
  pdf_generated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX resumes_one_primary_per_user
  ON resumes (user_id) WHERE is_primary;

CREATE TABLE resume_education (
  id UUID PRIMARY KEY,
  resume_id UUID NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
  institution TEXT NOT NULL,
  degree TEXT NOT NULL,
  field_of_study TEXT,
  start_year INTEGER,
  end_year INTEGER,
  cgpa NUMERIC(4,2),
  display_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE resume_projects (
  resume_id UUID NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES student_projects(id) ON DELETE CASCADE,
  display_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (resume_id, project_id)
);

CREATE TABLE companies (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  industry TEXT,
  website TEXT,
  contact_name TEXT,
  contact_email TEXT,
  tier TEXT CHECK (tier IS NULL OR tier IN ('Tier 1', 'Tier 2', 'Tier 3')),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX companies_normalized_name_unique ON companies (normalized_name);

CREATE TABLE placement_drives (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  role_title TEXT NOT NULL,
  job_description TEXT,
  ctc_lpa NUMERIC(8,2) CHECK (ctc_lpa >= 0),
  employment_type TEXT NOT NULL DEFAULT 'full_time',
  min_cgpa NUMERIC(4,2) NOT NULL DEFAULT 0 CHECK (min_cgpa BETWEEN 0 AND 10),
  max_active_backlogs INTEGER NOT NULL DEFAULT 0 CHECK (max_active_backlogs >= 0),
  registration_opens_at TIMESTAMPTZ NOT NULL,
  registration_closes_at TIMESTAMPTZ NOT NULL,
  registration_opens_local TEXT,
  registration_closes_local TEXT,
  drive_at TIMESTAMPTZ,
  venue TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'open', 'closed', 'completed', 'cancelled')),
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (registration_closes_at > registration_opens_at)
);

CREATE TABLE placement_drive_departments (
  drive_id UUID NOT NULL REFERENCES placement_drives(id) ON DELETE CASCADE,
  department_code TEXT NOT NULL REFERENCES departments(code),
  PRIMARY KEY (drive_id, department_code)
);

CREATE TABLE placement_drive_questions (
  id UUID PRIMARY KEY,
  drive_id UUID NOT NULL REFERENCES placement_drives(id) ON DELETE CASCADE,
  question_text TEXT NOT NULL,
  question_type TEXT NOT NULL CHECK (question_type IN ('text', 'multiple_choice', 'yes_no')),
  choices JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INTEGER NOT NULL DEFAULT 0,
  CHECK (
    (question_type = 'multiple_choice' AND jsonb_array_length(choices) > 0)
    OR question_type != 'multiple_choice'
  )
);

CREATE TABLE placement_registrations (
  id UUID PRIMARY KEY,
  drive_id UUID NOT NULL REFERENCES placement_drives(id),
  student_user_id UUID NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'registered'
    CHECK (status IN ('registered', 'withdrawn', 'shortlisted', 'attended', 'placed', 'rejected')),
  application_locked BOOLEAN NOT NULL DEFAULT FALSE,
  lock_reason TEXT,
  locked_at TIMESTAMPTZ,
  locked_by UUID REFERENCES users(id),
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (drive_id, student_user_id)
);

CREATE INDEX placement_registrations_drive_status_idx
  ON placement_registrations (drive_id, status);

CREATE TABLE placement_registration_answers (
  registration_id UUID NOT NULL REFERENCES placement_registrations(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES placement_drive_questions(id) ON DELETE CASCADE,
  answer_text TEXT,
  answer_boolean BOOLEAN,
  answer_choice TEXT,
  PRIMARY KEY (registration_id, question_id),
  CHECK (
    (answer_text IS NOT NULL)
    OR (answer_boolean IS NOT NULL)
    OR (answer_choice IS NOT NULL)
  )
);

CREATE TABLE placement_application_locks (
  id UUID PRIMARY KEY,
  registration_id UUID NOT NULL REFERENCES placement_registrations(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('locked', 'unlocked')),
  reason TEXT NOT NULL,
  actor_user_id UUID NOT NULL REFERENCES users(id),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE placement_opt_outs (
  id UUID PRIMARY KEY,
  drive_id UUID NOT NULL REFERENCES placement_drives(id),
  student_user_id UUID NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  explanation TEXT,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'approved', 'reversed')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (drive_id, student_user_id)
);

CREATE TABLE off_campus_offers (
  id UUID PRIMARY KEY,
  student_user_id UUID NOT NULL REFERENCES users(id),
  company_id UUID REFERENCES companies(id),
  company_name_text TEXT NOT NULL,
  job_title TEXT NOT NULL,
  employment_type TEXT NOT NULL,
  package_lpa NUMERIC(8,2) NOT NULL CHECK (package_lpa >= 0),
  offer_date DATE NOT NULL,
  joining_date DATE,
  proof_object_key TEXT,
  proof_url TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewer_user_id UUID REFERENCES users(id),
  review_remarks TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

CREATE TABLE bonds (
  id UUID PRIMARY KEY,
  drive_id UUID REFERENCES placement_drives(id),
  title TEXT NOT NULL,
  terms TEXT NOT NULL,
  duration_months INTEGER CHECK (duration_months IS NULL OR duration_months >= 0),
  amount NUMERIC(12,2) CHECK (amount IS NULL OR amount >= 0),
  effective_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES users(id)
);

CREATE TABLE bond_acknowledgements (
  id UUID PRIMARY KEY,
  bond_id UUID NOT NULL REFERENCES bonds(id),
  student_user_id UUID NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK (decision IN ('accepted', 'rejected')),
  acknowledgement_text TEXT NOT NULL,
  acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (bond_id, student_user_id)
);

CREATE TABLE notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  whatsapp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  push_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE device_tokens (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios')),
  token_hash CHAR(64) NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  audience_key TEXT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  type TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notification_deliveries (
  id UUID PRIMARY KEY,
  notification_id UUID NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'push', 'in_app')),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sent', 'delivered', 'failed')),
  provider_message_id TEXT,
  error_code TEXT,
  attempted_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE reminder_policies (
  id UUID PRIMARY KEY,
  drive_id UUID NOT NULL UNIQUE REFERENCES placement_drives(id) ON DELETE CASCADE,
  hours_before JSONB NOT NULL DEFAULT '[24,6,2]'::jsonb,
  max_reminders INTEGER NOT NULL DEFAULT 3 CHECK (max_reminders BETWEEN 0 AND 3),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID NOT NULL REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    jsonb_typeof(hours_before) = 'array'
    AND jsonb_array_length(hours_before) <= 3
  )
);

CREATE TABLE reminder_deliveries (
  id UUID PRIMARY KEY,
  drive_id UUID NOT NULL REFERENCES placement_drives(id) ON DELETE CASCADE,
  student_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reminder_hours INTEGER NOT NULL CHECK (reminder_hours IN (24, 6, 2)),
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'push', 'in_app')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed')),
  provider_message_id TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 1 CHECK (attempt_count > 0),
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  provider_response JSONB NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (drive_id, student_user_id, reminder_hours)
);

CREATE INDEX reminder_deliveries_drive_status_idx
  ON reminder_deliveries (drive_id, status, attempted_at DESC);

CREATE TABLE placement_audit_events (
  id UUID PRIMARY KEY,
  actor_user_id UUID REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  request_id TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX placement_audit_entity_idx
  ON placement_audit_events (entity_type, entity_id, occurred_at DESC);
