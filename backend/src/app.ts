import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config/env.js';
import { createAuthRouter } from './auth/routes.js';
import { createAdminRouter } from './auth/adminRoutes.js';
import { AuthService } from './auth/service.js';
import type { AuthRepository } from './auth/types.js';
import { HttpError } from './errors.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { requestContext } from './middleware/requestContext.js';
import { asyncRoute } from './middleware/asyncRoute.js';
import { createWorkflowRouter } from './workflows/routes.js';
import type { StudentWorkflowRepository } from './workflows/types.js';
import { createHrRouter } from './hr/routes.js';
import type { HrServicePort } from './hr/service.js';
import {
  createStudentRegistrationRouter,
  type StudentRegistrationServicePort,
} from './auth/studentRegistrationRoutes.js';

export function createApp(input: {
  config: AppConfig;
  authService: AuthService;
  repository: AuthRepository;
  workflowRepository: StudentWorkflowRepository;
  studentRegistrationService?: StudentRegistrationServicePort;
  hrService?: HrServicePort;
}): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', input.config.trustProxy);

  app.use(requestContext);
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || input.config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new HttpError(403, 'origin_forbidden', 'Origin is not allowed.'));
      },
      credentials: false,
    }),
  );
  app.use(express.json({ limit: '64kb' }));

  app.get(
    '/api/v1/health',
    asyncRoute(async (_request, response) => {
      try {
        await input.repository.ping();
        response.status(200).json({ status: 'ok' });
      } catch {
        throw new HttpError(503, 'database_unavailable', 'Service is temporarily unavailable.');
      }
    }),
  );

  app.use(
    '/api/v1',
    createAuthRouter({
      authService: input.authService,
      repository: input.repository,
      config: input.config,
    }),
  );
  if (input.studentRegistrationService) {
    app.use(
      '/api/v1',
      createStudentRegistrationRouter({
        service: input.studentRegistrationService,
        repository: input.repository,
        config: input.config,
      }),
    );
  }
  app.use(
    '/api/v1',
    createAdminRouter({
      authService: input.authService,
      authRepository: input.repository,
    }),
  );
  app.use(
    '/api/v1',
    createWorkflowRouter({
      authService: input.authService,
      authRepository: input.repository,
      workflowRepository: input.workflowRepository,
    }),
  );
  app.use('/api/v1/hr', createHrRouter(input.authService, input.hrService));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
