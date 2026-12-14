import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export interface PlaybackTokenClaims {
  sub: string; // user_id
  sid: string; // playback_session_id
  aid: string; // asset_id
  tid: string; // title_id
  did: string; // device_id
  jti: string; // token unique ID
  tier: number;
  type: 'playback';
}

export function sha256(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function signPlaybackToken(claims: Omit<PlaybackTokenClaims, 'type'>, ttlSeconds = env.playbackTokenTtlSeconds): string {
  return jwt.sign({ ...claims, type: 'playback' }, env.playbackSigningSecret, {
    algorithm: 'HS256',
    expiresIn: ttlSeconds
  });
}

export function verifyPlaybackToken(token: string): PlaybackTokenClaims {
  const decoded = jwt.verify(token, env.playbackSigningSecret, {
    algorithms: ['HS256']
  }) as PlaybackTokenClaims;
  if (decoded.type !== 'playback' || !decoded.sub || !decoded.sid || !decoded.aid || !decoded.jti) {
    throw new Error('Malformed playback token');
  }
  return decoded;
}

export function signCdnUrl(storageKey: string, ttlSeconds = env.cdnUrlTtlSeconds): {
  url: string;
  expiresAt: number;
  signature: string;
} {
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${storageKey}:${expiresAt}`;
  const signature = crypto.createHmac('sha256', env.cdnSigningSecret).update(payload).digest('hex');
  const encodedKey = encodeURIComponent(storageKey);
  return {
    url: `/api/v1/cdn/stream?key=${encodedKey}&exp=${expiresAt}&sig=${signature}`,
    expiresAt,
    signature
  };
}

export function verifyCdnSignature(storageKey: string, exp: number, signature: string): boolean {
  if (!storageKey || !Number.isFinite(exp) || !signature) return false;
  if (Math.floor(Date.now() / 1000) > exp) return false;
  const expected = crypto
    .createHmac('sha256', env.cdnSigningSecret)
    .update(`${storageKey}:${exp}`)
    .digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signWebhookPayload(payload: string): string {
  return crypto.createHmac('sha256', env.paymentWebhookSecret).update(payload).digest('hex');
}

export function verifyWebhookSignature(payload: string, signature: string): boolean {
  if (!signature) return false;
  const expected = signWebhookPayload(payload);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
