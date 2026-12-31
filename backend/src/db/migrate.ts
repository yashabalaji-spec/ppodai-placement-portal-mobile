import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';
import { loadConfig } from '../config/env.js';
import { assertDemoSeedTarget } from '../scripts/demoUserSeeder.js';
import { createPool } from './pool.js';

type Migration = {
  name: string;
  checksum: string;
  sql: string;
};

async function loadMigrations(): Promise<Migration[]> {
  const directory = fileURLToPath(new URL('./migrations/', import.meta.url));
  const names = (await readdir(directory))
    .filter(name => /^\d{3}_[a-z0-9_]+\.sql$/i.test(name))
    .sort();

  return Promise.all(
    names.map(async name => {
      const sql = await readFile(new URL(`./migrations/${name}`, import.meta.url), 'utf8');
      return {
        name,
        checksum: createHash('sha256').update(sql).digest('hex'),
        sql,
      };
    }),
  );
}

async function ensureMigrationTable(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      migration_name TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

async function reportStatus(pool: Pool, migrations: Migration[]): Promise<void> {
  const table = await pool.query<{ table_name: string | null }>(
    "SELECT to_regclass('public.schema_migrations') AS table_name",
  );
  if (!table.rows[0]?.table_name) {
    for (const migration of migrations) {
      console.log(`PENDING ${migration.name}`);
    }
    return;
  }
  const result = await pool.query(
    'SELECT migration_name, checksum FROM schema_migrations ORDER BY migration_name',
  );
  const applied = new Map<string, string>(
    result.rows.map(row => [row.migration_name as string, row.checksum as string]),
  );

  if (migrations.length === 0) {
    console.log('No migration files found.');
    return;
  }

  for (const migration of migrations) {
    const currentChecksum = applied.get(migration.name);
    const status =
      currentChecksum === undefined
        ? 'PENDING'
        : currentChecksum === migration.checksum
          ? 'APPLIED'
          : 'CHECKSUM MISMATCH';
    console.log(`${status} ${migration.name}`);
    if (status === 'CHECKSUM MISMATCH') {
      throw new Error(`Applied migration was changed: ${migration.name}`);
    }
  }
}

async function applyMigrations(pool: Pool, migrations: Migration[]): Promise<void> {
  await ensureMigrationTable(pool);

  for (const migration of migrations) {
    const prior = await pool.query(
      'SELECT checksum FROM schema_migrations WHERE migration_name = $1',
      [migration.name],
    );
    if (prior.rowCount) {
      if (prior.rows[0].checksum !== migration.checksum) {
        throw new Error(`Applied migration was changed: ${migration.name}`);
      }
      console.log(`Already applied ${migration.name}`);
      continue;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(migration.sql);
      await client.query(
        'INSERT INTO schema_migrations (migration_name, checksum) VALUES ($1, $2)',
        [migration.name, migration.checksum],
      );
      await client.query('COMMIT');
      console.log(`Applied ${migration.name}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

async function main(): Promise<void> {
  const config = loadConfig();
  assertDemoSeedTarget({
    databaseUrl: config.databaseUrl,
    nodeEnv: process.env.NODE_ENV,
    databaseSsl: config.databaseSsl,
    branch: process.env.DEMO_SEED_BRANCH,
    allowedHost: process.env.DEMO_SEED_ALLOWED_DATABASE_HOST,
    allowedDatabase: process.env.DEMO_SEED_ALLOWED_DATABASE_NAME,
  });
  const pool = createPool(config);
  try {
    const migrations = await loadMigrations();
    if (process.argv.includes('--status')) {
      await reportStatus(pool, migrations);
    } else {
      await applyMigrations(pool, migrations);
    }
  } finally {
    await pool.end();
  }
}

main().catch(error => {
  console.error(
    JSON.stringify({
      event: 'migration_command_failed',
      errorType: error instanceof Error ? error.name : 'UnknownError',
      message: error instanceof Error ? error.message : 'Unknown failure',
    }),
  );
  process.exitCode = 1;
});
