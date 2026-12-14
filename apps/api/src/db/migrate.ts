import fs from 'node:fs';
import path from 'node:path';
import { type DbClient, initDb, getDb } from './index.js';
import { logger } from '../config/logger.js';

const MIGRATIONS_DIR = fs.existsSync(path.join(__dirname, 'migrations'))
  ? path.join(__dirname, 'migrations')
  : path.resolve(__dirname, '../../src/db/migrations');

export async function runMigrations(dbClient?: DbClient): Promise<string[]> {
  const db = dbClient ?? getDb();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const appliedRes = await db.query<{ version: string }>('SELECT version FROM schema_migrations ORDER BY version ASC');
  const applied = new Set(appliedRes.rows.map((r) => r.version));

  const files = fs.existsSync(MIGRATIONS_DIR)
    ? fs
        .readdirSync(MIGRATIONS_DIR)
        .filter((f) => f.endsWith('.sql'))
        .sort()
    : [];

  const newlyApplied: string[] = [];
  if (files.length === 0 && !applied.has('001_initial.sql')) {
    const fallbackSqlPath = path.join(__dirname, 'migrations', '001_initial.sql');
    if (fs.existsSync(fallbackSqlPath)) {
      const sql = fs.readFileSync(fallbackSqlPath, 'utf8');
      await db.exec(sql);
      await db.query('INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING', ['001_initial.sql']);
      newlyApplied.push('001_initial.sql');
    }
  }
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    await db.exec(sql);
    await db.query('INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING', [file]);
    newlyApplied.push(file);
    logger.info('Applied migration', { migration: file });
  }
  return newlyApplied;
}

if (require.main === module) {
  (async () => {
    const db = await initDb();
    const applied = await runMigrations(db);
    console.log('Migrations complete:', applied.length ? applied.join(', ') : 'up to date');
    await db.close();
  })().catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
}
