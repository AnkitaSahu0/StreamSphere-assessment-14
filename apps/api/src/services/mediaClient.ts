import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export interface MediaProcessPayload {
  assetId: string;
  titleId: string;
  filePath: string;
  originalFilename: string;
  mimeType: string;
  simulateFailure?: boolean;
}

export interface MediaProcessResult {
  valid: boolean;
  durationSeconds: number;
  width: number;
  height: number;
  codec: string;
  thumbnailPath: string;
  renditions: Array<{
    qualityLabel: string;
    width: number;
    height: number;
    bitrateKbps: number;
    filePath: string;
    fileSizeBytes: number;
  }>;
  processingMs: number;
}

export interface RecommendationRequest {
  userId: string;
  watchHistory: Array<{
    titleId: string;
    genres: string[];
    category: string;
    completionPct: number;
    lastWatchedAt: string;
  }>;
  catalog: Array<{
    id: string;
    slug: string;
    title: string;
    genres: string[];
    category: string;
    trendingScore: number;
    requiredTierRank: number;
    releaseYear: number;
  }>;
  limit: number;
}

async function fetchWithRetry(url: string, init: RequestInit, retries = 2): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.mediaServiceTimeoutMs);
    try {
      const res = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Key': env.mediaServiceSharedKey,
          ...(init.headers ?? {})
        }
      });
      clearTimeout(timer);
      if (res.status >= 500 && attempt < retries) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Media service request failed');
}

export async function callPythonMediaProcess(payload: MediaProcessPayload): Promise<MediaProcessResult> {
  const res = await fetchWithRetry(`${env.mediaServiceUrl}/api/v1/media/process`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const text = await res.text().catch(() => 'unknown');
    throw new Error(`Media processing failed (${res.status}): ${text}`);
  }
  return (await res.json()) as MediaProcessResult;
}

export async function callPythonRecommendations(payload: RecommendationRequest): Promise<{
  items: Array<{ id: string; score: number; reason: string }>;
  strategy: string;
}> {
  try {
    const res = await fetchWithRetry(
      `${env.mediaServiceUrl}/api/v1/recommendations/rank`,
      {
        method: 'POST',
        body: JSON.stringify(payload)
      },
      1
    );
    if (res.ok) {
      return (await res.json()) as {
        items: Array<{ id: string; score: number; reason: string }>;
        strategy: string;
      };
    }
  } catch (err) {
    logger.warn('Python recommendations unavailable, using deterministic local fallback', {
      error: err instanceof Error ? err.message : 'unknown'
    });
  }

  // Deterministic fallback ranking if Python service is offline
  const genreWeights = new Map<string, number>();
  const watchedIds = new Set<string>();
  for (const h of payload.watchHistory) {
    watchedIds.add(h.titleId);
    const weight = Math.max(0.2, h.completionPct / 100);
    for (const g of h.genres) {
      genreWeights.set(g, (genreWeights.get(g) ?? 0) + weight);
    }
  }

  const scored = payload.catalog
    .filter((item) => !watchedIds.has(item.id))
    .map((item) => {
      const affinity = item.genres.reduce((acc, g) => acc + (genreWeights.get(g) ?? 0), 0);
      const score = Number((affinity * 25 + item.trendingScore).toFixed(2));
      return {
        id: item.id,
        score,
        reason: affinity > 0 ? 'Based on your viewing affinity' : 'Trending across StreamSphere'
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, payload.limit);

  return {
    items: scored,
    strategy: payload.watchHistory.length > 0 ? 'fallback_affinity' : 'fallback_cold_start'
  };
}

export async function checkPythonHealth(): Promise<{ ok: boolean; latencyMs: number }> {
  const start = performance.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(`${env.mediaServiceUrl}/health`, { signal: controller.signal });
    clearTimeout(timer);
    return { ok: res.ok, latencyMs: Number((performance.now() - start).toFixed(2)) };
  } catch {
    return { ok: false, latencyMs: Number((performance.now() - start).toFixed(2)) };
  }
}
