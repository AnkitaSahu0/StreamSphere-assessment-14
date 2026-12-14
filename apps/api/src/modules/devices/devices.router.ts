import { Router } from 'express';
import { getDb } from '../../db/index.js';
import { requireAuth } from '../../middleware/auth.js';
import { recordAuditLog } from '../../utils/audit.js';
import { notFound } from '../../utils/errors.js';

export const devicesRouter = Router();

devicesRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const devicesRes = await db.query(
      `SELECT d.*,
              (SELECT COUNT(*)::int FROM playback_sessions ps
               WHERE ps.device_id = d.id AND ps.status = 'active' AND ps.expires_at > NOW()) AS active_sessions
       FROM devices d
       WHERE d.user_id = $1
       ORDER BY d.last_seen_at DESC`,
      [req.user!.id]
    );

    const sessionsRes = await db.query(
      `SELECT ps.id, ps.title_id, ps.quality_label, ps.status, ps.started_at, ps.last_heartbeat_at, ps.expires_at,
              t.title AS title_name, t.slug AS title_slug, d.device_name, d.platform
       FROM playback_sessions ps
       JOIN media_titles t ON t.id = ps.title_id
       JOIN devices d ON d.id = ps.device_id
       WHERE ps.user_id = $1 AND ps.status = 'active' AND ps.expires_at > NOW()
       ORDER BY ps.last_heartbeat_at DESC`,
      [req.user!.id]
    );

    res.json({
      devices: devicesRes.rows,
      activeSessions: sessionsRes.rows
    });
  } catch (err) {
    next(err);
  }
});

devicesRouter.post('/:id/revoke', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const deviceId = String(req.params.id);

    const devRes = await db.query('SELECT id FROM devices WHERE id = $1 AND user_id = $2', [deviceId, req.user!.id]);
    if (devRes.rows.length === 0) throw notFound('Device not found');

    await db.transaction(async (tx) => {
      await tx.query('UPDATE devices SET revoked_at = NOW() WHERE id = $1', [deviceId]);
      await tx.query(
        `UPDATE playback_sessions SET status = 'revoked', ended_at = NOW()
         WHERE device_id = $1 AND status = 'active'`,
        [deviceId]
      );
      await recordAuditLog(
        {
          actorUserId: req.user!.id,
          action: 'device.revoked',
          entityType: 'device',
          entityId: deviceId,
          requestId: req.requestId
        },
        tx
      );
    });

    res.json({ revoked: true });
  } catch (err) {
    next(err);
  }
});

devicesRouter.post('/:id/restore', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const deviceId = String(req.params.id);
    const updated = await db.query(
      'UPDATE devices SET revoked_at = NULL WHERE id = $1 AND user_id = $2 RETURNING id',
      [deviceId, req.user!.id]
    );
    if (updated.rows.length === 0) throw notFound('Device not found');
    res.json({ restored: true });
  } catch (err) {
    next(err);
  }
});

devicesRouter.post('/sessions/:sessionId/terminate', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const sessionId = String(req.params.sessionId);
    const updated = await db.query(
      `UPDATE playback_sessions SET status = 'revoked', ended_at = NOW()
       WHERE id = $1 AND user_id = $2 AND status = 'active'
       RETURNING id`,
      [sessionId, req.user!.id]
    );
    if (updated.rows.length === 0) throw notFound('Active playback session not found');
    res.json({ terminated: true });
  } catch (err) {
    next(err);
  }
});
