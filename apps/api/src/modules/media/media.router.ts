import { Router } from 'express';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { getDb } from '../../db/index.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { enqueueProcessingJob, processMediaJob } from '../../queue/mediaQueue.js';
import { objectStorage } from '../../services/storage.js';
import { recordAuditLog } from '../../utils/audit.js';
import { sha256 } from '../../utils/crypto.js';
import { badRequest, notFound } from '../../utils/errors.js';

export const mediaRouter = Router();

const ALLOWED_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'application/octet-stream'
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.uploadMaxBytes
  }
});

const uploadBodySchema = z.object({
  titleId: z.string().uuid(),
  idempotencyKey: z.string().min(4).max(128).optional()
});

mediaRouter.post(
  '/upload',
  requireAuth,
  requireRole('content_editor', 'media_ops_engineer', 'administrator'),
  upload.single('file'),
  async (req, res, next) => {
    try {
      const body = uploadBodySchema.parse(req.body);
      if (!req.file || req.file.buffer.byteLength === 0) {
        throw badRequest('Media file is required and cannot be empty', 'EMPTY_UPLOAD');
      }

      const ext = req.file.originalname.split('.').pop()?.toLowerCase() ?? '';
      if (!ALLOWED_MIME_TYPES.has(req.file.mimetype) && !['mp4', 'webm', 'mov'].includes(ext)) {
        throw badRequest('Unsupported media format. Upload MP4, WebM, or MOV.', 'UNSUPPORTED_MEDIA_FORMAT');
      }

      const db = getDb();
      const titleRes = await db.query('SELECT id, slug FROM media_titles WHERE id = $1', [body.titleId]);
      if (titleRes.rows.length === 0) {
        throw notFound('Target media title not found', 'TITLE_NOT_FOUND');
      }

      const checksum = sha256(req.file.buffer);
      const assetId = uuidv4();
      const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storageKey = `sources/${assetId}/${safeName}`;

      await objectStorage.putObject(storageKey, req.file.buffer);

      await db.query(
        `INSERT INTO media_assets (
           id, title_id, original_filename, storage_key, mime_type, file_size_bytes, checksum_sha256, validation_status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')`,
        [
          assetId,
          body.titleId,
          req.file.originalname,
          storageKey,
          req.file.mimetype === 'application/octet-stream' ? 'video/mp4' : req.file.mimetype,
          req.file.buffer.byteLength,
          checksum
        ]
      );

      const idempotencyKey = body.idempotencyKey ?? `ingest:${assetId}`;
      const { job, deduplicated } = await enqueueProcessingJob({
        assetId,
        jobType: 'ingest_transcode',
        idempotencyKey,
        actorUserId: req.user!.id
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'media.uploaded',
        entityType: 'media_asset',
        entityId: assetId,
        details: { titleId: body.titleId, size: req.file.buffer.byteLength, checksum },
        requestId: req.requestId
      });

      res.status(201).json({
        assetId,
        storageKey,
        checksum,
        job,
        deduplicated
      });
    } catch (err) {
      next(err);
    }
  }
);

mediaRouter.post(
  '/jobs',
  requireAuth,
  requireRole('content_editor', 'media_ops_engineer', 'administrator'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        assetId: z.string().uuid(),
        jobType: z.enum(['ingest_transcode', 'thumbnail_extract', 'metadata_probe']).default('ingest_transcode'),
        idempotencyKey: z.string().min(4).max(128)
      });
      const body = schema.parse(req.body);
      const db = getDb();
      const asset = await db.query('SELECT id FROM media_assets WHERE id = $1', [body.assetId]);
      if (asset.rows.length === 0) throw notFound('Media asset not found');

      const result = await enqueueProcessingJob({
        assetId: body.assetId,
        jobType: body.jobType,
        idempotencyKey: body.idempotencyKey,
        actorUserId: req.user!.id
      });

      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

mediaRouter.get(
  '/jobs',
  requireAuth,
  requireRole('content_editor', 'media_ops_engineer', 'administrator'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const params: unknown[] = [];
      const where = status ? ((params.push(status), 'WHERE j.status = $1')) : '';

      const jobsRes = await db.query(
        `SELECT j.*, a.original_filename, a.title_id, t.title AS title_name, t.slug AS title_slug
         FROM processing_jobs j
         JOIN media_assets a ON a.id = j.asset_id
         JOIN media_titles t ON t.id = a.title_id
         ${where}
         ORDER BY j.created_at DESC
         LIMIT 100`,
        params
      );

      res.json({ jobs: jobsRes.rows });
    } catch (err) {
      next(err);
    }
  }
);

mediaRouter.post(
  '/jobs/:id/retry',
  requireAuth,
  requireRole('media_ops_engineer', 'administrator'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const jobId = String(req.params.id);
      const existing = await db.query<{ id: string; status: string }>(
        'SELECT id, status FROM processing_jobs WHERE id = $1',
        [jobId]
      );
      if (existing.rows.length === 0) throw notFound('Processing job not found');

      await db.query(
        `UPDATE processing_jobs
         SET status = 'queued', attempts = 0, error_message = NULL, updated_at = NOW()
         WHERE id = $1`,
        [jobId]
      );

      const updated = await processMediaJob(jobId);

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'processing_job.retried',
        entityType: 'processing_job',
        entityId: jobId,
        requestId: req.requestId
      });

      res.json({ job: updated });
    } catch (err) {
      next(err);
    }
  }
);
