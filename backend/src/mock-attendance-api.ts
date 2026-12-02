import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { AuthError, type AuthService, type AuthUser } from './auth-service.js';
import { MockAttendanceService } from './domain/mockAttendanceService.js';

type AuthenticatedRequest = Request & { authUser: AuthUser };
type TokenAuthenticator = Pick<AuthService, 'authenticate'>;

const scanSchema = z.object({
  barcode: z.string().trim().min(1).max(128),
}).strict();

const correctionSchema = z.object({
  status: z.enum(['yes', 'no']),
  reason: z.string().trim().min(5).max(1000),
}).strict();

function bearerToken(request: Request): string {
  const [scheme, token, extra] = (request.header('authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !token || extra) {
    throw new AuthError(401, 'invalid_session', 'Your session has expired. Sign in again.');
  }
  return token;
}

function asyncRoute(
  handler: (request: AuthenticatedRequest, response: Parameters<RequestHandler>[1]) => unknown,
): RequestHandler {
  return (request, response, next) => {
    try {
      Promise.resolve(handler(request as AuthenticatedRequest, response)).catch(next);
    } catch (error) {
      next(error);
    }
  };
}

function requireRoles(...roles: AuthUser['role'][]): RequestHandler {
  return (request, _response, next) => {
    const user = (request as AuthenticatedRequest).authUser;
    if (!roles.includes(user.role)) {
      next(new AuthError(403, 'forbidden', 'You are not authorized to manage attendance.'));
      return;
    }
    next();
  };
}

function departmentScope(user: AuthUser): string | undefined {
  if (user.role !== 'hod') return undefined;
  if (!user.departmentCode) {
    throw new AuthError(403, 'department_forbidden', 'A HOD department assignment is required for attendance access.');
  }
  return user.departmentCode;
}

function mapAttendanceError(error: unknown): never {
  if (!(error instanceof Error)) throw error;
  if (error.message.includes('HOD access')) {
    throw new AuthError(403, 'department_forbidden', error.message);
  }
  if (error.message.includes('already')) {
    throw new AuthError(409, 'attendance_conflict', error.message);
  }
  if (
    error.message.includes('not found') ||
    error.message.includes('Barcode does not match')
  ) {
    throw new AuthError(404, 'attendance_record_not_found', error.message);
  }
  throw new AuthError(400, 'invalid_attendance', error.message);
}

export function createMockAttendanceRouter(
  auth: TokenAuthenticator,
  service = new MockAttendanceService(),
): Router {
  const router = Router();
  router.use((request, _response, next) => {
    auth.authenticate(bearerToken(request)).then(
      (user) => {
        (request as AuthenticatedRequest).authUser = user;
        next();
      },
      next,
    );
  });

  router.get('/drives', requireRoles('admin', 'placement_dean', 'pcc', 'hod', 'principal'), asyncRoute(async (_request, response) => {
    response.json({ drives: service.listDrives(), source: 'mock_fixtures' });
  }));

  router.get('/drives/:driveId/attendance', requireRoles('admin', 'placement_dean', 'pcc', 'hod', 'principal'), asyncRoute(async (request, response) => {
    try {
      const department = departmentScope(request.authUser);
      response.json({
        records: service.list(z.string().parse(request.params.driveId), department),
        source: 'in_memory_mock_repository',
      });
    } catch (error) {
      mapAttendanceError(error);
    }
  }));

  router.post(
    '/drives/:driveId/attendance/scans',
    requireRoles('admin', 'placement_dean', 'pcc'),
    asyncRoute(async (request, response) => {
      const input = scanSchema.parse(request.body);
      try {
        response.status(201).json({
          record: service.scan(z.string().parse(request.params.driveId), input.barcode, request.authUser.id),
          source: 'in_memory_mock_repository',
        });
      } catch (error) {
        mapAttendanceError(error);
      }
    }),
  );

  router.patch(
    '/attendance/:recordId',
    requireRoles('admin', 'placement_dean', 'pcc', 'hod'),
    asyncRoute(async (request, response) => {
      const input = correctionSchema.parse(request.body);
      try {
        response.json({
          record: service.correct(
            z.string().parse(request.params.recordId),
            input.status,
            input.reason,
            request.authUser.id,
            departmentScope(request.authUser),
          ),
          source: 'in_memory_mock_repository',
        });
      } catch (error) {
        mapAttendanceError(error);
      }
    }),
  );

  router.get(
    '/drives/:driveId/attendance/export.xlsx',
    requireRoles('admin', 'placement_dean', 'pcc', 'hod'),
    asyncRoute(async (request, response) => {
      try {
        const department = departmentScope(request.authUser);
        response
          .status(200)
          .setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
          .setHeader('Content-Disposition', 'attachment; filename="mock-attendance.xlsx"')
          .setHeader('Cache-Control', 'no-store')
          .send(service.export(z.string().parse(request.params.driveId), department));
      } catch (error) {
        mapAttendanceError(error);
      }
    }),
  );

  return router;
}
