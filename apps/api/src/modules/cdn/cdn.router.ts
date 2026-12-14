import { Router } from 'express';
import fs from 'node:fs';
import { getDb } from '../../db/index.js';
import { isIncidentActive } from '../../middleware/incidentSimulator.js';
import { objectStorage } from '../../services/storage.js';
import { verifyCdnSignature, verifyPlaybackToken } from '../../utils/crypto.js';
import { forbidden, notFound, serviceUnavailable, unauthorized } from '../../utils/errors.js';

export const cdnRouter = Router();

const POSTER_PALETTES: Array<[string, string, string]> = [
  ['#1A0E0E', '#E5382B', '#F59E0B'],
  ['#0C1622', '#0EA5E9', '#38BDF8'],
  ['#16121E', '#F43F5E', '#FB923C'],
  ['#0F1A14', '#10B981', '#A3E635'],
  ['#1C150C', '#D97706', '#FDE047'],
  ['#15141B', '#E11D48', '#FDA4AF']
];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function buildArtworkSvg(title: string, category: string, year: string, slug: string, wide: boolean): string {
  const palette = POSTER_PALETTES[hashString(slug) % POSTER_PALETTES.length];
  const [bg, primary, accent] = palette;
  const width = wide ? 1280 : 600;
  const height = wide ? 720 : 900;
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const initials = safeTitle
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase();

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg}"/>
      <stop offset="55%" stop-color="#0B0C10"/>
      <stop offset="100%" stop-color="${primary}" stop-opacity="0.35"/>
    </linearGradient>
    <radialGradient id="spot" cx="72%" cy="28%" r="55%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="${bg}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#g)"/>
  <rect width="${width}" height="${height}" fill="url(#spot)"/>
  <g opacity="0.14" stroke="#ffffff" stroke-width="1">
    <line x1="0" y1="${height * 0.25}" x2="${width}" y2="${height * 0.25}"/>
    <line x1="0" y1="${height * 0.75}" x2="${width}" y2="${height * 0.75}"/>
    <circle cx="${width * 0.72}" cy="${height * 0.34}" r="${wide ? 180 : 140}" fill="none"/>
    <circle cx="${width * 0.72}" cy="${height * 0.34}" r="${wide ? 260 : 200}" fill="none"/>
  </g>
  <text x="${wide ? 90 : 44}" y="${wide ? 120 : 90}" fill="${accent}" font-family="system-ui, sans-serif" font-size="${wide ? 20 : 16}" font-weight="700" letter-spacing="4">${category.toUpperCase()} • ${year}</text>
  <text x="${wide ? 90 : 44}" y="${height - (wide ? 110 : 130)}" fill="#F5F3EE" font-family="system-ui, sans-serif" font-size="${wide ? 64 : 40}" font-weight="800">${safeTitle}</text>
  <rect x="${wide ? 90 : 44}" y="${height - (wide ? 72 : 90)}" width="86" height="6" rx="3" fill="${primary}"/>
  <text x="${width - (wide ? 110 : 60)}" y="${wide ? 130 : 100}" text-anchor="end" fill="#ffffff" fill-opacity="0.08" font-family="system-ui, sans-serif" font-size="${wide ? 140 : 96}" font-weight="900">${initials}</text>
</svg>`;
}

cdnRouter.get('/poster/:slugFile', async (req, res) => {
  const slug = String(req.params.slugFile).replace(/\.svg$/i, '');
  const db = getDb();
  const row = await db.query<{ title: string; category: string; release_year: number }>(
    'SELECT title, category, release_year FROM media_titles WHERE slug = $1',
    [slug]
  );
  const meta = row.rows[0];
  const svg = buildArtworkSvg(
    meta?.title ?? slug.replace(/-/g, ' '),
    meta?.category ?? 'Cinema',
    String(meta?.release_year ?? 2026),
    slug,
    false
  );
  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(svg);
});

cdnRouter.get('/backdrop/:slugFile', async (req, res) => {
  const slug = String(req.params.slugFile).replace(/\.svg$/i, '');
  const db = getDb();
  const row = await db.query<{ title: string; category: string; release_year: number }>(
    'SELECT title, category, release_year FROM media_titles WHERE slug = $1',
    [slug]
  );
  const meta = row.rows[0];
  const svg = buildArtworkSvg(
    meta?.title ?? slug.replace(/-/g, ' '),
    meta?.category ?? 'Feature',
    String(meta?.release_year ?? 2026),
    slug,
    true
  );
  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(svg);
});

cdnRouter.get('/stream', async (req, res, next) => {
  try {
    const key = String(req.query.key ?? '');
    const exp = Number(req.query.exp ?? 0);
    const sig = String(req.query.sig ?? '');
    const playbackToken = typeof req.query.pt === 'string' ? req.query.pt : '';

    if (!verifyCdnSignature(key, exp, sig)) {
      throw forbidden('Invalid or expired signed media URL', 'INVALID_SIGNED_URL');
    }

    const interruption = await isIncidentActive('playback_interruption');
    if (interruption.enabled) {
      throw serviceUnavailable('CDN edge stream interrupted (incident active)', 'PLAYBACK_INTERRUPTION');
    }

    // Server-side entitlement check when streaming a rendition via playback token
    if (key.startsWith('renditions/') || key.startsWith('sources/')) {
      if (!playbackToken) {
        throw unauthorized('Playback authorization token required', 'MISSING_PLAYBACK_TOKEN');
      }
      let claims;
      try {
        claims = verifyPlaybackToken(playbackToken);
      } catch {
        throw unauthorized('Playback token expired or invalid', 'PLAYBACK_TOKEN_EXPIRED');
      }

      const db = getDb();
      const sessionRes = await db.query<{ status: string; expires_at: string }>(
        'SELECT status, expires_at FROM playback_sessions WHERE id = $1',
        [claims.sid]
      );
      const session = sessionRes.rows[0];
      if (!session || session.status !== 'active' || new Date(session.expires_at).getTime() <= Date.now()) {
        throw unauthorized('Playback session revoked or expired', 'SESSION_REVOKED');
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
          [claims.sub]
        );
        const tier = entRes.rows[0]?.tier_rank ?? 0;
        if (tier < requiredTier) {
          throw forbidden('Expired subscriber cannot stream protected asset', 'SUBSCRIPTION_INACTIVE');
        }
      }
    }

    const stat = await objectStorage.getObjectStat(key);
    if (!stat.exists) {
      throw notFound('Media object not found in storage');
    }

    const totalSize = stat.size;
    const range = req.headers.range;
    const contentType = key.endsWith('.webm') ? 'video/webm' : 'video/mp4';

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;
      if (Number.isNaN(start) || start >= totalSize || end >= totalSize || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
        'Cache-Control': 'private, no-store'
      });
      fs.createReadStream(stat.fullPath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': totalSize,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'private, no-store'
      });
      fs.createReadStream(stat.fullPath).pipe(res);
    }
  } catch (err) {
    next(err);
  }
});
