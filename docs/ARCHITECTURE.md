# StreamSphere Architecture & Engineering Design

## 1. Service Boundaries & Entity Ownership
| Service | Responsibility | Authoritative Data Ownership |
|---|---|---|
| **Web Frontend (`apps/web`)** | Next.js App Router UI, responsive discovery, theater player, studio desk | Client UI state & query cache only (no authoritative rules) |
| **Core Business API (`apps/api`)** | Auth, RBAC, catalog CRUD, subscriptions, entitlements, playback session engine, signed CDN URLs, ops | All PostgreSQL tables (`users`, `media_titles`, `media_assets`, `renditions`, `processing_jobs`, `subscriptions`, `entitlements`, `devices`, `playback_sessions`, `watch_progress`, `playlists`, `payment_events`, `audit_logs`, `incident_flags`) |
| **Media & Recommendations Service (`services/media-service`)** | File signature validation, metadata probing, thumbnail & rendition generation, personalized ranking, viewing analytics | Stateless compute over mounted object storage & request payloads |
| **Media Worker (`apps/api/src/worker.ts`)** | Idempotent background job execution, retries, dead-letter transitions | Reads/updates `processing_jobs`, `media_assets`, `renditions` |

## 2. System Architecture Diagram
```mermaid
flowchart LR
  User[Browser / TV / Mobile] --> Nginx[Nginx Reverse Proxy TLS]
  Nginx --> Web[Next.js Web App :3000]
  Nginx --> API[Express Core API :4000]
  Web -->|REST + Bearer JWT| API
  API --> PG[(PostgreSQL System of Record)]
  API --> Redis[(Redis Cache & Rate Limits)]
  API --> Storage[(Object Storage / Signed CDN)]
  API -->|Timeout + Retry| Py[FastAPI Media & Recs :8001]
  Worker[Media Job Worker] --> PG
  Worker --> Py
  Worker --> Storage
```

## 3. Database Entity-Relationship Diagram
```mermaid
erDiagram
  USERS ||--o{ SUBSCRIPTIONS : holds
  USERS ||--o{ ENTITLEMENTS : receives
  USERS ||--o{ DEVICES : registers
  USERS ||--o{ PLAYBACK_SESSIONS : starts
  USERS ||--o{ WATCH_PROGRESS : records
  USERS ||--o{ PLAYLISTS : owns
  SUBSCRIPTION_PLANS ||--o{ SUBSCRIPTIONS : defines
  MEDIA_TITLES ||--o{ MEDIA_ASSETS : contains
  MEDIA_ASSETS ||--o{ RENDITIONS : generates
  MEDIA_ASSETS ||--o{ PROCESSING_JOBS : schedules
  PLAYLISTS ||--o{ PLAYLIST_ITEMS : includes
  MEDIA_TITLES ||--o{ PLAYLIST_ITEMS : referenced_by
  DEVICES ||--o{ PLAYBACK_SESSIONS : hosts
```

## 4. Playback Authorization & Anti-Replay Data Flow
```mermaid
sequenceDiagram
  participant Client as Web Player
  participant API as Express Core API
  participant DB as PostgreSQL
  participant CDN as Signed CDN Route

  Client->>API: POST /api/v1/playback/authorize (titleId, deviceFingerprint)
  API->>DB: Verify live entitlement (status=active, valid_until > NOW(), tier_rank)
  API->>DB: BEGIN TX -> Lock active sessions FOR UPDATE -> Enforce concurrent device cap
  API->>DB: Insert playback_session (token_jti, expires_at)
  API-->>Client: Short-lived playbackToken + HMAC-signed CDN stream URLs
  Client->>CDN: GET /api/v1/cdn/stream?key=...&exp=...&sig=...&pt=playbackToken
  CDN->>API: Verify HMAC signature + playbackToken + live DB session & entitlement
  CDN-->>Client: 206 Partial Content video stream
  loop Every 8s / Pause
    Client->>API: POST /api/v1/playback/heartbeat (playbackToken, positionSeconds)
    API->>DB: Re-verify live entitlement; clamp & upsert watch_progress
  end
```

## 5. Concurrency Control & Key Trade-Offs
- **Concurrent Device Enforcement:** `POST /playback/authorize` executes inside a PostgreSQL transaction using `SELECT ... FOR UPDATE` on active `playback_sessions` for the user after expiring stale idle sessions. This eliminates race conditions when two devices click Play simultaneously.
- **Database Portability:** Standard `pg` Pool is used against PostgreSQL in Docker/production, while embedded `@electric-sql/pglite` runs real PostgreSQL SQL semantics locally when no external DB daemon is running.
- **Idempotency:** Both `processing_jobs` and `payment_events` enforce `UNIQUE(idempotency_key)` constraints so duplicate webhooks or retried uploads never create duplicate side effects.
