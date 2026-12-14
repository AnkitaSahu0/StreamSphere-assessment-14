import { Router } from 'express';
import { getDb } from '../../db/index.js';
import { optionalAuth, requireAuth, requireRole } from '../../middleware/auth.js';
import { callPythonRecommendations } from '../../services/mediaClient.js';

export const analyticsRouter = Router();

analyticsRouter.get('/recommendations', optionalAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const limit = Math.min(20, Math.max(1, Number(req.query.limit ?? 8)));

    const catalogRes = await db.query<{
      id: string;
      slug: string;
      title: string;
      subtitle: string | null;
      category: string;
      genres: string[];
      release_year: number;
      duration_seconds: number;
      age_rating: string;
      required_tier_rank: number;
      trending_score: string;
      poster_url: string | null;
      backdrop_url: string | null;
    }>(
      `SELECT id, slug, title, subtitle, category, genres, release_year, duration_seconds,
              age_rating, required_tier_rank, trending_score::text, poster_url, backdrop_url
       FROM media_titles
       WHERE status = 'published'
       ORDER BY trending_score DESC`
    );

    const historyRows = req.user
      ? (
          await db.query<{
            title_id: string;
            genres: string[];
            category: string;
            completion_pct: string;
            last_watched_at: string;
          }>(
            `SELECT wp.title_id, t.genres, t.category, wp.completion_pct::text, wp.last_watched_at::text
             FROM watch_progress wp
             JOIN media_titles t ON t.id = wp.title_id
             WHERE wp.user_id = $1
             ORDER BY wp.last_watched_at DESC
             LIMIT 30`,
            [req.user.id]
          )
        ).rows
      : [];

    const ranked = await callPythonRecommendations({
      userId: req.user?.id ?? 'anonymous',
      watchHistory: historyRows.map((h) => ({
        titleId: h.title_id,
        genres: h.genres ?? [],
        category: h.category,
        completionPct: Number(h.completion_pct),
        lastWatchedAt: h.last_watched_at
      })),
      catalog: catalogRes.rows.map((c) => ({
        id: c.id,
        slug: c.slug,
        title: c.title,
        genres: c.genres ?? [],
        category: c.category,
        trendingScore: Number(c.trending_score),
        requiredTierRank: c.required_tier_rank,
        releaseYear: c.release_year
      })),
      limit
    });

    const byId = new Map(catalogRes.rows.map((c) => [c.id, c]));
    const items = ranked.items
      .map((r) => {
        const title = byId.get(r.id);
        return title ? { ...title, recommendationScore: r.score, recommendationReason: r.reason } : null;
      })
      .filter(Boolean);

    res.json({
      strategy: ranked.strategy,
      items
    });
  } catch (err) {
    next(err);
  }
});

analyticsRouter.get(
  '/studio/overview',
  requireAuth,
  requireRole('content_editor', 'media_ops_engineer', 'subscription_support', 'administrator'),
  async (_req, res, next) => {
    try {
      const db = getDb();

      const [countsRes, topTitlesRes, jobStatsRes, revenueRes, categoryRes] = await Promise.all([
        db.query<{
          published_titles: string;
          total_titles: string;
          active_subscribers: string;
          active_sessions: string;
          total_watch_events: string;
        }>(`
          SELECT
            (SELECT COUNT(*) FROM media_titles WHERE status = 'published')::text AS published_titles,
            (SELECT COUNT(*) FROM media_titles)::text AS total_titles,
            (SELECT COUNT(*) FROM subscriptions WHERE status = 'active' AND plan_id <> 'free')::text AS active_subscribers,
            (SELECT COUNT(*) FROM playback_sessions WHERE status = 'active' AND expires_at > NOW())::text AS active_sessions,
            (SELECT COUNT(*) FROM watch_progress)::text AS total_watch_events
        `),
        db.query(
          `SELECT t.id, t.slug, t.title, t.category, t.required_tier_rank, t.trending_score,
                  COUNT(wp.id)::int AS viewers,
                  COALESCE(ROUND(AVG(wp.completion_pct)::numeric, 1), 0)::float AS avg_completion_pct
           FROM media_titles t
           LEFT JOIN watch_progress wp ON wp.title_id = t.id
           GROUP BY t.id
           ORDER BY viewers DESC, t.trending_score DESC
           LIMIT 8`
        ),
        db.query(
          `SELECT status, COUNT(*)::int AS count
           FROM processing_jobs
           GROUP BY status`
        ),
        db.query<{ total_revenue_cents: string; payment_count: string }>(
          `SELECT COALESCE(SUM(amount_cents), 0)::text AS total_revenue_cents, COUNT(*)::text AS payment_count
           FROM payment_events
           WHERE status IN ('succeeded', 'processed')`
        ),
        db.query(
          `SELECT t.category, COUNT(wp.id)::int AS watches
           FROM media_titles t
           LEFT JOIN watch_progress wp ON wp.title_id = t.id
           GROUP BY t.category
           ORDER BY watches DESC`
        )
      ]);

      const counts = countsRes.rows[0];
      res.json({
        kpis: {
          publishedTitles: Number(counts?.published_titles ?? 0),
          totalTitles: Number(counts?.total_titles ?? 0),
          activePaidSubscribers: Number(counts?.active_subscribers ?? 0),
          activePlaybackSessions: Number(counts?.active_sessions ?? 0),
          totalWatchEvents: Number(counts?.total_watch_events ?? 0),
          totalRevenueCents: Number(revenueRes.rows[0]?.total_revenue_cents ?? 0),
          paymentCount: Number(revenueRes.rows[0]?.payment_count ?? 0)
        },
        topTitles: topTitlesRes.rows,
        jobStats: jobStatsRes.rows,
        categoryBreakdown: categoryRes.rows
      });
    } catch (err) {
      next(err);
    }
  }
);
