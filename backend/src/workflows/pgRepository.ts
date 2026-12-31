import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { HttpError } from '../errors.js';
import { enqueueEmailDelivery } from '../emailQueue.js';
import type { DepartmentCode } from '../auth/roles.js';
import type {
  DriveRecord,
  StudentProfilePatch,
  StudentProfileRecord,
  StudentWorkflowRepository,
} from './types.js';
import { canTransitionDriveStatus, evaluateDriveEligibility } from './drivePolicy.js';

/** PostgreSQL implementation for all non-HR student/placement workflows. */
export class PgStudentWorkflowRepository implements StudentWorkflowRepository {
  constructor(private readonly pool: Pool) {}

  async getProfile(userId: string): Promise<StudentProfileRecord | null> {
    const result = await this.pool.query(`
      SELECT p.usn, p.full_name, p.date_of_birth, p.gender, p.address,
             p.college_email, p.personal_email, p.mobile, p.department_code,
             p.batch, p.admission_year, p.graduation_year, p.ug_degree,
             p.masters_degree, p.masters_specialization, p.cgpa,
             p.tenth_percentage, p.twelfth_percentage, p.career_summary,
             p.active_backlogs, p.previous_backlogs, p.semester,
             p.github_url, p.linkedin_url, p.verification_status, p.profile_locked,
             p.diploma_qualification, p.career_experience, p.personal_data, p.academic_data,
             u.identifier, u.display_name, u.email,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'id', item.id, 'type', item.entry_type, 'data', item.data,
                 'verified', item.verified
               ) ORDER BY item.created_at)
               FROM student_profile_portfolio_items item
               WHERE item.user_id = p.user_id
             ), '[]'::jsonb) AS portfolio_entries
      FROM student_profiles p
      JOIN users u ON u.id = p.user_id
      WHERE p.user_id = $1`, [userId]);
    const row = result.rows[0];
    if (!row) return null;
    return {
      userId, usn: row.usn, fullName: row.full_name,
      identifier: row.identifier, displayName: row.display_name, email: row.email,
      dateOfBirth: row.date_of_birth ? new Date(row.date_of_birth).toISOString().slice(0,10) : undefined,
      gender: row.gender ?? undefined, address: row.address ?? undefined,
      collegeEmail: row.college_email ?? '', personalEmail: row.personal_email ?? undefined,
      mobile: row.mobile ?? '', departmentCode: row.department_code as DepartmentCode,
      batch: row.batch, admissionYear: Number(row.admission_year),
      graduationYear: row.graduation_year == null ? undefined : Number(row.graduation_year),
      ugDegree: row.ug_degree ?? '', mastersDegree: row.masters_degree ?? undefined,
      mastersSpecialization: row.masters_specialization ?? undefined,
      tenthPercentage: row.tenth_percentage == null ? null : Number(row.tenth_percentage),
      twelfthPercentage: row.twelfth_percentage == null ? null : Number(row.twelfth_percentage),
      careerSummary: row.career_summary ?? undefined,
      diplomaQualification: row.diploma_qualification ?? {},
      careerExperience: row.career_experience ?? {},
      personalData: row.personal_data ?? {},
      academicData: row.academic_data ?? {},
      cgpa: Number(row.cgpa ?? 0), activeBacklogs: Number(row.active_backlogs),
      previousBacklogs: Number(row.previous_backlogs ?? 0),
      semester: row.semester == null ? null : Number(row.semester),
      githubUrl: row.github_url, linkedinUrl: row.linkedin_url,
      portfolioEntries: row.portfolio_entries,
      verificationStatus: row.verification_status, profileLocked: row.profile_locked,
    };
  }

  async patchProfile(userId: string, patch: StudentProfilePatch): Promise<StudentProfileRecord> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query(
        'SELECT profile_locked, verification_status FROM student_profiles WHERE user_id = $1 FOR UPDATE',
        [userId],
      );
      if (!current.rowCount) {
        throw new HttpError(404, 'profile_not_found', 'Student profile has not been provisioned.');
      }
      if (current.rows[0].profile_locked || current.rows[0].verification_status === 'verified') {
        throw new HttpError(409, 'profile_locked', 'Your verified profile is locked. Submit a correction request instead.');
      }

      await client.query(`
        UPDATE student_profiles SET
          mobile = CASE WHEN $2::boolean THEN NULLIF($3, '') ELSE mobile END,
          cgpa = CASE WHEN $4::boolean THEN $5::numeric ELSE cgpa END,
          semester = CASE WHEN $6::boolean THEN $7::smallint ELSE semester END,
          date_of_birth = CASE WHEN $8::boolean THEN $9::date ELSE date_of_birth END,
          gender = CASE WHEN $10::boolean THEN $11::text ELSE gender END,
          address = CASE WHEN $12::boolean THEN NULLIF($13, '') ELSE address END,
          personal_email = CASE WHEN $14::boolean THEN NULLIF($15, '') ELSE personal_email END,
          ug_degree = CASE WHEN $16::boolean THEN NULLIF($17, '') ELSE ug_degree END,
          masters_degree = CASE WHEN $18::boolean THEN NULLIF($19, '') ELSE masters_degree END,
          masters_specialization = CASE WHEN $20::boolean THEN NULLIF($21, '') ELSE masters_specialization END,
          tenth_percentage = CASE WHEN $22::boolean THEN $23::numeric ELSE tenth_percentage END,
          twelfth_percentage = CASE WHEN $24::boolean THEN $25::numeric ELSE twelfth_percentage END,
          career_summary = CASE WHEN $26::boolean THEN NULLIF($27, '') ELSE career_summary END,
          github_url = CASE WHEN $28::boolean THEN NULLIF($29, '') ELSE github_url END,
          linkedin_url = CASE WHEN $30::boolean THEN NULLIF($31, '') ELSE linkedin_url END,
          diploma_qualification = CASE WHEN $32::boolean THEN $33::jsonb ELSE diploma_qualification END,
          career_experience = CASE WHEN $34::boolean THEN $35::jsonb ELSE career_experience END,
          personal_data = CASE WHEN $36::boolean THEN $37::jsonb ELSE personal_data END,
          academic_data = CASE WHEN $38::boolean THEN $39::jsonb ELSE academic_data END,
          updated_at = NOW()
        WHERE user_id = $1
      `, [
        userId,
        patch.mobile !== undefined, patch.mobile ?? '',
        patch.cgpa !== undefined, patch.cgpa ?? null,
        patch.semester !== undefined, patch.semester ?? null,
        patch.personalData?.dateOfBirth !== undefined, patch.personalData?.dateOfBirth ?? null,
        patch.personalData?.gender !== undefined, patch.personalData?.gender ?? null,
        patch.personalData?.address !== undefined, patch.personalData?.address ?? '',
        patch.personalData?.personalEmail !== undefined, patch.personalData?.personalEmail ?? '',
        patch.academicData?.ugDegree !== undefined, patch.academicData?.ugDegree ?? '',
        patch.academicData?.mastersDegree !== undefined, patch.academicData?.mastersDegree ?? '',
        patch.academicData?.mastersSpecialization !== undefined, patch.academicData?.mastersSpecialization ?? '',
        patch.academicData?.tenthPercentage !== undefined, patch.academicData?.tenthPercentage ?? null,
        patch.academicData?.twelfthPercentage !== undefined, patch.academicData?.twelfthPercentage ?? null,
        patch.careerSummary !== undefined, patch.careerSummary ?? '',
        patch.links?.github !== undefined, patch.links?.github ?? '',
        patch.links?.linkedin !== undefined, patch.links?.linkedin ?? '',
        patch.diplomaQualification !== undefined, JSON.stringify(patch.diplomaQualification ?? {}),
        patch.careerExperience !== undefined, JSON.stringify(patch.careerExperience ?? {}),
        patch.personalData !== undefined, JSON.stringify(patch.personalData ?? {}),
        patch.academicData !== undefined, JSON.stringify(patch.academicData ?? {}),
      ]);

      const deletedIds = patch.deletedPortfolioEntryIds ?? [];
      if (new Set(deletedIds).size !== deletedIds.length) {
        throw new HttpError(400, 'duplicate_portfolio_entry', 'Portfolio deletion identifiers must be unique.');
      }
      if (deletedIds.some(id => patch.portfolioEntries?.some(entry => entry.id === id))) {
        throw new HttpError(400, 'portfolio_entry_conflict', 'A portfolio item cannot be edited and deleted in the same request.');
      }
      if (deletedIds.length) {
        const deleted = await client.query(`
          DELETE FROM student_profile_portfolio_items
          WHERE user_id = $1 AND id = ANY($2::uuid[]) AND verified = FALSE
          RETURNING id
        `, [userId, deletedIds]);
        if (deleted.rowCount !== deletedIds.length) {
          throw new HttpError(404, 'portfolio_entry_not_found', 'A removable profile portfolio item was not found.');
        }
      }
      for (const entry of patch.portfolioEntries ?? []) {
        if (entry.id) {
          const updated = await client.query(`
            UPDATE student_profile_portfolio_items
            SET entry_type = $4, data = $3::jsonb, updated_at = NOW()
            WHERE id = $1 AND user_id = $2 AND verified = FALSE
            RETURNING id
          `, [entry.id, userId, JSON.stringify(entry.data), entry.type]);
          if (!updated.rowCount) {
            throw new HttpError(404, 'portfolio_entry_not_found', 'A profile portfolio item was not found.');
          }
        } else {
          await client.query(`
            INSERT INTO student_profile_portfolio_items (id, user_id, entry_type, data)
            VALUES ($1, $2, $3, $4::jsonb)
          `, [randomUUID(), userId, entry.type, JSON.stringify(entry.data)]);
        }
      }
      await client.query(`
        INSERT INTO placement_audit_events
          (id, actor_user_id, action, entity_type, entity_id)
        VALUES ($1, $2, 'student_profile_updated', 'student_profile', $3)
      `, [randomUUID(), userId, userId]);
      await client.query('COMMIT');
      const profile = await this.getProfile(userId);
      if (!profile) throw new HttpError(404, 'profile_not_found', 'Student profile was not found.');
      return profile;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async upsertProfile(profile: StudentProfileRecord): Promise<StudentProfileRecord> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query(
        'SELECT profile_locked, verification_status FROM student_profiles WHERE user_id = $1 FOR UPDATE',
        [profile.userId],
      );
      if (existing.rows[0]?.profile_locked || existing.rows[0]?.verification_status === 'verified') {
        throw new HttpError(409, 'profile_locked', 'Your verified profile is locked. Submit a correction request instead.');
      }
      await client.query(`
        INSERT INTO student_profiles (
          user_id, usn, full_name, date_of_birth, gender, address, college_email, personal_email, mobile,
          department_code, batch, admission_year, graduation_year, ug_degree,
          masters_degree, masters_specialization, cgpa, active_backlogs,
          tenth_percentage, twelfth_percentage, career_summary,
          diploma_qualification, career_experience, verification_status, profile_locked
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,'submitted',TRUE)
        ON CONFLICT (user_id) DO UPDATE SET
          usn=EXCLUDED.usn, full_name=EXCLUDED.full_name, date_of_birth=EXCLUDED.date_of_birth,
          gender=EXCLUDED.gender, address=EXCLUDED.address, college_email=EXCLUDED.college_email,
          personal_email=EXCLUDED.personal_email, mobile=EXCLUDED.mobile,
          department_code=EXCLUDED.department_code, batch=EXCLUDED.batch,
          admission_year=EXCLUDED.admission_year, graduation_year=EXCLUDED.graduation_year,
          ug_degree=EXCLUDED.ug_degree, masters_degree=EXCLUDED.masters_degree,
          masters_specialization=EXCLUDED.masters_specialization, cgpa=EXCLUDED.cgpa,
          active_backlogs=EXCLUDED.active_backlogs, verification_status='submitted',
          tenth_percentage=EXCLUDED.tenth_percentage,
          twelfth_percentage=EXCLUDED.twelfth_percentage,
          career_summary=EXCLUDED.career_summary,
          diploma_qualification=EXCLUDED.diploma_qualification,
          career_experience=EXCLUDED.career_experience,
          profile_locked=TRUE, updated_at=NOW()
      `, [profile.userId, profile.usn, profile.fullName, profile.dateOfBirth ?? null,
        profile.gender ?? null, profile.address ?? null, profile.collegeEmail,
        profile.personalEmail ?? null, profile.mobile, profile.departmentCode,
        profile.batch, profile.admissionYear, profile.graduationYear ?? null,
        profile.ugDegree, profile.mastersDegree ?? null, profile.mastersSpecialization ?? null,
        profile.cgpa, profile.activeBacklogs, profile.tenthPercentage ?? null,
        profile.twelfthPercentage ?? null, profile.careerSummary ?? null,
        JSON.stringify(profile.diplomaQualification ?? {}),
        JSON.stringify(profile.careerExperience ?? {})]);
      const pending = await client.query(`SELECT 1 FROM student_verification_requests WHERE user_id=$1 AND status='submitted' LIMIT 1`, [profile.userId]);
      if (!pending.rowCount) {
        await client.query(`INSERT INTO student_verification_requests (id,user_id,requested_by,status) VALUES ($1,$2,$2,'submitted')`, [randomUUID(), profile.userId]);
      }
      await client.query('COMMIT');
      return (await this.getProfile(profile.userId))!;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  async listCompanies(): Promise<Array<{id:string;name:string;industry:string|null;website:string|null;tier:string|null}>> {
    const result=await this.pool.query('SELECT id,name,industry,website,tier FROM companies ORDER BY name');
    return result.rows;
  }

  async createCompany(input:{userId:string;name:string;industry:string;website:string;contactPerson:string;contactEmail:string}):Promise<{id:string}> {
    const id=randomUUID();
    const client=await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`INSERT INTO companies (id,name,normalized_name,industry,website,contact_name,contact_email,created_by)
        VALUES ($1,$2,LOWER(BTRIM($2)),$3,$4,$5,$6,$7)`,[id,input.name,input.industry||null,input.website||null,input.contactPerson||null,input.contactEmail||null,input.userId]);
      await client.query(`
        INSERT INTO placement_audit_events
          (id, actor_user_id, action, entity_type, entity_id)
        VALUES ($1, $2, 'company_created', 'company', $3)
      `, [randomUUID(), input.userId, id]);
      await client.query('COMMIT');
    } catch(error) {
      await client.query('ROLLBACK');
      if (typeof error==='object' && error!==null && 'code' in error && error.code==='23505') throw new HttpError(409,'company_exists','A company with this name already exists.');
      throw error;
    } finally { client.release(); }
    return {id};
  }

  private async insertDriveQuestions(
    client: PoolClient,
    driveId: string,
    questions: Array<{
      prompt: string;
      answerType: 'text' | 'number' | 'boolean' | 'single_choice' | 'multiple_choice';
      required: boolean;
      options: string[];
    }>,
  ): Promise<void> {
    for (const [index, question] of questions.entries()) {
      const questionType = question.answerType === 'boolean'
        ? 'yes_no'
        : ['text', 'number'].includes(question.answerType) ? 'text' : 'multiple_choice';
      await client.query(`
        INSERT INTO placement_drive_questions
          (id, drive_id, question_text, question_type, answer_mode, choices, is_required, display_order)
        VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)
      `, [
        randomUUID(), driveId, question.prompt, questionType, question.answerType,
        JSON.stringify(question.options), question.required, index,
      ]);
    }
  }

  async createDrive(input: {
    userId: string;
    companyId: string;
    roleTitle: string;
    description: string;
    venue: string;
    campus: string;
    timezone: string;
    registrationOpensAt: string;
    registrationDeadline: string;
    minCgpa: number;
    maxActiveBacklogs: number;
    minTenthPercentage?: number | null;
    minTwelfthPercentage?: number | null;
    bondRequired: boolean;
    bondDetails?: string | null;
    departmentCodes: DepartmentCode[];
    status: 'draft' | 'published';
    questions: Array<{
      prompt: string;
      answerType: 'text' | 'number' | 'boolean' | 'single_choice' | 'multiple_choice';
      required: boolean;
      options: string[];
    }>;
  }): Promise<{ id: string }> {
    const id = randomUUID();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const company = await client.query('SELECT id FROM companies WHERE id=$1', [input.companyId]);
      if (!company.rowCount) throw new HttpError(404, 'company_not_found', 'Company was not found.');
      await client.query(`
        INSERT INTO placement_drives
          (id, company_id, role_title, job_description, venue, campus, timezone,
           registration_opens_at, registration_closes_at, min_cgpa, max_active_backlogs,
           min_tenth_percentage, min_twelfth_percentage, bond_required, bond_details,
           status, created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
      `, [
        id, input.companyId, input.roleTitle, input.description, input.venue, input.campus,
        input.timezone, input.registrationOpensAt, input.registrationDeadline,
        input.minCgpa, input.maxActiveBacklogs, input.minTenthPercentage ?? null,
        input.minTwelfthPercentage ?? null, input.bondRequired,
        input.bondRequired ? input.bondDetails ?? null : null,
        input.status === 'published' ? 'open' : 'draft', input.userId,
      ]);
      for (const department of input.departmentCodes) {
        await client.query(
          'INSERT INTO placement_drive_departments (drive_id, department_code) VALUES ($1,$2)',
          [id, department],
        );
      }
      await this.insertDriveQuestions(client, id, input.questions);
      await client.query(`
        INSERT INTO placement_audit_events
          (id, actor_user_id, action, entity_type, entity_id, metadata)
        VALUES ($1, $2, 'placement_drive_created', 'placement_drive', $3, $4::jsonb)
      `, [randomUUID(), input.userId, id, JSON.stringify({
        companyId: input.companyId,
        departments: input.departmentCodes,
        status: input.status === 'published' ? 'open' : 'draft',
      })]);
      await client.query('COMMIT');
      return { id };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getPccDrive(
    driveId: string,
    departmentCodes?: DepartmentCode[],
  ): Promise<Record<string, unknown> | null> {
    const result = await this.pool.query(`
      SELECT d.id, d.company_id, c.name AS company_name, d.role_title AS title,
             d.job_description AS description, d.venue, d.campus, d.timezone,
             d.registration_opens_at, d.registration_closes_at AS registration_deadline,
             d.min_cgpa, d.max_active_backlogs, d.min_tenth_percentage,
             d.min_twelfth_percentage, d.bond_required, d.bond_details, d.status,
             COALESCE(array_agg(DISTINCT dd.department_code ORDER BY dd.department_code)
               FILTER (WHERE dd.department_code IS NOT NULL), ARRAY[]::TEXT[]) AS departments,
             COALESCE(jsonb_agg(jsonb_build_object(
               'id', q.id, 'prompt', q.question_text,
               'answerType', CASE WHEN q.question_type = 'yes_no' THEN 'boolean' ELSE q.answer_mode END,
               'required', q.is_required, 'options', q.choices
             ) ORDER BY q.display_order) FILTER (WHERE q.id IS NOT NULL), '[]'::jsonb) AS questions
      FROM placement_drives d
      JOIN companies c ON c.id = d.company_id
      LEFT JOIN placement_drive_departments dd ON dd.drive_id = d.id
      LEFT JOIN placement_drive_questions q ON q.drive_id = d.id
      WHERE d.id = $1
        AND ($2::text[] IS NULL OR EXISTS (
          SELECT 1 FROM placement_drive_departments scope
          WHERE scope.drive_id = d.id AND scope.department_code = ANY($2::text[])
        ))
      GROUP BY d.id, c.name
    `, [driveId, departmentCodes?.length ? departmentCodes : null]);
    const row = result.rows[0];
    if (!row) return null;
    return {
      ...row,
      registration_opens_at: new Date(row.registration_opens_at).toISOString(),
      registration_deadline: new Date(row.registration_deadline).toISOString(),
      min_cgpa: Number(row.min_cgpa),
      max_active_backlogs: Number(row.max_active_backlogs),
      min_tenth_percentage: row.min_tenth_percentage == null ? null : Number(row.min_tenth_percentage),
      min_twelfth_percentage: row.min_twelfth_percentage == null ? null : Number(row.min_twelfth_percentage),
    };
  }

  async updateDrive(input: {
    driveId: string;
    userId: string;
    departmentCodes?: DepartmentCode[];
    companyId: string;
    roleTitle: string;
    description: string;
    venue: string;
    campus: string;
    timezone: string;
    registrationOpensAt: string;
    registrationDeadline: string;
    minCgpa: number;
    maxActiveBacklogs: number;
    minTenthPercentage?: number | null;
    minTwelfthPercentage?: number | null;
    bondRequired: boolean;
    bondDetails?: string | null;
    departments: DepartmentCode[];
    questions: Array<{
      prompt: string;
      answerType: 'text' | 'number' | 'boolean' | 'single_choice' | 'multiple_choice';
      required: boolean;
      options: string[];
    }>;
  }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const drive = await client.query(`
        SELECT d.status
        FROM placement_drives d
        WHERE d.id = $1
          AND ($2::text[] IS NULL OR EXISTS (
            SELECT 1 FROM placement_drive_departments scope
            WHERE scope.drive_id = d.id AND scope.department_code = ANY($2::text[])
          ))
        FOR UPDATE OF d
      `, [input.driveId, input.departmentCodes?.length ? input.departmentCodes : null]);
      if (!drive.rowCount) throw new HttpError(404, 'drive_not_found', 'Drive was not found.');
      if (input.departmentCodes?.length) {
        const outOfScope = await client.query(`
          SELECT 1 FROM placement_drive_departments
          WHERE drive_id = $1 AND NOT (department_code = ANY($2::text[]))
          LIMIT 1
        `, [input.driveId, input.departmentCodes]);
        if (outOfScope.rowCount) {
          throw new HttpError(403, 'department_forbidden', 'A PCC cannot change departments outside its assignment.');
        }
      }
      if (drive.rows[0].status === 'cancelled' || drive.rows[0].status === 'completed') {
        throw new HttpError(409, 'drive_not_editable', 'A completed or cancelled drive cannot be edited.');
      }
      const registrations = await client.query(
        'SELECT 1 FROM placement_registrations WHERE drive_id = $1 LIMIT 1',
        [input.driveId],
      );
      if (registrations.rowCount) {
        throw new HttpError(409, 'drive_has_applications', 'A drive cannot be edited after students have applied.');
      }
      const company = await client.query('SELECT id FROM companies WHERE id = $1', [input.companyId]);
      if (!company.rowCount) throw new HttpError(404, 'company_not_found', 'Company was not found.');
      await client.query(`
        UPDATE placement_drives SET
          company_id = $2, role_title = $3, job_description = $4, venue = $5,
          campus = $6, timezone = $7, registration_opens_at = $8,
          registration_closes_at = $9, min_cgpa = $10, max_active_backlogs = $11,
          min_tenth_percentage = $12, min_twelfth_percentage = $13,
          bond_required = $14, bond_details = $15, updated_at = NOW()
        WHERE id = $1
      `, [
        input.driveId, input.companyId, input.roleTitle, input.description,
        input.venue, input.campus, input.timezone, input.registrationOpensAt,
        input.registrationDeadline, input.minCgpa, input.maxActiveBacklogs,
        input.minTenthPercentage ?? null, input.minTwelfthPercentage ?? null,
        input.bondRequired, input.bondRequired ? input.bondDetails ?? null : null,
      ]);
      await client.query('DELETE FROM placement_drive_departments WHERE drive_id = $1', [input.driveId]);
      for (const department of input.departments) {
        await client.query(
          'INSERT INTO placement_drive_departments (drive_id, department_code) VALUES ($1,$2)',
          [input.driveId, department],
        );
      }
      await client.query('DELETE FROM placement_drive_questions WHERE drive_id = $1', [input.driveId]);
      await this.insertDriveQuestions(client, input.driveId, input.questions);
      await client.query(`
        INSERT INTO placement_audit_events
          (id, actor_user_id, action, entity_type, entity_id, metadata)
        VALUES ($1, $2, 'placement_drive_updated', 'placement_drive', $3, $4::jsonb)
      `, [randomUUID(), input.userId, input.driveId, JSON.stringify({
        departments: input.departments,
        questionCount: input.questions.length,
      })]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateDriveStatus(input: {
    driveId: string;
    userId: string;
    departmentCodes?: DepartmentCode[];
    status: 'open' | 'closed' | 'cancelled';
  }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(`
        SELECT d.status, d.registration_closes_at
        FROM placement_drives d
        WHERE d.id = $1
          AND ($2::text[] IS NULL OR EXISTS (
            SELECT 1 FROM placement_drive_departments scope
            WHERE scope.drive_id = d.id AND scope.department_code = ANY($2::text[])
          ))
        FOR UPDATE OF d
      `, [input.driveId, input.departmentCodes?.length ? input.departmentCodes : null]);
      const current = result.rows[0];
      if (!current) throw new HttpError(404, 'drive_not_found', 'Drive was not found.');
      if (current.status === input.status) {
        await client.query('COMMIT');
        return;
      }
      const now = new Date();
      const deadline = new Date(current.registration_closes_at);
      if (input.status === 'open' && deadline.getTime() <= now.getTime()) {
        throw new HttpError(409, 'registration_window_expired', 'An expired drive cannot be reopened.');
      }
      if (!canTransitionDriveStatus(current.status, input.status, deadline, now)) {
        throw new HttpError(409, 'invalid_drive_transition', 'This drive status transition is not allowed.');
      }
      await client.query(
        'UPDATE placement_drives SET status = $2, updated_at = NOW() WHERE id = $1',
        [input.driveId, input.status],
      );
      await client.query(`
        INSERT INTO placement_audit_events
          (id, actor_user_id, action, entity_type, entity_id, metadata)
        VALUES ($1, $2, 'placement_drive_status_changed', 'placement_drive', $3, $4::jsonb)
      `, [randomUUID(), input.userId, input.driveId, JSON.stringify({
        from: current.status,
        to: input.status,
      })]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listDrives(includeDraft = false): Promise<DriveRecord[]> {
    const result = await this.pool.query(`
      SELECT d.id, c.name AS company_name, d.role_title, d.ctc_lpa,
             d.min_cgpa, d.max_active_backlogs, d.registration_opens_at,
             d.registration_closes_at, d.status,
             COALESCE(array_agg(dd.department_code) FILTER (WHERE dd.department_code IS NOT NULL), ARRAY[]::TEXT[]) AS departments
      FROM placement_drives d JOIN companies c ON c.id=d.company_id
      LEFT JOIN placement_drive_departments dd ON dd.drive_id=d.id
      WHERE (d.status IN ('open','closed','completed') OR ($1::boolean AND d.status='draft'))
      GROUP BY d.id,c.name ORDER BY d.registration_opens_at DESC`,[includeDraft]);
    return result.rows.map(row => ({
      id: row.id, companyName: row.company_name, roleTitle: row.role_title,
      ctcLpa: Number(row.ctc_lpa ?? 0), departments: row.departments as DepartmentCode[],
      eligibleDepartments: row.departments as DepartmentCode[], minCgpa: Number(row.min_cgpa),
      maxActiveBacklogs: Number(row.max_active_backlogs),
      opensAt: new Date(row.registration_opens_at).toISOString(),
      closesAt: new Date(row.registration_closes_at).toISOString(), status: row.status,
    }));
  }

  async listStudentDrives(userId: string): Promise<Array<Record<string, unknown>>> {
    const result = await this.pool.query(`
      SELECT d.id, d.role_title AS title, COALESCE(d.job_description, '') AS description,
             COALESCE(d.venue, '') AS venue, d.campus, d.registration_opens_at,
             d.registration_closes_at AS registration_deadline, d.timezone,
             d.min_cgpa, d.max_active_backlogs, d.min_tenth_percentage,
             d.min_twelfth_percentage, d.bond_required, d.bond_details,
             c.id AS company_id, c.name AS company_name,
             d.status AS drive_status, p.department_code AS student_department,
             p.cgpa AS student_cgpa, p.active_backlogs AS student_backlogs,
             p.verification_status AS student_verification_status,
             p.profile_locked AS student_profile_locked,
             p.tenth_percentage AS student_tenth_percentage,
             p.twelfth_percentage AS student_twelfth_percentage,
             r.id AS registration_id, r.status AS registration_status, r.application_locked,
             r.bond_accepted_at,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'id', q.id, 'prompt', q.question_text,
                 'answer_type', CASE WHEN q.question_type = 'yes_no' THEN 'boolean' ELSE q.answer_mode END,
                 'required', q.is_required, 'options', q.choices
               ) ORDER BY q.display_order)
               FROM placement_drive_questions q WHERE q.drive_id = d.id
             ), '[]'::jsonb) AS questions,
             COALESCE((
               SELECT array_agg(dd.department_code ORDER BY dd.department_code)
               FROM placement_drive_departments dd WHERE dd.drive_id = d.id
             ), ARRAY[]::TEXT[]) AS targeted_departments
      FROM placement_drives d
      JOIN companies c ON c.id = d.company_id
      JOIN student_profiles p ON p.user_id = $1
      LEFT JOIN placement_registrations r
        ON r.drive_id = d.id AND r.student_user_id = $1
      WHERE d.status IN ('open', 'closed', 'completed')
      ORDER BY d.registration_closes_at ASC, d.created_at DESC
    `, [userId]);
    const now = Date.now();
    return result.rows.map(row => {
      const targetedDepartments = row.targeted_departments as string[];
      const closesAt = new Date(row.registration_deadline);
      const opensAt = new Date(row.registration_opens_at);
      const eligibility = evaluateDriveEligibility({
        profileVerified: row.student_verification_status === 'verified',
        profileLocked: row.student_profile_locked === true,
        departmentEligible: targetedDepartments.includes(row.student_department),
        cgpa: Number(row.student_cgpa),
        minCgpa: Number(row.min_cgpa),
        activeBacklogs: Number(row.student_backlogs),
        maxActiveBacklogs: Number(row.max_active_backlogs),
        tenthPercentage: row.student_tenth_percentage == null ? null : Number(row.student_tenth_percentage),
        minTenthPercentage: row.min_tenth_percentage == null ? null : Number(row.min_tenth_percentage),
        twelfthPercentage: row.student_twelfth_percentage == null ? null : Number(row.student_twelfth_percentage),
        minTwelfthPercentage: row.min_twelfth_percentage == null ? null : Number(row.min_twelfth_percentage),
      });
      return {
        id: row.id,
        title: row.title,
        description: row.description,
        venue: row.venue,
        campus: row.campus,
        registration_opens_at: new Date(row.registration_opens_at).toISOString(),
        registration_deadline: closesAt.toISOString(),
        timezone: row.timezone,
        min_cgpa: String(row.min_cgpa),
        max_active_backlogs: Number(row.max_active_backlogs),
        min_tenth_percentage: row.min_tenth_percentage == null ? null : Number(row.min_tenth_percentage),
        min_twelfth_percentage: row.min_twelfth_percentage == null ? null : Number(row.min_twelfth_percentage),
        bond_required: row.bond_required === true,
        bond_details: row.bond_details,
        bond_accepted: row.bond_accepted_at != null,
        company_id: row.company_id,
        company_name: row.company_name,
        questions: row.questions,
        registration_id: row.registration_id,
        registration_status: row.registration_status,
        application_locked: row.application_locked,
        targetedDepartments,
        eligible: eligibility.eligible,
        ineligibleReasons: eligibility.reasons,
        registrationOpen: row.drive_status === 'open'
          && opensAt.getTime() <= now && closesAt.getTime() > now,
      };
    });
  }

  async listStudentRegistrations(userId: string): Promise<Array<Record<string, unknown>>> {
    const result = await this.pool.query(`
      SELECT r.id, r.status, r.application_locked, r.registered_at, r.bond_accepted_at,
             d.id AS drive_id, d.role_title AS drive_title,
             d.registration_closes_at AS registration_deadline, c.name AS company_name,
             COALESCE(jsonb_object_agg(
               a.question_id::text,
               CASE
                 WHEN a.answer_boolean IS NOT NULL THEN to_jsonb(a.answer_boolean)
                 WHEN a.answer_text IS NOT NULL THEN to_jsonb(a.answer_text)
                 WHEN q.answer_mode = 'multiple_choice'
                   AND LEFT(a.answer_choice, 1) = '[' THEN a.answer_choice::jsonb
                 ELSE to_jsonb(a.answer_choice)
               END
             ) FILTER (WHERE a.question_id IS NOT NULL), '{}'::jsonb) AS answers
      FROM placement_registrations r
      JOIN placement_drives d ON d.id = r.drive_id
      JOIN companies c ON c.id = d.company_id
      LEFT JOIN placement_registration_answers a ON a.registration_id = r.id
      LEFT JOIN placement_drive_questions q ON q.id = a.question_id
      WHERE r.student_user_id = $1
      GROUP BY r.id, d.id, c.name
      ORDER BY r.registered_at DESC
    `, [userId]);
    return result.rows.map(row => ({
      ...row,
      registered_at: new Date(row.registered_at).toISOString(),
      registration_deadline: new Date(row.registration_deadline).toISOString(),
      bond_accepted_at: row.bond_accepted_at
        ? new Date(row.bond_accepted_at).toISOString()
        : null,
    }));
  }

  async listPccDrives(departmentCodes?: DepartmentCode[]): Promise<Array<Record<string, unknown>>> {
    const result = await this.pool.query(`
      SELECT d.id, c.name AS company_name, d.role_title AS title, d.status,
             d.registration_closes_at AS registration_deadline,
             COALESCE(r.max_reminders, 0)::int AS reminder_count,
             COALESCE((
               SELECT array_agg(dd.department_code ORDER BY dd.department_code)
               FROM placement_drive_departments dd WHERE dd.drive_id = d.id
             ), ARRAY[]::TEXT[]) AS departments
      FROM placement_drives d
      JOIN companies c ON c.id = d.company_id
      LEFT JOIN reminder_policies r ON r.drive_id = d.id
      WHERE ($1::text[] IS NULL OR EXISTS (
        SELECT 1 FROM placement_drive_departments dd
        WHERE dd.drive_id = d.id AND dd.department_code = ANY($1::text[])
      ))
      ORDER BY d.created_at DESC
    `, [departmentCodes?.length ? departmentCodes : null]);
    return result.rows.map(row => ({
      ...row,
      registration_deadline: new Date(row.registration_deadline).toISOString(),
      departments: row.departments as DepartmentCode[],
    }));
  }

  async listVerificationQueue(departmentCodes?: DepartmentCode[]): Promise<Array<{
    userId:string;usn:string;fullName:string;email:string|null;departmentCode:DepartmentCode;
    semester:number|null;cgpa:number;activeBacklogs:number;verificationStatus:string;
    profileLocked:boolean;status:string;submittedAt:string;
  }>> {
    const result = await this.pool.query(`
      SELECT p.user_id,p.usn,p.full_name,u.email,p.department_code,p.semester,p.cgpa,
             p.active_backlogs,p.verification_status,p.profile_locked,r.status,r.submitted_at
      FROM student_verification_requests r
      JOIN student_profiles p ON p.user_id=r.user_id
      JOIN users u ON u.id=p.user_id
      WHERE r.status='submitted'
        AND ($1::text[] IS NULL OR p.department_code = ANY($1::text[]))
      ORDER BY r.submitted_at ASC`, [departmentCodes?.length ? departmentCodes : null]);
    return result.rows.map(row => ({
      userId:row.user_id,usn:row.usn,fullName:row.full_name,email:row.email,
      departmentCode:row.department_code as DepartmentCode,
      semester:row.semester == null ? null : Number(row.semester),
      cgpa:Number(row.cgpa ?? 0),activeBacklogs:Number(row.active_backlogs),
      verificationStatus:row.verification_status,profileLocked:row.profile_locked,
      status:row.status,submittedAt:new Date(row.submitted_at).toISOString(),
    }));
  }

  async createResume(input: { userId:string; title:string; templateCode:'professional'|'modern'; summary:string; githubUrl?:string; linkedinUrl?:string }): Promise<{id:string}> {
    const id = randomUUID();
    await this.pool.query(`INSERT INTO resumes (id,user_id,title,template_code,summary,github_url,linkedin_url)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`,[id,input.userId,input.title,input.templateCode,input.summary,input.githubUrl || null,input.linkedinUrl || null]);
    return {id};
  }

  async listStudentResumes(userId: string): Promise<Array<Record<string, unknown>>> {
    const result = await this.pool.query(`
      SELECT id, title, created_at, updated_at
      FROM resumes WHERE user_id = $1 ORDER BY updated_at DESC
    `, [userId]);
    return result.rows.map(row => ({
      ...row,
      created_at: new Date(row.created_at).toISOString(),
      updated_at: new Date(row.updated_at).toISOString(),
    }));
  }

  async getStudentResume(userId: string, resumeId: string): Promise<Record<string, unknown> | null> {
    const result = await this.pool.query(`
      SELECT id, title, content, created_at, updated_at
      FROM resumes WHERE id = $1 AND user_id = $2
    `, [resumeId, userId]);
    const row = result.rows[0];
    return row ? {
      ...row,
      created_at: new Date(row.created_at).toISOString(),
      updated_at: new Date(row.updated_at).toISOString(),
    } : null;
  }

  async createResumeDownloadToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.pool.query(`
      INSERT INTO resume_download_tokens (token_hash, user_id, expires_at)
      VALUES ($1, $2, $3)
    `, [input.tokenHash, input.userId, input.expiresAt]);
  }

  async consumeResumeDownloadToken(tokenHash: string, now: Date): Promise<string | null> {
    const result = await this.pool.query(`
      UPDATE resume_download_tokens
      SET used_at = $2
      WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2
      RETURNING user_id
    `, [tokenHash, now]);
    return result.rows[0]?.user_id ?? null;
  }

  async generateStudentResume(userId: string, title: string): Promise<Record<string, unknown>> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const profileResult = await client.query(`
        SELECT usn, full_name, college_email, personal_email, mobile, department_code,
               batch, semester, admission_year, graduation_year, ug_degree,
               masters_degree, masters_specialization, cgpa, active_backlogs,
               github_url, linkedin_url
        FROM student_profiles WHERE user_id = $1 FOR SHARE
      `, [userId]);
      const profile = profileResult.rows[0];
      if (!profile) throw new HttpError(404, 'profile_not_found', 'Student profile was not found.');
      const portfolioResult = await client.query(`
        SELECT id, entry_type AS type, data, verified
        FROM student_profile_portfolio_items
        WHERE user_id = $1 ORDER BY created_at
      `, [userId]);
      const content = {
        profile: {
          ...profile,
          cgpa: Number(profile.cgpa ?? 0),
          active_backlogs: Number(profile.active_backlogs),
        },
        portfolio: portfolioResult.rows,
        generatedAt: new Date().toISOString(),
      };
      const created = await client.query(`
        INSERT INTO resumes
          (id, user_id, title, template_code, summary, github_url, linkedin_url, content)
        VALUES ($1, $2, $3, 'professional', 'Generated from the verified student profile.',
                $4, $5, $6::jsonb)
        RETURNING id, title, content, created_at, updated_at
      `, [randomUUID(), userId, title, profile.github_url, profile.linkedin_url, JSON.stringify(content)]);
      await client.query('COMMIT');
      const row = created.rows[0];
      return {
        ...row,
        created_at: new Date(row.created_at).toISOString(),
        updated_at: new Date(row.updated_at).toISOString(),
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async registerForDrive(input: {
    driveId: string;
    userId: string;
    answers: Record<string, unknown>;
    acceptBond?: boolean;
  }): Promise<{
    registered: boolean;
    reason?: string;
    registration?: { id: string; status: string };
  }> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const driveResult = await client.query(`
        SELECT d.id,d.status,d.registration_opens_at,d.registration_closes_at,
               d.min_cgpa,d.max_active_backlogs,d.min_tenth_percentage,d.min_twelfth_percentage,
               d.bond_required,p.department_code,p.cgpa,p.active_backlogs,
               p.tenth_percentage,p.twelfth_percentage,p.verification_status,p.profile_locked
        FROM placement_drives d CROSS JOIN student_profiles p
        WHERE d.id=$1 AND p.user_id=$2 FOR UPDATE OF d,p`, [input.driveId,input.userId]);
      const row = driveResult.rows[0];
      if (!row) throw new HttpError(404,'drive_or_profile_not_found','Drive or student profile was not found.');
      if (row.status !== 'open' || new Date(row.registration_opens_at).getTime() > Date.now() || new Date(row.registration_closes_at).getTime() <= Date.now()) {
        throw new HttpError(409,'registration_closed','This drive is not currently accepting registrations.');
      }
      if (row.verification_status !== 'verified' || row.profile_locked) throw new HttpError(403,'profile_verification_required','A verified, unlocked profile is required.');
      const dept = await client.query('SELECT 1 FROM placement_drive_departments WHERE drive_id=$1 AND department_code=$2',[input.driveId,row.department_code]);
      const eligibility = evaluateDriveEligibility({
        profileVerified: row.verification_status === 'verified',
        profileLocked: row.profile_locked === true,
        departmentEligible: Boolean(dept.rowCount),
        cgpa: Number(row.cgpa),
        minCgpa: Number(row.min_cgpa),
        activeBacklogs: Number(row.active_backlogs),
        maxActiveBacklogs: Number(row.max_active_backlogs),
        tenthPercentage: row.tenth_percentage == null ? null : Number(row.tenth_percentage),
        minTenthPercentage: row.min_tenth_percentage == null ? null : Number(row.min_tenth_percentage),
        twelfthPercentage: row.twelfth_percentage == null ? null : Number(row.twelfth_percentage),
        minTwelfthPercentage: row.min_twelfth_percentage == null ? null : Number(row.min_twelfth_percentage),
      });
      if (!eligibility.checks.department) throw new HttpError(403,'department_not_eligible','Your department is not eligible for this drive.');
      if (!eligibility.checks.cgpa) throw new HttpError(409,'cgpa_not_eligible','CGPA requirement is not met.');
      if (!eligibility.checks.backlogs) throw new HttpError(409,'backlogs_not_eligible','Backlog limit is exceeded.');
      if (!eligibility.checks.tenth) throw new HttpError(409,'tenth_percentage_not_eligible','The 10th percentage requirement is not met.');
      if (!eligibility.checks.twelfth) throw new HttpError(409,'twelfth_percentage_not_eligible','The 12th percentage requirement is not met.');
      if (row.bond_required && input.acceptBond !== true) {
        throw new HttpError(400, 'bond_acceptance_required', 'You must accept the drive bond terms before applying.');
      }
      const questions = await client.query('SELECT id,question_type,answer_mode,choices,is_required FROM placement_drive_questions WHERE drive_id=$1',[input.driveId]);
      const questionById = new Map(questions.rows.map(q => [q.id,q]));
      for (const q of questions.rows) {
        const answer = input.answers[q.id];
        const emptyAnswer = answer === undefined || answer === null || answer === ''
          || (Array.isArray(answer) && answer.length === 0);
        if (q.is_required && emptyAnswer) throw new HttpError(400,'required_answer_missing','A required drive question is unanswered.');
        if (emptyAnswer) continue;
        const choices = q.choices as string[];
        if (q.question_type === 'yes_no' && typeof answer !== 'boolean') {
          throw new HttpError(400,'invalid_answer','A yes/no question requires a boolean answer.');
        }
        if (q.question_type === 'text' && q.answer_mode === 'number'
          && (typeof answer !== 'number' || !Number.isFinite(answer))) {
          throw new HttpError(400,'invalid_answer','A numeric question requires a finite number.');
        }
        if (q.question_type === 'text' && q.answer_mode !== 'number'
          && (typeof answer !== 'string' || answer.length > 5000)) {
          throw new HttpError(400,'invalid_answer','A text question requires a valid text answer.');
        }
        if (q.question_type === 'multiple_choice' && q.answer_mode === 'single_choice'
          && (typeof answer !== 'string' || !choices.includes(answer))) {
          throw new HttpError(400,'invalid_answer','A selected answer is not one of the available choices.');
        }
        if (q.question_type === 'multiple_choice' && q.answer_mode === 'multiple_choice'
          && (!Array.isArray(answer) || answer.length > choices.length
            || answer.some(value => typeof value !== 'string' || !choices.includes(value)))) {
          throw new HttpError(400,'invalid_answer','Selected answers must be among the available choices.');
        }
      }
      for (const id of Object.keys(input.answers)) if (!questionById.has(id)) throw new HttpError(400,'unknown_question','An answer references an unknown drive question.');
      const existing = await client.query(`
        SELECT id, status, application_locked
        FROM placement_registrations
        WHERE drive_id = $1 AND student_user_id = $2
        FOR UPDATE
      `, [input.driveId, input.userId]);
      let registrationId: string;
      let reopened = false;
      if (existing.rowCount) {
        const registration = existing.rows[0];
        if (registration.status !== 'withdrawn') {
          await client.query('ROLLBACK');
          return { registered: false, reason: 'already_registered' };
        }
        if (registration.application_locked) {
          throw new HttpError(409, 'application_locked', 'This application is locked and cannot be reopened.');
        }
        registrationId = registration.id;
        reopened = true;
        await client.query(`
          UPDATE placement_registrations
          SET status = 'registered', registered_at = NOW(),
              bond_accepted_at = CASE WHEN $2::boolean THEN NOW() ELSE NULL END
          WHERE id = $1
        `, [registrationId, row.bond_required]);
        await client.query(
          'DELETE FROM placement_registration_answers WHERE registration_id = $1',
          [registrationId],
        );
      } else {
        registrationId = randomUUID();
        await client.query(`
          INSERT INTO placement_registrations (id, drive_id, student_user_id, bond_accepted_at)
          VALUES ($1, $2, $3, CASE WHEN $4::boolean THEN NOW() ELSE NULL END)
        `, [registrationId, input.driveId, input.userId, row.bond_required]);
      }
      for (const [questionId,answer] of Object.entries(input.answers)) {
        const question = questionById.get(questionId);
        const answerText = question.question_type === 'text' && question.answer_mode === 'number'
          ? String(answer)
          : question.question_type === 'text' && typeof answer === 'string' ? answer : null;
        const answerChoice = question.question_type === 'multiple_choice'
          ? Array.isArray(answer) ? JSON.stringify(answer) : String(answer)
          : null;
        await client.query(`INSERT INTO placement_registration_answers (registration_id,question_id,answer_text,answer_boolean,answer_choice)
          VALUES ($1,$2,$3,$4,$5)`,[registrationId,questionId,answerText,
            typeof answer === 'boolean' ? answer : null,answerChoice]);
      }
      await client.query(`
        INSERT INTO placement_audit_events
            (id, actor_user_id, action, entity_type, entity_id)
        VALUES ($1, $2, $3, 'placement_registration', $4)
      `, [
        randomUUID(), input.userId,
        reopened ? 'placement_registration_reopened' : 'placement_registration_created',
        registrationId,
      ]);
      await client.query('COMMIT'); return {registered:true,registration:{id:registrationId,status:'registered'}};
    } catch(error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  }

  async withdrawDriveRegistration(input: { driveId: string; userId: string }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(`
        SELECT r.id, r.status, r.application_locked, d.status AS drive_status,
               d.registration_opens_at, d.registration_closes_at
        FROM placement_registrations r
        JOIN placement_drives d ON d.id = r.drive_id
        WHERE r.drive_id = $1 AND r.student_user_id = $2
        FOR UPDATE OF r, d
      `, [input.driveId, input.userId]);
      const registration = result.rows[0];
      if (!registration) {
        throw new HttpError(404, 'registration_not_found', 'An application for this drive was not found.');
      }
      if (registration.status !== 'registered') {
        throw new HttpError(409, 'registration_not_withdrawable', 'Only active applications can be withdrawn.');
      }
      if (registration.application_locked) {
        throw new HttpError(409, 'application_locked', 'This application is locked and cannot be withdrawn.');
      }
      const now = Date.now();
      if (
        registration.drive_status !== 'open' ||
        new Date(registration.registration_opens_at).getTime() > now ||
        new Date(registration.registration_closes_at).getTime() <= now
      ) {
        throw new HttpError(409, 'registration_closed', 'Applications can only be withdrawn while registration is open.');
      }
      await client.query(
        "UPDATE placement_registrations SET status = 'withdrawn' WHERE id = $1",
        [registration.id],
      );
      await client.query(`
        INSERT INTO placement_audit_events
          (id, actor_user_id, action, entity_type, entity_id)
        VALUES ($1, $2, 'placement_registration_withdrawn', 'placement_registration', $3)
      `, [randomUUID(), input.userId, registration.id]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async submitOffCampusOffer(input:{userId:string;companyName:string;jobTitle:string;employmentType:string;packageLpa:number;offerDate:string;joiningDate?:string;proofUrl?:string;notes?:string}):Promise<{id:string}> {
    const id=randomUUID();
    const client=await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`INSERT INTO off_campus_offers
        (id,student_user_id,company_name_text,job_title,employment_type,package_lpa,offer_date,joining_date,proof_url,notes)
        VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8::date,$9,$10)`,
        [id,input.userId,input.companyName,input.jobTitle,input.employmentType,input.packageLpa,
          input.offerDate,input.joiningDate??null,input.proofUrl??null,input.notes??null]);
      await client.query(`
        INSERT INTO placement_audit_events
          (id, actor_user_id, action, entity_type, entity_id)
        VALUES ($1, $2, 'off_campus_offer_submitted', 'off_campus_offer', $3)
      `, [randomUUID(), input.userId, id]);
      await client.query('COMMIT');
    } catch(error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
    return {id};
  }

  async submitOptOut(input:{userId:string;driveId:string;reason:string;explanation?:string}):Promise<{id:string;status:string}> {
    const id=randomUUID();
    const client=await this.pool.connect();
    try {
      await client.query('BEGIN');
      const drive=await client.query(`
        SELECT d.id
        FROM placement_drives d
        JOIN student_profiles p ON p.user_id = $2
        JOIN placement_drive_departments dd
          ON dd.drive_id = d.id AND dd.department_code = p.department_code
        WHERE d.id = $1 AND d.status IN ('open','closed')
        FOR SHARE OF d, p
      `,[input.driveId,input.userId]);
      if(!drive.rowCount) throw new HttpError(404,'drive_not_found','Drive was not found.');
      await client.query(`INSERT INTO placement_opt_outs (id,drive_id,student_user_id,reason,explanation)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT (drive_id,student_user_id) DO NOTHING`,
        [id,input.driveId,input.userId,input.reason,input.explanation??null]);
      const saved=await client.query('SELECT id,status FROM placement_opt_outs WHERE drive_id=$1 AND student_user_id=$2',[input.driveId,input.userId]);
      if (saved.rows[0].id === id) {
        await client.query(`
          INSERT INTO placement_audit_events
            (id, actor_user_id, action, entity_type, entity_id)
          VALUES ($1, $2, 'placement_opt_out_submitted', 'placement_opt_out', $3)
        `, [randomUUID(), input.userId, id]);
      }
      await client.query('COMMIT');
      return {id:saved.rows[0].id,status:saved.rows[0].status};
    } catch(error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  async listStudentOptOuts(userId: string): Promise<Array<Record<string, unknown>>> {
    const result = await this.pool.query(`
      SELECT o.id, o.drive_id, o.reason, o.explanation, o.status,
             o.submitted_at AS created_at, d.role_title AS drive_title, c.name AS company_name
      FROM placement_opt_outs o
      JOIN placement_drives d ON d.id = o.drive_id
      JOIN companies c ON c.id = d.company_id
      WHERE o.student_user_id = $1
      ORDER BY o.submitted_at DESC
    `, [userId]);
    return result.rows.map(row => ({ ...row, created_at: new Date(row.created_at).toISOString() }));
  }

  async listOffCampusOffers(userId: string): Promise<Array<Record<string, unknown>>> {
    const result = await this.pool.query(`
      SELECT id, company_name_text AS company_name, job_title AS role_title,
             package_lpa, offer_date, status, submitted_at AS created_at
      FROM off_campus_offers WHERE student_user_id = $1
      ORDER BY submitted_at DESC
    `, [userId]);
    return result.rows.map(row => ({
      ...row,
      package_lpa: Number(row.package_lpa),
      offer_date: row.offer_date ? new Date(row.offer_date).toISOString().slice(0, 10) : null,
      created_at: new Date(row.created_at).toISOString(),
    }));
  }

  async listStudentBonds(userId: string): Promise<Array<Record<string, unknown>>> {
    const result = await this.pool.query(`
      SELECT b.id, b.title, b.terms, b.duration_months,
             c.name AS company_name, d.role_title AS drive_title,
             (a.decision = 'accepted') AS accepted, a.acknowledged_at AS accepted_at
      FROM bonds b
      LEFT JOIN placement_drives d ON d.id = b.drive_id
      LEFT JOIN companies c ON c.id = d.company_id
      LEFT JOIN bond_acknowledgements a
        ON a.bond_id = b.id AND a.student_user_id = $1
      WHERE b.drive_id IS NULL OR EXISTS (
        SELECT 1 FROM placement_registrations r
        WHERE r.drive_id = b.drive_id AND r.student_user_id = $1
      )
      ORDER BY b.effective_at DESC NULLS LAST, b.id
    `, [userId]);
    return result.rows.map(row => ({
      ...row,
      duration_months: row.duration_months == null ? null : Number(row.duration_months),
      accepted: row.accepted === true,
      accepted_at: row.accepted_at ? new Date(row.accepted_at).toISOString() : null,
    }));
  }

  async acceptStudentBond(userId: string, bondId: string): Promise<Record<string, unknown>> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const bond = await client.query(`
        SELECT b.id
        FROM bonds b
        WHERE b.id = $1 AND (
          b.drive_id IS NULL OR EXISTS (
            SELECT 1 FROM placement_registrations r
            WHERE r.drive_id = b.drive_id AND r.student_user_id = $2
          )
        )
        FOR UPDATE
      `, [bondId, userId]);
      if (!bond.rowCount) throw new HttpError(404, 'bond_not_found', 'Bond terms were not found for this student.');
      const inserted = await client.query(`
        INSERT INTO bond_acknowledgements
          (id, bond_id, student_user_id, decision, acknowledgement_text)
        VALUES ($1, $2, $3, 'accepted', $4)
        ON CONFLICT (bond_id, student_user_id) DO NOTHING
        RETURNING id
      `, [randomUUID(), bondId, userId, 'Accepted by the student in the placement portal after reviewing the bond terms.']);
      const accepted = await client.query(`
        SELECT id, bond_id, decision, acknowledged_at
        FROM bond_acknowledgements WHERE bond_id = $1 AND student_user_id = $2
      `, [bondId, userId]);
      if (accepted.rows[0].decision !== 'accepted') {
        throw new HttpError(409, 'bond_already_decided', 'A decision has already been recorded for these bond terms.');
      }
      if (inserted.rowCount) {
        await client.query(`
          INSERT INTO placement_audit_events
            (id, actor_user_id, action, entity_type, entity_id)
          VALUES ($1, $2, 'bond_accepted', 'bond', $3)
        `, [randomUUID(), userId, bondId]);
      }
      await client.query('COMMIT');
      return {
        ...accepted.rows[0],
        acknowledged_at: new Date(accepted.rows[0].acknowledged_at).toISOString(),
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getCurrentCorrection(userId: string): Promise<Record<string, unknown> | null> {
    const result = await this.pool.query(`
      SELECT id, reason, status, reviewer_remarks,
             submitted_at AS requested_at, reviewed_at
      FROM profile_correction_requests
      WHERE user_id = $1 ORDER BY submitted_at DESC LIMIT 1
    `, [userId]);
    const row = result.rows[0];
    return row ? {
      ...row,
      requested_at: new Date(row.requested_at).toISOString(),
      reviewed_at: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
    } : null;
  }

  async listCorrectionRequests(departmentCodes?:DepartmentCode[]):Promise<Array<{id:string;userId:string;usn:string;fullName:string;departmentCode:DepartmentCode;fieldName:string;correctedValue:string;reason:string;submittedAt:string}>> {
    const result=await this.pool.query(`SELECT r.id,r.user_id,p.usn,p.full_name,p.department_code,r.field_name,r.corrected_value,r.reason,r.submitted_at
      FROM profile_correction_requests r JOIN student_profiles p ON p.user_id=r.user_id
      WHERE r.status='pending' AND ($1::text[] IS NULL OR p.department_code=ANY($1::text[])) ORDER BY r.submitted_at`,
      [departmentCodes?.length?departmentCodes:null]);
    return result.rows.map(row=>({id:row.id,userId:row.user_id,usn:row.usn,fullName:row.full_name,
      departmentCode:row.department_code as DepartmentCode,fieldName:row.field_name,correctedValue:row.corrected_value,
      reason:row.reason,submittedAt:new Date(row.submitted_at).toISOString()}));
  }

  async reviewCorrection(input:{id:string;reviewerUserId:string;departmentCodes?:DepartmentCode[];status:'approved'|'rejected';remarks?:string}):Promise<void> {
    const client=await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result=await client.query(`SELECT r.user_id,r.field_name,r.corrected_value,p.department_code
        FROM profile_correction_requests r JOIN student_profiles p ON p.user_id=r.user_id
        WHERE r.id=$1 AND r.status='pending' FOR UPDATE OF r,p`,[input.id]);
      const row=result.rows[0];
      if(!row) throw new HttpError(404,'correction_not_found','Pending correction request was not found.');
      if(input.departmentCodes?.length && !input.departmentCodes.includes(row.department_code)) throw new HttpError(403,'department_forbidden','This correction is outside your department scope.');
      if(input.status==='approved') {
        const columns:Record<string,string>={
          usn:'usn',fullName:'full_name',collegeEmail:'college_email',
          personalEmail:'personal_email',mobile:'mobile',address:'address',
          cgpa:'cgpa',activeBacklogs:'active_backlogs',semester:'semester',
          mastersDegree:'masters_degree',mastersSpecialization:'masters_specialization',
          tenthPercentage:'tenth_percentage',twelfthPercentage:'twelfth_percentage',
          ugDegree:'ug_degree',careerSummary:'career_summary',
        };
        const column=columns[row.field_name];
        if(!column) throw new HttpError(400,'unsupported_correction_field','This field cannot be changed through a correction request.');
        const numeric=['cgpa','activeBacklogs','tenthPercentage','twelfthPercentage'].includes(row.field_name);
        const smallint=['semester'].includes(row.field_name);
        await client.query(`UPDATE student_profiles SET ${column}=$2${numeric?'::numeric':smallint?'::smallint':''},updated_at=NOW() WHERE user_id=$1`,[row.user_id,row.corrected_value]);
      }
      await client.query(`UPDATE profile_correction_requests SET status=$2,reviewer_user_id=$3,reviewer_remarks=$4,reviewed_at=NOW() WHERE id=$1`,[input.id,input.status,input.reviewerUserId,input.remarks??'']);
      await client.query(`INSERT INTO placement_audit_events (id,actor_user_id,action,entity_type,entity_id,metadata) VALUES ($1,$2,$3,'profile_correction',$4,$5::jsonb)`,[randomUUID(),input.reviewerUserId,`profile_correction_${input.status}`,input.id,JSON.stringify({remarks:input.remarks??''})]);
      await client.query('COMMIT');
    } catch(error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  }

  async submitCorrection(input: { userId: string; fieldName: string; correctedValue: string; reason: string }): Promise<{id:string}> {
    const id = randomUUID();
    const client=await this.pool.connect();
    try {
      await client.query('BEGIN');
      const pending = await client.query(`SELECT 1 FROM profile_correction_requests WHERE user_id=$1 AND status='pending' LIMIT 1 FOR UPDATE`, [input.userId]);
      if (pending.rowCount) throw new HttpError(409, 'correction_already_pending', 'A profile correction request is already awaiting review.');
      await client.query(`INSERT INTO profile_correction_requests (id,user_id,field_name,corrected_value,reason) VALUES ($1,$2,$3,$4,$5)`,[id,input.userId,input.fieldName,input.correctedValue,input.reason]);
      await client.query(`
        INSERT INTO placement_audit_events
          (id, actor_user_id, action, entity_type, entity_id)
        VALUES ($1, $2, 'profile_correction_requested', 'profile_correction', $3)
      `, [randomUUID(), input.userId, id]);
      await client.query('COMMIT');
    } catch(error) {
      await client.query('ROLLBACK');
      if (typeof error==='object' && error!==null && 'code' in error && error.code==='23505') throw new HttpError(409,'correction_already_pending','A profile correction request is already awaiting review.');
      throw error;
    } finally { client.release(); }
    return {id};
  }

  async updateNotificationPreferences(input: { userId:string; email:boolean; whatsapp:boolean; inApp:boolean; push:boolean }): Promise<void> {
    await this.pool.query(`INSERT INTO notification_preferences (user_id,email_enabled,whatsapp_enabled,in_app_enabled,push_enabled)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id) DO UPDATE SET email_enabled=EXCLUDED.email_enabled,
      whatsapp_enabled=EXCLUDED.whatsapp_enabled,in_app_enabled=EXCLUDED.in_app_enabled,push_enabled=EXCLUDED.push_enabled,updated_at=NOW()`,
      [input.userId,input.email,input.whatsapp,input.inApp,input.push]);
  }

  async getNotificationPreferences(userId: string): Promise<{
    email_enabled: boolean;
    whatsapp_enabled: boolean;
    in_app_enabled: boolean;
    push_enabled: boolean;
  } | null> {
    const result = await this.pool.query(`
      SELECT email_enabled, whatsapp_enabled, in_app_enabled, push_enabled
      FROM notification_preferences WHERE user_id = $1
    `, [userId]);
    return result.rows[0] ?? null;
  }

  async listStudentNotifications(
    userId: string,
    departmentCodes: DepartmentCode[],
  ): Promise<Array<Record<string, unknown>>> {
    const result = await this.pool.query(`
      SELECT n.id, n.type AS category, n.title, n.body, n.created_at,
             COALESCE(reads.read_at, n.read_at) AS read_at
      FROM notifications n
      LEFT JOIN notification_reads reads
        ON reads.notification_id = n.id AND reads.user_id = $1
      WHERE n.user_id = $1 OR n.audience_key = ANY($2::text[])
      ORDER BY n.created_at DESC LIMIT 500
    `, [userId, departmentCodes]);
    return result.rows.map(row => ({
      ...row,
      created_at: new Date(row.created_at).toISOString(),
      read_at: row.read_at ? new Date(row.read_at).toISOString() : null,
    }));
  }

  async markNotificationRead(
    notificationId: string,
    userId: string,
    departmentCodes: DepartmentCode[],
  ): Promise<boolean> {
    const result = await this.pool.query(`
      INSERT INTO notification_reads (notification_id, user_id)
      SELECT id, $2 FROM notifications
      WHERE id = $1 AND (user_id = $2 OR audience_key = ANY($3::text[]))
      ON CONFLICT (notification_id, user_id) DO UPDATE SET read_at = NOW()
      RETURNING notification_id
    `, [notificationId, userId, departmentCodes]);
    return Boolean(result.rowCount);
  }

  async listSpcNotices(departmentCodes: DepartmentCode[]): Promise<Array<Record<string, unknown>>> {
    const result = await this.pool.query(`
      SELECT n.id, n.body AS message, n.created_at,
             n.metadata->>'driveId' AS drive_id, d.role_title AS drive_title
      FROM notifications n
      LEFT JOIN placement_drives d ON d.id::text = n.metadata->>'driveId'
      WHERE n.type = 'department_notice'
        AND n.audience_key = ANY($1::text[])
      ORDER BY n.created_at DESC LIMIT 500
    `, [departmentCodes]);
    return result.rows.map(row => ({
      ...row,
      created_at: new Date(row.created_at).toISOString(),
    }));
  }

  async createSpcNotice(input: {
    userId: string;
    departmentCodes: DepartmentCode[];
    message: string;
    driveId?: string;
  }): Promise<Record<string, unknown>> {
    if (input.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This SPC account has no assigned department.');
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      let driveTitle: string | null = null;
      if (input.driveId) {
        const drive = await client.query(`
          SELECT d.role_title FROM placement_drives d
          WHERE d.id = $1 AND EXISTS (
            SELECT 1 FROM placement_drive_departments dd
            WHERE dd.drive_id = d.id AND dd.department_code = ANY($2::text[])
          )
          FOR SHARE
        `, [input.driveId, input.departmentCodes]);
        if (!drive.rowCount) {
          throw new HttpError(404, 'drive_not_found', 'Drive was not found in the SPC department scope.');
        }
        driveTitle = drive.rows[0].role_title;
      }
      const ids: string[] = [];
      for (const departmentCode of input.departmentCodes) {
        const id = randomUUID();
        await client.query(`
          INSERT INTO notifications (id, audience_key, title, body, type, metadata, created_by)
          VALUES ($1, $2, 'Department notice', $3, 'department_notice', $4::jsonb, $5)
        `, [id, departmentCode, input.message, JSON.stringify({ driveId: input.driveId ?? null }), input.userId]);
        const recipients = await client.query<{ user_id: string }>(`
          SELECT account.id AS user_id
          FROM users account
          JOIN user_role_assignments assignment
            ON assignment.user_id = account.id AND assignment.role_code = 'student'
          JOIN student_profiles profile ON profile.user_id = account.id
          LEFT JOIN notification_preferences preference
            ON preference.user_id = account.id
          WHERE account.account_status = 'active'
            AND profile.department_code = $1
            AND NULLIF(BTRIM(account.email), '') IS NOT NULL
            AND COALESCE(preference.email_enabled, TRUE)
        `, [departmentCode]);
        for (const recipient of recipients.rows) {
          await enqueueEmailDelivery(client, id, recipient.user_id);
        }
        ids.push(id);
      }
      const eventId = ids[0]!;
      await client.query(`
        INSERT INTO placement_audit_events
          (id, actor_user_id, action, entity_type, entity_id, metadata)
        VALUES ($1, $2, 'department_notice_created', 'notification', $3, $4::jsonb)
      `, [randomUUID(), input.userId, eventId, JSON.stringify({
        departments: input.departmentCodes,
        driveId: input.driveId ?? null,
      })]);
      await client.query('COMMIT');
      return {
        id: eventId,
        message: input.message,
        created_at: new Date().toISOString(),
        drive_id: input.driveId ?? null,
        drive_title: driveTitle,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async saveReminderPolicy(input: {driveId:string;userId:string;maxReminders:number;hours:number[];enabled:boolean;departmentCodes?:DepartmentCode[]}): Promise<void> {
    const drive = await this.pool.query(`SELECT d.id FROM placement_drives d WHERE d.id=$1 AND ($2::text[] IS NULL OR EXISTS (SELECT 1 FROM placement_drive_departments dd WHERE dd.drive_id=d.id AND dd.department_code=ANY($2::text[])))`,[input.driveId,input.departmentCodes?.length?input.departmentCodes:null]);
    if (!drive.rowCount) throw new HttpError(404,'drive_not_found','Drive was not found or is outside your department scope.');
    await this.pool.query(`INSERT INTO reminder_policies (id,drive_id,hours_before,max_reminders,enabled,created_by)
      VALUES ($1,$2,$3::jsonb,$4,$5,$6) ON CONFLICT (drive_id) DO UPDATE SET
      hours_before=EXCLUDED.hours_before,max_reminders=EXCLUDED.max_reminders,enabled=EXCLUDED.enabled,updated_at=NOW()`,
      [randomUUID(),input.driveId,JSON.stringify(input.hours),input.maxReminders,input.enabled,input.userId]);
  }

  async queueReminders(input: {driveId:string;userIds:string[];hoursBefore:24|6|2;departmentCodes?:DepartmentCode[]}): Promise<number> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const drive = await client.query(`SELECT d.id,d.role_title,d.registration_closes_at,c.name AS company_name
        FROM placement_drives d JOIN companies c ON c.id=d.company_id
        WHERE d.id=$1 AND ($2::text[] IS NULL OR EXISTS (
          SELECT 1 FROM placement_drive_departments dd
          WHERE dd.drive_id=d.id AND dd.department_code=ANY($2::text[])
        ))`,[input.driveId,input.departmentCodes?.length?input.departmentCodes:null]);
      if (!drive.rowCount) throw new HttpError(404,'drive_not_found','Drive was not found or is outside your department scope.');
      const policy = await client.query('SELECT enabled,hours_before FROM reminder_policies WHERE drive_id=$1',[input.driveId]);
      if (!policy.rowCount || !policy.rows[0].enabled || !(policy.rows[0].hours_before as number[]).includes(input.hoursBefore)) {
        throw new HttpError(409,'reminder_policy_not_enabled','This reminder offset is not enabled for the drive.');
      }
      let queued = 0;
      for (const userId of input.userIds) {
        const inserted = await client.query(`INSERT INTO reminder_deliveries
          (id,drive_id,student_user_id,reminder_hours,channel,status)
          SELECT $1,$2,r.student_user_id,$4,'in_app','pending'
          FROM placement_registrations r JOIN student_profiles p ON p.user_id=r.student_user_id
          WHERE r.drive_id=$2 AND r.student_user_id=$3 AND r.status NOT IN ('withdrawn','rejected')
            AND ($5::text[] IS NULL OR p.department_code=ANY($5::text[]))
          ON CONFLICT (drive_id,student_user_id,reminder_hours) DO NOTHING RETURNING id`,
          [randomUUID(),input.driveId,userId,input.hoursBefore,input.departmentCodes?.length?input.departmentCodes:null]);
        if (inserted.rowCount) {
          const recipient = await client.query<{
            email: string | null;
            email_enabled: boolean;
            in_app_enabled: boolean;
          }>(`SELECT account.email,
                     COALESCE(preference.email_enabled, TRUE) AS email_enabled,
                     COALESCE(preference.in_app_enabled, TRUE) AS in_app_enabled
              FROM users account
              LEFT JOIN notification_preferences preference ON preference.user_id=account.id
              WHERE account.id=$1 AND account.account_status='active'`,[userId]);
          const recipientSettings = recipient.rows[0];
          if (recipientSettings && (recipientSettings.in_app_enabled
            || (recipientSettings.email_enabled && recipientSettings.email?.trim()))) {
            const notificationId = randomUUID();
            await client.query(`INSERT INTO notifications
              (id,user_id,title,body,type,metadata)
              VALUES ($1,$2,$3,$4,'drive_registration_reminder',$5::jsonb)`,[
              notificationId,
              userId,
              `${drive.rows[0].company_name} placement drive reminder`,
              `Reminder: your application for ${drive.rows[0].role_title} is due by ${new Date(drive.rows[0].registration_closes_at).toISOString()}.`,
              JSON.stringify({driveId:input.driveId,reminderOffsetHours:input.hoursBefore}),
            ]);
            if (recipientSettings.in_app_enabled) {
              await client.query(`INSERT INTO notification_deliveries
                (id,notification_id,channel,status)
                VALUES ($1,$2,'in_app','delivered')`,[randomUUID(),notificationId]);
            }
            if (recipientSettings.email_enabled && recipientSettings.email?.trim()) {
              await enqueueEmailDelivery(client, notificationId, userId);
            }
          }
          queued += inserted.rowCount;
        }
      }
      await client.query('COMMIT'); return queued;
    } catch(error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  }

  async listDriveRegistrations(
    driveId: string,
    departmentCodes?: DepartmentCode[],
  ): Promise<Array<Record<string, unknown>>> {
    const drive = await this.pool.query(`
      SELECT id FROM placement_drives d
      WHERE d.id = $1 AND ($2::text[] IS NULL OR EXISTS (
        SELECT 1 FROM placement_drive_departments dd
        WHERE dd.drive_id = d.id AND dd.department_code = ANY($2::text[])
      ))
    `, [driveId, departmentCodes?.length ? departmentCodes : null]);
    if (!drive.rowCount) {
      throw new HttpError(404, 'drive_not_found', 'Drive was not found or is outside your department scope.');
    }
    const result = await this.pool.query(`
      SELECT r.id, r.status, r.application_locked, r.registered_at,
             p.user_id, p.usn AS student_number, p.full_name AS display_name,
             p.department_code, p.cgpa
      FROM placement_registrations r
      JOIN student_profiles p ON p.user_id = r.student_user_id
      WHERE r.drive_id = $1
        AND ($2::text[] IS NULL OR p.department_code = ANY($2::text[]))
      ORDER BY p.department_code, p.usn
    `, [driveId, departmentCodes?.length ? departmentCodes : null]);
    return result.rows.map(row => ({
      ...row,
      cgpa: Number(row.cgpa ?? 0),
      registered_at: new Date(row.registered_at).toISOString(),
    }));
  }

  async updateDriveRegistration(input: {
    registrationId: string;
    actorUserId: string;
    departmentCodes?: DepartmentCode[];
    status?: 'registered' | 'withdrawn' | 'shortlisted' | 'attended' | 'placed' | 'rejected';
    applicationLocked?: boolean;
  }): Promise<Record<string, unknown>> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query(`
        SELECT r.id, r.status, r.application_locked, r.drive_id,
               p.user_id, p.usn AS student_number, p.full_name AS display_name,
               p.department_code
        FROM placement_registrations r
        JOIN student_profiles p ON p.user_id = r.student_user_id
        WHERE r.id = $1
          AND ($2::text[] IS NULL OR p.department_code = ANY($2::text[]))
        FOR UPDATE OF r
      `, [input.registrationId, input.departmentCodes?.length ? input.departmentCodes : null]);
      const row = current.rows[0];
      if (!row) {
        throw new HttpError(404, 'registration_not_found', 'Registration was not found in your department scope.');
      }
      const nextStatus = input.status ?? row.status;
      const nextLocked = input.applicationLocked ?? row.application_locked;
      await client.query(`
        UPDATE placement_registrations
        SET status = $2, application_locked = $3,
            lock_reason = CASE WHEN $3 THEN 'Locked by placement management' ELSE NULL END,
            locked_at = CASE WHEN $3 THEN NOW() ELSE NULL END,
            locked_by = CASE WHEN $3 THEN $4 ELSE NULL END
        WHERE id = $1
      `, [row.id, nextStatus, nextLocked, input.actorUserId]);
      if (input.applicationLocked !== undefined && input.applicationLocked !== row.application_locked) {
        await client.query(`
          INSERT INTO placement_application_locks
            (id, registration_id, action, reason, actor_user_id)
          VALUES ($1, $2, $3, $4, $5)
        `, [
          randomUUID(), row.id, nextLocked ? 'locked' : 'unlocked',
          nextLocked ? 'Locked by placement management' : 'Unlocked by placement management',
          input.actorUserId,
        ]);
      }
      await client.query(`
        INSERT INTO placement_audit_events
          (id, actor_user_id, action, entity_type, entity_id, metadata)
        VALUES ($1, $2, 'placement_registration_updated', 'placement_registration', $3, $4::jsonb)
      `, [randomUUID(), input.actorUserId, row.id, JSON.stringify({
        status: input.status ?? row.status,
        applicationLocked: nextLocked,
      })]);
      await client.query('COMMIT');
      return {
        id: row.id,
        status: nextStatus,
        application_locked: nextLocked,
        user_id: row.user_id,
        student_number: row.student_number,
        display_name: row.display_name,
        department_code: row.department_code,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getNotificationAudit(departmentCodes?:DepartmentCode[]): Promise<Array<{id:string;channel:string;status:string;recipient:string;attemptedAt:string|null}>> {
    const result = await this.pool.query(`SELECT d.id,d.channel,d.status,COALESCE(n.user_id::text,'audience') AS recipient,d.attempted_at
      FROM notification_deliveries d JOIN notifications n ON n.id=d.notification_id
      LEFT JOIN student_profiles p ON p.user_id=n.user_id
    WHERE ($1::text[] IS NULL OR p.department_code=ANY($1::text[]) OR n.audience_key=ANY($1::text[]))
      ORDER BY d.created_at DESC LIMIT 1000`,[departmentCodes?.length?departmentCodes:null]);
    return result.rows.map(row => ({id:row.id,channel:row.channel,status:row.status,recipient:row.recipient,
      attemptedAt:row.attempted_at ? new Date(row.attempted_at).toISOString() : null}));
  }

  async getDriveRegistrationExport(driveId:string, departmentCodes?:DepartmentCode[]): Promise<Array<{usn:string;name:string;department:string;cgpa:number;status:string}>> {
    const result = await this.pool.query(`SELECT p.usn,p.full_name,p.department_code,p.cgpa,r.status
      FROM placement_registrations r JOIN student_profiles p ON p.user_id=r.student_user_id
      WHERE r.drive_id=$1 AND ($2::text[] IS NULL OR p.department_code=ANY($2::text[]))
      ORDER BY p.department_code,p.usn`,[driveId,departmentCodes?.length?departmentCodes:null]);
    return result.rows.map(row=>({usn:row.usn,name:row.full_name,department:row.department_code,cgpa:Number(row.cgpa??0),status:row.status}));
  }

  async getAnalytics(filters:{dateFrom?:string;dateTo?:string;batch?:string;departmentCodes?:DepartmentCode[]}): Promise<Record<string,unknown>> {
    const params = [filters.dateFrom ?? null,filters.dateTo ?? null,filters.batch ?? null,filters.departmentCodes?.length?filters.departmentCodes:null];
    const driveParams = [
      filters.dateFrom ?? null,
      filters.dateTo ?? null,
      filters.departmentCodes?.length ? filters.departmentCodes : null,
    ];
    const studentParams = [
      filters.batch ?? null,
      filters.departmentCodes?.length ? filters.departmentCodes : null,
    ];
    const drives = await this.pool.query(`
      SELECT d.status, COUNT(*)::int AS count
      FROM placement_drives d
      WHERE ($1::date IS NULL OR d.drive_at >= $1::date)
        AND ($2::date IS NULL OR d.drive_at < ($2::date + INTERVAL '1 day'))
        AND ($3::text[] IS NULL OR EXISTS (
          SELECT 1 FROM placement_drive_departments dd
          WHERE dd.drive_id = d.id AND dd.department_code = ANY($3::text[])
        ))
      GROUP BY d.status ORDER BY d.status
    `, driveParams);
    const studentsByDepartment = await this.pool.query(`
      SELECT p.department_code,
             COUNT(*)::int AS count,
             COUNT(*) FILTER (WHERE p.verification_status = 'verified')::int AS verified
      FROM student_profiles p
      WHERE ($1::text IS NULL OR p.batch = $1)
        AND ($2::text[] IS NULL OR p.department_code = ANY($2::text[]))
      GROUP BY p.department_code ORDER BY p.department_code
    `, studentParams);
    const registrationsByDrive = await this.pool.query(`
      SELECT d.id AS drive_id, d.role_title AS title, c.name AS company_name,
             COUNT(r.id)::int AS registrations,
             COUNT(r.id) FILTER (WHERE r.status = 'placed')::int AS selected
      FROM placement_drives d
      JOIN companies c ON c.id = d.company_id
      LEFT JOIN placement_registrations r ON r.drive_id = d.id
      LEFT JOIN student_profiles p ON p.user_id = r.student_user_id
      WHERE ($1::date IS NULL OR d.drive_at >= $1::date)
        AND ($2::date IS NULL OR d.drive_at < ($2::date + INTERVAL '1 day'))
        AND ($3::text IS NULL OR p.batch = $3 OR r.id IS NULL)
        AND ($4::text[] IS NULL OR EXISTS (
          SELECT 1 FROM placement_drive_departments dd
          WHERE dd.drive_id = d.id AND dd.department_code = ANY($4::text[])
        ))
      GROUP BY d.id, c.name ORDER BY d.created_at DESC
    `, params);
    return {
      drives: drives.rows,
      studentsByDepartment: studentsByDepartment.rows,
      registrationsByDrive: registrationsByDrive.rows,
    };
  }

  async reviewStudentVerification(input: { userId:string; reviewerUserId:string; status:'verified'|'rejected'; remarks:string|null }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const profile = await client.query('SELECT college_email_verified_at,phone_verified_at FROM student_profiles WHERE user_id=$1 FOR UPDATE',[input.userId]);
      if (!profile.rowCount) throw new HttpError(404,'student_profile_not_found','Student profile was not found.');
      if (input.status==='verified' && (!profile.rows[0].college_email_verified_at || !profile.rows[0].phone_verified_at)) throw new HttpError(409,'contact_verification_required','Both college email and phone must be verified before profile approval.');
      const req = await client.query(`SELECT id FROM student_verification_requests WHERE user_id=$1 AND status='submitted' ORDER BY submitted_at DESC LIMIT 1 FOR UPDATE`,[input.userId]);
      if (!req.rowCount) throw new HttpError(409,'verification_not_pending','No pending profile verification request was found.');
      await client.query(`UPDATE student_profiles SET verification_status=$2,profile_locked=$3,updated_at=NOW() WHERE user_id=$1`,[input.userId,input.status,false]);
      await client.query(`UPDATE student_verification_requests SET status=$2,reviewer_user_id=$3,remarks=$4,reviewed_at=NOW() WHERE id=$1`,[req.rows[0].id,input.status==='verified'?'approved':'rejected',input.reviewerUserId,input.remarks]);
      await client.query(`INSERT INTO placement_audit_events (id,actor_user_id,action,entity_type,entity_id,metadata) VALUES ($1,$2,$3,'student_profile',$4,$5::jsonb)`,[randomUUID(),input.reviewerUserId,`student_profile_${input.status}`,input.userId,JSON.stringify({remarks:input.remarks})]);
      await client.query('COMMIT');
    } catch(error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  }

  async listAttendanceDrives(departmentCodes?: DepartmentCode[]): Promise<Array<Record<string, unknown>>> {
    const result = await this.pool.query(`
      SELECT d.id, c.name || ' — ' || d.role_title AS title
      FROM placement_drives d
      JOIN companies c ON c.id = d.company_id
      WHERE d.status IN ('open', 'closed', 'completed')
        AND EXISTS (
          SELECT 1 FROM placement_registrations r
          JOIN student_profiles p ON p.user_id = r.student_user_id
          WHERE r.drive_id = d.id
            AND r.status NOT IN ('withdrawn', 'rejected')
            AND ($1::text[] IS NULL OR p.department_code = ANY($1::text[]))
        )
      ORDER BY d.drive_at NULLS LAST, d.created_at DESC
    `, [departmentCodes === undefined ? null : departmentCodes]);
    return result.rows;
  }

  async listAttendanceRecords(
    driveId: string,
    departmentCodes?: DepartmentCode[],
  ): Promise<Array<Record<string, unknown>>> {
    const result = await this.pool.query(`
      SELECT r.id, d.id AS drive_id, c.name || ' — ' || d.role_title AS drive_title,
             p.usn AS barcode, p.usn AS student_number, p.full_name AS display_name,
             p.department_code AS department,
             COALESCE(a.status, 'pending') AS status, a.scanned_at,
             COALESCE(a.updated_at, r.registered_at) AS updated_at,
             COALESCE(u.display_name, '') AS updated_by,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'status', h.status, 'at', h.occurred_at,
                 'actorId', h.actor_user_id, 'reason', h.reason
               ) ORDER BY h.occurred_at)
               FROM placement_attendance_history h
               WHERE h.registration_id = r.id
             ), '[]'::jsonb) AS history
      FROM placement_registrations r
      JOIN placement_drives d ON d.id = r.drive_id
      JOIN companies c ON c.id = d.company_id
      JOIN student_profiles p ON p.user_id = r.student_user_id
      LEFT JOIN placement_attendance_records a ON a.registration_id = r.id
      LEFT JOIN users u ON u.id = a.updated_by
      WHERE r.drive_id = $1
        AND r.status NOT IN ('withdrawn', 'rejected')
        AND ($2::text[] IS NULL OR p.department_code = ANY($2::text[]))
      ORDER BY p.department_code, p.usn
    `, [driveId, departmentCodes === undefined ? null : departmentCodes]);
    return result.rows.map(row => ({
      ...row,
      scanned_at: row.scanned_at ? new Date(row.scanned_at).toISOString() : null,
      updated_at: new Date(row.updated_at).toISOString(),
    }));
  }

  async scanAttendance(input: {
    driveId: string;
    barcode: string;
    actorUserId: string;
    departmentCodes?: DepartmentCode[];
  }): Promise<Record<string, unknown>> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const registration = await client.query(`
        SELECT r.id, r.drive_id, p.department_code
        FROM placement_registrations r
        JOIN student_profiles p ON p.user_id = r.student_user_id
        WHERE r.drive_id = $1 AND LOWER(BTRIM(p.usn)) = LOWER(BTRIM($2))
          AND r.status NOT IN ('withdrawn', 'rejected')
          AND ($3::text[] IS NULL OR p.department_code = ANY($3::text[]))
        FOR UPDATE OF r, p
      `, [input.driveId, input.barcode,
        input.departmentCodes === undefined ? null : input.departmentCodes]);
      if (!registration.rowCount) {
        throw new HttpError(404, 'attendance_student_not_found', 'No registered student matched that barcode in your department scope.');
      }
      const registrationId = registration.rows[0].id as string;
      await client.query(`
        INSERT INTO placement_attendance_records
          (registration_id, status, scanned_at, updated_by)
        VALUES ($1, 'yes', NOW(), $2)
        ON CONFLICT (registration_id) DO UPDATE SET
          status = 'yes', scanned_at = NOW(), updated_at = NOW(), updated_by = EXCLUDED.updated_by
      `, [registrationId, input.actorUserId]);
      await client.query(`
        INSERT INTO placement_attendance_history
          (id, registration_id, status, action, reason, actor_user_id)
        VALUES ($1, $2, 'yes', 'scan', 'Barcode check-in', $3)
      `, [randomUUID(), registrationId, input.actorUserId]);
      await client.query(`
        INSERT INTO placement_audit_events
          (id, actor_user_id, action, entity_type, entity_id)
        VALUES ($1, $2, 'attendance_scanned', 'placement_attendance', $3)
      `, [randomUUID(), input.actorUserId, registrationId]);
      await client.query('COMMIT');
      const record = (await this.listAttendanceRecords(
        input.driveId,
        input.departmentCodes,
      )).find(item => item.id === registrationId);
      if (!record) throw new HttpError(404, 'attendance_record_not_found', 'Attendance record was not found after check-in.');
      return record;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async correctAttendance(input: {
    recordId: string;
    status: 'yes' | 'no';
    reason: string;
    actorUserId: string;
    departmentCodes?: DepartmentCode[];
  }): Promise<Record<string, unknown>> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const registration = await client.query(`
        SELECT r.id, r.drive_id
        FROM placement_registrations r
        JOIN student_profiles p ON p.user_id = r.student_user_id
        WHERE r.id = $1
          AND r.status NOT IN ('withdrawn', 'rejected')
          AND ($2::text[] IS NULL OR p.department_code = ANY($2::text[]))
        FOR UPDATE OF r, p
      `, [input.recordId,
        input.departmentCodes === undefined ? null : input.departmentCodes]);
      if (!registration.rowCount) {
        throw new HttpError(404, 'attendance_record_not_found', 'Attendance record was not found in your department scope.');
      }
      const registrationId = registration.rows[0].id as string;
      await client.query(`
        INSERT INTO placement_attendance_records
          (registration_id, status, updated_by)
        VALUES ($1, $2, $3)
        ON CONFLICT (registration_id) DO UPDATE SET
          status = EXCLUDED.status, updated_at = NOW(), updated_by = EXCLUDED.updated_by
      `, [registrationId, input.status, input.actorUserId]);
      await client.query(`
        INSERT INTO placement_attendance_history
          (id, registration_id, status, action, reason, actor_user_id)
        VALUES ($1, $2, $3, 'correction', $4, $5)
      `, [randomUUID(), registrationId, input.status, input.reason, input.actorUserId]);
      await client.query(`
        INSERT INTO placement_audit_events
          (id, actor_user_id, action, entity_type, entity_id, metadata)
        VALUES ($1, $2, 'attendance_corrected', 'placement_attendance', $3, $4::jsonb)
      `, [randomUUID(), input.actorUserId, registrationId, JSON.stringify({
        status: input.status,
        reason: input.reason,
      })]);
      await client.query('COMMIT');
      const record = (await this.listAttendanceRecords(
        registration.rows[0].drive_id as string,
        input.departmentCodes,
      )).find(item => item.id === registrationId);
      if (!record) throw new HttpError(404, 'attendance_record_not_found', 'Attendance record was not found after correction.');
      return record;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
