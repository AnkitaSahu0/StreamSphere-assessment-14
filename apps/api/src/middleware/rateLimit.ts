import type { Request, Response, NextFunction } from 'express';
import { getCache } from '../cache/index.js';
import { tooManyRequests } from '../utils/errors.js';

export function rateLimit(options: { windowSeconds: number; maxRequests: number; keyPrefix: string }) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const cache = getCache();
      const identity = req.user?.id ?? req.ip ?? 'anonymous';
      const key = `ratelimit:${options.keyPrefix}:${identity}`;
      const count = await cache.incr(key, options.windowSeconds);
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - count)));
      if (count > options.maxRequests) {
        next(tooManyRequests('Rate limit exceeded. Please retry shortly.'));
        return;
      }
      next();
    } catch {
      next();
    }
  };
}
