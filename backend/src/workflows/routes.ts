import { createHash, randomBytes } from 'node:crypto';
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
  studentProfilePatchSchema,
  resumePdfSchema,
  reminderPolicySchema,
  driveDetailsSchema,
  driveCreateSchema,
} from './validation.js';
import { generateResumePdf } from '../services/resumePdf.js';
import { generateXlsx } from '../services/excelExport.js';
import { registrationWindowStatus, validateReminderPolicy } from './zipRules.js';
import { buildResumePreview } from './resumeBuilder.js';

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
      dateOfBirth: body.dateOfBirth,
      gender: body.gender,
      address: body.address,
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
      tenthPercentage: body.tenthPercentage,
      twelfthPercentage: body.twelfthPercentage,
      careerSummary: body.careerSummary,
      cgpa: body.cgpa,
      activeBacklogs: body.activeBacklogs,
      verificationStatus: existingProfile?.verificationStatus ?? 'draft',
      profileLocked: existingProfile?.profileLocked ?? false,
    });
    response.status(200).json({ profile, persistent: true });
  }));

  router.patch('/student/profile', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const body = studentProfilePatchSchema.parse(request.body);
    const profile = await input.workflowRepository.patchProfile(context.id, {
      mobile: body.phone,
      cgpa: body.cgpa,
      semester: body.semester,
      personalData: body.personalData,
      academicData: body.academicData ? {
        ugDegree: body.academicData.ugDegree,
        mastersDegree: body.academicData.masterDegree,
        mastersSpecialization: body.academicData.mastersSpecialization,
        tenthPercentage: body.academicData.tenthPercentage,
        twelfthPercentage: body.academicData.twelfthPercentage,
      } : undefined,
      careerSummary: body.careerSummary,
      links: body.links,
      portfolioEntries: body.portfolioEntries,
      deletedPortfolioEntryIds: body.deletedPortfolioEntryIds,
    });
    response.status(200).json({ profile, persistent: true });
  }));

  router.get('/student/drives', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    if (!(await input.workflowRepository.getProfile(context.id))) {
      throw new HttpError(404, 'profile_not_found', 'Student profile has not been provisioned.');
    }
    const drives = await input.workflowRepository.listStudentDrives(context.id);
    response.status(200).json({ drives, persistent: true });
  }));

  router.get('/student/registrations', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const registrations = await input.workflowRepository.listStudentRegistrations(context.id);
    response.status(200).json({ registrations, persistent: true });
  }));

  router.post('/student/drives/:driveId/registrations', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    await requireVerifiedStudentProfile(context.id);
    const body = z.object({
      answers: z.record(z.string(), z.union([
        z.string(), z.boolean(), z.number().finite(), z.array(z.string()),
      ])).default({}),
      acceptBond: z.boolean().default(false),
    }).strict().parse(request.body);
    const result = await input.workflowRepository.registerForDrive({
      driveId: z.string().uuid().parse(request.params.driveId),
      userId: context.id,
      answers: body.answers,
      acceptBond: body.acceptBond,
    });
    if (!result.registered) {
      throw new HttpError(409, 'already_registered', 'An application already exists for this drive.');
    }
    response.status(201).json({ registration: result.registration, persistent: true });
  }));

  router.post('/student/drives/:driveId/withdrawal', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    await input.workflowRepository.withdrawDriveRegistration({
      driveId: z.string().uuid().parse(request.params.driveId),
      userId: context.id,
    });
    response.status(200).json({ withdrawn: true, persistent: true });
  }));

  router.get('/student/resumes', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    await requireVerifiedStudentProfile(context.id);
    const resumes = await input.workflowRepository.listStudentResumes(context.id);
    response.status(200).json({ resumes, persistent: true });
  }));

  router.get('/student/resume/preview', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const profile = await requireVerifiedStudentProfile(context.id);
    response.status(200).json({ resume: buildResumePreview(profile), persistent: true });
  }));

  router.post('/student/resume/download-link', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    await requireVerifiedStudentProfile(context.id);
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 2 * 60 * 1000);
    await input.workflowRepository.createResumeDownloadToken({
      userId: context.id,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      expiresAt,
    });
    response.status(201).json({
      path: `downloads/resume/${token}`,
      expiresAt: expiresAt.toISOString(),
      persistent: true,
    });
  }));

  router.get('/downloads/resume/:token', asyncRoute(async (request, response) => {
    const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/).safeParse(request.params.token);
    if (!token.success) throw new HttpError(410, 'download_link_expired', 'This resume download link is invalid or expired.');
    const userId = await input.workflowRepository.consumeResumeDownloadToken(
      createHash('sha256').update(token.data).digest('hex'),
      new Date(),
    );
    if (!userId) throw new HttpError(410, 'download_link_expired', 'This resume download link is invalid or expired.');
    const profile = await input.workflowRepository.getProfile(userId);
    if (!profile || profile.verificationStatus !== 'verified') {
      throw new HttpError(410, 'download_link_expired', 'This resume download link is invalid or expired.');
    }
    const resume = buildResumePreview(profile);
    const pdf = await generateResumePdf({
      fullName: resume.fullName,
      studentNumber: resume.studentNumber,
      department: resume.department,
      summary: resume.summary,
      email: resume.email,
      mobile: resume.mobile,
      education: resume.education.join('\n'),
      skills: resume.skills,
      projects: resume.projects,
      internships: resume.internships,
      certifications: resume.certifications,
      achievements: resume.achievements,
      github: resume.github ?? undefined,
      linkedin: resume.linkedin ?? undefined,
    });
    response.setHeader('Cache-Control', 'no-store, private');
    response.setHeader('Pragma', 'no-cache');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', 'attachment; filename="placement-resume.pdf"');
    response.status(200).send(Buffer.from(pdf));
  }));

  router.post('/student/resumes', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    await requireVerifiedStudentProfile(context.id);
    const body = z.union([
      resumeSchema,
      z.object({ title: z.string().trim().min(1).max(120).default('Placement Resume') }).strict(),
    ]).parse(request.body);
    if (!('templateCode' in body)) {
      const resume = await input.workflowRepository.generateStudentResume(context.id, body.title);
      response.status(201).json({ resume, persistent: true });
      return;
    }
    const resume = await input.workflowRepository.createResume({
      userId: context.id, title: body.title, templateCode: body.templateCode,
      summary: body.summary, githubUrl: body.githubUrl || undefined,
      linkedinUrl: body.linkedinUrl || undefined,
    });
    response.status(201).json({ ...resume, saved: true, persistent: true });
  }));

  router.get('/student/resumes/:resumeId', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    await requireVerifiedStudentProfile(context.id);
    const resume = await input.workflowRepository.getStudentResume(
      context.id,
      z.string().uuid().parse(request.params.resumeId),
    );
    if (!resume) throw new HttpError(404, 'resume_not_found', 'The resume was not found.');
    response.status(200).json({ resume, persistent: true });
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

  router.get('/companies', authenticate, asyncRoute(async (request, response) => {
    if (!request.authContext) throw new HttpError(401, 'authentication_required', 'Authentication is required.');
    const companies = await input.workflowRepository.listCompanies();
    response.status(200).json({ companies, persistent: true });
  }));

  router.get('/pcc/drives', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'drive_manage_forbidden', 'Placement management access is required.');
    }
    if (context.role === 'pcc' && context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This PCC account has no assigned department.');
    }
    const drives = await input.workflowRepository.listPccDrives(
      context.role === 'pcc' ? context.departmentCodes : undefined,
    );
    response.status(200).json({ drives, persistent: true });
  }));

  router.get('/pcc/drives/:driveId', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'drive_manage_forbidden', 'Placement management access is required.');
    }
    if (context.role === 'pcc' && context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This PCC account has no assigned department.');
    }
    const drive = await input.workflowRepository.getPccDrive(
      z.string().uuid().parse(request.params.driveId),
      context.role === 'pcc' ? context.departmentCodes : undefined,
    );
    if (!drive) throw new HttpError(404, 'drive_not_found', 'Drive was not found.');
    response.status(200).json({ drive, persistent: true });
  }));

  router.post('/pcc/companies', authenticate, asyncRoute(async (request, response) => {
    const context=request.authContext;
    if(!context || !['pcc','placement_dean','admin'].includes(context.role)) throw new HttpError(403,'company_manage_forbidden','Placement management access is required.');
    const body=z.object({name:z.string().trim().min(1).max(200),industry:z.string().trim().max(160).default(''),website:z.string().trim().url().max(2048).or(z.literal('')).default(''),contactPerson:z.string().trim().max(200).default(''),contactEmail:z.string().trim().email().max(254).or(z.literal('')).default('')}).strict().parse(request.body);
    const company=await input.workflowRepository.createCompany({userId:context.id,...body});
    response.status(201).json({
      company: { id: company.id, name: body.name, industry: body.industry, website: body.website },
      persistent: true,
    });
  }));

  router.post('/pcc/drives', authenticate, asyncRoute(async (request, response) => {
    const context=request.authContext;
    if(!context || !['pcc','placement_dean','admin'].includes(context.role)) throw new HttpError(403,'drive_manage_forbidden','Placement management access is required.');
    const body = driveCreateSchema.parse(request.body);
    try {
      Intl.DateTimeFormat('en-US', { timeZone: body.timezone });
    } catch {
      throw new HttpError(400, 'invalid_timezone', 'The drive timezone must be a valid IANA timezone.');
    }
    if(context.role==='pcc' && body.departmentCodes.some(code=>!context.departmentCodes.includes(code))) throw new HttpError(403,'department_forbidden','A PCC may create drives only for assigned departments.');
    const drive=await input.workflowRepository.createDrive({userId:context.id,...body});
    response.status(201).json({...drive,persistent:true});
  }));

  router.put('/pcc/drives/:driveId', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'drive_manage_forbidden', 'Placement management access is required.');
    }
    if (context.role === 'pcc' && context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This PCC account has no assigned department.');
    }
    const body = driveDetailsSchema.parse(request.body);
    try {
      Intl.DateTimeFormat('en-US', { timeZone: body.timezone });
    } catch {
      throw new HttpError(400, 'invalid_timezone', 'The drive timezone must be a valid IANA timezone.');
    }
    if (context.role === 'pcc' && body.departmentCodes.some(code => !context.departmentCodes.includes(code))) {
      throw new HttpError(403, 'department_forbidden', 'A PCC may manage drives only for assigned departments.');
    }
    await input.workflowRepository.updateDrive({
      driveId: z.string().uuid().parse(request.params.driveId),
      userId: context.id,
      departmentCodes: context.role === 'pcc' ? context.departmentCodes : undefined,
      companyId: body.companyId,
      roleTitle: body.roleTitle,
      description: body.description,
      venue: body.venue,
      campus: body.campus,
      timezone: body.timezone,
      registrationOpensAt: body.registrationOpensAt,
      registrationDeadline: body.registrationDeadline,
      minCgpa: body.minCgpa,
      maxActiveBacklogs: body.maxActiveBacklogs,
      minTenthPercentage: body.minTenthPercentage,
      minTwelfthPercentage: body.minTwelfthPercentage,
      bondRequired: body.bondRequired,
      bondDetails: body.bondDetails,
      departments: body.departmentCodes,
      questions: body.questions,
    });
    response.status(200).json({ updated: true, persistent: true });
  }));

  router.patch('/pcc/drives/:driveId/status', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'drive_manage_forbidden', 'Placement management access is required.');
    }
    if (context.role === 'pcc' && context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This PCC account has no assigned department.');
    }
    const body = z.object({
      status: z.enum(['open', 'closed', 'cancelled']),
    }).strict().parse(request.body);
    await input.workflowRepository.updateDriveStatus({
      driveId: z.string().uuid().parse(request.params.driveId),
      userId: context.id,
      departmentCodes: context.role === 'pcc' ? context.departmentCodes : undefined,
      status: body.status,
    });
    response.status(200).json({ updated: true, status: body.status, persistent: true });
  }));

  router.get('/drives', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context) throw new HttpError(401, 'authentication_required', 'Authentication is required.');
    const includeDraft = ['pcc', 'placement_dean', 'admin'].includes(context.role);
    const drives = await input.workflowRepository.listDrives(includeDraft);
    response.status(200).json({ drives, persistent: true });
  }));

  router.get('/pcc/drives/:driveId/registrations', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'registration_review_forbidden', 'Placement management access is required.');
    }
    if (context.role === 'pcc' && context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This PCC account has no assigned department.');
    }
    const registrations = await input.workflowRepository.listDriveRegistrations(
      z.string().uuid().parse(request.params.driveId),
      context.role === 'pcc' ? context.departmentCodes : undefined,
    );
    response.status(200).json({ registrations, persistent: true });
  }));

  router.patch('/pcc/registrations/:registrationId', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'registration_review_forbidden', 'Placement management access is required.');
    }
    if (context.role === 'pcc' && context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This PCC account has no assigned department.');
    }
    const body = z.object({
      status: z.enum(['registered', 'withdrawn', 'shortlisted', 'attended', 'placed', 'rejected']).optional(),
      applicationLocked: z.boolean().optional(),
    }).strict().refine(value => Object.keys(value).length > 0, {
      message: 'At least one registration field is required.',
    }).parse(request.body);
    const registration = await input.workflowRepository.updateDriveRegistration({
      registrationId: z.string().uuid().parse(request.params.registrationId),
      actorUserId: context.id,
      departmentCodes: context.role === 'pcc' ? context.departmentCodes : undefined,
      ...body,
    });
    response.status(200).json({ registration, persistent: true });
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
      persistent: true,
    });
  }));

  router.get('/fpc/verification-queue', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['fpc', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'verification_review_forbidden', 'FPC or admin access is required.');
    }
    const students = await input.workflowRepository.listVerificationQueue(
      context.role === 'fpc' ? context.departmentCodes : undefined,
    );
    response.status(200).json({ students, persistent: true });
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

  router.get('/student/profile-corrections/current', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const correction = await input.workflowRepository.getCurrentCorrection(context.id);
    response.status(200).json({ request: correction, persistent: true });
  }));

  router.post('/student/profile-corrections', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const profile = await input.workflowRepository.getProfile(context.id);
    if (!profile) throw new HttpError(404, 'profile_not_found', 'Student profile was not found.');
    if (!profile.profileLocked && profile.verificationStatus !== 'verified') {
      throw new HttpError(409, 'profile_unlocked', 'Your profile is already open for editing.');
    }
    const body = correctionSchema.parse(request.body);
    await input.workflowRepository.submitCorrection({
      userId: context.id,
      ...body,
    });
    const correction = await input.workflowRepository.getCurrentCorrection(context.id);
    response.status(202).json({ request: correction, persistent: true });
  }));

  router.post('/student/off-campus-offers', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') throw new HttpError(403, 'student_only', 'Student access is required.');
    const body = z.object({
      companyName: z.string().trim().min(1).max(200), jobTitle: z.string().trim().min(1).max(200),
      employmentType: z.enum(['full_time','internship','contract']), packageLpa: z.number().min(0).max(1000),
      offerDate: z.string().date(), joiningDate: z.string().date().optional(),
      proofUrl: z.string().url().max(2048).optional(), notes: z.string().trim().max(4000).optional(),
    }).strict().parse(request.body);
    const offer = await input.workflowRepository.submitOffCampusOffer({ userId: context.id, ...body });
    response.status(201).json({ ...offer, status: 'pending', persistent: true });
  }));

  router.get('/student/off-campus-offers', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const offers = await input.workflowRepository.listOffCampusOffers(context.id);
    response.status(200).json({ offers, persistent: true });
  }));

  router.get('/student/opt-outs', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const optOuts = await input.workflowRepository.listStudentOptOuts(context.id);
    response.status(200).json({ optOuts, persistent: true });
  }));

  router.post('/student/drives/:driveId/opt-out', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') throw new HttpError(403, 'student_only', 'Student access is required.');
    const body = z.object({ reason: z.string().trim().min(10).max(1000), explanation: z.string().trim().max(3000).optional() }).strict().parse(request.body);
    const result = await input.workflowRepository.submitOptOut({ userId: context.id, driveId: z.string().uuid().parse(request.params.driveId), ...body });
    response.status(201).json({ ...result, persistent: true });
  }));

  router.get('/student/bonds', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const bonds = await input.workflowRepository.listStudentBonds(context.id);
    response.status(200).json({ bonds, persistent: true });
  }));

  router.post('/student/bonds/:bondId/acceptance', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    z.object({ accepted: z.literal(true) }).strict().parse(request.body);
    const acceptance = await input.workflowRepository.acceptStudentBond(
      context.id,
      z.string().uuid().parse(request.params.bondId),
    );
    response.status(201).json({ acceptance, persistent: true });
  }));

  router.get('/hod/profile-correction-requests', authenticate, asyncRoute(async (request, response) => {
    const context=request.authContext;
    if(!context || !['hod','admin'].includes(context.role)) throw new HttpError(403,'correction_review_forbidden','HOD or admin access is required.');
    const requests=await input.workflowRepository.listCorrectionRequests(context.role==='hod'?context.departmentCodes:undefined);
    response.status(200).json({requests,persistent:true});
  }));

  router.patch('/hod/profile-correction-requests/:requestId', authenticate, asyncRoute(async (request, response) => {
    const context=request.authContext;
    if(!context || !['hod','admin'].includes(context.role)) throw new HttpError(403,'correction_review_forbidden','HOD or admin access is required.');
    const body=z.object({status:z.enum(['approved','rejected']),remarks:z.string().trim().max(2000).optional()}).strict().parse(request.body);
    await input.workflowRepository.reviewCorrection({id:z.string().uuid().parse(request.params.requestId),reviewerUserId:context.id,departmentCodes:context.role==='hod'?context.departmentCodes:undefined,...body});
    response.status(200).json({reviewed:true,status:body.status,persistent:true});
  }));

  router.get('/student/notifications', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const [notifications, preferences] = await Promise.all([
      input.workflowRepository.listStudentNotifications(context.id, context.departmentCodes),
      input.workflowRepository.getNotificationPreferences(context.id),
    ]);
    response.status(200).json({ notifications, preferences, persistent: true });
  }));

  router.patch('/student/notifications/:notificationId/read', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'student') {
      throw new HttpError(403, 'student_only', 'Student access is required.');
    }
    const marked = await input.workflowRepository.markNotificationRead(
      z.string().uuid().parse(request.params.notificationId),
      context.id,
      context.departmentCodes,
    );
    if (!marked) throw new HttpError(404, 'notification_not_found', 'Notification was not found.');
    response.status(200).json({ marked: true, persistent: true });
  }));

  router.put('/student/notification-preferences', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context) {
      throw new HttpError(401, 'authentication_required', 'Authentication is required.');
    }
    const body = notificationPreferencesSchema.parse(request.body);
    await input.workflowRepository.updateNotificationPreferences({ userId: context.id, ...body });
    response.status(200).json({ saved: true, persistent: true });
  }));

  router.put('/pcc/drives/:driveId/reminder-policy', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'pcc_only', 'PCC or authorized placement management access is required.');
    }
    if (context.role === 'pcc' && context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This PCC account has no assigned department.');
    }
    const body = reminderPolicySchema.parse(request.body);
    if (request.params.driveId !== body.driveId) {
      throw new HttpError(400, 'drive_mismatch', 'Drive identifier must match the route parameter.');
    }
    const error = validateReminderPolicy(body.maxReminders, body.hours);
    if (error) throw new HttpError(400, 'invalid_reminder_policy', error);
    await input.workflowRepository.saveReminderPolicy({
      driveId: body.driveId, userId: context.id, maxReminders: body.maxReminders,
      hours: body.hours, enabled: body.enabled,
      departmentCodes: context.role === 'pcc' ? context.departmentCodes : undefined,
    });
    response.status(200).json({ saved: true, persistent: true, policy: body });
  }));

  router.post('/pcc/drives/:driveId/reminders', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'pcc_only', 'PCC or authorized placement management access is required.');
    }
    if (context.role === 'pcc' && context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This PCC account has no assigned department.');
    }
    const schema = z.object({
      studentUserIds: z.array(z.string().uuid()).min(1).max(500),
      hoursBefore: z.union([z.literal(24), z.literal(6), z.literal(2)]),
    }).strict();
    const body = schema.parse(request.body);
    const queued = await input.workflowRepository.queueReminders({
      driveId: z.string().uuid().parse(request.params.driveId),
      userIds: body.studentUserIds,
      hoursBefore: body.hoursBefore,
      departmentCodes: context.role === 'pcc' ? context.departmentCodes : undefined,
    });
    response.status(202).json({
      queued, hoursBefore: body.hoursBefore, persistent: true,
      message: 'Reminder requests were recorded in PostgreSQL; enabled email notifications are queued for delivery.',
    });
  }));

  router.get('/pcc/analytics', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin', 'principal', 'faculty_mgmt'].includes(context.role)) {
      throw new HttpError(403, 'analytics_forbidden', 'Placement analytics access is required.');
    }
    if (context.role === 'pcc' && context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This PCC account has no assigned department.');
    }
    const dateFrom = typeof request.query.dateFrom === 'string' ? request.query.dateFrom : undefined;
    const dateTo = typeof request.query.dateTo === 'string' ? request.query.dateTo : undefined;
    const batch = typeof request.query.batch === 'string' ? request.query.batch : undefined;
    const analytics = await input.workflowRepository.getAnalytics({ dateFrom, dateTo, batch, departmentCodes: context.role === 'pcc' ? context.departmentCodes : undefined });
    response.status(200).json({ success: true, filters: { dateFrom, dateTo, batch }, ...analytics, persistent: true });
  }));

  router.get('/spc/notices', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'spc') {
      throw new HttpError(403, 'spc_only', 'SPC access is required.');
    }
    if (context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This SPC account has no assigned department.');
    }
    const notices = await input.workflowRepository.listSpcNotices(context.departmentCodes);
    response.status(200).json({ notices, persistent: true });
  }));

  router.post('/spc/notices', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || context.role !== 'spc') {
      throw new HttpError(403, 'spc_only', 'SPC access is required.');
    }
    if (context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This SPC account has no assigned department.');
    }
    const body = z.object({
      message: z.string().trim().min(10).max(4000),
      driveId: z.string().uuid().nullable().optional(),
    }).strict().parse(request.body);
    const notice = await input.workflowRepository.createSpcNotice({
      userId: context.id,
      departmentCodes: context.departmentCodes,
      message: body.message,
      ...(body.driveId ? { driveId: body.driveId } : {}),
    });
    response.status(201).json({ notice, persistent: true });
  }));

  router.get('/pcc/notification-audit', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'pcc_only', 'PCC or authorized placement management access is required.');
    }
    const records = await input.workflowRepository.getNotificationAudit(context.role === 'pcc' ? context.departmentCodes : undefined);
    response.status(200).json({ records, persistent: true });
  }));

  router.get('/attendance/drives', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    const allowedRoles = ['admin', 'principal', 'placement_dean', 'hod', 'pcc'];
    if (!context || !allowedRoles.includes(context.role)) {
      throw new HttpError(403, 'attendance_forbidden', 'Attendance access is not permitted for this role.');
    }
    const departmentScoped = context.role === 'hod' || context.role === 'pcc';
    if (departmentScoped && context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This account has no assigned department.');
    }
    const drives = await input.workflowRepository.listAttendanceDrives(
      departmentScoped ? context.departmentCodes : undefined,
    );
    response.status(200).json({ drives, persistent: true });
  }));

  router.get('/attendance/drives/:driveId/records', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    const allowedRoles = ['admin', 'principal', 'placement_dean', 'hod', 'pcc'];
    if (!context || !allowedRoles.includes(context.role)) {
      throw new HttpError(403, 'attendance_forbidden', 'Attendance access is not permitted for this role.');
    }
    const departmentScoped = context.role === 'hod' || context.role === 'pcc';
    if (departmentScoped && context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This account has no assigned department.');
    }
    const records = await input.workflowRepository.listAttendanceRecords(
      z.string().uuid().parse(request.params.driveId),
      departmentScoped ? context.departmentCodes : undefined,
    );
    response.status(200).json({ records, persistent: true });
  }));

  router.post('/attendance/drives/:driveId/scans', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    const allowedRoles = ['admin', 'placement_dean', 'hod', 'pcc'];
    if (!context || !allowedRoles.includes(context.role)) {
      throw new HttpError(403, 'attendance_forbidden', 'Attendance access is not permitted for this role.');
    }
    const departmentScoped = context.role === 'hod' || context.role === 'pcc';
    if (departmentScoped && context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This account has no assigned department.');
    }
    const body = z.object({
      barcode: z.string().trim().min(1).max(50),
    }).strict().parse(request.body);
    const record = await input.workflowRepository.scanAttendance({
      driveId: z.string().uuid().parse(request.params.driveId),
      barcode: body.barcode,
      actorUserId: context.id,
      departmentCodes: departmentScoped ? context.departmentCodes : undefined,
    });
    response.status(200).json({ record, persistent: true });
  }));

  router.patch('/attendance/records/:recordId', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    const allowedRoles = ['admin', 'placement_dean', 'hod', 'pcc'];
    if (!context || !allowedRoles.includes(context.role)) {
      throw new HttpError(403, 'attendance_forbidden', 'Attendance access is not permitted for this role.');
    }
    const departmentScoped = context.role === 'hod' || context.role === 'pcc';
    if (departmentScoped && context.departmentCodes.length === 0) {
      throw new HttpError(403, 'department_unassigned', 'This account has no assigned department.');
    }
    const body = z.object({
      status: z.enum(['yes', 'no']),
      reason: z.string().trim().min(5).max(1000),
    }).strict().parse(request.body);
    const record = await input.workflowRepository.correctAttendance({
      recordId: z.string().uuid().parse(request.params.recordId),
      status: body.status,
      reason: body.reason,
      actorUserId: context.id,
      departmentCodes: departmentScoped ? context.departmentCodes : undefined,
    });
    response.status(200).json({ record, persistent: true });
  }));

  router.post('/pcc/exports/registrations', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (!context || !['pcc', 'placement_dean', 'admin'].includes(context.role)) {
      throw new HttpError(403, 'pcc_only', 'PCC or authorized placement management access is required.');
    }
    const schema = z.object({ driveId: z.string().uuid(), rows: z.array(z.unknown()).optional() }).strict();
    const body = schema.parse(request.body);
    const rows = await input.workflowRepository.getDriveRegistrationExport(
      body.driveId, context.role === 'pcc' ? context.departmentCodes : undefined,
    );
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
      rows,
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
    z.object({ driveId: z.string().uuid().optional(), rows: z.array(z.unknown()).optional() }).strict().parse(request.body);
    const rows = await input.workflowRepository.getNotificationAudit(context.role === 'pcc' ? context.departmentCodes : undefined);
    const bytes = await generateXlsx({
      sheetName: 'Notification Audit',
      title: 'Notification Delivery Audit',
      columns: [
        { header: 'Channel', value: row => row.channel },
        { header: 'Recipient', value: row => row.recipient },
        { header: 'Status', value: row => row.status },
        { header: 'Attempted At', value: row => row.attemptedAt ?? '' },
      ],
      rows,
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
