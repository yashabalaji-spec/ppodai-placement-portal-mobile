import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { PoolClient } from 'pg';
import { hashPassword } from '../auth/password.js';
import { loadConfig } from '../config/env.js';
import { createPool } from '../db/pool.js';
import {
  DEMO_ROSTER_COUNT,
  assertDemoSeedTarget,
  assertExistingStudentMappingsAgree,
  existingAccountMatches,
  parseDemoRoster,
  resolveDemoAccounts,
} from './demoUserSeeder.js';
import type {
  ExistingDemoAccount,
  ResolvedDemoAccount,
} from './demoUserSeeder.js';

type SeedSummary = {
  created: string[];
  alreadyExisting: string[];
  skipped: Array<{ loginId: string; reason: string }>;
  failed: Array<{ loginId: string; reason: string }>;
  verificationFailures: string[];
  wouldCreate: string[];
};

type ExistingUserRow = {
  id: string;
  display_name: string;
  account_status: string;
};

type AccountDisposition =
  | { kind: 'created' }
  | { kind: 'already-existing' }
  | { kind: 'would-create' }
  | { kind: 'skipped'; reason: string };

function safeDatabaseError(error: unknown): string {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof error.code === 'string' &&
    /^[A-Z0-9]{5}$/.test(error.code)
  ) {
    return `database operation failed (${error.code})`;
  }
  return 'account operation failed';
}

function assertSupportedArguments(arguments_: string[]): boolean {
  if (arguments_.length === 0) return false;
  if (arguments_.length === 1 && arguments_[0] === '--execute') return true;
  throw new Error('Use no arguments for a read-only preview or --execute to write accounts.');
}

async function verifyConnectedDatabase(
  client: PoolClient,
  expectedDatabase: string,
  execute: boolean,
): Promise<void> {
  const result = await client.query<{
    database_name: string;
    in_recovery: boolean;
    transaction_read_only: string;
  }>(`
    SELECT
      current_database() AS database_name,
      pg_is_in_recovery() AS in_recovery,
      current_setting('transaction_read_only') AS transaction_read_only
  `);
  const row = result.rows[0];
  if (
    !row ||
    row.database_name !== expectedDatabase ||
    row.in_recovery ||
    row.transaction_read_only !== (execute ? 'off' : 'on')
  ) {
    throw new Error('Connected PostgreSQL target failed the development database check.');
  }
}

async function loadDatabaseCatalog(client: PoolClient): Promise<{
  departmentCodes: string[];
  roleCodes: string[];
  studentMappings: Array<{ usn: string; departmentCode: string }>;
}> {
  const [departments, roles, studentProfiles] = await Promise.all([
    client.query<{ code: string }>('SELECT code FROM departments ORDER BY code'),
    client.query<{ code: string }>('SELECT code FROM roles ORDER BY code'),
    client.query<{ usn: string; department_code: string }>(
      `SELECT usn, department_code
       FROM student_profiles
       WHERE UPPER(BTRIM(usn)) ~ '^1GA[0-9]{2}[A-Z]{2,4}[0-9]{3}$'`,
    ),
  ]);

  return {
    departmentCodes: departments.rows.map(row => row.code),
    roleCodes: roles.rows.map(row => row.code),
    studentMappings: studentProfiles.rows.map(row => ({
      usn: row.usn,
      departmentCode: row.department_code,
    })),
  };
}

async function readExistingAccount(
  client: PoolClient,
  loginId: string,
  lockForUpdate: boolean,
): Promise<ExistingDemoAccount | null> {
  const userResult = await client.query<ExistingUserRow>(
    `SELECT id, display_name, account_status
     FROM users
     WHERE LOWER(identifier) = LOWER($1)
     ${lockForUpdate ? 'FOR UPDATE' : ''}`,
    [loginId],
  );
  const user = userResult.rows[0];
  if (!user) return null;

  const [credentialResult, assignmentResult, profileResult] = await Promise.all([
    client.query('SELECT 1 FROM user_credentials WHERE user_id = $1', [user.id]),
    client.query<{ role_code: string; department_codes: string[] }>(
      `SELECT
         assignment.role_code,
         COALESCE(
           array_agg(scope.department_code ORDER BY scope.department_code)
             FILTER (WHERE scope.department_code IS NOT NULL),
           ARRAY[]::TEXT[]
         ) AS department_codes
       FROM user_role_assignments assignment
       LEFT JOIN user_role_departments scope ON scope.assignment_id = assignment.id
       WHERE assignment.user_id = $1
       GROUP BY assignment.id
       LIMIT 1`,
      [user.id],
    ),
    client.query<{
      usn: string;
      full_name: string;
      department_code: string;
      batch: string;
      admission_year: number;
    }>(
      `SELECT usn, full_name, department_code, batch, admission_year
       FROM student_profiles
       WHERE user_id = $1`,
      [user.id],
    ),
  ]);

  const assignment = assignmentResult.rows[0];
  const profile = profileResult.rows[0];
  return {
    displayName: user.display_name,
    accountStatus: user.account_status,
    hasCredential: Boolean(credentialResult.rowCount),
    roleCode: assignment?.role_code ?? null,
    departmentCodes: assignment?.department_codes ?? [],
    studentProfile: profile
      ? {
          usn: profile.usn,
          fullName: profile.full_name,
          departmentCode: profile.department_code,
          batch: profile.batch,
          admissionYear: Number(profile.admission_year),
        }
      : null,
  };
}

async function adminAccountExists(client: PoolClient): Promise<boolean> {
  const result = await client.query(
    `SELECT 1 FROM user_role_assignments
     WHERE role_code = 'admin'
     LIMIT 1`,
  );
  return Boolean(result.rowCount);
}

async function insertDemoAccount(
  client: PoolClient,
  account: ResolvedDemoAccount,
  passwordHash: string,
): Promise<void> {
  const userId = randomUUID();
  const assignmentId = randomUUID();

  await client.query(
    `INSERT INTO users (id, identifier, email, display_name, account_status)
     VALUES ($1, $2, NULL, $3, 'active')`,
    [userId, account.loginId, account.name],
  );
  await client.query(
    `INSERT INTO user_credentials (user_id, password_hash)
     VALUES ($1, $2)`,
    [userId, passwordHash],
  );
  await client.query(
    `INSERT INTO user_role_assignments (id, user_id, role_code, assigned_by)
     VALUES ($1, $2, $3, NULL)`,
    [assignmentId, userId, account.role],
  );

  for (const departmentCode of account.departmentCodes) {
    await client.query(
      `INSERT INTO user_role_departments (assignment_id, department_code)
       VALUES ($1, $2)`,
      [assignmentId, departmentCode],
    );
  }

  if (account.studentProfile) {
    await client.query(
      `INSERT INTO student_profiles (
         user_id, usn, full_name, department_code, batch, admission_year
       )
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        userId,
        account.studentProfile.usn,
        account.name,
        account.studentProfile.departmentCode,
        account.studentProfile.batch,
        account.studentProfile.admissionYear,
      ],
    );
  }

  await client.query(
    `INSERT INTO auth_audit_events (id, user_id, event_type, request_id, metadata)
     VALUES ($1, $2, 'demo_account_seeded', $3, $4::jsonb)`,
    [
      randomUUID(),
      userId,
      randomUUID(),
      JSON.stringify({
        role: account.role,
        departmentCodes: account.departmentCodes,
      }),
    ],
  );
}

function printSummary(summary: SeedSummary, execute: boolean): void {
  console.info(execute ? 'Demo account seed summary:' : 'Demo account preview:');
  console.info(`Created: ${summary.created.length}`);
  console.info(`Already existing: ${summary.alreadyExisting.length}`);
  console.info(`Skipped: ${summary.skipped.length}`);
  console.info(`Failed: ${summary.failed.length}`);
  console.info(`Verification failures: ${summary.verificationFailures.length}`);
  if (!execute) console.info(`Would create: ${summary.wouldCreate.length}`);

  for (const [label, accounts] of [
    ['Created', summary.created],
    ['Already existing', summary.alreadyExisting],
    ['Would create', summary.wouldCreate],
  ] as const) {
    if (accounts.length > 0) console.info(`${label} LoginIDs: ${accounts.join(', ')}`);
  }
  for (const [label, accounts] of [
    ['Skipped', summary.skipped],
    ['Failed', summary.failed],
  ] as const) {
    for (const account of accounts) {
      console.info(`${label}: ${account.loginId} (${account.reason})`);
    }
  }
  for (const loginId of summary.verificationFailures) {
    console.info(`Verification failed: ${loginId}`);
  }
}

async function main(): Promise<boolean> {
  const execute = assertSupportedArguments(process.argv.slice(2));
  const config = loadConfig();
  const allowedDatabase = process.env.DEMO_SEED_ALLOWED_DATABASE_NAME;
  if (!allowedDatabase) {
    throw new Error('Demo seeding requires an explicit development database name allowlist.');
  }
  assertDemoSeedTarget({
    databaseUrl: config.databaseUrl,
    nodeEnv: process.env.NODE_ENV,
    databaseSsl: config.databaseSsl,
    branch: process.env.DEMO_SEED_BRANCH,
    allowedHost: process.env.DEMO_SEED_ALLOWED_DATABASE_HOST,
    allowedDatabase,
  });

  const rosterPath = fileURLToPath(
    new URL('../../.demo-users.local.json', import.meta.url),
  );
  const roster = parseDemoRoster(
    await readFile(rosterPath, 'utf8'),
    DEMO_ROSTER_COUNT,
  );
  const passwordHashes = execute
    ? new Map(
        await Promise.all(
          roster.map(async account => [
            account.loginId,
            await hashPassword(account.password),
          ] as const),
        ),
      )
    : new Map<string, string>();
  const pool = createPool(config);
  const summary: SeedSummary = {
    created: [],
    alreadyExisting: [],
    skipped: [],
    failed: [],
    verificationFailures: [],
    wouldCreate: [],
  };
  let transactionStarted = false;

  try {
    const client = await pool.connect();
    try {
      await client.query(execute ? 'BEGIN' : 'BEGIN READ ONLY');
      transactionStarted = true;
      await verifyConnectedDatabase(client, allowedDatabase, execute);

      if (execute) {
        await client.query('SELECT pg_advisory_xact_lock($1)', [744120027]);
      }

      const catalog = await loadDatabaseCatalog(client);
      const missingRoles = [...new Set(roster.map(record => record.role))].filter(
        role => !catalog.roleCodes.includes(role),
      );
      if (missingRoles.length > 0) {
        throw new Error('One or more roster roles are not present in the database.');
      }

      const accounts = resolveDemoAccounts(roster, catalog.departmentCodes);
      assertExistingStudentMappingsAgree(accounts, catalog.studentMappings);
      const hasAdmin = await adminAccountExists(client);

      for (const [index, account] of accounts.entries()) {
        const savepoint = `demo_account_${index + 1}`;
        await client.query(`SAVEPOINT ${savepoint}`);
        try {
          let disposition: AccountDisposition;
          const existing = await readExistingAccount(
            client,
            account.loginId,
            execute,
          );
          if (existing) {
            if (existingAccountMatches(account, existing)) {
              disposition = { kind: 'already-existing' };
            } else {
              disposition = {
                kind: 'skipped',
                reason: 'existing account data or role assignment differs',
              };
            }
          } else if (account.role === 'admin' && hasAdmin) {
            disposition = {
              kind: 'skipped',
              reason: 'an Admin account already exists and will not be replaced',
            };
          } else if (execute) {
            const passwordHash = passwordHashes.get(account.loginId);
            if (!passwordHash) {
              throw new Error('Validated account password hash is unavailable.');
            }
            await insertDemoAccount(client, account, passwordHash);
            const inserted = await readExistingAccount(
              client,
              account.loginId,
              false,
            );
            if (!inserted || !existingAccountMatches(account, inserted)) {
              throw new Error('Inserted account failed immediate verification.');
            }
            disposition = { kind: 'created' };
          } else {
            disposition = { kind: 'would-create' };
          }
          await client.query(`RELEASE SAVEPOINT ${savepoint}`);
          if (disposition.kind === 'created') {
            summary.created.push(account.loginId);
          } else if (disposition.kind === 'already-existing') {
            summary.alreadyExisting.push(account.loginId);
          } else if (disposition.kind === 'would-create') {
            summary.wouldCreate.push(account.loginId);
          } else {
            summary.skipped.push({
              loginId: account.loginId,
              reason: disposition.reason,
            });
          }
        } catch (error) {
          await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
          await client.query(`RELEASE SAVEPOINT ${savepoint}`);
          summary.failed.push({
            loginId: account.loginId,
            reason: safeDatabaseError(error),
          });
        }
      }

      if (execute) {
        for (const account of accounts) {
          const actual = await readExistingAccount(client, account.loginId, false);
          if (!actual || !existingAccountMatches(account, actual)) {
            summary.verificationFailures.push(account.loginId);
          }
        }
      }

      await client.query('COMMIT');
      transactionStarted = false;
    } catch (error) {
      if (transactionStarted) await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }

  printSummary(summary, execute);
  return (
    summary.failed.length > 0 ||
    summary.verificationFailures.length > 0 ||
    summary.skipped.length > 0
  );
}

main()
  .then(hasFailures => {
    if (hasFailures) process.exitCode = 1;
  })
  .catch(error => {
    const message =
      error instanceof Error &&
      /^(Demo seeding|Demo roster|One or more|Existing student records|Department mapping|Cannot derive)/.test(
        error.message,
      )
        ? error.message
        : 'Demo seeding failed. No password or password hash was logged.';
    console.error(
      JSON.stringify({
        event: 'demo_seed_failed',
        message,
        errorType: error instanceof Error ? error.name : 'UnknownError',
      }),
    );
    process.exitCode = 1;
  });
