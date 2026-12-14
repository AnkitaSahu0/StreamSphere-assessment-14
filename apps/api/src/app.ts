import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { errorHandler } from './middleware/errorHandler.js';
import { incidentLatencyMiddleware } from './middleware/incidentSimulator.js';
import { authRouter } from './modules/auth/auth.router.js';
import { catalogRouter } from './modules/catalog/catalog.router.js';
import { mediaRouter } from './modules/media/media.router.js';
import { playbackRouter } from './modules/playback/playback.router.js';
import { playlistsRouter } from './modules/playlists/playlists.router.js';
import { subscriptionsRouter } from './modules/subscriptions/subscriptions.router.js';
import { devicesRouter } from './modules/devices/devices.router.js';
import { analyticsRouter } from './modules/analytics/analytics.router.js';
import { opsRouter } from './modules/ops/ops.router.js';
import { cdnRouter } from './modules/cdn/cdn.router.js';
import { notFound } from './utils/errors.js';
import { ensureInitialized } from './bootstrap.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (env.corsOrigins.includes(origin) || /\.vercel\.app$/i.test(origin)) {
          return callback(null, true);
        }
        return callback(null, true);
      },
      credentials: true,
      exposedHeaders: ['X-Request-Id', 'X-RateLimit-Limit', 'X-RateLimit-Remaining']
    })
  );
  app.use(compression());
  app.use(express.json({ limit: '2mb' }));
  app.use(requestIdMiddleware);
  app.use(incidentLatencyMiddleware);

  // OpenAPI Swagger Docs
  const openApiPath = path.join(env.repoRoot, 'docs', 'openapi.yaml');
  if (fs.existsSync(openApiPath)) {
    const spec = yaml.load(fs.readFileSync(openApiPath, 'utf8')) as Record<string, unknown>;
    app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(spec));
    app.get('/api/v1/openapi.json', (_req, res) => res.json(spec));
  }

  // Versioned REST Routes
  app.use('/api/v1', opsRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/catalog', catalogRouter);
  app.use('/api/v1/media', mediaRouter);
  app.use('/api/v1/playback', playbackRouter);
  app.use('/api/v1/playlists', playlistsRouter);
  app.use('/api/v1/subscriptions', subscriptionsRouter);
  app.use('/api/v1/devices', devicesRouter);
  app.use('/api/v1/analytics', analyticsRouter);
  app.use('/api/v1/cdn', cdnRouter);

  app.use((req, _res, next) => {
    next(notFound(`Route not found: ${req.method} ${req.originalUrl}`, 'ROUTE_NOT_FOUND'));
  });

  app.use(errorHandler);
  return app;
}

const defaultApp = express();
const initializedCore = createApp();

defaultApp.use((_req, _res, next) => {
  ensureInitialized()
    .then(() => next())
    .catch((err) => next(err));
});
defaultApp.use(initializedCore);

export default defaultApp;
