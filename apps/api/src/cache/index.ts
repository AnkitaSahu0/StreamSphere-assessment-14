import { Redis } from 'ioredis';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export interface CacheClient {
  driver: 'redis' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  incr(key: string, ttlSeconds?: number): Promise<number>;
  exists(key: string): Promise<boolean>;
  healthCheck(): Promise<boolean>;
  close(): Promise<void>;
}

interface MemoryEntry {
  value: string;
  expiresAt: number | null;
}

let activeCache: CacheClient | null = null;

export function getCache(): CacheClient {
  if (!activeCache) {
    activeCache = createMemoryCache();
  }
  return activeCache;
}

export function setCache(cache: CacheClient) {
  activeCache = cache;
}

export function createMemoryCache(): CacheClient {
  const store = new Map<string, MemoryEntry>();

  const prune = (key: string) => {
    const entry = store.get(key);
    if (entry && entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      store.delete(key);
      return null;
    }
    return entry ?? null;
  };

  return {
    driver: 'memory',
    async get(key) {
      const entry = prune(key);
      return entry ? entry.value : null;
    },
    async set(key, value, ttlSeconds) {
      store.set(key, {
        value,
        expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null
      });
    },
    async del(key) {
      store.delete(key);
    },
    async incr(key, ttlSeconds) {
      const existing = prune(key);
      const next = (existing ? Number(existing.value) : 0) + 1;
      store.set(key, {
        value: String(next),
        expiresAt: existing?.expiresAt ?? (ttlSeconds ? Date.now() + ttlSeconds * 1000 : null)
      });
      return next;
    },
    async exists(key) {
      return prune(key) !== null;
    },
    async healthCheck() {
      return true;
    },
    async close() {
      store.clear();
    }
  };
}

export async function initCache(redisUrl?: string): Promise<CacheClient> {
  const url = redisUrl ?? env.redisUrl;
  if (url) {
    try {
      const client = new Redis(url, {
        maxRetriesPerRequest: 2,
        connectTimeout: 3000,
        lazyConnect: true
      });
      await client.connect();
      await client.ping();
      const adapter: CacheClient = {
        driver: 'redis',
        async get(key) {
          return client.get(key);
        },
        async set(key, value, ttlSeconds) {
          if (ttlSeconds) {
            await client.set(key, value, 'EX', ttlSeconds);
          } else {
            await client.set(key, value);
          }
        },
        async del(key) {
          await client.del(key);
        },
        async incr(key, ttlSeconds) {
          const val = await client.incr(key);
          if (val === 1 && ttlSeconds) {
            await client.expire(key, ttlSeconds);
          }
          return val;
        },
        async exists(key) {
          return (await client.exists(key)) === 1;
        },
        async healthCheck() {
          await client.ping();
          return true;
        },
        async close() {
          await client.quit();
        }
      };
      activeCache = adapter;
      logger.info('Cache initialized', { driver: 'redis' });
      return adapter;
    } catch (err) {
      logger.warn('Redis unreachable, falling back to embedded memory cache', {
        error: err instanceof Error ? err.message : 'unknown'
      });
    }
  }
  const mem = createMemoryCache();
  activeCache = mem;
  logger.info('Cache initialized', { driver: 'memory' });
  return mem;
}
