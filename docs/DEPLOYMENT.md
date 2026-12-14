# StreamSphere Deployment & Operations Guide

## Environment Configuration
Copy `.env.example` to `.env` and populate strong random secrets for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `PLAYBACK_SIGNING_SECRET`, `CDN_SIGNING_SECRET`, and `PAYMENT_WEBHOOK_SECRET`. Never commit `.env`.

## Containerized Production-Like Stack
```bash
docker compose up --build -d
```
Services started:
- `postgres` (PostgreSQL 16 with persistent volume `pgdata` and healthcheck)
- `redis` (Redis 7 with AOF persistence)
- `media-service` (FastAPI + ffmpeg with CPU/memory limits)
- `api` (Express API running migrations & seed on boot)
- `worker` (Dedicated media processing worker with memory limit)
- `web` (Next.js standalone production server)
- `nginx` (TLS/HTTPS reverse proxy on ports 80/443 with streaming buffer disabled)

## Backups & Restore
- Create backup: `DATABASE_URL=postgres://... ./scripts/backup-db.sh`
- Restore backup: `DATABASE_URL=postgres://... ./scripts/restore-db.sh backups/streamsphere_<ts>.sql.gz`

## Monitoring
- Liveness: `GET /api/v1/health`
- Readiness: `GET /api/v1/ready`
- Metrics: `GET /api/v1/metrics`
