import { Router } from 'express';
import { z } from 'zod';
import { asyncRoute } from '../middleware/asyncRoute.js';
import { createAuthenticate } from '../middleware/authenticate.js';
import { HttpError } from '../errors.js';
import { AuthService } from '../auth/service.js';
import type { AuthRepository } from '../auth/types.js';
import type { StudentWorkflowRepository } from './types.js';
import {
  correctionSchema,
  driveRegistrationSchema,
  notificationPreferencesSchema,
  resumeSchema,
  studentProfileSchema,
  resumePdfSchema,
  reminderPolicySchema,
} from './validation.js';
import { generateResumePdf } from '../services/resumePdf.js';
import { generateXlsx } from '../services/excelExport.js';
import { registrationWindowStatus, validateReminderPolicy } from './zipRules.js';

export function createWorkflowRouter(input: {
  authService: AuthService;
  authRepository: AuthRepository;
  workflowRepository: StudentWorkflowRepository;
}): Router {
  const router = Router();
  const authenticate = createAuthenticate(input.authService);

  const requireVerifiedStudentProfile = async (userId: string) => {
    const profile = await input.workflowRepository.getProfile(userId);
    if (!profile) {
      throw new HttpError(409, 'profile_required', 'A complete student profile is required.');
    }
    if (profile.verificationStatus !== 'verified' || profile.profileLocked) {
      throw new HttpError(
        403,
        'profile_verification_required',
        'Your FPC must verify and unlock your profile before using placement workflows.',
      );
    }
    return profile;
  };

  router.get('/student/profile', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const profile = await input.workflowRepository.getProfile(context.id);
    if (!profile) {
      response.status(404).json({ message: 'Profile has not been created.' });
      return;
    }
    response.status(200).json({ profile });
  }));

  router.put('/student/profile', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const body = studentProfileSchema.parse(request.body);
    const existingProfile = await input.workflowRepository.getProfile(context.id);
    const profile = await input.workflowRepository.upsertProfile({
      userId: context.id,
      usn: body.usn,
      fullName: body.fullName,
      collegeEmail: body.collegeEmail,
      personalEmail: body.personalEmail,
      mobile: body.mobile,
      departmentCode: body.departmentCode,
      batch: body.batch,
      admissionYear: body.admissionYear,
      graduationYear: body.graduationYear,
      ugDegree: body.ugDegree,
      mastersDegree: body.mastersDegree,
      mastersSpecialization: body.mastersSpecialization,
      cgpa: body.cgpa,
      activeBacklogs: body.activeBacklogs,
      verificationStatus: existingProfile?.verificationStatus ?? 'draft',
      profileLocked: existingProfile?.profileLocked ?? false,
    });
    response.status(200).json({ profile, persistent: true });
  }));

  router.post('/student/resumes', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    await requireVerifiedStudentProfile(context.id);
    resumeSchema.parse(request.body);
    response.status(202).json({
      status: 'mock_saved',
      persistent: false,
      message: 'Resume draft validation passed. PostgreSQL persistence and PDF generation are pending configuration.',
    });
  }));

  router.post('/student/resumes/pdf', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    await requireVerifiedStudentProfile(context.id);
    const body = resumePdfSchema.parse(request.body);
    const pdf = await generateResumePdf({
      fullName: body.fullName,
      summary: body.summary,
      email: body.email,
      mobile: body.mobile,
      education: body.education,
      skills: body.skills,
      projects: body.projects,
      internships: body.internships,
      certifications: body.certifications,
      achievements: body.achievements,
      github: body.githubUrl || undefined,
      linkedin: body.linkedinUrl || undefined,
    });
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', 'attachment; filename="ppodai-resume.pdf"');
    response.status(200).send(Buffer.from(pdf));
  }));

  router.get('/drives', authenticate, asyncRoute(async (_request, response) => {
    const drives = await input.workflowRepository.listDrives();
    response.status(200).json({ drives, persistent: false });
  }));

  router.post('/drives/registrations', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const body = driveRegistrationSchema.parse(request.body);
    const profile = await requireVerifiedStudentProfile(context.id);
    const drive = (await input.workflowRepository.listDrives()).find(item => item.id === body.driveId);
    if (!drive) {
      throw new HttpError(404, 'drive_not_found', 'Drive was not found.');
    }
    const windowStatus = registrationWindowStatus(drive.opensAt, drive.closesAt);
    if (windowStatus === 'before_open') {
      throw new HttpError(409, 'registration_not_open', 'Registration has not opened.');
    }
    if (windowStatus === 'closed') {
      throw new HttpError(409, 'registration_closed', 'Registration has closed.');
    }
    if (!drive.eligibleDepartments?.includes(profile.departmentCode)) {
      throw new HttpError(403, 'department_not_eligible', 'Your department is not eligible for this drive.');
    }
    if ((drive.minCgpa ?? 0) > profile.cgpa) {
      throw new HttpError(409, 'cgpa_not_eligible', 'CGPA requirement is not met.');
    }
    if ((drive.maxActiveBacklogs ?? 0) < profile.activeBacklogs) {
      throw new HttpError(409, 'backlogs_not_eligible', 'Backlog limit is exceeded.');
    }
    const result = await input.workflowRepository.registerForDrive({
      driveId: body.driveId,
      userId: context.id,
      answers: body.answers,
    });
    response.status(result.registered ? 202 : 409).json({
      ...result,
      persistent: false,
    });
  }));

  router.post('/fpc/students/:userId/verification', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['fpc', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'verification_review_forbidden', 'FPC or admin access is required.');
    }
    if (!input.workflowRepository.reviewStudentVerification) {
      throw new HttpError(503, 'verification_review_unavailable', 'Student verification is unavailable.');
    }
    const userId = z.string().uuid().parse(request.params.userId);
    const schema = z.object({
      status: z.enum(['verified', 'rejected']),
      remarks: z.string().trim().max(2000).nullable().optional(),
    }).strict();
    const body = schema.parse(request.body);
    const profile = await input.workflowRepository.getProfile(userId);
    if (!profile) {
      throw new HttpError(404, 'student_profile_not_found', 'Student profile was not found.');
    }
    if (
      context.role === 'fpc' &&
      !context.departmentCodes.includes(profile.departmentCode)
    ) {
      throw new HttpError(403, 'department_forbidden', 'You are not authorized for this department.');
    }
    await input.workflowRepository.reviewStudentVerification({
      userId,
      reviewerUserId: context.id,
      status: body.status,
      remarks: body.remarks ?? null,
    });
    response.status(200).json({ reviewed: true, status: body.status });
  }));

  router.post('/student/profile-corrections', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const body = correctionSchema.parse(request.body);
    const result = await input.workflowRepository.submitCorrection({
      userId: context.id,
      ...body,
    });
    response.status(202).json({ ...result, persistent: false });
  }));

  router.put('/student/notification-preferences', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context) {
      throw new HttpError(401, 'authentication_required', 'Authentication is required.');
    }
    const body = notificationPreferencesSchema.parse(request.body);
    await input.workflowRepository.updateNotificationPreferences({ userId: context.id, ...body });
    response.status(200).json({ saved: true, persistent: false });
  }));

  router.put('/pcc/drives/:driveId/reminder-policy', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'pcc_only', 'PCC or authorized placement management access is required.');
    }
    const body = reminderPolicySchema.parse(request.body);
    if (request.params.driveId !== body.driveId) {
      throw new HttpError(400, 'drive_mismatch', 'Drive identifier must match the route parameter.');
    }
    const error = validateReminderPolicy(body.maxReminders, body.hours);
    if (error) throw new HttpError(400, 'invalid_reminder_policy', error);
    response.status(200).json({ saved: true, persistent: false, policy: body });
  }));

  router.post('/pcc/drives/:driveId/reminders', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'pcc_only', 'PCC or authorized placement management access is required.');
    }
    const schema = z.object({
      studentUserIds: z.array(z.string().uuid()).min(1).max(500),
      hoursBefore: z.union([z.literal(24), z.literal(6), z.literal(2)]),
    }).strict();
    const body = schema.parse(request.body);
    response.status(202).json({
      queued: body.studentUserIds.length,
      hoursBefore: body.hoursBefore,
      persistent: false,
      message: 'Development-only reminder queue. No email or WhatsApp provider was contacted.',
    });
  }));

  router.get('/pcc/analytics', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'pcc_only', 'PCC or authorized placement management access is required.');
    }
    const dateFrom = typeof request.query.dateFrom === 'string' ? request.query.dateFrom : undefined;
    const dateTo = typeof request.query.dateTo === 'string' ? request.query.dateTo : undefined;
    const batch = typeof request.query.batch === 'string' ? request.query.batch : undefined;
    response.status(200).json({
      success: true,
      filters: { dateFrom, dateTo, batch },
      totals: {
        totalStudents: 2,
        placedStudents: 1,
        totalOffers: 1,
        companiesRegistered: 2,
        companiesAttended: 1,
        totalApplications: 1,
      },
      attempts: [
        { label: '0 drives', students: 1 },
        { label: '1 drive', students: 1 },
        { label: '2 drives', students: 0 },
        { label: '3+ drives', students: 0 },
      ],
      departments: [
        { department: 'CSE', total: 1, placed: 1 },
        { department: 'ISE', total: 1, placed: 0 },
      ],
      drives: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          companyName: 'Amazon',
          roleTitle: 'SDE I',
          status: 'open',
          driveDate: '2026-12-18',
          eligible: 1,
          registered: 1,
          attended: null,
        },
      ],
      persistent: false,
    });
  }));

  router.get('/pcc/notification-audit', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'pcc_only', 'PCC or authorized placement management access is required.');
    }
    response.status(200).json({
      records: [],
      persistent: false,
      message: 'Notification delivery audit will populate after provider and PostgreSQL integration.',
    });
  }));

  router.post('/pcc/exports/registrations', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'pcc_only', 'PCC or authorized placement management access is required.');
    }
    const schema = z.object({
      driveId: z.string().uuid(),
      rows: z.array(z.object({
        usn: z.string(),
        name: z.string(),
        department: z.string(),
        cgpa: z.number(),
        status: z.string(),
      })).max(5000),
    }).strict();
    const body = schema.parse(request.body);
    const bytes = await generateXlsx({
      sheetName: 'Registrations',
      title: `PCC Drive Registration Export · ${body.driveId}`,
      columns: [
        { header: 'USN', value: row => row.usn },
        { header: 'Name', value: row => row.name },
        { header: 'Department', value: row => row.department },
        { header: 'CGPA', value: row => row.cgpa },
        { header: 'Status', value: row => row.status },
      ],
      rows: body.rows,
    });
    response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    response.setHeader('Content-Disposition', 'attachment; filename="pcc-drive-registrations.xlsx"');
    response.status(200).send(Buffer.from(bytes));
  }));

  router.post('/hr/exports/candidates', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['hr', 'pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'candidate_export_forbidden', 'Candidate export access is required.');
    }
    const schema = z.object({
      jobTitle: z.string().min(1).max(200),
      rows: z.array(z.object({
        usn: z.string(),
        name: z.string(),
        department: z.string(),
        cgpa: z.number(),
        matchPercent: z.number().min(0).max(100),
        status: z.string(),
      })).max(5000),
    }).strict();
    const body = schema.parse(request.body);
    const bytes = await generateXlsx({
      sheetName: 'Candidates',
      title: `HR Candidate Screening · ${body.jobTitle}`,
      columns: [
        { header: 'USN', value: row => row.usn },
        { header: 'Name', value: row => row.name },
        { header: 'Department', value: row => row.department },
        { header: 'CGPA', value: row => row.cgpa },
        { header: 'Match %', value: row => row.matchPercent },
        { header: 'Status', value: row => row.status },
      ],
      rows: body.rows,
    });
    response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    response.setHeader('Content-Disposition', 'attachment; filename="hr-candidate-screening.xlsx"');
    response.status(200).send(Buffer.from(bytes));
  }));

  router.post('/pcc/exports/notification-audit', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'pcc_only', 'PCC or authorized placement management access is required.');
    }
    const schema = z.object({
      driveId: z.string().uuid(),
      rows: z.array(z.object({
        channel: z.enum(['email', 'whatsapp', 'push', 'in_app']),
        recipient: z.string(),
        status: z.enum(['pending', 'sent', 'failed']),
        providerMessageId: z.string().nullable(),
        attemptedAt: z.string(),
      })).max(5000),
    }).strict();
    const body = schema.parse(request.body);
    const bytes = await generateXlsx({
      sheetName: 'Notification Audit',
      title: `Notification Delivery Audit · ${body.driveId}`,
      columns: [
        { header: 'Channel', value: row => row.channel },
        { header: 'Recipient', value: row => row.recipient },
        { header: 'Status', value: row => row.status },
        { header: 'Provider Message ID', value: row => row.providerMessageId ?? '' },
        { header: 'Attempted At', value: row => row.attemptedAt },
      ],
      rows: body.rows,
    });
    response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    response.setHeader('Content-Disposition', 'attachment; filename="notification-audit.xlsx"');
    response.status(200).send(Buffer.from(bytes));
  }));

  router.post('/drives/:driveId/registration-window/check', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Only an authenticated student may register.');
    }
    const schema = z.object({
      opensAt: z.string().min(16).max(25),
      closesAt: z.string().min(16).max(25),
    }).strict();
    const body = schema.parse(request.body);
    response.status(200).json({
      status: registrationWindowStatus(body.opensAt, body.closesAt),
      timezone: 'Asia/Kolkata',
    });
  }));

  return router;
}
