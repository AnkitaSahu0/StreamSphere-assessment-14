import { Router } from 'express';
import { z } from 'zod';
import { getCache } from '../../cache/index.js';
import { metrics } from '../../config/metrics.js';
import { getDb } from '../../db/index.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { checkPythonHealth } from '../../services/mediaClient.js';
import { recordAuditLog } from '../../utils/audit.js';
import { notFound } from '../../utils/errors.js';

export const opsRouter = Router();

const INCIDENT_DESCRIPTIONS: Record<string, { label: string; description: string }> = {
  failed_transcoding: {
    label: 'Transcoding Pipeline Failure',
    description: 'Causes newly queued media processing jobs to fail at encoding stage for retry/dead-letter verification.'
  },
  playback_interruption: {
    label: 'Playback Edge Interruption',
    description: 'Simulates CDN/origin outage blocking new playback authorizations and media streaming.'
  },
  entitlement_mismatch: {
    label: 'Entitlement Cache Mismatch',
    description: 'Simulates stale tier downgrade causing paid subscribers to be evaluated at tier 0 until resolved.'
  },
  high_api_latency: {
    label: 'High API / CDN Latency',
    description: 'Injects configurable artificial delay across catalog and playback requests.'
  },
  media_storage_outage: {
    label: 'Object Storage Outage',
    description: 'Simulates unreachable object storage for uploads, processing, and CDN reads.'
  }
};

opsRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'streamsphere-api',
    timestamp: new Date().toISOString()
  });
});

opsRouter.get('/ready', async (_req, res) => {
  const db = getDb();
  const cache = getCache();
  let dbOk = false;
  let cacheOk = false;

  try {
    dbOk = await db.healthCheck();
  } catch {
    dbOk = false;
  }

  try {
    cacheOk = await cache.healthCheck();
  } catch {
    cacheOk = false;
  }

  const mediaService = await checkPythonHealth();
  const ready = dbOk && cacheOk;

  res.status(ready ? 200 : 503).json({
    ready,
    dependencies: {
      database: { ok: dbOk, driver: db.driver },
      cache: { ok: cacheOk, driver: cache.driver },
      mediaProcessor: mediaService
    },
    timestamp: new Date().toISOString()
  });
});

opsRouter.get('/metrics', (_req, res) => {
  res.json(metrics.snapshot());
});

opsRouter.get(
  '/ops/incidents',
  requireAuth,
  requireRole('media_ops_engineer', 'administrator'),
  async (_req, res, next) => {
    try {
      const db = getDb();
      const rows = await db.query<{
        key: string;
        enabled: boolean;
        config_json: Record<string, unknown>;
        updated_at: string;
      }>('SELECT key, enabled, config_json, updated_at FROM incident_flags ORDER BY key ASC');

      const incidents = rows.rows.map((r) => ({
        ...r,
        label: INCIDENT_DESCRIPTIONS[r.key]?.label ?? r.key,
        description: INCIDENT_DESCRIPTIONS[r.key]?.description ?? ''
      }));

      res.json({ incidents });
    } catch (err) {
      next(err);
    }
  }
);

opsRouter.post(
  '/ops/incidents/:key',
  requireAuth,
  requireRole('media_ops_engineer', 'administrator'),
  async (req, res, next) => {
    try {
      const key = String(req.params.key);
      if (!INCIDENT_DESCRIPTIONS[key]) {
        throw notFound('Unknown incident key');
      }
      const body = z
        .object({
          enabled: z.boolean(),
          config: z.record(z.unknown()).optional()
        })
        .parse(req.body);

      const db = getDb();
      const updated = await db.query(
        `UPDATE incident_flags
         SET enabled = $2, config_json = COALESCE($3, config_json), updated_by = $4, updated_at = NOW()
         WHERE key = $1
         RETURNING *`,
        [key, body.enabled, body.config ? JSON.stringify(body.config) : null, req.user!.id]
      );

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: body.enabled ? 'incident.triggered' : 'incident.resolved',
        entityType: 'incident_flag',
        entityId: key,
        details: { enabled: body.enabled, config: body.config },
        requestId: req.requestId
      });

      res.json({
        incident: {
          ...updated.rows[0],
          label: INCIDENT_DESCRIPTIONS[key].label,
          description: INCIDENT_DESCRIPTIONS[key].description
        }
      });
    } catch (err) {
      next(err);
    }
  }
);

opsRouter.get(
  '/ops/audit-logs',
  requireAuth,
  requireRole('media_ops_engineer', 'subscription_support', 'administrator'),
  async (_req, res, next) => {
    try {
      const db = getDb();
      const logs = await db.query(
        `SELECT al.*, u.email AS actor_email, u.role AS actor_role
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.actor_user_id
         ORDER BY al.created_at DESC
         LIMIT 100`
      );
      res.json({ logs: logs.rows });
    } catch (err) {
      next(err);
    }
  }
);

opsRouter.get(
  '/ops/sessions',
  requireAuth,
  requireRole('media_ops_engineer', 'administrator'),
  async (_req, res, next) => {
    try {
      const db = getDb();
      const rows = await db.query(
        `SELECT ps.*, u.email, t.title AS title_name, d.device_name, d.platform
         FROM playback_sessions ps
         JOIN users u ON u.id = ps.user_id
         JOIN media_titles t ON t.id = ps.title_id
         JOIN devices d ON d.id = ps.device_id
         ORDER BY ps.started_at DESC
         LIMIT 60`
      );
      res.json({ sessions: rows.rows });
    } catch (err) {
      next(err);
    }
  }
);

opsRouter.post(
  '/ops/sessions/:id/revoke',
  requireAuth,
  requireRole('media_ops_engineer', 'administrator'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const id = String(req.params.id);
      const updated = await db.query(
        `UPDATE playback_sessions SET status = 'revoked', ended_at = NOW()
         WHERE id = $1 RETURNING id`,
        [id]
      );
      if (updated.rows.length === 0) throw notFound('Session not found');

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'ops.session_revoked',
        entityType: 'playback_session',
        entityId: id,
        requestId: req.requestId
      });

      res.json({ revoked: true });
    } catch (err) {
      next(err);
    }
  }
);

opsRouter.get(
  '/ops/notifications',
  requireAuth,
  requireRole('media_ops_engineer', 'subscription_support', 'administrator'),
  async (_req, res, next) => {
    try {
      const db = getDb();
      const rows = await db.query('SELECT * FROM notification_logs ORDER BY created_at DESC LIMIT 50');
      res.json({ notifications: rows.rows });
    } catch (err) {
      next(err);
    }
  }
);
