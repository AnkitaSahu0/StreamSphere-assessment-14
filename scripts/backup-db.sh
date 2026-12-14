#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/streamsphere_${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL must be set to dump PostgreSQL" >&2
  exit 1
fi

pg_dump "${DATABASE_URL}" --no-owner --no-privileges | gzip > "${OUT_FILE}"
echo "Backup created: ${OUT_FILE}"
