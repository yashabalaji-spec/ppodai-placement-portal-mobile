import 'dotenv/config';
import { createApp } from './app.js';
import { createResetEmailSender } from './auth/mailer.js';
import { AuthService } from './auth/service.js';
import { PgAuthRepository } from './auth/pgRepository.js';
import { loadConfig } from './config/env.js';
import { createPool } from './db/pool.js';
import type { StudentWorkflowRepository, StudentProfileRecord, DriveRecord } from './workflows/types.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config);
  const repository = new PgAuthRepository(pool);
  const authService = new AuthService(
    repository,
    config,
    createResetEmailSender(config),
  );
  const workflowProfiles = new Map<string, StudentProfileRecord>();
  const workflowRepository: StudentWorkflowRepository = {
    getProfile: async userId => workflowProfiles.get(userId) ?? null,
    upsertProfile: async profile => {
      workflowProfiles.set(profile.userId, profile);
      return profile;
    },
    listDrives: async (): Promise<DriveRecord[]> => [
      {
        id: '00000000-0000-4000-8000-000000000001',
        companyName: 'Amazon',
        roleTitle: 'SDE I',
        ctcLpa: 18,
        departments: ['CSE', 'ISE', 'AIML', 'AIDS'],
        minCgpa: 7.5,
        maxActiveBacklogs: 0,
        opensAt: '2026-11-20T09:00:00Z',
        closesAt: '2026-12-10T23:59:00Z',
        eligibleDepartments: ['CSE', 'ISE', 'AIML', 'AIDS'],
      },
    ],
    registerForDrive: async input => ({
      registered: !workflowProfiles.has(input.userId) ||
        (workflowProfiles.get(input.userId)?.cgpa ?? 0) >= 7.5,
      reason: workflowProfiles.has(input.userId) ? undefined : 'Profile is required.',
    }),
    submitCorrection: async () => ({ id: '00000000-0000-4000-8000-000000000002' }),
    updateNotificationPreferences: async () => undefined,
  };
  const app = createApp({ config, authService, repository, workflowRepository });
  const rateLimitCleanup = setInterval(async () => {
    try {
      await repository.pruneRateLimits(new Date(Date.now() - 24 * 60 * 60 * 1000));
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'rate_limit_cleanup_failed',
          errorType: error instanceof Error ? error.name : 'UnknownError',
        }),
      );
    }
  }, 6 * 60 * 60 * 1000);
  rateLimitCleanup.unref();
  const server = app.listen(config.port, '0.0.0.0', () => {
    console.info(JSON.stringify({ event: 'api_started', port: config.port }));
  });

  const shutdown = (signal: string) => {
    console.info(JSON.stringify({ event: 'api_shutdown_started', signal }));
    clearInterval(rateLimitCleanup);
    server.close(error => {
      if (error) {
        console.error(
          JSON.stringify({ event: 'api_shutdown_failed', errorType: error.name }),
        );
        process.exitCode = 1;
      }
      void pool.end();
    });
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch(error => {
  console.error(
    JSON.stringify({
      event: 'api_start_failed',
      errorType: error instanceof Error ? error.name : 'UnknownError',
      message: error instanceof Error ? error.message : 'Unknown failure',
    }),
  );
  process.exitCode = 1;
});
