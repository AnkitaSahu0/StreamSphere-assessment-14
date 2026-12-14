import logging
import os
import time
import uuid
from fastapi import FastAPI, Header, HTTPException, Request

from .processor import process_media_asset, run_processing_benchmark
from .recommender import compute_viewing_analytics, rank_recommendations
from .schemas import (
    MediaProcessRequest,
    MediaProcessResponse,
    RecommendationRequest,
    RecommendationResponse,
    ViewingAnalyticsRequest,
    ViewingAnalyticsResponse,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("streamsphere-media-service")

INTERNAL_KEY = os.getenv("MEDIA_SERVICE_SHARED_KEY", "streamsphere-internal-media-key")

app = FastAPI(
    title="StreamSphere Media Processing & Recommendations Service",
    version="1.0.0",
)

METRICS = {
    "requests": 0,
    "media_processed": 0,
    "media_failed": 0,
    "recommendations_served": 0,
}


@app.middleware("http")
async def request_context_middleware(request: Request, call_next):
    req_id = request.headers.get("x-request-id", str(uuid.uuid4()))
    started = time.perf_counter()
    METRICS["requests"] += 1
    response = await call_next(request)
    response.headers["X-Request-Id"] = req_id
    elapsed = round((time.perf_counter() - started) * 1000, 2)
    logger.info("request method=%s path=%s status=%s ms=%s id=%s", request.method, request.url.path, response.status_code, elapsed, req_id)
    return response


def verify_internal_key(x_internal_key: str | None):
    if INTERNAL_KEY and x_internal_key and x_internal_key != INTERNAL_KEY:
        raise HTTPException(status_code=403, detail="Invalid internal service key")


@app.get("/health")
def health():
    return {"status": "ok", "service": "streamsphere-media-service"}


@app.get("/ready")
def ready():
    return {"ready": True, "service": "streamsphere-media-service"}


@app.get("/metrics")
def metrics():
    return METRICS


@app.post("/api/v1/media/process", response_model=MediaProcessResponse)
def process_media(req: MediaProcessRequest, x_internal_key: str | None = Header(default=None)):
    verify_internal_key(x_internal_key)
    try:
        result = process_media_asset(req)
        METRICS["media_processed"] += 1
        return result
    except ValueError as exc:
        METRICS["media_failed"] += 1
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        METRICS["media_failed"] += 1
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/api/v1/media/benchmark")
def benchmark(iterations: int = 50):
    clamped = max(1, min(iterations, 500))
    return run_processing_benchmark(clamped)


@app.post("/api/v1/recommendations/rank", response_model=RecommendationResponse)
def recommendations(req: RecommendationRequest, x_internal_key: str | None = Header(default=None)):
    verify_internal_key(x_internal_key)
    METRICS["recommendations_served"] += 1
    return rank_recommendations(req)


@app.post("/api/v1/analytics/viewing", response_model=ViewingAnalyticsResponse)
def viewing_analytics(req: ViewingAnalyticsRequest):
    return compute_viewing_analytics(req)
