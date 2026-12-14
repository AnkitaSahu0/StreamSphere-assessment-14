import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { logger } from '../config/logger.js';

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const requestId = req.requestId ?? 'unknown';

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details ?? undefined
      },
      requestId
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Input validation failed',
        details: err.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message
        }))
      },
      requestId
    });
    return;
  }

  // Never expose stack traces or raw DB credentials/errors to clients
  logger.error('unhandled_error', {
    requestId,
    path: req.originalUrl,
    error: err instanceof Error ? err.message : String(err)
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected server error occurred'
    },
    requestId
  });
}
