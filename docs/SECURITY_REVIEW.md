# StreamSphere Security Review

1. **Server-Side Entitlement Enforcement:** Playback authorization, heartbeat sync, and CDN byte-range streaming all verify active subscription entitlements directly against PostgreSQL. Expired subscribers cannot replay previously issued playback links or signed CDN URLs.
2. **Token Replay Protection:** Short-lived playback tokens carry a unique `jti` bound to `session_id`, `user_id`, `asset_id`, and `device_id`. Single-use stream tickets are recorded in `playback_ticket_uses` and duplicate consumption triggers `401 TOKEN_REPLAY_DETECTED` plus an audit log entry.
3. **Refresh Token Rotation & Revocation:** Refresh tokens are stored hashed (`SHA-256`) and rotated on every `/auth/refresh` call. Logout revokes both refresh tokens and active access token `jti`s in cache.
4. **RBAC:** Staff routes enforce explicit role checks (`content_editor`, `media_ops_engineer`, `subscription_support`, `administrator`).
5. **Webhook Verification:** Payment webhooks require valid HMAC-SHA256 signature (`x-streamsphere-signature`) verified via `crypto.timingSafeEqual` and enforce `idempotency_key` deduplication.
6. **Safe Error Handling:** Stack traces and internal credentials are never returned to API clients; structured logs redact sensitive keys.
