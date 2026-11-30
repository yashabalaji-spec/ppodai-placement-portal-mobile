import { Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config/env.js';
import { HttpError } from '../errors.js';
import { asyncRoute } from '../middleware/asyncRoute.js';
import { createAuthenticate } from '../middleware/authenticate.js';
import { createAuthRateLimiters } from '../middleware/rateLimit.js';
import { canAccessDepartment } from './authorization.js';
import { DEPARTMENTS, normalizeDepartmentCode } from './roles.js';
import { AuthService } from './service.js';
import type { AuthRepository } from './types.js';

const loginSchema = z
  .object({
    identifier: z.string().trim().min(1).max(254),
    password: z.string().min(1).max(128),
    rememberMe: z.boolean().default(false),
  })
  .strict();

const refreshSchema = z
  .object({
    refreshToken: z.string().min(44).max(256),
  })
  .strict();

const logoutSchema = z
  .object({
    refreshToken: z.string().min(44).max(256).optional(),
  })
  .strict();

const resetRequestSchema = z
  .object({
    identifier: z.string().trim().min(1).max(254),
  })
  .strict();

const resetCompletionSchema = z
  .object({
    token: z.string().min(32).max(256),
    newPassword: z.string().min(12).max(128),
  })
  .strict();

export function createAuthRouter(input: {
  authService: AuthService;
  repository: AuthRepository;
  config: AppConfig;
}): Router {
  const router = Router();
  const authenticate = createAuthenticate(input.authService);
  const limiters = createAuthRateLimiters(input);

  router.post(
    '/auth/login',
    limiters.login,
    asyncRoute(async (request, response) => {
      const body = loginSchema.parse(request.body);
      const result = await input.authService.login(body, request.requestId);
      response.status(200).json(result);
    }),
  );

  router.post(
    '/auth/refresh',
    limiters.login,
    asyncRoute(async (request, response) => {
      const body = refreshSchema.parse(request.body);
      const result = await input.authService.refresh(body.refreshToken, request.requestId);
      response.status(200).json(result);
    }),
  );

  router.post(
    '/auth/logout',
    asyncRoute(async (request, response) => {
      const body = logoutSchema.parse(request.body ?? {});
      await input.authService.logout(body.refreshToken, request.requestId);
      response.status(204).end();
    }),
  );

  router.post(
    '/auth/password-reset/requests',
    limiters.reset,
    asyncRoute(async (request, response) => {
      const body = resetRequestSchema.parse(request.body);
      await input.authService.requestPasswordReset(body.identifier, request.requestId);
      response.status(202).json({
        message: 'If the account exists, password reset instructions will be sent.',
      });
    }),
  );

  router.post(
    '/auth/password-reset/completions',
    limiters.resetCompletion,
    asyncRoute(async (request, response) => {
      const body = resetCompletionSchema.parse(request.body);
      await input.authService.completePasswordReset(
        body.token,
        body.newPassword,
        request.requestId,
      );
      response.status(200).json({ message: 'Password reset. Sign in with your new password.' });
    }),
  );

  router.get('/me', authenticate, (request, response, next) => {
    try {
      if (!request.authContext) {
        throw new HttpError(401, 'authentication_required', 'Authentication is required.');
      }
      response.status(200).json({
        user: input.authService.publicUser(request.authContext),
      });
    } catch (error) {
      next(error);
    }
  });

  router.get(
    '/departments/:departmentCode',
    authenticate,
    asyncRoute(async (request, response) => {
      const context = request.authContext;
      if (!context) {
        throw new HttpError(401, 'authentication_required', 'Authentication is required.');
      }

      const requestedDepartmentCode = request.params.departmentCode;
      const departmentCode =
        typeof requestedDepartmentCode === 'string'
          ? normalizeDepartmentCode(requestedDepartmentCode)
          : undefined;
      if (!departmentCode || !DEPARTMENTS.includes(departmentCode)) {
        throw new HttpError(404, 'department_not_found', 'Department was not found.');
      }
      if (!canAccessDepartment(context, departmentCode)) {
        throw new HttpError(403, 'department_forbidden', 'You are not authorized for this department.');
      }

      const department = await input.repository.getDepartment(departmentCode);
      if (!department) {
        throw new HttpError(404, 'department_not_found', 'Department was not found.');
      }
      response.status(200).json({ department });
    }),
  );

  return router;
}
