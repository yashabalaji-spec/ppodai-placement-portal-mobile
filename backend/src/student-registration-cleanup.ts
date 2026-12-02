import type { Pool } from 'pg';

const CLEANUP_INTERVAL_MS = 60_000;

function waitForNextCleanup(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, CLEANUP_INTERVAL_MS);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function runStudentRegistrationCleanupWorker(
  pool: Pool,
  signal: AbortSignal,
): Promise<void> {
  while (!signal.aborted) {
    await pool.query(
      `DELETE FROM student_registration_requests
       WHERE request_expires_at <= NOW()`,
    );
    await pool.query(
      `DELETE FROM student_registration_delivery_limits
       WHERE last_sent_at <= NOW() - INTERVAL '1 day'`,
    );
    await waitForNextCleanup(signal);
  }
}
