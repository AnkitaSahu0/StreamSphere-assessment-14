import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { metrics } from '../../config/metrics.js';
import { getDb } from '../../db/index.js';
import { requireAuth } from '../../middleware/auth.js';
import { isIncidentActive } from '../../middleware/incidentSimulator.js';
import { recordAuditLog } from '../../utils/audit.js';
import { signCdnUrl, signPlaybackToken, verifyPlaybackToken } from '../../utils/crypto.js';
import { conflict, forbidden, notFound, serviceUnavailable, unauthorized } from '../../utils/errors.js';

export const playbackRouter = Router();

const RESOLUTION_RANK: Record<string, number> = {
  '480p': 1,
  '720p': 2,
  '1080p': 3,
  '4k': 4
};

const authorizeSchema = z.object({
  titleId: z.string().uuid(),
  deviceFingerprint: z.string().min(3).max(128).default('web-browser-default'),
  deviceName: z.string().min(2).max(100).default('Web Browser'),
  platform: z.string().min(2).max(50).default('web'),
  preferredQuality: z.enum(['1080p', '720p', '480p']).optional()
});

const heartbeatSchema = z.object({
  playbackToken: z.string().min(10),
  positionSeconds: z.number().int().min(0).max(86400),
  qualityLabel: z.enum(['1080p', '720p', '480p']).optional()
});

const verifyLinkSchema = z.object({
  playbackToken: z.string().min(10),
  ticketNonce: z.string().min(4).max(128).optional()
});

const endSchema = z.object({
  sessionId: z.string().uuid()
});

playbackRouter.post('/authorize', requireAuth, async (req, res, next) => {
  try {
    const body = authorizeSchema.parse(req.body);
    const db = getDb();

    const interruption = await isIncidentActive('playback_interruption');
    if (interruption.enabled) {
      metrics.incPlaybackAuth(false);
      throw serviceUnavailable('Playback origin edge temporarily unavailable (incident active)', 'PLAYBACK_INTERRUPTION');
    }

    const titleRes = await db.query<{
      id: string;
      title: string;
      slug: string;
      duration_seconds: number;
      required_tier_rank: number;
      status: string;
    }>('SELECT id, title, slug, duration_seconds, required_tier_rank, status FROM media_titles WHERE id = $1', [
      body.titleId
    ]);

    const title = titleRes.rows[0];
    if (!title) {
      throw notFound('Media title not found', 'TITLE_NOT_FOUND');
    }

    const isStaff = ['content_editor', 'media_ops_engineer', 'administrator'].includes(req.user!.role);
    if (title.status !== 'published' && !isStaff) {
      throw notFound('Media title not available for playback', 'TITLE_NOT_PUBLISHED');
    }

    // Check active entitlement server-side
    const mismatch = await isIncidentActive('entitlement_mismatch');
    const entRes = await db.query<{
      id: string;
      tier_rank: number;
      max_resolution: string;
      max_concurrent_devices: number;
      valid_until: string;
    }>(
      `SELECT id, tier_rank, max_resolution, max_concurrent_devices, valid_until
       FROM entitlements
       WHERE user_id = $1 AND status = 'active' AND valid_until > NOW()
       ORDER BY tier_rank DESC
       LIMIT 1`,
      [req.user!.id]
    );

    const entitlement = entRes.rows[0];
    const effectiveTier = mismatch.enabled ? 0 : (entitlement?.tier_rank ?? 0);
    const maxResolution = entitlement?.max_resolution ?? '480p';
    const maxDevices = entitlement?.max_concurrent_devices ?? 1;

    if (title.required_tier_rank > 0 && (!entitlement || effectiveTier < title.required_tier_rank)) {
      metrics.incPlaybackAuth(false);
      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'playback.denied_entitlement',
        entityType: 'media_title',
        entityId: title.id,
        details: {
          requiredTier: title.required_tier_rank,
          effectiveTier,
          incidentMismatch: mismatch.enabled
        },
        requestId: req.requestId
      });
      throw forbidden(
        entitlement
          ? 'Your current plan does not include this title tier. Upgrade to unlock playback.'
          : 'Your subscription is inactive or expired. Renew your plan to continue watching.',
        entitlement ? 'TIER_UPGRADE_REQUIRED' : 'SUBSCRIPTION_INACTIVE',
        { requiredTierRank: title.required_tier_rank, currentTierRank: effectiveTier }
      );
    }

    // Locate ready asset & renditions
    const assetRes = await db.query<{ id: string; duration_seconds: number }>(
      `SELECT id, duration_seconds FROM media_assets
       WHERE title_id = $1 AND validation_status = 'valid'
       ORDER BY created_at DESC
       LIMIT 1`,
      [title.id]
    );

    const asset = assetRes.rows[0];
    if (!asset) {
      throw notFound('No playable media asset ready for this title', 'ASSET_NOT_READY');
    }

    const renditionsRes = await db.query<{
      id: string;
      quality_label: string;
      width: number;
      height: number;
      bitrate_kbps: number;
      storage_key: string;
    }>(
      `SELECT id, quality_label, width, height, bitrate_kbps, storage_key
       FROM renditions
       WHERE asset_id = $1 AND status = 'ready'
       ORDER BY bitrate_kbps DESC`,
      [asset.id]
    );

    if (renditionsRes.rows.length === 0) {
      throw notFound('Media renditions are still processing', 'RENDITIONS_NOT_READY');
    }

    const allowedRank = RESOLUTION_RANK[maxResolution] ?? 1;
    let permittedRenditions = renditionsRes.rows.filter(
      (r) => (RESOLUTION_RANK[r.quality_label] ?? 1) <= allowedRank
    );
    if (permittedRenditions.length === 0) {
      permittedRenditions = [renditionsRes.rows[renditionsRes.rows.length - 1]];
    }

    const selectedRendition =
      permittedRenditions.find((r) => r.quality_label === body.preferredQuality) ?? permittedRenditions[0];

    // Atomic transaction for device registration, concurrent stream limits, and session creation
    const sessionData = await db.transaction(async (tx) => {
      const existingDeviceRes = await tx.query<{ id: string; revoked_at: string | null }>(
        'SELECT id, revoked_at FROM devices WHERE user_id = $1 AND device_fingerprint = $2',
        [req.user!.id, body.deviceFingerprint]
      );

      let deviceId: string;
      if (existingDeviceRes.rows[0]) {
        if (existingDeviceRes.rows[0].revoked_at) {
          throw forbidden('This device has been revoked from your account', 'DEVICE_REVOKED');
        }
        deviceId = existingDeviceRes.rows[0].id;
        await tx.query('UPDATE devices SET device_name = $2, platform = $3, last_seen_at = NOW() WHERE id = $1', [
          deviceId,
          body.deviceName,
          body.platform
        ]);
      } else {
        deviceId = uuidv4();
        await tx.query(
          `INSERT INTO devices (id, user_id, device_fingerprint, device_name, platform)
           VALUES ($1, $2, $3, $4, $5)`,
          [deviceId, req.user!.id, body.deviceFingerprint, body.deviceName, body.platform]
        );
      }

      // Expire timed-out sessions first
      await tx.query(
        `UPDATE playback_sessions
         SET status = 'expired', ended_at = NOW()
         WHERE user_id = $1 AND status = 'active'
           AND (expires_at <= NOW() OR last_heartbeat_at < NOW() - ($2 * INTERVAL '1 second'))`,
        [req.user!.id, env.playbackSessionIdleSeconds]
      );

      // Lock active sessions for this user to enforce concurrent device limits safely
      const activeSessions = await tx.query<{ id: string; device_id: string }>(
        `SELECT id, device_id FROM playback_sessions
         WHERE user_id = $1 AND status = 'active' AND expires_at > NOW()
         FOR UPDATE`,
        [req.user!.id]
      );

      const distinctOtherDevices = new Set(
        activeSessions.rows.filter((s) => s.device_id !== deviceId).map((s) => s.device_id)
      );

      if (distinctOtherDevices.size >= maxDevices) {
        throw conflict(
          `Concurrent playback limit reached (${maxDevices} active device${maxDevices > 1 ? 's' : ''} allowed on your plan).`,
          'CONCURRENT_DEVICE_LIMIT',
          { maxConcurrentDevices: maxDevices, activeDeviceCount: distinctOtherDevices.size }
        );
      }

      // Close previous active session on the same device so one device holds one clean session
      await tx.query(
        `UPDATE playback_sessions
         SET status = 'ended', ended_at = NOW()
         WHERE user_id = $1 AND device_id = $2 AND status = 'active'`,
        [req.user!.id, deviceId]
      );

      const sessionId = uuidv4();
      const tokenJti = uuidv4();
      const expiresAt = new Date(Date.now() + env.playbackTokenTtlSeconds * 1000);

      await tx.query(
        `INSERT INTO playback_sessions (id, user_id, title_id, asset_id, device_id, token_jti, quality_label, status, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'active', $8)`,
        [sessionId, req.user!.id, title.id, asset.id, deviceId, tokenJti, selectedRendition.quality_label, expiresAt.toISOString()]
      );

      return { sessionId, deviceId, tokenJti, expiresAt };
    });

    const playbackToken = signPlaybackToken({
      sub: req.user!.id,
      sid: sessionData.sessionId,
      aid: asset.id,
      tid: title.id,
      did: sessionData.deviceId,
      jti: sessionData.tokenJti,
      tier: effectiveTier
    });

    const streamTicket = uuidv4();

    const progressRes = await db.query<{ position_seconds: number }>(
      'SELECT position_seconds FROM watch_progress WHERE user_id = $1 AND title_id = $2',
      [req.user!.id, title.id]
    );

    const signedRenditions = permittedRenditions.map((r) => {
      const signed = signCdnUrl(r.storage_key);
      return {
        qualityLabel: r.quality_label,
        width: r.width,
        height: r.height,
        bitrateKbps: r.bitrate_kbps,
        streamUrl: `${signed.url}&pt=${encodeURIComponent(playbackToken)}`,
        expiresAt: signed.expiresAt
      };
    });

    metrics.incPlaybackAuth(true);
    await recordAuditLog({
      actorUserId: req.user!.id,
      action: 'playback.authorized',
      entityType: 'playback_session',
      entityId: sessionData.sessionId,
      details: { titleId: title.id, quality: selectedRendition.quality_label, deviceId: sessionData.deviceId },
      requestId: req.requestId
    });

    res.json({
      sessionId: sessionData.sessionId,
      deviceId: sessionData.deviceId,
      playbackToken,
      streamTicket,
      expiresAt: sessionData.expiresAt,
      resumePositionSeconds: progressRes.rows[0]?.position_seconds ?? 0,
      selectedQuality: selectedRendition.quality_label,
      renditions: signedRenditions
    });
  } catch (err) {
    next(err);
  }
});

playbackRouter.post('/heartbeat', requireAuth, async (req, res, next) => {
  try {
    const body = heartbeatSchema.parse(req.body);
    let claims;
    try {
      claims = verifyPlaybackToken(body.playbackToken);
    } catch {
      throw unauthorized('Playback token is invalid or expired', 'PLAYBACK_TOKEN_EXPIRED');
    }

    if (claims.sub !== req.user!.id) {
      throw forbidden('Playback token does not belong to current user');
    }

    const db = getDb();
    const sessionRes = await db.query<{
      id: string;
      status: string;
      token_jti: string;
      expires_at: string;
      title_id: string;
    }>('SELECT id, status, token_jti, expires_at, title_id FROM playback_sessions WHERE id = $1', [claims.sid]);

    const session = sessionRes.rows[0];
    if (!session || session.status !== 'active' || session.token_jti !== claims.jti) {
      throw unauthorized('Playback session is no longer active', 'SESSION_REVOKED');
    }
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      await db.query(`UPDATE playback_sessions SET status = 'expired', ended_at = NOW() WHERE id = $1`, [session.id]);
      throw unauthorized('Playback session expired', 'SESSION_EXPIRED');
    }

    // Re-check live subscription entitlement server-side on every heartbeat
    const titleRes = await db.query<{ duration_seconds: number; required_tier_rank: number }>(
      'SELECT duration_seconds, required_tier_rank FROM media_titles WHERE id = $1',
      [claims.tid]
    );
    const title = titleRes.rows[0];
    if (!title) throw notFound('Title not found');

    if (title.required_tier_rank > 0) {
      const entRes = await db.query<{ tier_rank: number }>(
        `SELECT tier_rank FROM entitlements
         WHERE user_id = $1 AND status = 'active' AND valid_until > NOW()
         ORDER BY tier_rank DESC LIMIT 1`,
        [req.user!.id]
      );
      const tier = entRes.rows[0]?.tier_rank ?? 0;
      if (tier < title.required_tier_rank) {
        await db.query(`UPDATE playback_sessions SET status = 'revoked', ended_at = NOW() WHERE id = $1`, [session.id]);
        throw forbidden('Subscription expired or downgraded; playback terminated', 'SUBSCRIPTION_INACTIVE');
      }
    }

    const clampedPos = Math.min(body.positionSeconds, title.duration_seconds);
    const completionPct = Number(((clampedPos / Math.max(1, title.duration_seconds)) * 100).toFixed(2));
    const completed = completionPct >= 90;

    const newExpires = new Date(Date.now() + env.playbackTokenTtlSeconds * 1000);
    const refreshedToken = signPlaybackToken({
      sub: claims.sub,
      sid: claims.sid,
      aid: claims.aid,
      tid: claims.tid,
      did: claims.did,
      jti: claims.jti,
      tier: claims.tier
    });

    await db.transaction(async (tx) => {
      await tx.query(
        `UPDATE playback_sessions
         SET last_heartbeat_at = NOW(), expires_at = $2, quality_label = COALESCE($3, quality_label)
         WHERE id = $1`,
        [session.id, newExpires.toISOString(), body.qualityLabel ?? null]
      );

      await tx.query(
        `INSERT INTO watch_progress (id, user_id, title_id, position_seconds, duration_seconds, completion_pct, completed, last_watched_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         ON CONFLICT (user_id, title_id)
         DO UPDATE SET position_seconds = EXCLUDED.position_seconds,
                       duration_seconds = EXCLUDED.duration_seconds,
                       completion_pct = EXCLUDED.completion_pct,
                       completed = watch_progress.completed OR EXCLUDED.completed,
                       last_watched_at = NOW()`,
        [uuidv4(), req.user!.id, claims.tid, clampedPos, title.duration_seconds, completionPct, completed]
      );
    });

    res.json({
      ok: true,
      sessionId: session.id,
      playbackToken: refreshedToken,
      expiresAt: newExpires.toISOString(),
      positionSeconds: clampedPos,
      completionPct,
      completed
    });
  } catch (err) {
    next(err);
  }
});

playbackRouter.post('/verify-link', requireAuth, async (req, res, next) => {
  try {
    const body = verifyLinkSchema.parse(req.body);
    let claims;
    try {
      claims = verifyPlaybackToken(body.playbackToken);
    } catch {
      throw unauthorized('Playback link expired or tampered', 'PLAYBACK_TOKEN_EXPIRED');
    }

    const db = getDb();

    if (body.ticketNonce) {
      const used = await db.query('SELECT nonce FROM playback_ticket_uses WHERE nonce = $1', [body.ticketNonce]);
      if (used.rows.length > 0) {
        metrics.incReplayDetected();
        await recordAuditLog({
          actorUserId: req.user!.id,
          action: 'playback.token_replay_blocked',
          entityType: 'playback_session',
          entityId: claims.sid,
          details: { nonce: body.ticketNonce },
          requestId: req.requestId
        });
        throw unauthorized('Playback ticket replay detected and blocked', 'TOKEN_REPLAY_DETECTED');
      }
      await db.query('INSERT INTO playback_ticket_uses (nonce, session_id) VALUES ($1, $2)', [
        body.ticketNonce,
        claims.sid
      ]);
    }

    const sessionRes = await db.query<{ status: string; expires_at: string }>(
      'SELECT status, expires_at FROM playback_sessions WHERE id = $1 AND user_id = $2',
      [claims.sid, req.user!.id]
    );
    const session = sessionRes.rows[0];
    if (!session || session.status !== 'active' || new Date(session.expires_at).getTime() <= Date.now()) {
      throw unauthorized('Playback link session is closed or expired', 'SESSION_REVOKED');
    }

    const titleRes = await db.query<{ required_tier_rank: number }>(
      'SELECT required_tier_rank FROM media_titles WHERE id = $1',
      [claims.tid]
    );
    const requiredTier = titleRes.rows[0]?.required_tier_rank ?? 1;

    if (requiredTier > 0) {
      const entRes = await db.query<{ tier_rank: number }>(
        `SELECT tier_rank FROM entitlements
         WHERE user_id = $1 AND status = 'active' AND valid_until > NOW()
         ORDER BY tier_rank DESC LIMIT 1`,
        [req.user!.id]
      );
      const tier = entRes.rows[0]?.tier_rank ?? 0;
      if (tier < requiredTier) {
        throw forbidden(
          'Expired or insufficient subscription cannot replay protected playback link',
          'SUBSCRIPTION_INACTIVE'
        );
      }
    }

    res.json({ valid: true, sessionId: claims.sid, titleId: claims.tid });
  } catch (err) {
    next(err);
  }
});

playbackRouter.post('/end', requireAuth, async (req, res, next) => {
  try {
    const body = endSchema.parse(req.body);
    const db = getDb();
    await db.query(
      `UPDATE playback_sessions
       SET status = 'ended', ended_at = NOW()
       WHERE id = $1 AND user_id = $2 AND status = 'active'`,
      [body.sessionId, req.user!.id]
    );
    res.json({ ended: true });
  } catch (err) {
    next(err);
  }
});

playbackRouter.get('/history', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const resRows = await db.query(
      `SELECT wp.position_seconds, wp.duration_seconds, wp.completion_pct, wp.completed, wp.last_watched_at,
              t.id AS title_id, t.slug, t.title, t.subtitle, t.category, t.genres, t.release_year, t.age_rating, t.poster_url, t.backdrop_url, t.required_tier_rank
       FROM watch_progress wp
       JOIN media_titles t ON t.id = wp.title_id
       WHERE wp.user_id = $1
       ORDER BY wp.last_watched_at DESC
       LIMIT 50`,
      [req.user!.id]
    );
    res.json({ items: resRows.rows });
  } catch (err) {
    next(err);
  }
});

playbackRouter.delete('/history/:titleId', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    await db.query('DELETE FROM watch_progress WHERE user_id = $1 AND title_id = $2', [
      req.user!.id,
      String(req.params.titleId)
    ]);
    res.json({ removed: true });
  } catch (err) {
    next(err);
  }
});
