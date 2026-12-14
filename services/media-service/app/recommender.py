from collections import Counter
from typing import Dict

from .schemas import (
    RecommendationItem,
    RecommendationRequest,
    RecommendationResponse,
    ViewingAnalyticsRequest,
    ViewingAnalyticsResponse,
)


def rank_recommendations(req: RecommendationRequest) -> RecommendationResponse:
    if not req.catalog:
        return RecommendationResponse(userId=req.userId, strategy="empty_catalog", items=[])

    # Cold-start safe fallback for new users with zero watch history
    if not req.watchHistory:
        ranked = sorted(
            req.catalog,
            key=lambda c: (c.trendingScore, c.releaseYear),
            reverse=True,
        )[: req.limit]
        return RecommendationResponse(
            userId=req.userId,
            strategy="cold_start_trending",
            items=[
                RecommendationItem(
                    id=item.id,
                    score=round(item.trendingScore, 2),
                    reason="Popular premiere on StreamSphere",
                )
                for item in ranked
            ],
        )

    genre_weights: Dict[str, float] = {}
    category_weights: Dict[str, float] = {}
    watched_ids = set()

    for idx, hist in enumerate(req.watchHistory):
        watched_ids.add(hist.titleId)
        recency_factor = max(0.35, 1.0 - idx * 0.05)
        completion_factor = 0.25 + (hist.completionPct / 100.0) * 0.75
        weight = recency_factor * completion_factor

        category_weights[hist.category] = category_weights.get(hist.category, 0.0) + weight
        for g in hist.genres:
            genre_weights[g] = genre_weights.get(g, 0.0) + weight

    candidates = [c for c in req.catalog if c.id not in watched_ids]
    if not candidates:
        candidates = list(req.catalog)

    scored: list[RecommendationItem] = []
    for item in candidates:
        genre_score = sum(genre_weights.get(g, 0.0) for g in item.genres) * 28.0
        cat_score = category_weights.get(item.category, 0.0) * 10.0
        freshness = max(0, item.releaseYear - 2020) * 1.5
        total = round(genre_score + cat_score + item.trendingScore + freshness, 2)

        top_matched = [g for g in item.genres if genre_weights.get(g, 0.0) > 0]
        if top_matched:
            reason = f"Matches your interest in {', '.join(top_matched[:2])}"
        elif cat_score > 0:
            reason = f"More {item.category} selections for you"
        else:
            reason = "Trending across StreamSphere"

        scored.append(RecommendationItem(id=item.id, score=total, reason=reason))

    scored.sort(key=lambda x: x.score, reverse=True)
    return RecommendationResponse(
        userId=req.userId,
        strategy="personalized_affinity",
        items=scored[: req.limit],
    )


def compute_viewing_analytics(req: ViewingAnalyticsRequest) -> ViewingAnalyticsResponse:
    total = len(req.watchHistory)
    if total == 0:
        return ViewingAnalyticsResponse(
            totalEvents=0,
            avgCompletionPct=0.0,
            completedCount=0,
            topGenres=[],
            topCategories=[],
        )

    avg_pct = round(sum(h.completionPct for h in req.watchHistory) / total, 2)
    completed = sum(1 for h in req.watchHistory if h.completionPct >= 90.0)
    genre_counts = Counter(g for h in req.watchHistory for g in h.genres)
    cat_counts = Counter(h.category for h in req.watchHistory)

    return ViewingAnalyticsResponse(
        totalEvents=total,
        avgCompletionPct=avg_pct,
        completedCount=completed,
        topGenres=[{"genre": k, "count": v} for k, v in genre_counts.most_common(5)],
        topCategories=[{"category": k, "count": v} for k, v in cat_counts.most_common(5)],
    )
