import { Pool } from 'pg';
import type { AppConfig } from '../config/env.js';

export function createPool(config: AppConfig): Pool {
  const pool = new Pool({
    connectionString: config.databaseUrl,
    ssl: config.databaseSsl ? { rejectUnauthorized: true } : undefined,
    max: 10,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
  });

  pool.on('error', error => {
    console.error(
      JSON.stringify({
        event: 'database_idle_client_error',
        errorType: error.name,
      }),
    );
  });

  return pool;
}
