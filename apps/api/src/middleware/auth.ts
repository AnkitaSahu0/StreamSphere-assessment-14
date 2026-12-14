import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getCache } from '../cache/index.js';
import { getDb } from '../db/index.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export type UserRole =
  | 'viewer'
  | 'content_editor'
  | 'media_ops_engineer'
  | 'subscription_support'
  | 'administrator';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  fullName: string;
  jti: string;
  type: 'access';
}

async function resolveUserFromToken(token: string): Promise<Request['user'] | null> {
  const decoded = jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload;
  if (decoded.type !== 'access' || !decoded.sub || !decoded.jti) {
    return null;
  }

  const cache = getCache();
  if (await cache.exists(`revoked:access:${decoded.jti}`)) {
    return null;
  }

  const db = getDb();
  const res = await db.query<{
    id: string;
    email: string;
    role: UserRole;
    full_name: string;
    is_active: boolean;
  }>('SELECT id, email, role, full_name, is_active FROM users WHERE id = $1', [decoded.sub]);

  const user = res.rows[0];
  if (!user || !user.is_active) {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    role: user.role,
    fullName: user.full_name
  };
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw unauthorized('Missing bearer token', 'MISSING_TOKEN');
    }
    const token = authHeader.slice(7).trim();
    const user = await resolveUserFromToken(token);
    if (!user) {
      throw unauthorized('Invalid or revoked access token', 'INVALID_TOKEN');
    }
    req.user = user;
    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      next(unauthorized('Access token expired', 'TOKEN_EXPIRED'));
      return;
    }
    if (err instanceof jwt.JsonWebTokenError) {
      next(unauthorized('Invalid access token', 'INVALID_TOKEN'));
      return;
    }
    next(err);
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.header('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const user = await resolveUserFromToken(token).catch(() => null);
      if (user) req.user = user;
    }
    next();
  } catch {
    next();
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(unauthorized('Authentication required'));
      return;
    }
    if (!allowedRoles.includes(req.user.role as UserRole)) {
      next(
        forbidden('You do not have permission to perform this action', 'ROLE_FORBIDDEN', {
          requiredRoles: allowedRoles
        })
      );
      return;
    }
    next();
  };
}
