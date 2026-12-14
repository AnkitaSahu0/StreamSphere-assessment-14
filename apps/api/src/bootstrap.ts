import { initCache } from './cache/index.js';
import { initDb } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabase } from './db/seed.js';

let initPromise: Promise<void> | null = null;

export function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const db = await initDb();
      await runMigrations(db);
      await seedDatabase(db);
      await initCache();
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}
