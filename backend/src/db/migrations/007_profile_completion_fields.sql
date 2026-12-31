ALTER TABLE student_profiles
  ADD COLUMN IF NOT EXISTS diploma_qualification JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS career_experience JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS personal_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS academic_data JSONB NOT NULL DEFAULT '{}'::jsonb;
