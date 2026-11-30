import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { loadConfig } from '../config/env.js';
import { hashPassword } from '../auth/password.js';
import { createPool } from '../db/pool.js';

const adminInputSchema = z.object({
  identifier: z.string().trim().min(2).max(254),
  email: z.string().trim().email().max(254),
  displayName: z.string().trim().min(2).max(120),
  password: z.string().min(14).max(128),
});

async function main(): Promise<void> {
  const parsed = adminInputSchema.safeParse({
    identifier: process.env.BOOTSTRAP_ADMIN_IDENTIFIER,
    email: process.env.BOOTSTRAP_ADMIN_EMAIL,
    displayName: process.env.BOOTSTRAP_ADMIN_NAME,
    password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
  });
  if (!parsed.success) {
    throw new Error(
      'Set BOOTSTRAP_ADMIN_IDENTIFIER, BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME and a password of 14-128 characters.',
    );
  }

  const config = loadConfig();
  const pool = createPool(config);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [744120026]);
    const existing = await client.query(
      `SELECT 1
       FROM user_role_assignments
       WHERE role_code = 'admin'
       LIMIT 1`,
    );
    if (existing.rowCount) {
      throw new Error('An Admin account already exists; bootstrap is no longer available.');
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const userId = randomUUID();
    const assignmentId = randomUUID();
    await client.query(
      `INSERT INTO users (id, identifier, email, display_name)
       VALUES ($1, $2, $3, $4)`,
      [
        userId,
        parsed.data.identifier,
        parsed.data.email,
        parsed.data.displayName,
      ],
    );
    await client.query(
      `INSERT INTO user_credentials (user_id, password_hash)
       VALUES ($1, $2)`,
      [userId, passwordHash],
    );
    await client.query(
      `INSERT INTO user_role_assignments (id, user_id, role_code)
       VALUES ($1, $2, 'admin')`,
      [assignmentId, userId],
    );
    await client.query(
      `INSERT INTO auth_audit_events (id, user_id, event_type, request_id, metadata)
       VALUES ($1, $2, 'admin_bootstrapped', $3, '{}'::jsonb)`,
      [randomUUID(), userId, randomUUID()],
    );
    await client.query('COMMIT');
    console.info('Initial Admin account created.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
    delete process.env.BOOTSTRAP_ADMIN_PASSWORD;
  }
}

main().catch(error => {
  console.error(
    JSON.stringify({
      event: 'admin_bootstrap_failed',
      errorType: error instanceof Error ? error.name : 'UnknownError',
      message: error instanceof Error ? error.message : 'Unknown failure',
    }),
  );
  process.exitCode = 1;
});
