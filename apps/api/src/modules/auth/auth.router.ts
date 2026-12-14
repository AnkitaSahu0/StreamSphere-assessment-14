import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDb } from '../../db/index.js';
import { getCache } from '../../cache/index.js';
import { env } from '../../config/env.js';
import { requireAuth, type UserRole } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import { sha256 } from '../../utils/crypto.js';
import { queueNotification, recordAuditLog } from '../../utils/audit.js';
import { badRequest, conflict, unauthorized } from '../../utils/errors.js';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email().max(255).transform((s) => s.trim().toLowerCase()),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(120).trim()
});

const loginSchema = z.object({
  email: z.string().email().transform((s) => s.trim().toLowerCase()),
  password: z.string().min(1),
  deviceFingerprint: z.string().min(3).max(128).optional()
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10)
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128)
});

async function issueTokens(
  user: { id: string; email: string; role: UserRole; full_name: string },
  deviceFingerprint?: string
) {
  const db = getDb();
  const accessJti = uuidv4();
  const accessToken = jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      fullName: user.full_name,
      jti: accessJti,
      type: 'access'
    },
    env.jwtAccessSecret,
    { expiresIn: env.accessTokenTtlSeconds }
  );

  const refreshJti = uuidv4();
  const refreshToken = jwt.sign(
    { sub: user.id, jti: refreshJti, type: 'refresh' },
    env.jwtRefreshSecret,
    { expiresIn: env.refreshTokenTtlSeconds }
  );

  const expiresAt = new Date(Date.now() + env.refreshTokenTtlSeconds * 1000);
  await db.query(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, device_fingerprint, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [uuidv4(), user.id, sha256(refreshToken), deviceFingerprint ?? null, expiresAt.toISOString()]
  );

  return {
    accessToken,
    refreshToken,
    expiresInSeconds: env.accessTokenTtlSeconds
  };
}

authRouter.post(
  '/register',
  rateLimit({ windowSeconds: 60, maxRequests: 20, keyPrefix: 'auth_register' }),
  async (req, res, next) => {
    try {
      const body = registerSchema.parse(req.body);
      const db = getDb();

      const existing = await db.query('SELECT id FROM users WHERE email = $1', [body.email]);
      if (existing.rows.length > 0) {
        throw conflict('An account with this email already exists', 'EMAIL_TAKEN');
      }

      const passwordHash = await bcrypt.hash(body.password, 10);
      const userId = uuidv4();

      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO users (id, email, password_hash, full_name, role)
           VALUES ($1, $2, $3, $4, 'viewer')`,
          [userId, body.email, passwordHash, body.fullName]
        );

        // Assign initial Free tier subscription + entitlement
        const subId = uuidv4();
        const periodEnd = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
        await tx.query(
          `INSERT INTO subscriptions (id, user_id, plan_id, status, current_period_start, current_period_end)
           VALUES ($1, $2, 'free', 'active', NOW(), $3)`,
          [subId, userId, periodEnd]
        );
        await tx.query(
          `INSERT INTO entitlements (id, user_id, subscription_id, tier_rank, max_resolution, max_concurrent_devices, status, valid_until, reason)
           VALUES ($1, $2, $3, 0, '480p', 1, 'active', $4, 'Initial free tier registration')`,
          [uuidv4(), userId, subId, periodEnd]
        );

        await queueNotification(
          {
            userId,
            recipientEmail: body.email,
            template: 'welcome_viewer',
            subject: 'Welcome to StreamSphere',
            metadata: { fullName: body.fullName }
          },
          tx
        );

        await recordAuditLog(
          {
            actorUserId: userId,
            action: 'user.registered',
            entityType: 'user',
            entityId: userId,
            requestId: req.requestId
          },
          tx
        );
      });

      const tokens = await issueTokens({
        id: userId,
        email: body.email,
        role: 'viewer',
        full_name: body.fullName
      });

      res.status(201).json({
        user: {
          id: userId,
          email: body.email,
          fullName: body.fullName,
          role: 'viewer'
        },
        ...tokens
      });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  '/login',
  rateLimit({ windowSeconds: 60, maxRequests: 30, keyPrefix: 'auth_login' }),
  async (req, res, next) => {
    try {
      const body = loginSchema.parse(req.body);
      const db = getDb();

      const result = await db.query<{
        id: string;
        email: string;
        password_hash: string;
        full_name: string;
        role: UserRole;
        is_active: boolean;
      }>('SELECT id, email, password_hash, full_name, role, is_active FROM users WHERE email = $1', [body.email]);

      const user = result.rows[0];
      if (!user || !user.is_active) {
        throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
      }

      const valid = await bcrypt.compare(body.password, user.password_hash);
      if (!valid) {
        throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
      }

      const tokens = await issueTokens(user, body.deviceFingerprint);
      await recordAuditLog({
        actorUserId: user.id,
        action: 'user.login',
        entityType: 'user',
        entityId: user.id,
        requestId: req.requestId
      });

      res.json({
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          role: user.role
        },
        ...tokens
      });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const body = refreshSchema.parse(req.body);
    const decoded = jwt.verify(body.refreshToken, env.jwtRefreshSecret) as {
      sub: string;
      jti: string;
      type: string;
    };
    if (decoded.type !== 'refresh') {
      throw unauthorized('Invalid refresh token');
    }

    const db = getDb();
    const tokenHash = sha256(body.refreshToken);
    const tokenRes = await db.query<{
      id: string;
      user_id: string;
      revoked_at: string | null;
      expires_at: string;
      device_fingerprint: string | null;
    }>(
      'SELECT id, user_id, revoked_at, expires_at, device_fingerprint FROM refresh_tokens WHERE token_hash = $1',
      [tokenHash]
    );

    const stored = tokenRes.rows[0];
    if (!stored || stored.revoked_at || new Date(stored.expires_at).getTime() < Date.now()) {
      throw unauthorized('Refresh token expired or revoked', 'REFRESH_REVOKED');
    }

    const userRes = await db.query<{
      id: string;
      email: string;
      role: UserRole;
      full_name: string;
      is_active: boolean;
    }>('SELECT id, email, role, full_name, is_active FROM users WHERE id = $1', [stored.user_id]);

    const user = userRes.rows[0];
    if (!user || !user.is_active) {
      throw unauthorized('Account inactive');
    }

    // Rotate refresh token
    await db.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1', [stored.id]);
    const tokens = await issueTokens(user, stored.device_fingerprint ?? undefined);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role
      },
      ...tokens
    });
  } catch (err) {
    if (err instanceof jwt.JsonWebTokenError) {
      next(unauthorized('Invalid refresh token'));
      return;
    }
    next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req, res, next) => {
  try {
    const authHeader = req.header('authorization');
    const token = authHeader?.slice(7).trim();
    if (token) {
      const decoded = jwt.decode(token) as { jti?: string; exp?: number } | null;
      if (decoded?.jti) {
        const ttl = decoded.exp ? Math.max(10, decoded.exp - Math.floor(Date.now() / 1000)) : env.accessTokenTtlSeconds;
        await getCache().set(`revoked:access:${decoded.jti}`, '1', ttl);
      }
    }

    const db = getDb();
    if (req.body?.refreshToken) {
      await db.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND user_id = $2', [
        sha256(String(req.body.refreshToken)),
        req.user!.id
      ]);
    } else {
      await db.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
        req.user!.id
      ]);
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const subRes = await db.query(
      `SELECT s.id, s.plan_id, s.status, s.current_period_start, s.current_period_end, s.cancel_at_period_end,
              p.name AS plan_name, p.max_resolution, p.max_concurrent_devices, p.tier_rank, p.price_cents
       FROM subscriptions s
       JOIN subscription_plans p ON p.id = s.plan_id
       WHERE s.user_id = $1
       ORDER BY s.updated_at DESC
       LIMIT 1`,
      [req.user!.id]
    );

    const entRes = await db.query(
      `SELECT id, tier_rank, max_resolution, max_concurrent_devices, status, valid_until
       FROM entitlements
       WHERE user_id = $1 AND status = 'active' AND valid_until > NOW()
       ORDER BY tier_rank DESC
       LIMIT 1`,
      [req.user!.id]
    );

    res.json({
      user: req.user,
      subscription: subRes.rows[0] ?? null,
      entitlement: entRes.rows[0] ?? null
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const body = changePasswordSchema.parse(req.body);
    const db = getDb();
    const userRes = await db.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [
      req.user!.id
    ]);
    const row = userRes.rows[0];
    if (!row || !(await bcrypt.compare(body.currentPassword, row.password_hash))) {
      throw badRequest('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
    }

    const nextHash = await bcrypt.hash(body.newPassword, 10);
    await db.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [nextHash, req.user!.id]);
    await recordAuditLog({
      actorUserId: req.user!.id,
      action: 'user.password_changed',
      entityType: 'user',
      entityId: req.user!.id,
      requestId: req.requestId
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
