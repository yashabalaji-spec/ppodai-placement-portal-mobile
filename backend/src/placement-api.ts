import { Router, type Request, type RequestHandler } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { AuthError, AuthService, type AuthUser } from './auth-service.js';
import {
  canManageCompaniesAndDrives,
  canReadPlacementAnalytics,
  canReviewProfileCorrection,
  isEligibleForDrive,
  isRegistrationOpen,
  isStudentProfileVerified,
  reminderOffsetsForCount,
} from './domain/placementPolicy.js';
import { createXlsxWorkbook } from './domain/xlsx.js';
import { DEPARTMENTS, type Role } from './domain/authPolicy.js';

type AuthenticatedRequest = Request & { authUser: AuthUser };

const profilePatchSchema = z.object({
  phone: z.string().trim().max(32).optional(),
  dateOfBirth: z.string().date().nullable().optional(),
  gender: z.string().trim().max(80).optional(),
  section: z.string().trim().max(40).optional(),
  semester: z.number().int().min(1).max(12).nullable().optional(),
  batchYear: z.number().int().min(2000).max(2200).nullable().optional(),
  cgpa: z.number().min(0).max(10).optional(),
  currentBacklogs: z.number().int().min(0).max(100).optional(),
  backlogHistory: z.number().int().min(0).max(100).optional(),
  personalData: z.record(z.string(), z.unknown()).optional(),
  academicData: z.record(z.string(), z.unknown()).optional(),
  links: z.record(
    z.enum(['github', 'linkedin', 'portfolio']),
    z.string().trim().url().max(2048).or(z.literal('')),
  ).optional(),
  portfolioEntries: z.array(z.object({
    id: z.string().uuid().optional(),
    type: z.enum(['skill', 'project', 'internship', 'research', 'achievement', 'certification']),
    data: z.record(z.string(), z.unknown()),
  }).strict()).max(100).optional(),
}).strict();

const companySchema = z.object({
  name: z.string().trim().min(1).max(200),
  industry: z.string().trim().max(160).default(''),
  website: z.string().trim().max(2048).default(''),
  contactPerson: z.string().trim().max(200).default(''),
  contactEmail: z.string().trim().email().max(254).or(z.literal('')).default(''),
  contactPhone: z.string().trim().max(32).default(''),
}).strict();

const driveSchema = z.object({
  companyId: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(10000).default(''),
  venue: z.string().trim().max(500).default(''),
  campus: z.string().trim().max(200).default(''),
  registrationOpensAt: z.string().datetime({ offset: true }),
  registrationDeadline: z.string().datetime({ offset: true }),
  timezone: z.string().trim().min(1).max(80),
  minCgpa: z.number().min(0).max(10).default(0),
  maxActiveBacklogs: z.number().int().min(0).max(100).default(0),
  departmentCodes: z.array(z.enum(DEPARTMENTS)).max(DEPARTMENTS.length).default([]),
  status: z.enum(['draft', 'published']).default('draft'),
  questions: z.array(z.object({
    prompt: z.string().trim().min(1).max(2000),
    answerType: z.enum(['text', 'number', 'boolean', 'single_choice', 'multiple_choice']),
    required: z.boolean().default(false),
    options: z.array(z.string().max(300)).max(100).default([]),
  }).strict()).max(50).default([]),
}).strict();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidTimeZone(value: string): boolean {
  try {
    return Intl.DateTimeFormat('en-US', { timeZone: value })
      .resolvedOptions()
      .timeZone.length > 0;
  } catch {
    return false;
  }
}

function bearerToken(request: Request): string {
  const [scheme, token, extra] = (request.header('authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !token || extra) {
    throw new AuthError(401, 'invalid_session', 'Your session has expired. Sign in again.');
  }
  return token;
}

function asyncRoute(
  handler: (request: AuthenticatedRequest, response: Parameters<RequestHandler>[1]) => Promise<unknown>,
): RequestHandler {
  return (request, response, next) => {
    Promise.resolve(handler(request as AuthenticatedRequest, response)).catch(next);
  };
}

function requireRoles(...roles: Role[]): RequestHandler {
  return (request, _response, next) => {
    const user = (request as AuthenticatedRequest).authUser;
    if (!user || !roles.includes(user.role)) {
      next(new AuthError(403, 'forbidden', 'You are not authorized to perform this action.'));
      return;
    }
    next();
  };
}

function requireVerifiedStudentProfile(pool: Pool): RequestHandler {
  return (request, _response, next) => {
    const user = (request as AuthenticatedRequest).authUser;
    if (!user) {
      next(new AuthError(401, 'invalid_session', 'Your session has expired. Sign in again.'));
      return;
    }
    pool.query<{ verification_status: string }>(
      'SELECT verification_status FROM student_profiles WHERE user_id = $1',
      [user.id],
    ).then((result) => {
      if (!result.rows[0]) {
        next(new AuthError(404, 'profile_not_found', 'Student profile has not been provisioned.'));
        return;
      }
      if (!isStudentProfileVerified(result.rows[0].verification_status)) {
        next(new AuthError(
          403,
          'profile_verification_required',
          'Your profile must be verified by your FPC before using placement workflows.',
        ));
        return;
      }
      next();
    }, next);
  };
}

function validateAnswers(
  questions: Array<{
    id: string;
    prompt: string;
    answer_type: string;
    required: boolean;
    options: string[];
  }>,
  answers: unknown,
): Record<string, unknown> {
  if (!isRecord(answers)) {
    throw new AuthError(400, 'invalid_answers', 'Application answers must be an object.');
  }
  const questionIds = new Set(questions.map((question) => question.id));
  if (Object.keys(answers).some((key) => !questionIds.has(key))) {
    throw new AuthError(400, 'invalid_answers', 'Answers include an unknown application question.');
  }
  for (const question of questions) {
    const answer = answers[question.id];
    if (answer === undefined || answer === null || answer === '') {
      if (question.required) {
        throw new AuthError(400, 'required_answer_missing', `Answer the required question: ${question.prompt}`);
      }
      continue;
    }
    const valid =
      (question.answer_type === 'text' && typeof answer === 'string' && answer.length <= 5000) ||
      (question.answer_type === 'number' && typeof answer === 'number' && Number.isFinite(answer)) ||
      (question.answer_type === 'boolean' && typeof answer === 'boolean') ||
      (question.answer_type === 'single_choice' &&
        typeof answer === 'string' &&
        question.options.includes(answer)) ||
      (question.answer_type === 'multiple_choice' &&
        Array.isArray(answer) &&
        answer.length <= question.options.length &&
        answer.every((value) => typeof value === 'string' && question.options.includes(value)));
    if (!valid) {
      throw new AuthError(400, 'invalid_answer', `The answer for "${question.prompt}" has an invalid format.`);
    }
  }
  return answers;
}

function audit(
  pool: Pool,
  actorUserId: string,
  eventType: string,
  entityType: string,
  entityId: string,
  details: Record<string, unknown> = {},
): Promise<unknown> {
  return pool.query(
    `INSERT INTO placement_audit_events
       (actor_user_id, event_type, entity_type, entity_id, details)
     VALUES ($1, $2, $3, $4, $5)`,
    [actorUserId, eventType, entityType, entityId, details],
  );
}

export function createPlacementRouter(pool: Pool, auth: AuthService): Router {
  const router = Router();
  const verifiedStudentProfile = requireVerifiedStudentProfile(pool);

  router.use((request, _response, next) => {
    auth.authenticate(bearerToken(request)).then(
      (user) => {
        (request as AuthenticatedRequest).authUser = user;
        next();
      },
      next,
    );
  });

  router.get('/student/profile', requireRoles('student'), asyncRoute(async (request, response) => {
    const result = await pool.query(
      `SELECT profile.*, account.email, account.display_name,
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                  'type', entry.entry_type, 'id', entry.id, 'data', entry.data,
                  'verified', entry.verified
                ) ORDER BY entry.created_at)
                FROM student_portfolio_entries entry
                WHERE entry.user_id = profile.user_id
              ), '[]'::jsonb) AS portfolio_entries,
              COALESCE((
                SELECT jsonb_object_agg(link.provider, link.url)
                FROM student_professional_links link
                WHERE link.user_id = profile.user_id
              ), '{}'::jsonb) AS links
       FROM student_profiles profile
       JOIN mobile_users account ON account.id = profile.user_id
       WHERE profile.user_id = $1`,
      [request.authUser.id],
    );
    const profile = result.rows[0];
    if (!profile) {
      throw new AuthError(404, 'profile_not_found', 'Student profile has not been provisioned.');
    }
    response.json({ profile });
  }));

  router.patch('/student/profile', requireRoles('student'), asyncRoute(async (request, response) => {
    const parsed = profilePatchSchema.safeParse(request.body);
    if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
      throw new AuthError(400, 'invalid_profile', 'Provide valid profile fields to update.');
    }
    const input = parsed.data;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<{ profile_locked: boolean }>(
        'SELECT profile_locked FROM student_profiles WHERE user_id = $1 FOR UPDATE',
        [request.authUser.id],
      );
      if (!current.rows[0]) {
        throw new AuthError(404, 'profile_not_found', 'Student profile has not been provisioned.');
      }
      if (current.rows[0].profile_locked) {
        throw new AuthError(403, 'profile_locked', 'Request profile correction approval before editing.');
      }
      const updated = await client.query(
        `UPDATE student_profiles
         SET phone = COALESCE($2, phone),
             date_of_birth = CASE WHEN $3::boolean THEN $4::date ELSE date_of_birth END,
             gender = COALESCE($5, gender),
             section = COALESCE($6, section),
             semester = CASE WHEN $7::boolean THEN $8::smallint ELSE semester END,
             batch_year = CASE WHEN $9::boolean THEN $10::smallint ELSE batch_year END,
             cgpa = COALESCE($11, cgpa),
             current_backlogs = COALESCE($12, current_backlogs),
             backlog_history = COALESCE($13, backlog_history),
             personal_data = personal_data || $14::jsonb,
             academic_data = academic_data || $15::jsonb,
             updated_at = NOW()
         WHERE user_id = $1
         RETURNING *`,
        [
          request.authUser.id,
          input.phone ?? null,
          input.dateOfBirth !== undefined,
          input.dateOfBirth ?? null,
          input.gender ?? null,
          input.section ?? null,
          input.semester !== undefined,
          input.semester ?? null,
          input.batchYear !== undefined,
          input.batchYear ?? null,
          input.cgpa ?? null,
          input.currentBacklogs ?? null,
          input.backlogHistory ?? null,
          JSON.stringify(input.personalData ?? {}),
          JSON.stringify(input.academicData ?? {}),
        ],
      );
      if (input.links) {
        for (const [provider, url] of Object.entries(input.links)) {
          if (!url) {
            await client.query(
              'DELETE FROM student_professional_links WHERE user_id = $1 AND provider = $2',
              [request.authUser.id, provider],
            );
            continue;
          }
          await client.query(
            `INSERT INTO student_professional_links (user_id, provider, url)
             VALUES ($1, $2, $3)
             ON CONFLICT (user_id, provider) DO UPDATE
             SET url = EXCLUDED.url, updated_at = NOW()`,
            [request.authUser.id, provider, url],
          );
        }
      }
      if (input.portfolioEntries) {
        for (const entry of input.portfolioEntries) {
          if (entry.id) {
            const result = await client.query(
              `UPDATE student_portfolio_entries
               SET data = $3, updated_at = NOW()
               WHERE id = $1 AND user_id = $2
               RETURNING id`,
              [entry.id, request.authUser.id, entry.data],
            );
            if (result.rowCount === 0) {
              throw new AuthError(404, 'portfolio_entry_not_found', 'A portfolio entry was not found.');
            }
          } else {
            await client.query(
              `INSERT INTO student_portfolio_entries (user_id, entry_type, data)
               VALUES ($1, $2, $3)`,
              [request.authUser.id, entry.type, entry.data],
            );
          }
        }
      }
      await client.query(
        `INSERT INTO placement_audit_events
           (actor_user_id, event_type, entity_type, entity_id)
         VALUES ($1, 'student_profile_updated', 'student_profile', $1)`,
        [request.authUser.id],
      );
      await client.query('COMMIT');
      response.json({ profile: updated.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }));

  router.get('/student/profile-corrections/current', requireRoles('student'), asyncRoute(async (request, response) => {
    const result = await pool.query(
      `SELECT id, reason, status, reviewer_remarks, requested_at, reviewed_at
       FROM student_profile_corrections
       WHERE user_id = $1
       ORDER BY requested_at DESC
       LIMIT 1`,
      [request.authUser.id],
    );
    response.json({ request: result.rows[0] ?? null });
  }));

  router.post('/student/profile-corrections', requireRoles('student'), asyncRoute(async (request, response) => {
    const body = z.object({ reason: z.string().trim().min(1).max(2000) }).strict().safeParse(request.body);
    if (!body.success) {
      throw new AuthError(400, 'invalid_request', 'Provide a correction reason of at most 2000 characters.');
    }
    const profile = await pool.query<{ department_code: string; profile_locked: boolean }>(
      'SELECT department_code, profile_locked FROM student_profiles WHERE user_id = $1',
      [request.authUser.id],
    );
    if (!profile.rows[0]) {
      throw new AuthError(404, 'profile_not_found', 'Student profile has not been provisioned.');
    }
    if (!profile.rows[0].profile_locked) {
      throw new AuthError(409, 'profile_unlocked', 'Your profile is already open for editing.');
    }
    const result = await pool.query(
      `INSERT INTO student_profile_corrections (user_id, department_code, reason)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id) WHERE status = 'pending' DO NOTHING
       RETURNING id, reason, status, requested_at`,
      [request.authUser.id, profile.rows[0].department_code, body.data.reason],
    );
    if (!result.rows[0]) {
      throw new AuthError(409, 'correction_pending', 'A profile correction request is already pending.');
    }
    await audit(pool, request.authUser.id, 'profile_correction_requested', 'student_profile_correction', result.rows[0].id);
    response.status(201).json({ request: result.rows[0] });
  }));

  router.get('/student/resumes', requireRoles('student'), verifiedStudentProfile, asyncRoute(async (request, response) => {
    const result = await pool.query(
      `SELECT id, title, created_at, updated_at
       FROM student_resumes WHERE user_id = $1
       ORDER BY updated_at DESC`,
      [request.authUser.id],
    );
    response.json({ resumes: result.rows });
  }));

  router.post('/student/resumes', requireRoles('student'), verifiedStudentProfile, asyncRoute(async (request, response) => {
    const body = z.object({ title: z.string().trim().min(1).max(120).default('Placement Resume') }).strict().safeParse(request.body);
    if (!body.success) {
      throw new AuthError(400, 'invalid_resume', 'Provide a resume title of at most 120 characters.');
    }
    const [profile, portfolio, links] = await Promise.all([
      pool.query(
        `SELECT profile.student_number, profile.department_code, profile.section,
                profile.semester, profile.batch_year, profile.cgpa, profile.academic_data,
                profile.personal_data, account.display_name, account.email, profile.phone
         FROM student_profiles profile
         JOIN mobile_users account ON account.id = profile.user_id
         WHERE profile.user_id = $1 AND account.role_code = 'student'`,
        [request.authUser.id],
      ),
      pool.query(
        `SELECT entry_type, data, verified FROM student_portfolio_entries
         WHERE user_id = $1 ORDER BY entry_type, created_at`,
        [request.authUser.id],
      ),
      pool.query(
        `SELECT provider, url FROM student_professional_links WHERE user_id = $1`,
        [request.authUser.id],
      ),
    ]);
    if (!profile.rows[0]) {
      throw new AuthError(404, 'profile_not_found', 'Student profile has not been provisioned.');
    }
    const content = {
      ...profile.rows[0],
      portfolio: portfolio.rows,
      links: Object.fromEntries(links.rows.map((link) => [link.provider, link.url])),
      generatedAt: new Date().toISOString(),
    };
    const result = await pool.query(
      `INSERT INTO student_resumes (user_id, title, content)
       VALUES ($1, $2, $3)
       RETURNING id, title, content, created_at, updated_at`,
      [request.authUser.id, body.data.title, content],
    );
    await audit(pool, request.authUser.id, 'student_resume_generated', 'student_resume', result.rows[0].id);
    response.status(201).json({ resume: result.rows[0] });
  }));

  router.get('/student/resumes/:resumeId', requireRoles('student'), verifiedStudentProfile, asyncRoute(async (request, response) => {
    const result = await pool.query(
      `SELECT id, title, content, created_at, updated_at
       FROM student_resumes
       WHERE id = $1 AND user_id = $2`,
      [request.params.resumeId, request.authUser.id],
    );
    if (!result.rows[0]) {
      throw new AuthError(404, 'resume_not_found', 'The resume was not found.');
    }
    response.json({ resume: result.rows[0] });
  }));

  router.get('/student/drives', requireRoles('student'), verifiedStudentProfile, asyncRoute(async (request, response) => {
    const profile = await pool.query<{
      department_code: string;
      cgpa: string;
      current_backlogs: number;
    }>(
      'SELECT department_code, cgpa, current_backlogs FROM student_profiles WHERE user_id = $1',
      [request.authUser.id],
    );
    const student = profile.rows[0];
    if (!student) {
      throw new AuthError(404, 'profile_not_found', 'Student profile has not been provisioned.');
    }
    const result = await pool.query(
      `SELECT drive.id, drive.title, drive.description, drive.venue, drive.campus,
              drive.registration_opens_at, drive.registration_deadline, drive.timezone,
              drive.min_cgpa, drive.max_active_backlogs, company.id AS company_id,
              company.name AS company_name,
              COALESCE((
                SELECT jsonb_agg(question ORDER BY question.sort_order)
                FROM placement_drive_questions question
                WHERE question.drive_id = drive.id
              ), '[]'::jsonb) AS questions,
              registration.id AS registration_id,
              registration.status AS registration_status,
              registration.application_locked
       FROM placement_drives drive
       JOIN placement_companies company ON company.id = drive.company_id
       LEFT JOIN drive_registrations registration
         ON registration.drive_id = drive.id AND registration.user_id = $1
       WHERE drive.status = 'published'
       ORDER BY drive.registration_deadline ASC`,
      [request.authUser.id],
    );
    const targetRows = await pool.query<{ drive_id: string; department_code: string }>(
      `SELECT drive_id, department_code FROM placement_drive_departments
       WHERE drive_id = ANY($1::uuid[])`,
      [result.rows.map((drive) => drive.id)],
    );
    const targets = new Map<string, string[]>();
    for (const row of targetRows.rows) {
      targets.set(row.drive_id, [...(targets.get(row.drive_id) ?? []), row.department_code]);
    }
    const drives = result.rows.map((drive) => {
      const eligible = isEligibleForDrive({
        studentDepartment: student.department_code,
        targetedDepartments: targets.get(drive.id) ?? [],
        cgpa: Number(student.cgpa),
        currentBacklogs: student.current_backlogs,
        minCgpa: Number(drive.min_cgpa),
        maxActiveBacklogs: drive.max_active_backlogs,
      });
      return {
        ...drive,
        targetedDepartments: targets.get(drive.id) ?? [],
        eligible,
        registrationOpen: isRegistrationOpen(
          'published',
          new Date(drive.registration_opens_at),
          new Date(drive.registration_deadline),
          new Date(),
        ),
      };
    });
    response.json({ drives });
  }));

  router.get('/student/registrations', requireRoles('student'), verifiedStudentProfile, asyncRoute(async (request, response) => {
    const result = await pool.query(
      `SELECT registration.id, registration.status, registration.answers,
              registration.application_locked, registration.registered_at,
              drive.id AS drive_id, drive.title AS drive_title,
              drive.registration_deadline, company.name AS company_name
       FROM drive_registrations registration
       JOIN placement_drives drive ON drive.id = registration.drive_id
       JOIN placement_companies company ON company.id = drive.company_id
       WHERE registration.user_id = $1
       ORDER BY registration.registered_at DESC`,
      [request.authUser.id],
    );
    response.json({ registrations: result.rows });
  }));

  router.post('/student/drives/:driveId/registrations', requireRoles('student'), verifiedStudentProfile, asyncRoute(async (request, response) => {
    const body = z.object({ answers: z.record(z.string(), z.unknown()).default({}) }).strict().safeParse(request.body);
    if (!body.success) {
      throw new AuthError(400, 'invalid_answers', 'Provide application answers in a valid object.');
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const driveResult = await client.query<{
        id: string;
        status: string;
        registration_opens_at: Date;
        registration_deadline: Date;
        min_cgpa: string;
        max_active_backlogs: number;
        department_code: string;
        cgpa: string;
        current_backlogs: number;
      }>(
        `SELECT drive.id, drive.status, drive.registration_opens_at,
                drive.registration_deadline, drive.min_cgpa,
                drive.max_active_backlogs, profile.department_code,
                profile.cgpa, profile.current_backlogs
         FROM placement_drives drive
         JOIN student_profiles profile ON profile.user_id = $2
         WHERE drive.id = $1
         FOR UPDATE OF drive, profile`,
        [request.params.driveId, request.authUser.id],
      );
      const drive = driveResult.rows[0];
      if (!drive) {
        throw new AuthError(404, 'drive_not_found', 'The placement drive was not found.');
      }
      if (!isRegistrationOpen(
        drive.status,
        new Date(drive.registration_opens_at),
        new Date(drive.registration_deadline),
        new Date(),
      )) {
        throw new AuthError(409, 'registration_closed', 'Registration is not open for this drive.');
      }
      const [departments, questionRows] = await Promise.all([
        client.query<{ department_code: string }>(
          'SELECT department_code FROM placement_drive_departments WHERE drive_id = $1',
          [drive.id],
        ),
        client.query<{
          id: string;
          prompt: string;
          answer_type: string;
          required: boolean;
          options: string[];
        }>(
          `SELECT id, prompt, answer_type, required, options
           FROM placement_drive_questions WHERE drive_id = $1`,
          [drive.id],
        ),
      ]);
      const eligible = isEligibleForDrive({
        studentDepartment: drive.department_code,
        targetedDepartments: departments.rows.map((row) => row.department_code),
        cgpa: Number(drive.cgpa),
        currentBacklogs: drive.current_backlogs,
        minCgpa: Number(drive.min_cgpa),
        maxActiveBacklogs: drive.max_active_backlogs,
      });
      if (!eligible) {
        throw new AuthError(403, 'not_eligible', 'Your student record does not meet this drive’s eligibility requirements.');
      }
      const answers = validateAnswers(questionRows.rows, body.data.answers);
      const existing = await client.query(
        `SELECT id, status, answers FROM drive_registrations
         WHERE drive_id = $1 AND user_id = $2`,
        [drive.id, request.authUser.id],
      );
      if (existing.rows[0]) {
        if (
          existing.rows[0].status === 'registered' &&
          JSON.stringify(existing.rows[0].answers) === JSON.stringify(answers)
        ) {
          await client.query('COMMIT');
          response.json({ registration: existing.rows[0] });
          return;
        }
        throw new AuthError(409, 'already_registered', 'An application already exists for this drive.');
      }
      const result = await client.query(
        `INSERT INTO drive_registrations (drive_id, user_id, answers)
         VALUES ($1, $2, $3)
         RETURNING id, drive_id, status, answers, registered_at`,
        [drive.id, request.authUser.id, answers],
      );
      await client.query(
        `INSERT INTO placement_audit_events
           (actor_user_id, event_type, entity_type, entity_id)
         VALUES ($1, 'drive_registration_created', 'drive_registration', $2)`,
        [request.authUser.id, result.rows[0].id],
      );
      await client.query('COMMIT');
      response.status(201).json({ registration: result.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }));

  router.get('/hod/profile-corrections', requireRoles('hod'), asyncRoute(async (request, response) => {
    if (!request.authUser.departmentCode) {
      throw new AuthError(403, 'department_unassigned', 'This HOD account has no assigned department.');
    }
    const result = await pool.query(
      `SELECT correction.id, correction.reason, correction.requested_at,
              profile.student_number, account.display_name,
              profile.department_code, profile.section, profile.cgpa
       FROM student_profile_corrections correction
       JOIN student_profiles profile ON profile.user_id = correction.user_id
       JOIN mobile_users account ON account.id = correction.user_id
       WHERE correction.status = 'pending'
         AND correction.department_code = $1
       ORDER BY correction.requested_at ASC`,
      [request.authUser.departmentCode],
    );
    response.json({ requests: result.rows });
  }));

  router.patch('/hod/profile-corrections/:requestId', requireRoles('hod'), asyncRoute(async (request, response) => {
    const body = z.object({
      status: z.enum(['approved', 'rejected']),
      remarks: z.string().trim().max(2000).default(''),
    }).strict().safeParse(request.body);
    if (!body.success || !request.authUser.departmentCode) {
      throw new AuthError(400, 'invalid_request', 'Provide a decision and ensure the HOD account has an assigned department.');
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<{
        id: string;
        user_id: string;
        department_code: string;
        status: string;
      }>(
        `SELECT id, user_id, department_code, status
         FROM student_profile_corrections WHERE id = $1 FOR UPDATE`,
        [request.params.requestId],
      );
      const correction = result.rows[0];
      if (!correction || !canReviewProfileCorrection(
        request.authUser.role,
        request.authUser.departmentCode,
        correction.department_code,
      )) {
        throw new AuthError(404, 'correction_not_found', 'The profile correction request was not found in your department.');
      }
      if (correction.status !== 'pending') {
        throw new AuthError(409, 'correction_already_reviewed', 'This profile correction request has already been reviewed.');
      }
      await client.query(
        `UPDATE student_profile_corrections
         SET status = $2, reviewer_user_id = $3, reviewer_remarks = $4, reviewed_at = NOW()
         WHERE id = $1`,
        [correction.id, body.data.status, request.authUser.id, body.data.remarks],
      );
      if (body.data.status === 'approved') {
        await client.query(
          `UPDATE student_profiles
           SET profile_locked = FALSE, verification_status = 'correction_required', updated_at = NOW()
           WHERE user_id = $1 AND department_code = $2`,
          [correction.user_id, correction.department_code],
        );
      }
      await client.query(
        `INSERT INTO placement_audit_events
           (actor_user_id, event_type, entity_type, entity_id)
         VALUES ($1, $2, 'student_profile_correction', $3)`,
        [request.authUser.id, `profile_correction_${body.data.status}`, correction.id],
      );
      await client.query('COMMIT');
      response.json({ id: correction.id, status: body.data.status });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }));

  router.get('/fpc/students', requireRoles('fpc'), asyncRoute(async (request, response) => {
    if (!request.authUser.departmentCode) {
      throw new AuthError(403, 'department_unassigned', 'This FPC account has no assigned department.');
    }
    const result = await pool.query(
      `SELECT profile.user_id, profile.student_number, account.display_name,
              account.email, profile.department_code, profile.section,
              profile.semester, profile.cgpa, profile.current_backlogs,
              profile.verification_status, profile.profile_locked
       FROM student_profiles profile
       JOIN mobile_users account ON account.id = profile.user_id
       WHERE profile.department_code = $1 AND account.is_active IS TRUE
       ORDER BY profile.student_number`,
      [request.authUser.departmentCode],
    );
    response.json({ students: result.rows });
  }));

  router.patch('/fpc/students/:studentId/verification', requireRoles('fpc'), asyncRoute(async (request, response) => {
    if (!request.authUser.departmentCode) {
      throw new AuthError(403, 'department_unassigned', 'This FPC account has no assigned department.');
    }
    const body = z.object({
      status: z.enum(['verified', 'correction_required']),
    }).strict().safeParse(request.body);
    if (!body.success) {
      throw new AuthError(400, 'invalid_verification_status', 'Choose verified or correction required.');
    }
    const result = await pool.query(
      `UPDATE student_profiles
       SET verification_status = $3,
           profile_locked = TRUE,
           updated_at = NOW()
       WHERE user_id = $1 AND department_code = $2
       RETURNING user_id, student_number, verification_status, profile_locked`,
      [request.params.studentId, request.authUser.departmentCode, body.data.status],
    );
    if (!result.rows[0]) {
      throw new AuthError(404, 'student_not_found', 'The student was not found in your department.');
    }
    await audit(
      pool,
      request.authUser.id,
      `student_profile_${body.data.status}`,
      'student_profile',
      result.rows[0].user_id,
    );
    response.json({ student: result.rows[0] });
  }));

  router.get('/spc/notices', requireRoles('spc'), asyncRoute(async (request, response) => {
    if (!request.authUser.departmentCode) {
      throw new AuthError(403, 'department_unassigned', 'This SPC account has no assigned department.');
    }
    const result = await pool.query(
      `SELECT notice.id, notice.message, notice.created_at,
              drive.id AS drive_id, drive.title AS drive_title
       FROM mobile_announcements notice
       LEFT JOIN placement_drives drive ON drive.id = notice.drive_id
       WHERE notice.sender_user_id = $1
         AND notice.target_department_code = $2
       ORDER BY notice.created_at DESC
       LIMIT 100`,
      [request.authUser.id, request.authUser.departmentCode],
    );
    response.json({ notices: result.rows });
  }));

  router.post('/spc/notices', requireRoles('spc'), asyncRoute(async (request, response) => {
    if (!request.authUser.departmentCode) {
      throw new AuthError(403, 'department_unassigned', 'This SPC account has no assigned department.');
    }
    const body = z.object({
      message: z.string().trim().min(1).max(2000),
      driveId: z.string().uuid().nullable().optional(),
    }).strict().safeParse(request.body);
    if (!body.success) {
      throw new AuthError(400, 'invalid_notice', 'Provide a notice message of at most 2000 characters.');
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (body.data.driveId) {
        const drive = await client.query(
          `SELECT drive.id
           FROM placement_drives drive
           WHERE drive.id = $1
             AND (
               NOT EXISTS (
                 SELECT 1 FROM placement_drive_departments target
                 WHERE target.drive_id = drive.id
               )
               OR EXISTS (
                 SELECT 1 FROM placement_drive_departments target
                 WHERE target.drive_id = drive.id AND target.department_code = $2
               )
             )`,
          [body.data.driveId, request.authUser.departmentCode],
        );
        if (!drive.rows[0]) {
          throw new AuthError(404, 'drive_not_found', 'The drive was not found for your department.');
        }
      }
      const notice = await client.query(
        `INSERT INTO mobile_announcements
           (sender_user_id, target_department_code, message, drive_id)
         VALUES ($1, $2, $3, $4)
         RETURNING id, message, created_at`,
        [
          request.authUser.id,
          request.authUser.departmentCode,
          body.data.message,
          body.data.driveId ?? null,
        ],
      );
      await client.query(
        `WITH recipients AS (
           SELECT profile.user_id
           FROM student_profiles profile
           LEFT JOIN notification_preferences preference
             ON preference.user_id = profile.user_id
           WHERE profile.department_code = $1
             AND COALESCE(preference.in_app_enabled, TRUE) IS TRUE
         ),
         created AS (
           INSERT INTO mobile_notifications (user_id, category, title, body, data)
           SELECT recipients.user_id, 'placement_announcement', 'Placement notice', $2,
                  jsonb_build_object('noticeId', $3, 'driveId', $4)
           FROM recipients
           RETURNING id
         )
         INSERT INTO notification_deliveries (notification_id, channel, status)
         SELECT id, 'in_app', 'delivered' FROM created`,
        [
          request.authUser.departmentCode,
          body.data.message,
          notice.rows[0].id,
          body.data.driveId ?? null,
        ],
      );
      await client.query(
        `INSERT INTO placement_audit_events
           (actor_user_id, event_type, entity_type, entity_id)
         VALUES ($1, 'department_notice_created', 'mobile_announcement', $2)`,
        [request.authUser.id, notice.rows[0].id],
      );
      await client.query('COMMIT');
      response.status(201).json({ notice: notice.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }));

  router.get('/companies', requireRoles(
    'admin', 'faculty_mgmt', 'principal', 'placement_dean', 'hod', 'pcc', 'fpc', 'spc', 'hr',
  ), asyncRoute(async (_request, response) => {
    const result = await pool.query(
      'SELECT id, name, industry, website FROM placement_companies ORDER BY name',
    );
    response.json({ companies: result.rows });
  }));

  router.post('/pcc/companies', asyncRoute(async (request, response) => {
    if (!canManageCompaniesAndDrives(request.authUser.role)) {
      throw new AuthError(403, 'forbidden', 'You are not authorized to manage companies.');
    }
    const body = companySchema.safeParse(request.body);
    if (!body.success) {
      throw new AuthError(400, 'invalid_company', 'Provide valid company information.');
    }
    const result = await pool.query(
      `INSERT INTO placement_companies
         (name, industry, website, contact_person, contact_email, contact_phone, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (name) DO UPDATE
         SET name = EXCLUDED.name
       RETURNING id, name, industry, website, contact_person, contact_email, contact_phone`,
      [
        body.data.name,
        body.data.industry,
        body.data.website,
        body.data.contactPerson,
        body.data.contactEmail,
        body.data.contactPhone,
        request.authUser.id,
      ],
    );
    await audit(pool, request.authUser.id, 'placement_company_saved', 'placement_company', result.rows[0].id);
    response.status(201).json({ company: result.rows[0] });
  }));

  router.get('/pcc/drives', requireRoles('admin', 'placement_dean', 'pcc'), asyncRoute(async (_request, response) => {
    const result = await pool.query(
      `SELECT drive.*, company.name AS company_name,
              COALESCE(policy.reminder_count, 0) AS reminder_count,
              COALESCE(policy.reminder_offsets_hours, ARRAY[]::smallint[]) AS reminder_offsets_hours,
              COALESCE((
                SELECT array_agg(department_code ORDER BY department_code)
                FROM placement_drive_departments target
                WHERE target.drive_id = drive.id
              ), ARRAY[]::text[]) AS department_codes
       FROM placement_drives drive
       JOIN placement_companies company ON company.id = drive.company_id
       LEFT JOIN drive_reminder_policies policy ON policy.drive_id = drive.id
       ORDER BY drive.created_at DESC`,
    );
    response.json({ drives: result.rows });
  }));

  router.post('/pcc/drives', asyncRoute(async (request, response) => {
    if (!canManageCompaniesAndDrives(request.authUser.role)) {
      throw new AuthError(403, 'forbidden', 'You are not authorized to manage placement drives.');
    }
    const body = driveSchema.safeParse(request.body);
    if (!body.success) {
      throw new AuthError(400, 'invalid_drive', 'Provide valid drive details and a valid registration window.');
    }
    const opens = new Date(body.data.registrationOpensAt);
    const deadline = new Date(body.data.registrationDeadline);
    if (deadline <= opens) {
      throw new AuthError(400, 'invalid_deadline', 'The registration deadline must be after registration opens.');
    }
    if (!isValidTimeZone(body.data.timezone)) {
      throw new AuthError(400, 'invalid_timezone', 'Choose a valid IANA timezone.');
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const company = await client.query('SELECT id FROM placement_companies WHERE id = $1', [body.data.companyId]);
      if (!company.rows[0]) {
        throw new AuthError(404, 'company_not_found', 'Select a saved company before creating a drive.');
      }
      const result = await client.query(
        `INSERT INTO placement_drives
           (company_id, title, description, venue, campus, registration_opens_at,
            registration_deadline, timezone, min_cgpa, max_active_backlogs, status, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING id, title, status, registration_opens_at, registration_deadline`,
        [
          body.data.companyId,
          body.data.title,
          body.data.description,
          body.data.venue,
          body.data.campus,
          opens,
          deadline,
          body.data.timezone,
          body.data.minCgpa,
          body.data.maxActiveBacklogs,
          body.data.status,
          request.authUser.id,
        ],
      );
      const driveId = result.rows[0].id as string;
      for (const departmentCode of body.data.departmentCodes) {
        await client.query(
          'INSERT INTO placement_drive_departments (drive_id, department_code) VALUES ($1, $2)',
          [driveId, departmentCode],
        );
      }
      for (const [index, question] of body.data.questions.entries()) {
        if (
          ['single_choice', 'multiple_choice'].includes(question.answerType) &&
          question.options.length === 0
        ) {
          throw new AuthError(400, 'invalid_question', 'Choice questions must include at least one option.');
        }
        await client.query(
          `INSERT INTO placement_drive_questions
             (drive_id, prompt, answer_type, required, options, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [driveId, question.prompt, question.answerType, question.required, question.options, index],
        );
      }
      await client.query(
        `INSERT INTO drive_reminder_policies (drive_id, reminder_count, reminder_offsets_hours, updated_by)
         VALUES ($1, 3, ARRAY[24, 6, 2]::smallint[], $2)`,
        [driveId, request.authUser.id],
      );
      await client.query(
        `INSERT INTO placement_audit_events (actor_user_id, event_type, entity_type, entity_id)
         VALUES ($1, 'placement_drive_created', 'placement_drive', $2)`,
        [request.authUser.id, driveId],
      );
      await client.query('COMMIT');
      response.status(201).json({ drive: result.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }));

  router.put('/pcc/drives/:driveId/reminder-policy', asyncRoute(async (request, response) => {
    if (!canManageCompaniesAndDrives(request.authUser.role)) {
      throw new AuthError(403, 'forbidden', 'You are not authorized to change reminder policies.');
    }
    const body = z.object({ reminderCount: z.number().int().min(0).max(3) }).strict().safeParse(request.body);
    if (!body.success) {
      throw new AuthError(400, 'invalid_reminder_policy', 'Reminder count must be between zero and three.');
    }
    const offsets = reminderOffsetsForCount(body.data.reminderCount);
    const driveId = z.string().uuid().parse(request.params.driveId);
    const result = await pool.query(
      `INSERT INTO drive_reminder_policies
         (drive_id, reminder_count, reminder_offsets_hours, updated_by)
       SELECT drive.id, $2, $3::smallint[], $4
       FROM placement_drives drive
       WHERE drive.id = $1
       ON CONFLICT (drive_id) DO UPDATE
         SET reminder_count = EXCLUDED.reminder_count,
             reminder_offsets_hours = EXCLUDED.reminder_offsets_hours,
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()
       RETURNING drive_id, reminder_count, reminder_offsets_hours, updated_at`,
      [driveId, body.data.reminderCount, offsets, request.authUser.id],
    );
    if (!result.rows[0]) {
      throw new AuthError(404, 'drive_not_found', 'The placement drive was not found.');
    }
    await audit(pool, request.authUser.id, 'drive_reminder_policy_updated', 'placement_drive', driveId, {
      reminderCount: body.data.reminderCount,
    });
    response.json({ policy: result.rows[0] });
  }));

  router.get('/pcc/analytics', (request, _response, next) => {
    if (!canReadPlacementAnalytics((request as AuthenticatedRequest).authUser.role)) {
      next(new AuthError(403, 'forbidden', 'You are not authorized to view placement analytics.'));
      return;
    }
    next();
  }, asyncRoute(async (_request, response) => {
    const [driveCounts, studentCounts, registrationCounts] = await Promise.all([
      pool.query(
        `SELECT status, COUNT(*)::int AS count
         FROM placement_drives GROUP BY status ORDER BY status`,
      ),
      pool.query(
        `SELECT department_code, COUNT(*)::int AS count,
                COUNT(*) FILTER (WHERE verification_status = 'verified')::int AS verified
         FROM student_profiles GROUP BY department_code ORDER BY department_code`,
      ),
      pool.query(
        `SELECT drive.id AS drive_id, drive.title, company.name AS company_name,
                COUNT(registration.id)::int AS registrations,
                COUNT(registration.id) FILTER (WHERE registration.status = 'selected')::int AS selected
         FROM placement_drives drive
         JOIN placement_companies company ON company.id = drive.company_id
         LEFT JOIN drive_registrations registration ON registration.drive_id = drive.id
         GROUP BY drive.id, company.name
         ORDER BY registrations DESC, drive.created_at DESC
         LIMIT 50`,
      ),
    ]);
    response.json({
      drives: driveCounts.rows,
      studentsByDepartment: studentCounts.rows,
      registrationsByDrive: registrationCounts.rows,
    });
  }));

  router.put('/student/notification-preferences', requireRoles('student'), asyncRoute(async (request, response) => {
    const body = z.object({
      emailEnabled: z.boolean(),
      whatsappEnabled: z.boolean(),
      inAppEnabled: z.boolean(),
      pushEnabled: z.boolean(),
    }).strict().safeParse(request.body);
    if (!body.success) {
      throw new AuthError(400, 'invalid_preferences', 'Provide all notification preference values.');
    }
    if (body.data.whatsappEnabled || body.data.pushEnabled) {
      throw new AuthError(
        503,
        'notification_provider_unavailable',
        'WhatsApp and push delivery are not configured for this service yet.',
      );
    }
    const result = await pool.query(
      `INSERT INTO notification_preferences
         (user_id, email_enabled, whatsapp_enabled, in_app_enabled, push_enabled)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id) DO UPDATE
         SET email_enabled = EXCLUDED.email_enabled,
             whatsapp_enabled = EXCLUDED.whatsapp_enabled,
             in_app_enabled = EXCLUDED.in_app_enabled,
             push_enabled = EXCLUDED.push_enabled,
             updated_at = NOW()
       RETURNING email_enabled, whatsapp_enabled, in_app_enabled, push_enabled`,
      [
        request.authUser.id,
        body.data.emailEnabled,
        body.data.whatsappEnabled,
        body.data.inAppEnabled,
        body.data.pushEnabled,
      ],
    );
    response.json({ preferences: result.rows[0] });
  }));

  router.get('/student/notifications', requireRoles('student'), asyncRoute(async (request, response) => {
    const [items, preferences] = await Promise.all([
      pool.query(
        `SELECT id, category, title, body, data, created_at, read_at
         FROM mobile_notifications
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 100`,
        [request.authUser.id],
      ),
      pool.query(
        `SELECT email_enabled, whatsapp_enabled, in_app_enabled, push_enabled
         FROM notification_preferences WHERE user_id = $1`,
        [request.authUser.id],
      ),
    ]);
    response.json({ notifications: items.rows, preferences: preferences.rows[0] ?? null });
  }));

  router.patch('/student/notifications/:notificationId/read', requireRoles('student'), asyncRoute(async (request, response) => {
    const result = await pool.query(
      `UPDATE mobile_notifications
       SET read_at = COALESCE(read_at, NOW())
       WHERE id = $1 AND user_id = $2
       RETURNING id, read_at`,
      [request.params.notificationId, request.authUser.id],
    );
    if (!result.rows[0]) {
      throw new AuthError(404, 'notification_not_found', 'The notification was not found.');
    }
    await pool.query(
      `UPDATE notification_deliveries
       SET status = 'read', updated_at = NOW()
       WHERE notification_id = $1 AND channel = 'in_app'`,
      [request.params.notificationId],
    );
    response.json({ notification: result.rows[0] });
  }));

  router.post('/student/opt-outs', requireRoles('student'), verifiedStudentProfile, asyncRoute(async (request, response) => {
    const body = z.object({ reason: z.string().trim().min(1).max(2000) }).strict().safeParse(request.body);
    if (!body.success) {
      throw new AuthError(400, 'invalid_opt_out', 'Provide a reason of at most 2000 characters.');
    }
    const result = await pool.query(
      `INSERT INTO placement_opt_outs (user_id, reason)
       VALUES ($1, $2)
       RETURNING id, reason, status, created_at`,
      [request.authUser.id, body.data.reason],
    );
    await audit(pool, request.authUser.id, 'placement_opt_out_submitted', 'placement_opt_out', result.rows[0].id);
    response.status(201).json({ optOut: result.rows[0] });
  }));

  router.get('/student/opt-outs', requireRoles('student'), verifiedStudentProfile, asyncRoute(async (request, response) => {
    const result = await pool.query(
      `SELECT id, reason, status, created_at FROM placement_opt_outs
       WHERE user_id = $1 ORDER BY created_at DESC`,
      [request.authUser.id],
    );
    response.json({ optOuts: result.rows });
  }));

  router.post('/student/off-campus-offers', requireRoles('student'), verifiedStudentProfile, asyncRoute(async (request, response) => {
    const body = z.object({
      companyName: z.string().trim().min(1).max(200),
      roleTitle: z.string().trim().min(1).max(200),
      packageLpa: z.number().min(0).max(10000),
      offerDate: z.string().date().nullable().optional(),
    }).strict().safeParse(request.body);
    if (!body.success) {
      throw new AuthError(400, 'invalid_offer', 'Provide valid company, role, package, and offer date details.');
    }
    const result = await pool.query(
      `INSERT INTO off_campus_offers (user_id, company_name, role_title, package_lpa, offer_date)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, company_name, role_title, package_lpa, offer_date, status, created_at`,
      [
        request.authUser.id,
        body.data.companyName,
        body.data.roleTitle,
        body.data.packageLpa,
        body.data.offerDate ?? null,
      ],
    );
    await audit(pool, request.authUser.id, 'off_campus_offer_submitted', 'off_campus_offer', result.rows[0].id);
    response.status(201).json({ offer: result.rows[0] });
  }));

  router.get('/student/off-campus-offers', requireRoles('student'), verifiedStudentProfile, asyncRoute(async (request, response) => {
    const result = await pool.query(
      `SELECT id, company_name, role_title, package_lpa, offer_date, status, created_at
       FROM off_campus_offers WHERE user_id = $1 ORDER BY created_at DESC`,
      [request.authUser.id],
    );
    response.json({ offers: result.rows });
  }));

  router.get('/student/bonds', requireRoles('student'), verifiedStudentProfile, asyncRoute(async (request, response) => {
    const result = await pool.query(
      `SELECT bond.id, bond.drive_id, bond.terms, bond.duration_months,
              company.name AS company_name, drive.title AS drive_title,
              acceptance.accepted, acceptance.accepted_at
       FROM placement_bonds bond
       JOIN placement_drives drive ON drive.id = bond.drive_id
       JOIN placement_companies company ON company.id = drive.company_id
       JOIN drive_registrations registration
         ON registration.drive_id = drive.id AND registration.user_id = $1
       LEFT JOIN placement_bond_acceptances acceptance
         ON acceptance.bond_id = bond.id AND acceptance.user_id = $1
       ORDER BY bond.created_at DESC`,
      [request.authUser.id],
    );
    response.json({ bonds: result.rows });
  }));

  router.post('/student/bonds/:bondId/acceptance', requireRoles('student'), verifiedStudentProfile, asyncRoute(async (request, response) => {
    const body = z.object({ accepted: z.literal(true) }).strict().safeParse(request.body);
    if (!body.success) {
      throw new AuthError(400, 'acceptance_required', 'Explicit acceptance is required.');
    }
    const bondId = z.string().uuid().parse(request.params.bondId);
    const result = await pool.query(
      `INSERT INTO placement_bond_acceptances (bond_id, user_id, accepted)
       SELECT bond.id, $2, TRUE
       FROM placement_bonds bond
       JOIN drive_registrations registration
         ON registration.drive_id = bond.drive_id AND registration.user_id = $2
       WHERE bond.id = $1
       ON CONFLICT (bond_id, user_id) DO NOTHING
       RETURNING bond_id, user_id, accepted, accepted_at`,
      [bondId, request.authUser.id],
    );
    if (!result.rows[0]) {
      const current = await pool.query(
        `SELECT acceptance.bond_id, acceptance.user_id, acceptance.accepted, acceptance.accepted_at
         FROM placement_bond_acceptances acceptance
         JOIN placement_bonds bond ON bond.id = acceptance.bond_id
         JOIN drive_registrations registration
           ON registration.drive_id = bond.drive_id AND registration.user_id = acceptance.user_id
         WHERE acceptance.bond_id = $1 AND acceptance.user_id = $2`,
        [bondId, request.authUser.id],
      );
      if (!current.rows[0]) {
        throw new AuthError(404, 'bond_not_found', 'No bond is available for this application.');
      }
      response.json({ acceptance: current.rows[0] });
      return;
    }
    await audit(pool, request.authUser.id, 'placement_bond_accepted', 'placement_bond', bondId);
    response.status(201).json({ acceptance: result.rows[0] });
  }));

  router.get('/pcc/drives/:driveId/registrations', requireRoles('admin', 'placement_dean', 'pcc'), asyncRoute(async (request, response) => {
    const result = await pool.query(
      `SELECT registration.id, registration.status, registration.answers,
              registration.application_locked, registration.registered_at,
              profile.student_number, account.display_name, profile.department_code,
              profile.cgpa, profile.current_backlogs
       FROM drive_registrations registration
       JOIN student_profiles profile ON profile.user_id = registration.user_id
       JOIN mobile_users account ON account.id = registration.user_id
       WHERE registration.drive_id = $1
       ORDER BY registration.registered_at`,
      [request.params.driveId],
    );
    response.json({ registrations: result.rows });
  }));

  router.patch('/pcc/registrations/:registrationId', requireRoles('admin', 'placement_dean', 'pcc'), asyncRoute(async (request, response) => {
    const body = z.object({
      status: z.enum(['registered', 'withdrawn', 'shortlisted', 'rejected', 'selected']).optional(),
      applicationLocked: z.boolean().optional(),
    }).strict().refine((value) => Object.keys(value).length > 0).safeParse(request.body);
    if (!body.success) {
      throw new AuthError(400, 'invalid_application_update', 'Provide a supported status or lock update.');
    }
    const result = await pool.query(
      `UPDATE drive_registrations
       SET status = COALESCE($2, status),
           application_locked = COALESCE($3, application_locked),
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, drive_id, user_id, status, application_locked`,
      [
        request.params.registrationId,
        body.data.status ?? null,
        body.data.applicationLocked ?? null,
      ],
    );
    if (!result.rows[0]) {
      throw new AuthError(404, 'registration_not_found', 'The placement application was not found.');
    }
    await audit(pool, request.authUser.id, 'drive_application_updated', 'drive_registration', result.rows[0].id, body.data);
    response.json({ registration: result.rows[0] });
  }));

  router.get('/pcc/notification-deliveries', requireRoles('admin', 'placement_dean', 'pcc'), asyncRoute(async (_request, response) => {
    const result = await pool.query(
      `SELECT delivery.id, delivery.channel, delivery.status,
              delivery.safe_error_code, delivery.attempt_count,
              delivery.created_at, delivery.updated_at,
              notification.category, notification.title, notification.created_at AS notification_created_at
       FROM notification_deliveries delivery
       JOIN mobile_notifications notification ON notification.id = delivery.notification_id
       ORDER BY delivery.updated_at DESC
       LIMIT 500`,
    );
    response.json({ deliveries: result.rows });
  }));

  router.get('/pcc/exports/registrations.csv', requireRoles('admin', 'placement_dean', 'pcc'), asyncRoute(async (request, response) => {
    const driveId = typeof request.query.driveId === 'string' ? request.query.driveId : '';
    if (!driveId) {
      throw new AuthError(400, 'drive_required', 'Select a drive before exporting registrations.');
    }
    const result = await pool.query(
      `SELECT profile.student_number, account.display_name, account.email,
              profile.department_code, profile.section, profile.cgpa,
              registration.status, registration.registered_at
       FROM drive_registrations registration
       JOIN student_profiles profile ON profile.user_id = registration.user_id
       JOIN mobile_users account ON account.id = registration.user_id
       WHERE registration.drive_id = $1
       ORDER BY profile.department_code, profile.student_number`,
      [driveId],
    );
    const cell = (value: unknown) => {
      const text = value instanceof Date ? value.toISOString() : String(value ?? '');
      const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const headers = [
      'Student ID', 'Name', 'Email', 'Department', 'Section', 'CGPA',
      'Application status', 'Registered at',
    ];
    const csv = [
      headers.map(cell).join(','),
      ...result.rows.map((row) => [
        row.student_number,
        row.display_name,
        row.email,
        row.department_code,
        row.section,
        row.cgpa,
        row.status,
        row.registered_at,
      ].map(cell).join(',')),
    ].join('\r\n');
    response
      .setHeader('Content-Type', 'text/csv; charset=utf-8')
      .setHeader('Content-Disposition', `attachment; filename="drive-${driveId}-registrations.csv"`)
      .send(`\uFEFF${csv}`);
  }));

  router.get('/pcc/exports/registrations.xlsx', requireRoles('admin', 'placement_dean', 'pcc'), asyncRoute(async (request, response) => {
    const rawDriveId = typeof request.query.driveId === 'string' ? request.query.driveId : '';
    const parsedDriveId = z.string().uuid().safeParse(rawDriveId);
    if (!parsedDriveId.success) {
      throw new AuthError(400, 'drive_required', 'Select a valid drive before exporting registrations.');
    }
    const driveId = parsedDriveId.data;
    const result = await pool.query(
      `SELECT profile.student_number, account.display_name, account.email AS college_email,
             profile.department_code, profile.semester, profile.phone, profile.cgpa,
             profile.personal_data, profile.academic_data,
             registration.status, registration.registered_at,
             company.name AS company_name,
             (SELECT COUNT(*)::int FROM drive_registrations attempts
              WHERE attempts.user_id = registration.user_id) AS placement_attempts,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object('type', entry.entry_type, 'data', entry.data))
               FROM student_portfolio_entries entry
               WHERE entry.user_id = registration.user_id
             ), '[]'::jsonb) AS portfolio_entries,
             COALESCE((
               SELECT jsonb_object_agg(link.provider, link.url)
               FROM student_professional_links link
               WHERE link.user_id = registration.user_id
             ), '{}'::jsonb) AS links,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'companyName', offer.company_name,
                 'roleTitle', offer.role_title,
                 'packageLpa', offer.package_lpa,
                 'status', offer.status
               ) ORDER BY offer.created_at DESC)
               FROM off_campus_offers offer
               WHERE offer.user_id = registration.user_id
             ), '[]'::jsonb) AS off_campus_offers
      FROM drive_registrations registration
      JOIN student_profiles profile ON profile.user_id = registration.user_id
      JOIN mobile_users account ON account.id = registration.user_id
      JOIN placement_drives drive ON drive.id = registration.drive_id
      JOIN placement_companies company ON company.id = drive.company_id
      WHERE registration.drive_id = $1
      ORDER BY profile.department_code, profile.student_number`,
      [driveId],
    );
    const rows: Array<Array<string | number>> = [[
      'Student name',
      'USN',
      'Department',
      'Degree',
      'Semester',
      'Personal email',
      'College email',
      'Phone number',
      'CGPA',
      'Skills',
      'Projects',
      'GitHub URL',
      'LinkedIn URL',
      'Registration status',
      'Attendance status',
      'Placement attempts',
      'Company',
      'Selection status',
      'Offer details',
      'Resume link/reference',
    ]];
    for (const row of result.rows) {
      const personal = isRecord(row.personal_data) ? row.personal_data : {};
      const academic = isRecord(row.academic_data) ? row.academic_data : {};
      const links = isRecord(row.links) ? row.links : {};
      const portfolio = Array.isArray(row.portfolio_entries) ? row.portfolio_entries : [];
      const skills: string[] = [];
      const projects: string[] = [];
      for (const item of portfolio) {
       if (!isRecord(item) || !isRecord(item.data)) continue;
       const data = item.data;
       if (item.type === 'skill') {
         const value = data.skills;
         if (Array.isArray(value)) {
           skills.push(...value.filter((skill): skill is string => typeof skill === 'string'));
         } else if (typeof value === 'string') {
           skills.push(value);
         }
       }
       if (item.type === 'project') {
         const name = typeof data.name === 'string' ? data.name : '';
         const description = typeof data.description === 'string' ? data.description : '';
         projects.push([name, description].filter(Boolean).join(' — '));
       }
      }
      const offers = Array.isArray(row.off_campus_offers)
       ? row.off_campus_offers.filter(isRecord).map((offer: Record<string, unknown>) => [
         offer.companyName,
         offer.roleTitle,
         offer.packageLpa,
         offer.status,
       ].map((value) => String(value ?? '')).filter(Boolean).join(' / '))
       : [];
      const text = (value: unknown) => typeof value === 'string' || typeof value === 'number'
       ? String(value)
       : '';
      rows.push([
       text(row.display_name),
       text(row.student_number),
       text(row.department_code),
       text(academic.degree),
       text(row.semester),
       text(personal.personalEmail),
       text(row.college_email),
       text(row.phone),
       text(row.cgpa),
       skills.join(', '),
       projects.join('\n'),
       text(links.github),
       text(links.linkedin),
       text(row.status),
       'Not recorded',
       Number(row.placement_attempts ?? 0),
       text(row.company_name),
       text(row.status),
       offers.join('\n'),
       'Unavailable: no downloadable resume file is configured',
      ]);
    }
    const workbook = createXlsxWorkbook([
      {
       name: 'Registered students',
       rows,
       widths: [24, 16, 14, 14, 10, 28, 28, 18, 10, 32, 40, 32, 32, 20, 20, 18, 24, 20, 40, 44],
      },
      {
       name: 'Data notes',
       rows: [
         ['Field', 'Availability'],
         ['Attendance status', 'Not recorded: attendance tracking is not available in the current mobile schema.'],
         ['Resume link/reference', 'Unavailable: PDF generation and private file storage are not configured.'],
         ['Placement attempts', 'Count of this student’s drive registrations in the current mobile database.'],
       ],
       widths: [28, 100],
      },
    ]);
    response
      .status(200)
      .setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .setHeader('Content-Disposition', `attachment; filename="drive-${driveId}-registrations.xlsx"`)
      .setHeader('Cache-Control', 'no-store')
      .send(workbook);
  }));

  router.get('/hr/screening-reports', requireRoles('hr', 'admin'), asyncRoute(async (request, response) => {
    const result = await pool.query(
      `SELECT id, title, input_summary, results, created_at
       FROM hr_screening_reports
       WHERE created_by = $1 OR $2 = 'admin'
       ORDER BY created_at DESC
       LIMIT 100`,
      [request.authUser.id, request.authUser.role],
    );
    response.json({ reports: result.rows });
  }));

  return router;
}
