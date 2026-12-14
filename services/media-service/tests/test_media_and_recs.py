from pathlib import Path
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_and_readiness():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    ready = client.get("/ready")
    assert ready.status_code == 200
    assert ready.json()["ready"] is True


def test_media_process_success_and_invalid_input(tmp_path: Path):
    src_dir = tmp_path / "sources" / "asset-123"
    src_dir.mkdir(parents=True)
    valid_mp4 = src_dir / "sample.mp4"
    valid_mp4.write_bytes(bytes.fromhex("00000018667479706d703432000000006d70343269736f6d") + b"\x00" * 512)

    res = client.post(
        "/api/v1/media/process",
        json={
            "assetId": "asset-123",
            "titleId": "title-123",
            "filePath": str(valid_mp4),
            "originalFilename": "sample.mp4",
            "mimeType": "video/mp4",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["valid"] is True
    assert len(data["renditions"]) == 3
    assert Path(data["thumbnailPath"]).exists()

    # Corrupt file fails validation cleanly with 400
    bad_file = src_dir / "bad.mp4"
    bad_file.write_bytes(b"INVALID_CONTENT_12345")
    bad_res = client.post(
        "/api/v1/media/process",
        json={
            "assetId": "asset-bad",
            "titleId": "title-123",
            "filePath": str(bad_file),
            "originalFilename": "bad.mp4",
            "mimeType": "video/mp4",
        },
    )
    assert bad_res.status_code == 400


def test_media_process_failure_simulation_and_benchmark(tmp_path: Path):
    src = tmp_path / "sample.mp4"
    src.write_bytes(bytes.fromhex("00000018667479706d703432000000006d70343269736f6d"))

    fail = client.post(
        "/api/v1/media/process",
        json={
            "assetId": "asset-fail",
            "titleId": "title-1",
            "filePath": str(src),
            "originalFilename": "sample.mp4",
            "mimeType": "video/mp4",
            "simulateFailure": True,
        },
    )
    assert fail.status_code == 500

    bench = client.get("/api/v1/media/benchmark?iterations=10")
    assert bench.status_code == 200
    assert bench.json()["iterations"] == 10


def test_recommendations_cold_start_and_personalized():
    catalog = [
        {
            "id": "t1",
            "slug": "sci-fi-1",
            "title": "Orbit One",
            "genres": ["Sci-Fi", "Thriller"],
            "category": "film",
            "trendingScore": 80.0,
            "requiredTierRank": 1,
            "releaseYear": 2026,
        },
        {
            "id": "t2",
            "slug": "doc-1",
            "title": "Ocean Glass",
            "genres": ["Documentary"],
            "category": "documentary",
            "trendingScore": 95.0,
            "requiredTierRank": 0,
            "releaseYear": 2025,
        },
        {
            "id": "t3",
            "slug": "sci-fi-2",
            "title": "Deep Signal",
            "genres": ["Sci-Fi"],
            "category": "series",
            "trendingScore": 70.0,
            "requiredTierRank": 1,
            "releaseYear": 2026,
        },
    ]

    # Cold start prefers highest trending (t2)
    cold = client.post(
        "/api/v1/recommendations/rank",
        json={"userId": "new-user", "watchHistory": [], "catalog": catalog, "limit": 3},
    )
    assert cold.status_code == 200
    assert cold.json()["strategy"] == "cold_start_trending"
    assert cold.json()["items"][0]["id"] == "t2"

    # Personalized user who watched t1 (Sci-Fi) should get t3 prioritized over t2
    pers = client.post(
        "/api/v1/recommendations/rank",
        json={
            "userId": "viewer-1",
            "watchHistory": [
                {
                    "titleId": "t1",
                    "genres": ["Sci-Fi", "Thriller"],
                    "category": "film",
                    "completionPct": 95.0,
                    "lastWatchedAt": "2026-12-14T10:00:00Z",
                }
            ],
            "catalog": catalog,
            "limit": 2,
        },
    )
    assert pers.status_code == 200
    assert pers.json()["strategy"] == "personalized_affinity"
    assert pers.json()["items"][0]["id"] == "t3"


def test_viewing_analytics():
    res = client.post(
        "/api/v1/analytics/viewing",
        json={
            "watchHistory": [
                {
                    "titleId": "t1",
                    "genres": ["Sci-Fi", "Drama"],
                    "category": "film",
                    "completionPct": 96.0,
                    "lastWatchedAt": "2026-12-14T10:00:00Z",
                },
                {
                    "titleId": "t2",
                    "genres": ["Sci-Fi"],
                    "category": "series",
                    "completionPct": 40.0,
                    "lastWatchedAt": "2026-12-14T09:00:00Z",
                },
            ]
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["totalEvents"] == 2
    assert body["completedCount"] == 1
    assert body["topGenres"][0]["genre"] == "Sci-Fi"
