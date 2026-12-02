import { Router } from 'express';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config/env.js';
import { HttpError } from '../errors.js';
import { asyncRoute } from '../middleware/asyncRoute.js';
import { hashOpaqueToken } from './tokens.js';
import type { AuthRepository } from './types.js';
import type { StudentRegistrationService } from '../student-registration-service.js';
import { DEPARTMENTS } from './roles.js';

export type StudentRegistrationServicePort = Pick<
  StudentRegistrationService,
  'start' | 'getProgress' | 'verifyEmail' | 'verifyPhone' | 'resend'
>;

const startSchema = z.object({
  fullName: z.string().trim().min(1).max(160),
  usn: z.string().trim().regex(/^[A-Za-z0-9]{8,12}$/),
  personalEmail: z.string().trim().email().max(254),
  collegeEmail: z.string().trim().email().max(254),
  phone: z.string().trim()
    .transform(value => value.replace(/[\s()-]/g, ''))
    .pipe(z.string().regex(/^\+[1-9]\d{9,14}$/)),
  departmentCode: z.enum(DEPARTMENTS),
  degree: z.string().trim().min(1).max(120),
  batchYear: z.number().int().min(2000).max(2100),
  semester: z.number().int().min(1).max(12),
  password: z.string().min(12).max(128).regex(/[A-Za-z]/).regex(/\d/),
}).strict();

const verificationCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
}).strict();

const resendSchema = z.object({
  channel: z.enum(['email', 'phone']),
}).strict();

function createRateLimiter(input: {
  repository: AuthRepository;
  config: AppConfig;
}, scope: string, limit: number, windowMs: number): RequestHandler {
  return (request, response, next) => {
    if (!request.ip) {
      next(new HttpError(503, 'client_address_unavailable', 'Unable to process this request.'));
      return;
    }

    const bucketHash = hashOpaqueToken(
      `student-registration:${scope}:${request.ip}`,
      input.config.tokenHashSecret,
    );
    void input.repository.consumeRateLimit(
      bucketHash,
      limit,
      windowMs,
      new Date(),
    ).then(result => {
      if (!result.allowed) {
        response.setHeader('Retry-After', String(result.retryAfterSeconds));
        next(new HttpError(429, 'rate_limited', 'Too many registration requests. Try again later.'));
        return;
      }
      next();
    }).catch(next);
  };
}

export function createStudentRegistrationRouter(input: {
  service: StudentRegistrationServicePort;
  repository: AuthRepository;
  config: AppConfig;
}): Router {
  const router = Router();
  const startLimiter = createRateLimiter(input, 'start', 5, 60 * 60 * 1000);
  const verificationLimiter = createRateLimiter(input, 'verify', 20, 15 * 60 * 1000);
  const progressLimiter = createRateLimiter(input, 'progress', 60, 15 * 60 * 1000);

  router.post(
    '/auth/student-registrations',
    startLimiter,
    asyncRoute(async (request, response) => {
      const body = startSchema.parse(request.body);
      response.status(201).json(await input.service.start(body));
    }),
  );

  router.get(
    '/auth/student-registrations/:registrationId',
    progressLimiter,
    asyncRoute(async (request, response) => {
      const registrationId = z.string().uuid().parse(request.params.registrationId);
      response.status(200).json({
        verification: await input.service.getProgress(registrationId),
      });
    }),
  );

  router.post(
    '/auth/student-registrations/:registrationId/verify-email',
    verificationLimiter,
    asyncRoute(async (request, response) => {
      const registrationId = z.string().uuid().parse(request.params.registrationId);
      const { code } = verificationCodeSchema.parse(request.body);
      response.status(200).json({
        verification: await input.service.verifyEmail(registrationId, code),
      });
    }),
  );

  router.post(
    '/auth/student-registrations/:registrationId/verify-phone',
    verificationLimiter,
    asyncRoute(async (request, response) => {
      const registrationId = z.string().uuid().parse(request.params.registrationId);
      const { code } = verificationCodeSchema.parse(request.body);
      response.status(200).json({
        verification: await input.service.verifyPhone(registrationId, code),
      });
    }),
  );

  router.post(
    '/auth/student-registrations/:registrationId/resend',
    verificationLimiter,
    asyncRoute(async (request, response) => {
      const registrationId = z.string().uuid().parse(request.params.registrationId);
      const { channel } = resendSchema.parse(request.body);
      await input.service.resend(registrationId, channel);
      response.status(202).json({ sent: true });
    }),
  );

  return router;
}
