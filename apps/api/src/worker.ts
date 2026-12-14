import { initDb, getDb } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { initCache, getCache } from './cache/index.js';
import { logger } from './config/logger.js';
import { processMediaJob } from './queue/mediaQueue.js';

async function runWorker() {
  const db = await initDb();
  await runMigrations(db);
  await initCache();

  logger.info('Media processing worker started');
  let stopped = false;

  const poll = async () => {
    if (stopped) return;
    try {
      const pending = await db.query<{ id: string }>(
        `SELECT id FROM processing_jobs
         WHERE status IN ('queued', 'failed') AND attempts < max_attempts
         ORDER BY created_at ASC
         LIMIT 5`
      );
      for (const row of pending.rows) {
        await processMediaJob(row.id);
      }
    } catch (err) {
      logger.error('Worker poll error', { error: err instanceof Error ? err.message : String(err) });
    }
    if (!stopped) {
      setTimeout(() => void poll(), 3000);
    }
  };

  void poll();

  const shutdown = async () => {
    stopped = true;
    await getCache().close();
    await getDb().close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

runWorker().catch((err) => {
  logger.error('Worker failed to start', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
