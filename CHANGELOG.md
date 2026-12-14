# Changelog

## v1.0.0 (2026-12-14)
- Initial release of StreamSphere platform across Web UI, Express REST API, and FastAPI Media & Recommendations service.
- Added PostgreSQL schema migration `001_initial.sql` with roles, catalog, assets, renditions, processing jobs, subscriptions, entitlements, devices, playback sessions, watch progress, playlists, payment events, audit logs, and incident flags.
- Implemented server-side playback authorization, concurrent device limits, anti-replay verification, HMAC-signed CDN range streaming, and incident simulation drills.
