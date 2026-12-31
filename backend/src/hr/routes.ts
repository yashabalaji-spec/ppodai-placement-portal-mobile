import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import { AuthService } from '../auth/service.js';
import type { AuthContext } from '../auth/types.js';
import { HttpError } from '../errors.js';
import { ATS_STAGES } from './types.js';
import { isAtsStage } from './policy.js';
import type { HrServicePort } from './service.js';

type AuthenticatedHrRequest = Request & { authContext: AuthContext };

const jobSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(1).max(10000),
  requiredSkills: z.array(z.string().trim().min(1).max(80)).max(50),
  minimumCgpa: z.number().min(0).max(10),
}).strict();

const candidateSchema = z.object({
  studentUserId: z.string().uuid(),
}).strict();

const evaluationSchema = z.object({
  jobDescriptionId: z.string().regex(/^[a-f\d]{24}$/i),
}).strict();

const stageSchema = z.object({
  stage: z.enum(ATS_STAGES),
}).strict();

const jobStatusSchema = z.object({
  status: z.enum(['active', 'closed']),
}).strict();

const reportSchema = z.object({
  title: z.string().trim().min(2).max(160),
}).strict();

const candidateIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

function bearerToken(request: Request): string {
  const [scheme, token, extra] = (request.header('authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !token || extra) {
    throw new HttpError(401, 'authentication_required', 'Authentication is required.');
  }
  return token;
}

function asyncRoute(
  handler: (request: AuthenticatedHrRequest, response: Response) => Promise<void>,
): RequestHandler {
  return (request, response, next) => {
    Promise.resolve(handler(request as AuthenticatedHrRequest, response)).catch(next);
  };
}

function requireService(service: HrServicePort | undefined): HrServicePort {
  if (!service) {
    throw new HttpError(
      503,
      'hr_database_not_configured',
      'HR data is not configured on this service.',
    );
  }
  return service;
}

type TokenAuthenticator = Pick<AuthService, 'authenticate'>;

export function createHrRouter(authService: TokenAuthenticator, service?: HrServicePort): Router {
  const router = Router();

  router.use((request, _response, next) => {
    if (
      request.method === 'GET' &&
      /^\/exports\/evaluations\.xlsx\/download\/[A-Za-z0-9_-]{43}$/.test(request.path)
    ) {
      next();
      return;
    }
    let token: string;
    try {
      token = bearerToken(request);
    } catch (error) {
      next(error);
      return;
    }
    authService.authenticate(token).then(context => {
      if (context.role !== 'hr') {
        next(new HttpError(
          403,
          'forbidden',
          'Only authorized HR accounts can access candidate evaluation data.',
        ));
        return;
      }
      (request as AuthenticatedHrRequest).authContext = context;
      next();
    }, next);
  });

  router.get('/candidate-sources', asyncRoute(async (request, response) => {
    const query = z.object({ search: z.string().trim().max(100).optional() }).parse(request.query);
    const students = await requireService(service).listCandidateSources(query.search ?? '');
    response.setHeader('Cache-Control', 'no-store');
    response.status(200).json({ students, source: 'postgresql' });
  }));

  router.post('/candidates', asyncRoute(async (request, response) => {
    const input = candidateSchema.parse(request.body);
    const candidate = await requireService(service).createCandidate(
      input.studentUserId,
      request.authContext.id,
    );
    response.status(201).json({ candidate, source: 'mongodb' });
  }));

  router.get('/candidates', asyncRoute(async (_request, response) => {
    const candidates = await requireService(service).listCandidates();
    response.setHeader('Cache-Control', 'no-store');
    response.status(200).json({ candidates, source: 'mongodb' });
  }));

  router.get('/jobs', asyncRoute(async (_request, response) => {
    const jobs = await requireService(service).listJobs();
    response.status(200).json({ jobs, source: 'mongodb' });
  }));

  router.post('/jobs', asyncRoute(async (request, response) => {
    const input = jobSchema.parse(request.body);
    const job = await requireService(service).createJob(input, request.authContext.id);
    response.status(201).json({ job, source: 'mongodb' });
  }));

  router.patch('/jobs/:jobId/status', asyncRoute(async (request, response) => {
    const jobId = candidateIdSchema.parse(request.params.jobId);
    const input = jobStatusSchema.parse(request.body);
    const job = await requireService(service).updateJobStatus(jobId, input.status);
    response.status(200).json({ job, source: 'mongodb' });
  }));

  router.post('/candidates/:candidateId/evaluations', asyncRoute(async (request, response) => {
    const candidateId = candidateIdSchema.parse(request.params.candidateId);
    const input = evaluationSchema.parse(request.body);
    const evaluation = await requireService(service).evaluateCandidate(
      candidateId,
      input.jobDescriptionId,
      request.authContext.id,
    );
    response.status(201).json({ evaluation, source: 'mongodb' });
  }));

  router.patch('/candidates/:candidateId/stage', asyncRoute(async (request, response) => {
    const candidateId = candidateIdSchema.parse(request.params.candidateId);
    const input = stageSchema.parse(request.body);
    if (!isAtsStage(input.stage)) {
      throw new HttpError(400, 'invalid_ats_stage', 'The requested ATS stage is invalid.');
    }
    const candidate = await requireService(service).transitionCandidate(
      candidateId,
      input.stage,
      request.authContext.id,
    );
    response.status(200).json({ candidate, source: 'mongodb' });
  }));

  router.get('/screening-reports', asyncRoute(async (_request, response) => {
    const reports = await requireService(service).listReports();
    response.setHeader('Cache-Control', 'no-store');
    response.status(200).json({ reports, source: 'mongodb' });
  }));

  router.post('/screening-reports', asyncRoute(async (request, response) => {
    const input = reportSchema.parse(request.body);
    const report = await requireService(service).createReport(input, request.authContext.id);
    response.status(201).json({ report, source: 'mongodb' });
  }));

  router.get('/exports/evaluations.xlsx', asyncRoute(async (_request, response) => {
    const workbook = await requireService(service).exportEvaluations();
    response
      .status(200)
      .setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .setHeader('Content-Disposition', 'attachment; filename="hr-evaluations.xlsx"')
      .setHeader('Cache-Control', 'no-store')
      .send(workbook);
  }));

  router.post('/exports/evaluations.xlsx/link', asyncRoute(async (request, response) => {
    const link = await requireService(service).createEvaluationExportLink(
      request.authContext.id,
    );
    response.setHeader('Cache-Control', 'no-store');
    response.status(201).json(link);
  }));

  router.get('/exports/evaluations.xlsx/download/:token', asyncRoute(async (request, response) => {
    const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
      .safeParse(request.params.token);
    if (!token.success || !await requireService(service)
      .consumeEvaluationExportLink(token.data)) {
      throw new HttpError(410, 'download_link_expired', 'This export link is invalid or expired.');
    }
    const workbook = await requireService(service).exportEvaluations();
    response
      .status(200)
      .setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .setHeader('Content-Disposition', 'attachment; filename="hr-evaluations.xlsx"')
      .setHeader('Cache-Control', 'no-store')
      .send(workbook);
  }));

  return router;
}
