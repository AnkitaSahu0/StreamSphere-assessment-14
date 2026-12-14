import type { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { metrics } from '../config/metrics.js';
import { logger } from '../config/logger.js';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      user?: {
        id: string;
        email: string;
        role: string;
        fullName: string;
      };
    }
  }
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.header('x-request-id');
  const requestId = incoming && incoming.length <= 128 ? incoming : uuidv4();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const started = performance.now();
  res.on('finish', () => {
    const durationMs = performance.now() - started;
    const routePath = req.route?.path ? `${req.baseUrl}${req.route.path}` : req.path;
    metrics.recordRequest(`${req.method} ${routePath}`, res.statusCode, durationMs);
    if (!req.path.startsWith('/api/v1/health')) {
      logger.info('http_request', {
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Number(durationMs.toFixed(2)),
        userId: req.user?.id
      });
    }
  });
  next();
}
