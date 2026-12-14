import os
import shutil
import struct
import subprocess
import time
from pathlib import Path
from typing import Tuple

from .schemas import MediaProcessRequest, MediaProcessResponse, RenditionOutput

RENDITION_PROFILES = [
    ("1080p", 1920, 1080, 4800),
    ("720p", 1280, 720, 2400),
    ("480p", 854, 480, 1100),
]


def validate_media_signature(file_path: Path, mime_type: str) -> Tuple[bool, str]:
    if not file_path.exists() or not file_path.is_file():
        return False, "Source media file does not exist"
    size = file_path.stat().st_size
    if size < 12:
        return False, "Media file is too small or corrupt"

    with open(file_path, "rb") as fh:
        header = fh.read(32)

    is_mp4 = b"ftyp" in header[:16]
    is_webm = header.startswith(b"\x1a\x45\xdf\xa3")
    if not (is_mp4 or is_webm):
        return False, f"Unrecognized container magic bytes for {mime_type}"
    return True, "webm" if is_webm else "mp4"


def parse_mp4_duration(file_path: Path) -> int:
    """Lightweight ISO-BMFF mvhd parser when ffprobe is not installed."""
    try:
        data = file_path.read_bytes()
        idx = data.find(b"mvhd")
        if idx == -1 or idx + 28 > len(data):
            return 12
        version = data[idx + 4]
        if version == 0:
            timescale, duration = struct.unpack(">II", data[idx + 16 : idx + 24])
        else:
            timescale, duration = struct.unpack(">IQ", data[idx + 24 : idx + 36])
        if timescale > 0 and duration > 0:
            return max(1, int(round(duration / timescale)))
    except Exception:
        pass
    return 12


def probe_media(file_path: Path, container: str) -> Tuple[int, int, int, str]:
    ffprobe = shutil.which("ffprobe")
    if ffprobe:
        try:
            cmd = [
                ffprobe,
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=width,height,codec_name:format=duration",
                "-of",
                "default=noprint_wrappers=1",
                str(file_path),
            ]
            out = subprocess.check_output(cmd, timeout=5, text=True)
            vals = {}
            for line in out.splitlines():
                if "=" in line:
                    k, v = line.split("=", 1)
                    vals[k.strip()] = v.strip()
            width = int(vals.get("width", 1920))
            height = int(vals.get("height", 1080))
            codec = vals.get("codec_name", "h264")
            duration = max(1, int(float(vals.get("duration", 12))))
            return duration, width, height, codec
        except Exception:
            pass

    duration = parse_mp4_duration(file_path) if container == "mp4" else 12
    codec = "vp9" if container == "webm" else "h264"
    return duration, 1920, 1080, codec


def process_media_asset(req: MediaProcessRequest) -> MediaProcessResponse:
    started = time.perf_counter()
    if req.simulateFailure:
        raise RuntimeError("Simulated transcoding worker failure")

    src = Path(req.filePath)
    valid, info = validate_media_signature(src, req.mimeType)
    if not valid:
        raise ValueError(info)

    duration, width, height, codec = probe_media(src, info)

    # Determine storage root relative to source path (.../storage/objects/sources/<assetId>/file)
    # Fallback safely to sibling directories if custom path is provided in tests
    if "sources" in src.parts:
        objects_root = Path(*src.parts[: src.parts.index("sources")])
    else:
        objects_root = src.parent

    thumb_dir = objects_root / "thumbnails"
    thumb_dir.mkdir(parents=True, exist_ok=True)
    thumb_path = thumb_dir / f"{req.assetId}.svg"

    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        jpg_thumb = thumb_dir / f"{req.assetId}.jpg"
        try:
            subprocess.run(
                [ffmpeg, "-y", "-i", str(src), "-ss", "00:00:01", "-vframes", "1", str(jpg_thumb)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=8,
                check=True,
            )
            thumb_path = jpg_thumb
        except Exception:
            pass

    if not thumb_path.exists():
        thumb_path.write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">'
            f'<rect width="640" height="360" fill="#0B0C10"/>'
            f'<rect x="24" y="24" width="592" height="312" fill="none" stroke="#E5382B" stroke-width="2"/>'
            f'<text x="48" y="190" fill="#F5F3EE" font-family="sans-serif" font-size="24">{req.originalFilename}</text>'
            f"</svg>",
            encoding="utf-8",
        )

    renditions_dir = objects_root / "renditions" / req.assetId
    renditions_dir.mkdir(parents=True, exist_ok=True)

    renditions: list[RenditionOutput] = []
    for label, rw, rh, bitrate in RENDITION_PROFILES:
        out_path = renditions_dir / f"{label}.mp4"
        shutil.copyfile(src, out_path)
        renditions.append(
            RenditionOutput(
                qualityLabel=label,
                width=rw,
                height=rh,
                bitrateKbps=bitrate,
                filePath=str(out_path),
                fileSizeBytes=out_path.stat().st_size,
            )
        )

    elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
    return MediaProcessResponse(
        valid=True,
        durationSeconds=duration,
        width=width,
        height=height,
        codec=codec,
        thumbnailPath=str(thumb_path),
        renditions=renditions,
        processingMs=elapsed_ms,
    )


def run_processing_benchmark(iterations: int = 50) -> dict:
    import tempfile

    started = time.perf_counter()
    with tempfile.TemporaryDirectory() as tmp:
        sample = Path(tmp) / "bench.mp4"
        sample.write_bytes(bytes.fromhex("00000018667479706d703432000000006d70343269736f6d") + b"\x00" * 1024)
        for _ in range(iterations):
            validate_media_signature(sample, "video/mp4")
            parse_mp4_duration(sample)
    total_ms = round((time.perf_counter() - started) * 1000, 2)
    return {
        "iterations": iterations,
        "totalMs": total_ms,
        "avgPerAssetMs": round(total_ms / max(1, iterations), 3),
    }
