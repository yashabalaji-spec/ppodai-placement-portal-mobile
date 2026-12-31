import 'dotenv/config';
import { createApp } from './app.js';
import {
  createResetEmailSender,
  createStudentEmailOtpSender,
  createSmtpTransport,
} from './auth/mailer.js';
import { AuthService } from './auth/service.js';
import { PgAuthRepository } from './auth/pgRepository.js';
import { loadConfig } from './config/env.js';
import { createPool } from './db/pool.js';
import { PgStudentWorkflowRepository } from './workflows/pgRepository.js';
import type { StudentWorkflowRepository } from './workflows/types.js';
import { HttpError } from './errors.js';
import {
  MockSmsOtpProvider,
  Msg91OtpProvider,
} from './domain/smsOtpProvider.js';
import type { SmsOtpProvider } from './domain/smsOtpProvider.js';
import { StudentRegistrationService } from './student-registration-service.js';
import { runStudentRegistrationCleanupWorker } from './student-registration-cleanup.js';
import { createHrMongoConnection } from './hr/mongo.js';
import { MongoHrRepository } from './hr/mongoRepository.js';
import { PgCandidateSnapshotRepository } from './hr/pgCandidateSnapshotRepository.js';
import { HrService } from './hr/service.js';
import { startNotificationWorker } from './notification-worker.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config);
  const repository = new PgAuthRepository(pool);
  const smtpTransport = createSmtpTransport(config);
  const authService = new AuthService(
    repository,
    config,
    createResetEmailSender(config, smtpTransport),
  );
  const workflowRepository: StudentWorkflowRepository = new PgStudentWorkflowRepository(pool);
  const hrMongo = config.hrMongo ? createHrMongoConnection(config.hrMongo) : undefined;
  const hrService = hrMongo
    ? new HrService(
        new MongoHrRepository(hrMongo.getContext),
        new PgCandidateSnapshotRepository(pool),
      )
    : undefined;
  let smsOtpProvider: SmsOtpProvider = new MockSmsOtpProvider();
  if (config.smsOtpProvider === 'msg91') {
    if (!config.msg91AuthKey || !config.msg91OtpTemplateId) {
      throw new Error('MSG91 OTP configuration is incomplete.');
    }
    smsOtpProvider = new Msg91OtpProvider(
      config.msg91AuthKey,
      config.msg91OtpTemplateId,
    );
  }
  const studentEmailOtpSender = createStudentEmailOtpSender(config, smtpTransport);
  const studentRegistrationService = config.studentRegistrationOtpHmacKey
    ? new StudentRegistrationService(
        pool,
        smsOtpProvider,
        config.studentRegistrationOtpHmacKey,
        config.studentCollegeEmailDomains,
        studentEmailOtpSender ?? (async () => {
          throw new HttpError(
            503,
            'email_provider_unavailable',
            'Student email verification delivery is not configured.',
          );
        }),
      )
    : undefined;
  const app = createApp({
    config,
    authService,
    repository,
    workflowRepository,
    ...(hrService ? { hrService } : {}),
    ...(studentRegistrationService ? { studentRegistrationService } : {}),
  });
  const registrationCleanupController = new AbortController();
  const backgroundTasks: Promise<void>[] = [];
  if (studentRegistrationService) {
    backgroundTasks.push(runStudentRegistrationCleanupWorker(
      pool,
      registrationCleanupController.signal,
    ).catch(error => {
      console.error(JSON.stringify({
        event: 'student_registration_cleanup_failed',
        errorType: error instanceof Error ? error.name : 'UnknownError',
      }));
    }));
  }
  const notificationWorker = startNotificationWorker(
    pool,
    smtpTransport,
    config.smtp?.from,
  );
  if (notificationWorker) backgroundTasks.push(notificationWorker.completion);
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
    registrationCleanupController.abort();
    const stopNotificationWorker = notificationWorker?.stop() ?? Promise.resolve();
    clearInterval(rateLimitCleanup);
    server.close(error => {
      if (error) {
        console.error(
          JSON.stringify({ event: 'api_shutdown_failed', errorType: error.name }),
        );
        process.exitCode = 1;
      }
      void (async () => {
        await stopNotificationWorker;
        await Promise.all(backgroundTasks);
        smtpTransport?.close();
        await Promise.all([
          pool.end(),
          hrMongo?.close() ?? Promise.resolve(),
        ]);
      })().catch(cleanupError => {
        console.error(JSON.stringify({
          event: 'api_shutdown_cleanup_failed',
          errorType: cleanupError instanceof Error ? cleanupError.name : 'UnknownError',
        }));
        process.exitCode = 1;
      });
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
