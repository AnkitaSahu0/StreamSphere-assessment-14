import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDb } from '../../db/index.js';
import { optionalAuth, requireAuth, requireRole } from '../../middleware/auth.js';
import { recordAuditLog } from '../../utils/audit.js';
import { conflict, notFound } from '../../utils/errors.js';

export const catalogRouter = Router();

const listQuerySchema = z.object({
  q: z.string().max(120).optional(),
  category: z.enum(['film', 'series', 'documentary', 'short']).optional(),
  genre: z.string().max(60).optional(),
  tier: z.coerce.number().int().min(0).max(10).optional(),
  status: z.enum(['draft', 'processing', 'published', 'archived']).optional(),
  featured: z.enum(['true', 'false']).optional(),
  sort: z.enum(['trending', 'newest', 'title', 'duration']).default('trending'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12)
});

const createTitleSchema = z.object({
  title: z.string().min(2).max(160).trim(),
  slug: z
    .string()
    .min(2)
    .max(160)
    .regex(/^[a-z0-9-]+$/),
  subtitle: z.string().max(240).optional(),
  synopsis: z.string().min(10).max(2000),
  category: z.enum(['film', 'series', 'documentary', 'short']),
  genres: z.array(z.string().min(1)).min(1),
  releaseYear: z.number().int().min(1920).max(2035),
  durationSeconds: z.number().int().min(10).max(36000),
  ageRating: z.string().min(1).max(12).default('PG-13'),
  director: z.string().min(2).max(120),
  castMembers: z.array(z.string()).default([]),
  requiredTierRank: z.number().int().min(0).max(3).default(1),
  featured: z.boolean().default(false),
  posterUrl: z.string().max(500).optional(),
  backdropUrl: z.string().max(500).optional()
});

const updateTitleSchema = createTitleSchema.partial().extend({
  status: z.enum(['draft', 'processing', 'published', 'archived']).optional()
});

catalogRouter.get('/genres', async (_req, res, next) => {
  try {
    const db = getDb();
    const rows = await db.query<{ genre: string; count: string }>(
      `SELECT UNNEST(genres) AS genre, COUNT(*)::text AS count
       FROM media_titles
       WHERE status = 'published'
       GROUP BY genre
       ORDER BY count DESC, genre ASC`
    );
    res.json({
      genres: rows.rows.map((r) => ({ name: r.genre, count: Number(r.count) }))
    });
  } catch (err) {
    next(err);
  }
});

catalogRouter.get('/titles', optionalAuth, async (req, res, next) => {
  try {
    const query = listQuerySchema.parse(req.query);
    const db = getDb();

    const isStaff =
      req.user &&
      ['content_editor', 'media_ops_engineer', 'administrator'].includes(req.user.role);

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (query.status && isStaff) {
      params.push(query.status);
      conditions.push(`status = $${params.length}`);
    } else if (!isStaff || !query.status) {
      if (!isStaff) {
        conditions.push(`status = 'published'`);
      }
    }

    if (query.q) {
      params.push(`%${query.q.trim()}%`);
      conditions.push(
        `(title ILIKE $${params.length} OR synopsis ILIKE $${params.length} OR director ILIKE $${params.length})`
      );
    }

    if (query.category) {
      params.push(query.category);
      conditions.push(`category = $${params.length}`);
    }

    if (query.genre) {
      params.push(query.genre);
      conditions.push(`$${params.length} = ANY(genres)`);
    }

    if (query.tier !== undefined) {
      params.push(query.tier);
      conditions.push(`required_tier_rank <= $${params.length}`);
    }

    if (query.featured === 'true') {
      conditions.push(`featured = TRUE`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderMap: Record<string, string> = {
      trending: 'featured DESC, trending_score DESC, published_at DESC NULLS LAST',
      newest: 'release_year DESC, created_at DESC',
      title: 'title ASC',
      duration: 'duration_seconds DESC'
    };

    const countRes = await db.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM media_titles ${whereClause}`,
      params
    );
    const total = Number(countRes.rows[0]?.total ?? 0);

    const offset = (query.page - 1) * query.limit;
    const listParams = [...params, query.limit, offset];

    const titlesRes = await db.query(
      `SELECT t.*,
              COALESCE(
                (SELECT COUNT(*)::int FROM media_assets a WHERE a.title_id = t.id),
                0
              ) AS asset_count
       FROM media_titles t
       ${whereClause}
       ORDER BY ${orderMap[query.sort]}
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );

    res.json({
      items: titlesRes.rows,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit))
      }
    });
  } catch (err) {
    next(err);
  }
});

catalogRouter.get('/titles/:slugOrId', optionalAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const param = String(req.params.slugOrId);
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(param);

    const titleRes = await db.query<Record<string, unknown>>(
      isUuid ? 'SELECT * FROM media_titles WHERE id = $1' : 'SELECT * FROM media_titles WHERE slug = $1',
      [param]
    );
    const title = titleRes.rows[0];
    if (!title) {
      throw notFound('Media title not found', 'TITLE_NOT_FOUND');
    }

    const isStaff =
      req.user &&
      ['content_editor', 'media_ops_engineer', 'administrator'].includes(req.user.role);
    if (title.status !== 'published' && !isStaff) {
      throw notFound('Media title not found', 'TITLE_NOT_FOUND');
    }

    const assetsRes = await db.query(
      `SELECT a.*,
              COALESCE(
                (SELECT json_agg(r ORDER BY r.bitrate_kbps DESC)
                 FROM renditions r WHERE r.asset_id = a.id),
                '[]'::json
              ) AS renditions
       FROM media_assets a
       WHERE a.title_id = $1
       ORDER BY a.created_at DESC`,
      [title.id]
    );

    let progress = null;
    if (req.user) {
      const progRes = await db.query(
        'SELECT position_seconds, duration_seconds, completion_pct, completed, last_watched_at FROM watch_progress WHERE user_id = $1 AND title_id = $2',
        [req.user.id, title.id]
      );
      progress = progRes.rows[0] ?? null;
    }

    const relatedRes = await db.query(
      `SELECT id, slug, title, subtitle, category, genres, release_year, duration_seconds, age_rating, required_tier_rank, poster_url, backdrop_url
       FROM media_titles
       WHERE status = 'published' AND id <> $1
       ORDER BY trending_score DESC
       LIMIT 6`,
      [title.id]
    );

    res.json({
      title,
      assets: assetsRes.rows,
      progress,
      related: relatedRes.rows
    });
  } catch (err) {
    next(err);
  }
});

catalogRouter.post(
  '/titles',
  requireAuth,
  requireRole('content_editor', 'administrator'),
  async (req, res, next) => {
    try {
      const body = createTitleSchema.parse(req.body);
      const db = getDb();

      const dup = await db.query('SELECT id FROM media_titles WHERE slug = $1', [body.slug]);
      if (dup.rows.length > 0) {
        throw conflict('A title with this slug already exists', 'SLUG_EXISTS');
      }

      const id = uuidv4();
      const posterUrl = body.posterUrl || `/api/v1/cdn/poster/${body.slug}.svg`;
      const backdropUrl = body.backdropUrl || `/api/v1/cdn/backdrop/${body.slug}.svg`;

      const inserted = await db.query(
        `INSERT INTO media_titles (
           id, slug, title, subtitle, synopsis, category, genres, release_year,
           duration_seconds, age_rating, director, cast_members, required_tier_rank,
           status, featured, poster_url, backdrop_url, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'draft',$14,$15,$16,$17)
         RETURNING *`,
        [
          id,
          body.slug,
          body.title,
          body.subtitle ?? null,
          body.synopsis,
          body.category,
          body.genres,
          body.releaseYear,
          body.durationSeconds,
          body.ageRating,
          body.director,
          body.castMembers,
          body.requiredTierRank,
          body.featured,
          posterUrl,
          backdropUrl,
          req.user!.id
        ]
      );

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'title.created',
        entityType: 'media_title',
        entityId: id,
        details: { slug: body.slug, title: body.title },
        requestId: req.requestId
      });

      res.status(201).json({ title: inserted.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

catalogRouter.patch(
  '/titles/:id',
  requireAuth,
  requireRole('content_editor', 'administrator'),
  async (req, res, next) => {
    try {
      const body = updateTitleSchema.parse(req.body);
      const db = getDb();
      const id = String(req.params.id);

      const existing = await db.query('SELECT * FROM media_titles WHERE id = $1', [id]);
      if (existing.rows.length === 0) {
        throw notFound('Media title not found');
      }

      const fields: string[] = [];
      const values: unknown[] = [];

      const map: Record<string, unknown> = {
        title: body.title,
        subtitle: body.subtitle,
        synopsis: body.synopsis,
        category: body.category,
        genres: body.genres,
        release_year: body.releaseYear,
        duration_seconds: body.durationSeconds,
        age_rating: body.ageRating,
        director: body.director,
        cast_members: body.castMembers,
        required_tier_rank: body.requiredTierRank,
        featured: body.featured,
        status: body.status
      };

      for (const [col, val] of Object.entries(map)) {
        if (val !== undefined) {
          values.push(val);
          fields.push(`${col} = $${values.length}`);
        }
      }

      if (body.status === 'published') {
        fields.push('published_at = COALESCE(published_at, NOW())');
      }
      fields.push('updated_at = NOW()');
      values.push(id);

      const updated = await db.query(
        `UPDATE media_titles SET ${fields.join(', ')} WHERE id = $${values.length} RETURNING *`,
        values
      );

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'title.updated',
        entityType: 'media_title',
        entityId: id,
        details: body as Record<string, unknown>,
        requestId: req.requestId
      });

      res.json({ title: updated.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

catalogRouter.post(
  '/titles/:id/publish',
  requireAuth,
  requireRole('content_editor', 'administrator'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const id = String(req.params.id);
      const updated = await db.query(
        `UPDATE media_titles
         SET status = 'published', published_at = COALESCE(published_at, NOW()), updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id]
      );
      if (updated.rows.length === 0) throw notFound('Media title not found');

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'title.published',
        entityType: 'media_title',
        entityId: id,
        requestId: req.requestId
      });

      res.json({ title: updated.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

catalogRouter.delete(
  '/titles/:id',
  requireAuth,
  requireRole('content_editor', 'administrator'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const id = String(req.params.id);
      const updated = await db.query(
        `UPDATE media_titles SET status = 'archived', updated_at = NOW() WHERE id = $1 RETURNING id, status`,
        [id]
      );
      if (updated.rows.length === 0) throw notFound('Media title not found');

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'title.archived',
        entityType: 'media_title',
        entityId: id,
        requestId: req.requestId
      });

      res.json({ archived: true, id });
    } catch (err) {
      next(err);
    }
  }
);
