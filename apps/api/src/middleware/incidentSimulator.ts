import type { Request, Response, NextFunction } from 'express';
import { getDb } from '../db/index.js';

export type IncidentKey =
  | 'failed_transcoding'
  | 'playback_interruption'
  | 'entitlement_mismatch'
  | 'high_api_latency'
  | 'media_storage_outage';

export async function isIncidentActive(key: IncidentKey): Promise<{ enabled: boolean; config: Record<string, unknown> }> {
  try {
    const db = getDb();
    const res = await db.query<{ enabled: boolean; config_json: Record<string, unknown> }>(
      'SELECT enabled, config_json FROM incident_flags WHERE key = $1',
      [key]
    );
    const row = res.rows[0];
    return {
      enabled: Boolean(row?.enabled),
      config: row?.config_json ?? {}
    };
  } catch {
    return { enabled: false, config: {} };
  }
}

export async function incidentLatencyMiddleware(req: Request, _res: Response, next: NextFunction) {
  if (req.path.startsWith('/api/v1/ops') || req.path.startsWith('/api/v1/health')) {
    next();
    return;
  }
  const incident = await isIncidentActive('high_api_latency');
  if (incident.enabled) {
    const delayMs = Math.min(Number(incident.config.delayMs ?? 350), 2000);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  next();
}
