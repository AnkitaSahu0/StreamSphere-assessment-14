# StreamSphere Incident Simulation & Recovery Runbooks

## 1. Failed Transcoding (`failed_transcoding`)
- **Symptom:** Newly uploaded media assets enter `processing_jobs.status = 'failed'` or `'dead_letter'`.
- **Diagnosis:** Inspect `/api/v1/media/jobs` or Studio -> Uploads & Processing for `error_message`; verify `/api/v1/ready` media processor status.
- **Resolution:** Resolve encoder fault (`POST /api/v1/ops/incidents/failed_transcoding` with `{"enabled": false}`), then execute `POST /api/v1/media/jobs/:id/retry`.

## 2. Playback Interruption (`playback_interruption`)
- **Symptom:** `/api/v1/playback/authorize` and `/api/v1/cdn/stream` return `503 PLAYBACK_INTERRUPTION`.
- **Diagnosis:** Check `/api/v1/ops/incidents` and `/api/v1/ops/audit-logs`.
- **Resolution:** Disable fault flag and verify playback authorization succeeds.

## 3. Entitlement Mismatch (`entitlement_mismatch`)
- **Symptom:** Active paid subscribers receive `403 SUBSCRIPTION_INACTIVE` / `TIER_UPGRADE_REQUIRED` despite valid payment.
- **Diagnosis:** Check user's `entitlements` vs `subscriptions` in Studio -> Subscriber Support, and check `entitlement_mismatch` flag.
- **Resolution:** Clear mismatch flag and/or re-provision entitlement via `/api/v1/subscriptions/support/grant-entitlement`.

## 4. High CDN / API Latency (`high_api_latency`)
- **Symptom:** Route latencies rise in `/api/v1/metrics`.
- **Resolution:** Disable `high_api_latency` flag and monitor `avgDurationMs` recovery.

## 5. Media Storage Outage (`media_storage_outage`)
- **Symptom:** Uploads and CDN streams fail with `503 STORAGE_OUTAGE`.
- **Resolution:** Restore storage mount availability, resolve flag, and retry any queued/failed processing jobs.
