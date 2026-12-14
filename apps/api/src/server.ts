import { createApp } from './app.js';
import { initCache, getCache } from './cache/index.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { initDb, getDb } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabase } from './db/seed.js';

async function bootstrap() {
  const db = await initDb();
  await runMigrations(db);
  await seedDatabase(db);
  await initCache();

  const app = createApp();
  const host = process.env.HOST ?? '127.0.0.1';
  const server = app.listen(env.apiPort, host, () => {
    logger.info('StreamSphere API listening', {
      host,
      port: env.apiPort,
      env: env.nodeEnv,
      dbDriver: db.driver
    });
  });

  const shutdown = async (signal: string) => {
    logger.info('Graceful shutdown initiated', { signal });
    server.close(async () => {
      await getCache().close();
      await getDb().close();
      logger.info('Shutdown complete');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Failed to start StreamSphere API', {
    error: err instanceof Error ? err.message : String(err)
  });
  process.exit(1);
});
