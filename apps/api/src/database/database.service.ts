import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { AppConfigService } from '../config/app-config.service.js';
import * as schema from './schema.js';

export type Database = NodePgDatabase<typeof schema>;
/** The `tx` handle passed to `db.transaction(async (tx) => …)`. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** The one way to build a Drizzle client, so the API and CLI tools share column naming. */
export function createDatabase(pool: pg.Pool): Database {
  return drizzle(pool, { schema, casing: 'snake_case' });
}

/**
 * Owns the PostgreSQL connection pool. The pool connects lazily, so the API can
 * boot (and report itself as not ready) while the database is still starting.
 *
 * Feature modules query through `db` (Drizzle). Use `pool` only for raw SQL that Drizzle
 * cannot express (some PostGIS functions), always with parameter placeholders.
 */
@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);
  readonly pool: pg.Pool;
  readonly db: Database;

  constructor(config: AppConfigService) {
    this.pool = new pg.Pool({
      host: config.get('DATABASE_HOST'),
      port: config.get('DATABASE_PORT'),
      database: config.get('DATABASE_NAME'),
      user: config.get('DATABASE_USER'),
      password: config.get('DATABASE_PASSWORD'),
      ssl: config.get('DATABASE_SSL') ? { rejectUnauthorized: true } : false,
      max: config.get('DATABASE_POOL_MAX'),
      connectionTimeoutMillis: 3_000,
      idleTimeoutMillis: 30_000,
      // A stuck query or a transaction left open by a crashed request frees its connection
      // instead of draining the pool until the API stops answering.
      statement_timeout: config.get('DATABASE_STATEMENT_TIMEOUT_MS'),
      idle_in_transaction_session_timeout: 60_000,
      // Keeps connections alive through firewalls/NAT that drop idle TCP sessions.
      keepAlive: true,
      application_name: 'vtp-api',
    });
    this.db = createDatabase(this.pool);
    // Without a listener, an error on an idle client would crash the process.
    this.pool.on('error', (error) =>
      this.logger.error(`Idle database client error: ${error.message}`),
    );
  }

  /** Round-trips a trivial query. Resolves with latency in ms or rejects. */
  async ping(): Promise<number> {
    const started = performance.now();
    await this.pool.query('SELECT 1');
    return Math.round(performance.now() - started);
  }

  async onApplicationShutdown(signal?: string): Promise<void> {
    await this.pool.end();
    this.logger.log(`Database pool closed${signal ? ` (${signal})` : ''}`);
  }
}
