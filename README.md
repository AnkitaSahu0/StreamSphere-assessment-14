# StreamSphere — Video Content, Playback Entitlements & Subscription Platform

## Overview
StreamSphere is a full-stack OTT streaming and media operations platform featuring:
- **Editorial Streaming Web App (`apps/web`)**: Next.js App Router, TypeScript, Tailwind CSS, TanStack Query.
- **Core Business API & Worker (`apps/api`)**: Node.js, Express, TypeScript, PostgreSQL (`pg` / embedded `@electric-sql/pglite`), Redis (`ioredis` / memory fallback).
- **Media Processing & Recommendations Service (`services/media-service`)**: Python 3, FastAPI, Pydantic, pytest.

## Prerequisites
- Node.js 22+ & npm 10+
- Python 3.12+ (`fastapi`, `uvicorn`, `pydantic`, `pytest`, `httpx`)
- Optional: Docker & Docker Compose for full containerized stack

## Quick Local Run
```bash
npm install
npm run dev
```
This launches:
- Web UI: `http://localhost:3000`
- Core API: `http://localhost:4000/api/v1`
- OpenAPI Docs: `http://localhost:4000/api/v1/docs`
- FastAPI Media Service: `http://localhost:8001`

## Database Migrations & Seed
```bash
npm run db:migrate
npm run db:seed
```

## Automated Test Suites
```bash
npm run test:api
npm run test:web
npm run test:python
```

## Documentation
- [Architecture & Diagrams](docs/ARCHITECTURE.md)
- [OpenAPI Specification](docs/openapi.yaml)
- [Postman Collection](docs/streamsphere.postman_collection.json)
- [Incident Runbooks](docs/INCIDENT_RUNBOOKS.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Security Review](docs/SECURITY_REVIEW.md)
