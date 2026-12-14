import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbRunner {
  query<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<QueryResult<T>>;
}

export interface DbClient extends DbRunner {
  transaction<T>(fn: (tx: DbRunner) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  healthCheck(): Promise<boolean>;
  close(): Promise<void>;
  driver: 'postgres' | 'pglite';
}

let activeDb: DbClient | null = null;

export function setActiveDb(db: DbClient) {
  activeDb = db;
}

export function getDb(): DbClient {
  if (!activeDb) {
    throw new Error('Database not initialized. Call initDb() first.');
  }
  return activeDb;
}

export async function createDbClient(options?: {
  databaseUrl?: string;
  pgDataDir?: string;
}): Promise<DbClient> {
  const databaseUrl = options?.databaseUrl ?? env.databaseUrl;

  if (databaseUrl && (databaseUrl.startsWith('postgres://') || databaseUrl.startsWith('postgresql://'))) {
    const pool = new Pool({
      connectionString: databaseUrl,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000
    });

    const client: DbClient = {
      driver: 'postgres',
      async query<T extends QueryResultRow = Record<string, unknown>>(sql: string, params?: unknown[]) {
        const res = await pool.query<T>(sql, params);
        return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
      },
      async exec(sql: string) {
        await pool.query(sql);
      },
      async transaction<T>(fn: (tx: DbRunner) => Promise<T>): Promise<T> {
        const conn: PoolClient = await pool.connect();
        try {
          await conn.query('BEGIN');
          const txRunner: DbRunner = {
            async query<R extends QueryResultRow = Record<string, unknown>>(sql: string, params?: unknown[]) {
              const res = await conn.query<R>(sql, params);
              return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
            }
          };
          const out = await fn(txRunner);
          await conn.query('COMMIT');
          return out;
        } catch (err) {
          await conn.query('ROLLBACK');
          throw err;
        } finally {
          conn.release();
        }
      },
      async healthCheck() {
        await pool.query('SELECT 1');
        return true;
      },
      async close() {
        await pool.end();
      }
    };
    return client;
  }

  const dataDir = options?.pgDataDir ?? env.pgDataDir;
  let pgLite: PGlite;
  if (dataDir === 'memory://') {
    pgLite = new PGlite();
  } else {
    fs.mkdirSync(path.dirname(dataDir), { recursive: true });
    pgLite = new PGlite(dataDir);
  }
  await pgLite.waitReady;

  const client: DbClient = {
    driver: 'pglite',
    async query<T extends QueryResultRow = Record<string, unknown>>(sql: string, params?: unknown[]) {
      const res = await pgLite.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    async exec(sql: string) {
      await pgLite.exec(sql);
    },
    async transaction<T>(fn: (tx: DbRunner) => Promise<T>): Promise<T> {
      return pgLite.transaction(async (tx) => {
        const txRunner: DbRunner = {
          async query<R extends QueryResultRow = Record<string, unknown>>(sql: string, params?: unknown[]) {
            const res = await tx.query<R>(sql, params);
            return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
          }
        };
        return fn(txRunner);
      });
    },
    async healthCheck() {
      await pgLite.query('SELECT 1');
      return true;
    },
    async close() {
      await pgLite.close();
    }
  };
  return client;
}

export async function initDb(options?: { databaseUrl?: string; pgDataDir?: string }): Promise<DbClient> {
  if (activeDb) return activeDb;
  const db = await createDbClient(options);
  setActiveDb(db);
  logger.info('Database initialized', { driver: db.driver });
  return db;
}
