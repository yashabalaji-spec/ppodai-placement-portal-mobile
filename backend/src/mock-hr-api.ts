import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { AuthError, type AuthService, type AuthUser } from './auth-service.js';
import { isValidAtsStage, MockHrService } from './domain/mockHrService.js';

type AuthenticatedRequest = Request & { authUser: AuthUser };

type TokenAuthenticator = Pick<AuthService, 'authenticate'>;

const jobSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(1).max(10000),
  requiredSkills: z.array(z.string().trim().min(1).max(80)).max(50),
  minimumCgpa: z.number().min(0).max(10),
}).strict();

const evaluationSchema = z.object({
  jobDescriptionId: z.string().uuid(),
}).strict();

const stageSchema = z.object({
  stage: z.string().refine(isValidAtsStage),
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

export function createMockHrRouter(
  auth: TokenAuthenticator,
  service = new MockHrService(),
): Router {
  const router = Router();
  router.use((request, _response, next) => {
    auth.authenticate(bearerToken(request)).then(
      (user) => {
        if (user.role !== 'hr') {
          next(new AuthError(403, 'forbidden', 'Only authorized HR accounts can access candidate evaluation data.'));
          return;
        }
        (request as AuthenticatedRequest).authUser = user;
        next();
      },
      next,
    );
  });

  router.get('/candidates', asyncRoute(async (_request, response) => {
    response.json({ candidates: service.listCandidates(), source: 'mock_fixtures' });
  }));

  router.get('/jobs', asyncRoute(async (_request, response) => {
    response.json({ jobs: service.listJobs(), source: 'in_memory_mock_repository' });
  }));

  router.post('/jobs', asyncRoute(async (request, response) => {
    const input = jobSchema.parse(request.body);
    response.status(201).json({
      job: service.createJob(input, request.authUser.id),
      source: 'in_memory_mock_repository',
    });
  }));

  router.post('/candidates/:candidateId/evaluations', asyncRoute(async (request, response) => {
    const input = evaluationSchema.parse(request.body);
    try {
      response.status(201).json({
        evaluation: service.evaluate(
          z.string().parse(request.params.candidateId),
          input.jobDescriptionId,
          request.authUser.id,
        ),
        source: 'deterministic_mock_rules',
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('not found')) {
        throw new AuthError(404, 'mock_record_not_found', error.message);
      }
      throw error;
    }
  }));

  router.patch('/candidates/:candidateId/stage', asyncRoute(async (request, response) => {
    const input = stageSchema.parse(request.body);
    try {
      response.json({
        candidate: service.transition(
          z.string().parse(request.params.candidateId),
          input.stage,
          request.authUser.id,
        ),
        source: 'in_memory_mock_repository',
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('not found')) {
        throw new AuthError(404, 'mock_record_not_found', error.message);
      }
      if (
        error instanceof Error &&
        (error.message.startsWith('Cannot move') || error.message.startsWith('Cannot mark'))
      ) {
        throw new AuthError(409, 'invalid_ats_transition', error.message);
      }
      throw error;
    }
  }));

  router.get('/exports/evaluations.xlsx', asyncRoute(async (_request, response) => {
    response
      .status(200)
      .setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .setHeader('Content-Disposition', 'attachment; filename="mock-hr-evaluations.xlsx"')
      .setHeader('Cache-Control', 'no-store')
      .send(service.exportEvaluations());
  }));

  return router;
}
