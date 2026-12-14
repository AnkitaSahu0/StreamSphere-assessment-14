import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../../');
const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

dotenv.config({ path: path.join(repoRoot, '.env') });

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  logLevel: process.env.LOG_LEVEL ?? 'info',
  apiPort: Number(process.env.API_PORT ?? 4000),
  apiBaseUrl: process.env.API_BASE_URL ?? 'http://localhost:4000',
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((s) => s.trim()),
  databaseUrl: process.env.DATABASE_URL ?? '',
  pgDataDir: isServerless
    ? (process.env.PG_DATA_DIR || 'memory://')
    : path.resolve(repoRoot, process.env.PG_DATA_DIR ?? './data/pgdata'),
  redisUrl: process.env.REDIS_URL ?? '',
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET ?? 'streamsphere-dev-access-secret-key-2026',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET ?? 'streamsphere-dev-refresh-secret-key-2026',
  playbackSigningSecret: process.env.PLAYBACK_SIGNING_SECRET ?? 'streamsphere-dev-playback-hmac-key-2026',
  cdnSigningSecret: process.env.CDN_SIGNING_SECRET ?? 'streamsphere-dev-cdn-hmac-key-2026',
  paymentWebhookSecret: process.env.PAYMENT_WEBHOOK_SECRET ?? 'streamsphere-dev-webhook-hmac-key-2026',
  accessTokenTtlSeconds: Number(process.env.ACCESS_TOKEN_TTL_SECONDS ?? 900),
  refreshTokenTtlSeconds: Number(process.env.REFRESH_TOKEN_TTL_SECONDS ?? 604800),
  playbackTokenTtlSeconds: Number(process.env.PLAYBACK_TOKEN_TTL_SECONDS ?? 120),
  playbackSessionIdleSeconds: Number(process.env.PLAYBACK_SESSION_IDLE_SECONDS ?? 300),
  cdnUrlTtlSeconds: Number(process.env.CDN_URL_TTL_SECONDS ?? 180),
  mediaServiceUrl: process.env.MEDIA_SERVICE_URL ?? 'http://localhost:8001',
  mediaServiceTimeoutMs: Number(process.env.MEDIA_SERVICE_TIMEOUT_MS ?? 8000),
  mediaServiceSharedKey: process.env.MEDIA_SERVICE_SHARED_KEY ?? 'streamsphere-internal-media-key',
  storageRoot: isServerless
    ? (process.env.STORAGE_ROOT || '/tmp/streamsphere-storage')
    : path.resolve(repoRoot, process.env.STORAGE_ROOT ?? './storage/objects'),
  uploadMaxBytes: Number(process.env.UPLOAD_MAX_BYTES ?? 104857600),
  isServerless,
  repoRoot
};
