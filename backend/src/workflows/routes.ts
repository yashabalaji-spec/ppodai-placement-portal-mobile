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
  studentRegistrationSchema,
  resumePdfSchema,
} from './validation.js';
import { generateResumePdf } from '../services/resumePdf.js';

export function createWorkflowRouter(input: {
  authService: AuthService;
  authRepository: AuthRepository;
  workflowRepository: StudentWorkflowRepository;
}): Router {
  const router = Router();
  const authenticate = createAuthenticate(input.authService);

  router.post(
    '/students/register',
    asyncRoute(async (request, response) => {
      const body = studentRegistrationSchema.parse(request.body);
      response.status(202).json({
        status: 'pending_verification',
        message: 'Mock development registration accepted. Persistent account creation requires PostgreSQL and provider configuration.',
        identifier: body.identifier,
        departmentCode: body.departmentCode,
      });
    }),
  );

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
      verificationStatus: 'draft',
    });
    response.status(200).json({ profile, persistent: false });
  }));

  router.post('/student/resumes', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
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

  return router;
}
