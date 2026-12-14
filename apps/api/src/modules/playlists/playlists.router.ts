import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDb } from '../../db/index.js';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { forbidden, notFound } from '../../utils/errors.js';

export const playlistsRouter = Router();

const createPlaylistSchema = z.object({
  name: z.string().min(2).max(100).trim(),
  description: z.string().max(400).default(''),
  isPublic: z.boolean().default(false)
});

const updatePlaylistSchema = createPlaylistSchema.partial();

const addItemSchema = z.object({
  titleId: z.string().uuid()
});

const reorderSchema = z.object({
  titleIds: z.array(z.string().uuid()).min(1)
});

playlistsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const rows = await db.query(
      `SELECT p.*,
              COUNT(pi.id)::int AS item_count,
              COALESCE(
                (SELECT json_agg(t.poster_url ORDER BY pi2.position ASC)
                 FROM playlist_items pi2
                 JOIN media_titles t ON t.id = pi2.title_id
                 WHERE pi2.playlist_id = p.id
                 LIMIT 4),
                '[]'::json
              ) AS preview_posters
       FROM playlists p
       LEFT JOIN playlist_items pi ON pi.playlist_id = p.id
       WHERE p.user_id = $1
       GROUP BY p.id
       ORDER BY p.updated_at DESC`,
      [req.user!.id]
    );
    res.json({ playlists: rows.rows });
  } catch (err) {
    next(err);
  }
});

playlistsRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const body = createPlaylistSchema.parse(req.body);
    const db = getDb();
    const id = uuidv4();
    const inserted = await db.query(
      `INSERT INTO playlists (id, user_id, name, description, is_public)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [id, req.user!.id, body.name, body.description, body.isPublic]
    );
    res.status(201).json({ playlist: inserted.rows[0] });
  } catch (err) {
    next(err);
  }
});

playlistsRouter.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const id = String(req.params.id);
    const plRes = await db.query<{ id: string; user_id: string; is_public: boolean }>(
      'SELECT * FROM playlists WHERE id = $1',
      [id]
    );
    const playlist = plRes.rows[0];
    if (!playlist) throw notFound('Playlist not found');

    if (!playlist.is_public && playlist.user_id !== req.user?.id) {
      throw forbidden('You do not have access to this private playlist');
    }

    const itemsRes = await db.query(
      `SELECT pi.id AS item_id, pi.position, pi.added_at, t.*
       FROM playlist_items pi
       JOIN media_titles t ON t.id = pi.title_id
       WHERE pi.playlist_id = $1
       ORDER BY pi.position ASC`,
      [id]
    );

    res.json({ playlist, items: itemsRes.rows });
  } catch (err) {
    next(err);
  }
});

playlistsRouter.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const body = updatePlaylistSchema.parse(req.body);
    const db = getDb();
    const id = String(req.params.id);
    const plRes = await db.query<{ user_id: string }>('SELECT user_id FROM playlists WHERE id = $1', [id]);
    const existing = plRes.rows[0];
    if (!existing) throw notFound('Playlist not found');
    if (existing.user_id !== req.user!.id) throw forbidden('Cannot modify another user playlist');

    const updated = await db.query(
      `UPDATE playlists
       SET name = COALESCE($2, name),
           description = COALESCE($3, description),
           is_public = COALESCE($4, is_public),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, body.name ?? null, body.description ?? null, body.isPublic ?? null]
    );

    res.json({ playlist: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

playlistsRouter.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const id = String(req.params.id);
    const plRes = await db.query<{ user_id: string }>('SELECT user_id FROM playlists WHERE id = $1', [id]);
    const existing = plRes.rows[0];
    if (!existing) throw notFound('Playlist not found');
    if (existing.user_id !== req.user!.id) throw forbidden('Cannot delete another user playlist');

    await db.query('DELETE FROM playlists WHERE id = $1', [id]);
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

playlistsRouter.post('/:id/items', requireAuth, async (req, res, next) => {
  try {
    const body = addItemSchema.parse(req.body);
    const db = getDb();
    const playlistId = String(req.params.id);

    const plRes = await db.query<{ user_id: string }>('SELECT user_id FROM playlists WHERE id = $1', [playlistId]);
    const existing = plRes.rows[0];
    if (!existing) throw notFound('Playlist not found');
    if (existing.user_id !== req.user!.id) throw forbidden('Cannot modify another user playlist');

    const titleRes = await db.query('SELECT id FROM media_titles WHERE id = $1', [body.titleId]);
    if (titleRes.rows.length === 0) throw notFound('Title not found');

    const maxPosRes = await db.query<{ next_pos: number }>(
      'SELECT COALESCE(MAX(position), -1)::int + 1 AS next_pos FROM playlist_items WHERE playlist_id = $1',
      [playlistId]
    );
    const nextPos = maxPosRes.rows[0]?.next_pos ?? 0;

    await db.query(
      `INSERT INTO playlist_items (id, playlist_id, title_id, position)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (playlist_id, title_id) DO NOTHING`,
      [uuidv4(), playlistId, body.titleId, nextPos]
    );
    await db.query('UPDATE playlists SET updated_at = NOW() WHERE id = $1', [playlistId]);

    res.status(201).json({ added: true });
  } catch (err) {
    next(err);
  }
});

playlistsRouter.put('/:id/reorder', requireAuth, async (req, res, next) => {
  try {
    const body = reorderSchema.parse(req.body);
    const db = getDb();
    const playlistId = String(req.params.id);

    const plRes = await db.query<{ user_id: string }>('SELECT user_id FROM playlists WHERE id = $1', [playlistId]);
    const existing = plRes.rows[0];
    if (!existing) throw notFound('Playlist not found');
    if (existing.user_id !== req.user!.id) throw forbidden('Cannot modify another user playlist');

    await db.transaction(async (tx) => {
      for (let i = 0; i < body.titleIds.length; i++) {
        await tx.query('UPDATE playlist_items SET position = $3 WHERE playlist_id = $1 AND title_id = $2', [
          playlistId,
          body.titleIds[i],
          i
        ]);
      }
      await tx.query('UPDATE playlists SET updated_at = NOW() WHERE id = $1', [playlistId]);
    });

    res.json({ reordered: true });
  } catch (err) {
    next(err);
  }
});

playlistsRouter.delete('/:id/items/:titleId', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const playlistId = String(req.params.id);
    const titleId = String(req.params.titleId);

    const plRes = await db.query<{ user_id: string }>('SELECT user_id FROM playlists WHERE id = $1', [playlistId]);
    const existing = plRes.rows[0];
    if (!existing) throw notFound('Playlist not found');
    if (existing.user_id !== req.user!.id) throw forbidden('Cannot modify another user playlist');

    await db.query('DELETE FROM playlist_items WHERE playlist_id = $1 AND title_id = $2', [playlistId, titleId]);
    await db.query('UPDATE playlists SET updated_at = NOW() WHERE id = $1', [playlistId]);
    res.json({ removed: true });
  } catch (err) {
    next(err);
  }
});
