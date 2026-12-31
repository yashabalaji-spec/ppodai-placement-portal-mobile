import { randomBytes, randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../errors.js';
import { asyncRoute } from '../middleware/asyncRoute.js';
import { createAuthenticate } from '../middleware/authenticate.js';
import { AuthService } from './service.js';
import { hashPassword } from './password.js';
import type { AuthRepository, StaffRole } from './types.js';
import { DEPARTMENTS } from './roles.js';

const STAFF_ROLES = [
  'faculty_mgmt',
  'principal',
  'placement_dean',
  'hod',
  'pcc',
  'fpc',
  'spc',
  'hr',
] as const satisfies readonly StaffRole[];
const DEPARTMENT_SCOPED_STAFF = new Set<StaffRole>(['hod', 'pcc', 'fpc', 'spc']);

export const inviteStaffSchema = z.object({
  displayName: z.string().trim().min(2).max(150),
  email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
  role: z.enum(STAFF_ROLES),
  departmentCodes: z.array(z.enum(DEPARTMENTS)).max(12).default([]),
}).strict().superRefine((input, context) => {
  if (new Set(input.departmentCodes).size !== input.departmentCodes.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Department selections must be unique.',
      path: ['departmentCodes'],
    });
  }
  if (DEPARTMENT_SCOPED_STAFF.has(input.role) && input.departmentCodes.length === 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'This role requires at least one department.',
      path: ['departmentCodes'],
    });
  }
  if (!DEPARTMENT_SCOPED_STAFF.has(input.role) && input.departmentCodes.length > 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'This role cannot be assigned to departments.',
      path: ['departmentCodes'],
    });
  }
});

export function createAdminRouter(input: {
  authService: AuthService;
  authRepository: AuthRepository;
}): Router {
  const router = Router();
  const authenticate = createAuthenticate(input.authService);

  router.get('/admin/staff', authenticate, asyncRoute(async (request, response) => {
    if (request.authContext?.role !== 'admin') {
      throw new HttpError(403, 'staff_manage_forbidden', 'Admin access is required.');
    }
    const staff = await input.authRepository.listStaff();
    response.status(200).json({ staff, persistent: true });
  }));

  router.post('/admin/staff', authenticate, asyncRoute(async (request, response) => {
    const context = request.authContext;
    if (context?.role !== 'admin') {
      throw new HttpError(403, 'staff_manage_forbidden', 'Admin access is required.');
    }
    const body = inviteStaffSchema.parse(request.body);
    const randomPassword = randomBytes(32).toString('base64url');
    const staff = await input.authRepository.inviteStaff({
      userId: randomUUID(),
      email: body.email,
      displayName: body.displayName,
      role: body.role,
      departmentCodes: body.departmentCodes,
      passwordHash: await hashPassword(randomPassword),
      actorUserId: context.id,
      requestId: request.requestId,
    });
    let passwordSetupEmailSent = false;
    try {
      passwordSetupEmailSent = await input.authService.requestPasswordReset(
        body.email,
        request.requestId,
      );
    } catch (error) {
      if (!(error instanceof HttpError) || error.code !== 'password_reset_unavailable') {
        throw error;
      }
    }
    response.status(201).json({
      staff,
      passwordSetupEmailSent,
      message: passwordSetupEmailSent
        ? 'The account was created and password setup instructions were emailed.'
        : 'The account was created. The staff member must use Forgot password to set a password.',
      persistent: true,
    });
  }));

  return router;
}
