from typing import List, Optional
from pydantic import BaseModel, Field


class MediaProcessRequest(BaseModel):
    assetId: str = Field(..., min_length=4)
    titleId: str = Field(..., min_length=4)
    filePath: str = Field(..., min_length=1)
    originalFilename: str = Field(..., min_length=1)
    mimeType: str = Field(..., min_length=3)
    simulateFailure: bool = False


class RenditionOutput(BaseModel):
    qualityLabel: str
    width: int
    height: int
    bitrateKbps: int
    filePath: str
    fileSizeBytes: int


class MediaProcessResponse(BaseModel):
    valid: bool
    durationSeconds: int
    width: int
    height: int
    codec: str
    thumbnailPath: str
    renditions: List[RenditionOutput]
    processingMs: float


class WatchHistoryItem(BaseModel):
    titleId: str
    genres: List[str] = Field(default_factory=list)
    category: str
    completionPct: float = Field(..., ge=0, le=100)
    lastWatchedAt: str


class CatalogItem(BaseModel):
    id: str
    slug: str
    title: str
    genres: List[str] = Field(default_factory=list)
    category: str
    trendingScore: float = 0.0
    requiredTierRank: int = 0
    releaseYear: int = 2025


class RecommendationRequest(BaseModel):
    userId: str
    watchHistory: List[WatchHistoryItem] = Field(default_factory=list)
    catalog: List[CatalogItem] = Field(default_factory=list)
    limit: int = Field(default=8, ge=1, le=50)


class RecommendationItem(BaseModel):
    id: str
    score: float
    reason: str


class RecommendationResponse(BaseModel):
    userId: str
    strategy: str
    items: List[RecommendationItem]


class ViewingAnalyticsRequest(BaseModel):
    watchHistory: List[WatchHistoryItem] = Field(default_factory=list)


class ViewingAnalyticsResponse(BaseModel):
    totalEvents: int
    avgCompletionPct: float
    completedCount: int
    topGenres: List[dict]
    topCategories: List[dict]
