#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <backup.sql.gz>" >&2
  exit 1
fi

BACKUP_FILE="$1"
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL must be set to restore PostgreSQL" >&2
  exit 1
fi

gunzip -c "${BACKUP_FILE}" | psql "${DATABASE_URL}"
echo "Restore complete from ${BACKUP_FILE}"
