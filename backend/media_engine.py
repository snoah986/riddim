"""Artist and track backdrop media for Theatre Mode.

The Flask request only performs provider metadata lookup and cache inspection.
The yt-dlp extraction is dispatched to a daemon worker so cutting a loop never
blocks the API response or the main Flask thread.
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import threading
import time
from pathlib import Path
from urllib.parse import quote

from flask import Blueprint, jsonify, request, send_from_directory


media_engine_bp = Blueprint("media_engine", __name__)
LOOP_DIR = Path(__file__).resolve().parent / "cache" / "loops"
LOOP_DIR.mkdir(parents=True, exist_ok=True)

_SAFE_ID = re.compile(r"[^A-Za-z0-9_-]+")
_YOUTUBE_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
_LOOP_JOBS: set[str] = set()
_LOOP_JOBS_LOCK = threading.Lock()
_LOOP_JOB_SLOTS = threading.BoundedSemaphore(value=2)


def _safe_cache_key(value: str | None) -> str:
    """Turn a track or artist id into a safe, stable cache filename."""
    return _SAFE_ID.sub("_", str(value or "").strip())[:160]


def _loop_url(cache_key: str) -> str:
    return f"/media/loops/{quote(cache_key, safe='_-')}.mp4"


def _thumbnail_url(value):
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        return value.get("url")
    return None


def _artist_backdrop(artist):
    """Select the largest wide artist thumbnail with at least 1280px width."""
    thumbnails = artist.get("thumbnails") if isinstance(artist, dict) else None
    if not isinstance(thumbnails, list):
        return None
    candidates = []
    for item in thumbnails:
        if not isinstance(item, dict):
            continue
        url = _thumbnail_url(item)
        try:
            width = int(item.get("width") or 0)
            height = int(item.get("height") or 0)
        except (TypeError, ValueError):
            continue
        if url and width >= 1280 and (not height or width >= height * 1.35):
            candidates.append((width * max(height, 1), width, url))
    return max(candidates, default=(0, 0, None))[2]


def _upgrade_artist_image(url):
    """Remove YouTube Music thumbnail size limits for a high-res fallback."""
    if not url:
        return None
    value = str(url)
    value = re.sub(r"=w\d+-h\d+", "=s3840", value)
    value = re.sub(r"=s\d+", "=s3840", value)
    return value


def _track_image(track_id):
    if _YOUTUBE_ID.fullmatch(str(track_id or "")):
        return f"https://i.ytimg.com/vi/{track_id}/maxresdefault.jpg"
    return None


def _get_provider():
    """Resolve the app's singleton provider lazily to avoid import cycles."""
    try:
        from .app import get_yt
    except ImportError:
        from app import get_yt
    return get_yt()


def _find_downloaded_file(prefix: Path) -> Path | None:
    files = [path for path in prefix.parent.glob(f"{prefix.name}.*") if path.is_file()]
    return max(files, key=lambda path: path.stat().st_mtime_ns, default=None)


# Loop clip: CLIP_SECONDS of the video from CLIP_START (past most intros), or
# from the start for a video too short for that. "max" quality is the desktop's
# full-window backdrop (up to 4K, VP9 where YouTube has it); the default stays
# H.264 up to 1080p so phones can play and cache it.
CLIP_START = 30
CLIP_SECONDS = 14
LOOP_FORMATS = {
    "default": "bestvideo[height<=1080][vcodec^=avc1]/bestvideo[height<=1080][ext=mp4]/bestvideo[height<=720]",
    "max": ("bestvideo[height<=2160][vcodec^=vp09]/bestvideo[height<=2160][vcodec^=vp9]"
            "/bestvideo[height<=1080][vcodec^=avc1]/bestvideo[height<=1080][ext=mp4]/bestvideo[height<=1080]"),
}


def _loop_key(track_or_artist_id: str, quality: str) -> str:
    """Cache key for a loop; v2 = the longer clip, so old 8-second loops aren't reused."""
    base = _safe_cache_key(track_or_artist_id)
    if not base:
        return ""
    return f"{base}-v2-max" if quality == "max" else f"{base}-v2"


# Per-loop progress for the diagnostics panel: key -> {state, step, error, at}.
_LOOP_STATUS: dict[str, dict] = {}


def _status(cache_key: str, state: str, step: str = "", error: str = "") -> None:
    _LOOP_STATUS[cache_key] = {"state": state, "step": step, "error": error[-600:], "at": time.time()}
    while len(_LOOP_STATUS) > 40:
        _LOOP_STATUS.pop(next(iter(_LOOP_STATUS)))
    if error:
        print(f"[MediaEngine] {cache_key}: {step}: {error}", flush=True)


def _ytdlp_options(**extra):
    """The app's own yt-dlp options (JS challenge solvers etc.), lazily."""
    import sys
    ytdlp_options = getattr(sys.modules.get("__main__"), "ytdlp_options", None)
    if ytdlp_options is None:
        try:
            from .app import ytdlp_options
        except ImportError:
            try:
                from app import ytdlp_options
            except ImportError:
                ytdlp_options = None
    if ytdlp_options:
        return ytdlp_options(**extra)
    return {"quiet": True, "no_warnings": True, "noplaylist": True, **extra}


def _ffmpeg_path():
    found = shutil.which("ffmpeg") or shutil.which("ffmpeg.exe")
    if found:
        return found
    try:  # bundled with some installs
        import imageio_ffmpeg  # type: ignore
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


def loop_tools():
    """What this PC has for cutting loops (shown in diagnostics)."""
    try:
        import yt_dlp
        version = yt_dlp.version.__version__
    except Exception as exc:
        version = f"missing ({exc.__class__.__name__})"
    return {"yt_dlp": version, "ffmpeg": _ffmpeg_path() or "missing"}


def _pick_format(info):
    """The single video format yt-dlp selected (it may be nested)."""
    if not isinstance(info, dict):
        return None
    if info.get("entries"):
        entries = [e for e in info["entries"] if isinstance(e, dict)]
        return _pick_format(entries[0]) if entries else None
    for fmt in info.get("requested_formats") or []:
        if fmt.get("vcodec") not in (None, "none") and fmt.get("url"):
            return fmt
    return info if info.get("url") else None


def _generate_loop(track_id: str, cache_key: str, artist_name: str, quality: str = "default") -> None:
    """Cut a short video-only clip for a track in a background worker.

    Runs yt-dlp in-process with the app's own options, so it works without a
    yt-dlp program on PATH and with the same YouTube challenge solvers as
    playback. With ffmpeg, the clip starts at CLIP_START; without it, the
    opening seconds are fetched straight from the video stream by byte range
    (a fragmented MP4 plays fine cut short) and the player loops them.
    """
    if not cache_key:
        return
    final_path = LOOP_DIR / f"{cache_key}.mp4"
    if final_path.is_file() and final_path.stat().st_size > 0:
        return

    temp_prefix = LOOP_DIR / f".{cache_key}.download"
    _status(cache_key, "working", "starting")
    try:
        try:
            import yt_dlp
        except Exception as exc:
            _status(cache_key, "failed", "yt-dlp import", repr(exc))
            return
        for old in LOOP_DIR.glob(f"{temp_prefix.name}.*"):
            try:
                old.unlink()
            except OSError:
                pass

        if _YOUTUBE_ID.fullmatch(track_id or ""):
            target = f"https://www.youtube.com/watch?v={track_id}"
        else:
            target = f"ytsearch1:{artist_name} official music video"
        ffmpeg = _ffmpeg_path()

        if ffmpeg:
            def download(start):
                options = _ytdlp_options(
                    format=LOOP_FORMATS.get(quality, LOOP_FORMATS["default"]),
                    outtmpl=f"{temp_prefix}.%(ext)s",
                    ffmpeg_location=ffmpeg,
                    external_downloader={"default": "ffmpeg"},
                    external_downloader_args={"ffmpeg_i": ["-ss", str(start), "-t", str(CLIP_SECONDS)]},
                )
                with yt_dlp.YoutubeDL(options) as ydl:
                    ydl.download([target])

            _status(cache_key, "working", "downloading clip (ffmpeg)")
            try:
                download(CLIP_START)
            except Exception as exc:
                _status(cache_key, "working", "retrying from the start", repr(exc))
            if not _find_downloaded_file(temp_prefix):
                try:
                    download(0)  # a short video: take its opening instead
                except Exception as exc:
                    _status(cache_key, "failed", "yt-dlp download", repr(exc))
                    return
            source = _find_downloaded_file(temp_prefix)
            if not source:
                _status(cache_key, "failed", "yt-dlp download", "no file was produced")
                return
            stripped = LOOP_DIR / f".{cache_key}.stripped.mp4"
            _status(cache_key, "working", "packaging (ffmpeg)")
            strip_result = subprocess.run([
                ffmpeg, "-y", "-i", str(source),
                "-map", "0:v:0", "-an", "-c:v", "copy",
                "-movflags", "+faststart", str(stripped),
            ], capture_output=True, text=True, timeout=120)
            if strip_result.returncode != 0 or not stripped.is_file() or stripped.stat().st_size == 0:
                _status(cache_key, "failed", "ffmpeg packaging", strip_result.stderr.strip())
                return
            os.replace(str(stripped), str(final_path))
            _status(cache_key, "done", "ffmpeg")
            return

        # No ffmpeg: take the first seconds of an MP4 video stream by byte range.
        _status(cache_key, "working", "finding the stream (no ffmpeg)")
        fmt = "bestvideo[ext=mp4][height<=2160]/bestvideo[ext=mp4]" if quality == "max" else "bestvideo[ext=mp4][height<=1080][vcodec^=avc1]/bestvideo[ext=mp4][height<=1080]"
        try:
            with yt_dlp.YoutubeDL(_ytdlp_options(format=fmt)) as ydl:
                info = ydl.extract_info(target, download=False)
        except Exception as exc:
            _status(cache_key, "failed", "yt-dlp extract", repr(exc))
            return
        chosen = _pick_format(info)
        if not chosen:
            _status(cache_key, "failed", "yt-dlp extract", "no MP4 video stream")
            return
        kbps = float(chosen.get("tbr") or chosen.get("vbr") or 0) or 6000.0
        want = int(kbps * 1000 / 8 * CLIP_SECONDS * 1.15) + 400_000
        headers = dict(chosen.get("http_headers") or {})
        _status(cache_key, "working", f"downloading {want // 1_000_000} MB (no ffmpeg)")
        import requests
        partial = LOOP_DIR / f".{cache_key}.download.mp4"
        written = 0
        with open(partial, "wb") as out:
            # Bounded ranges only: YouTube refuses open-ended or very large ones.
            while written < want:
                end = min(want, written + 8_000_000) - 1
                with requests.get(chosen["url"], headers={**headers, "Range": f"bytes={written}-{end}"},
                                  stream=True, timeout=30) as response:
                    if response.status_code not in (200, 206):
                        _status(cache_key, "failed", "stream download", f"HTTP {response.status_code}")
                        return
                    before = written
                    for chunk in response.iter_content(256 * 1024):
                        out.write(chunk)
                        written += len(chunk)
                        if written >= want:
                            break
                    if written == before or response.status_code == 200:
                        break  # end of the stream (or a server that ignored Range)
        if not partial.is_file() or partial.stat().st_size < 50_000:
            _status(cache_key, "failed", "stream download", "too little data")
            return
        os.replace(str(partial), str(final_path))
        _status(cache_key, "done", "byte range (no ffmpeg)")
    except subprocess.TimeoutExpired:
        _status(cache_key, "failed", "timeout", "took too long")
    except Exception as exc:
        _status(cache_key, "failed", "unexpected", repr(exc))
    finally:
        for old in LOOP_DIR.glob(f".{cache_key}.*"):
            try:
                old.unlink()
            except OSError:
                pass
        with _LOOP_JOBS_LOCK:
            _LOOP_JOBS.discard(cache_key)
        _LOOP_JOB_SLOTS.release()


def _start_loop_job(track_id: str, cache_key: str, artist_name: str, quality: str = "default") -> None:
    if not _LOOP_JOB_SLOTS.acquire(blocking=False):
        if cache_key not in _LOOP_JOBS:
            _status(cache_key, "waiting", "two clips are already being cut")
        return
    with _LOOP_JOBS_LOCK:
        if cache_key in _LOOP_JOBS:
            _LOOP_JOB_SLOTS.release()
            return
        _LOOP_JOBS.add(cache_key)
    try:
        threading.Thread(
            target=_generate_loop,
            args=(track_id, cache_key, artist_name, quality),
            name=f"theatre-loop-{cache_key}",
            daemon=True,
        ).start()
    except Exception:
        with _LOOP_JOBS_LOCK:
            _LOOP_JOBS.discard(cache_key)
        _LOOP_JOB_SLOTS.release()


def get_media_backdrop(track_id=None, artist_id=None, title="", artist="", quality="default"):
    """Return media immediately and queue a missing direct-track loop."""
    track_id = str(track_id or "").strip()
    artist_id = str(artist_id or "").strip()
    artist_name = str(artist or "").strip()
    quality = "max" if quality == "max" else "default"
    cache_key = _loop_key(track_id or artist_id, quality)
    if not cache_key:
        return {"loopUrl": None, "backdropUrl": None}

    artist_image = None
    if artist_id:
        try:
            provider = _get_provider()
            if provider is not None:
                artist_image = _artist_backdrop(provider.get_artist(artist_id))
        except Exception as exc:
            print(f"[MediaEngine] artist backdrop lookup failed for {artist_id}: {exc}", flush=True)

    cached = LOOP_DIR / f"{cache_key}.mp4"
    loop_url = _loop_url(cache_key) if cached.is_file() and cached.stat().st_size > 0 else None
    if loop_url is None:
        _start_loop_job(track_id, cache_key, artist_name, quality)

    # Track artwork is the most reliable high-resolution image while the loop
    # is being generated. The provider banner is the next-best fallback.
    backdrop_url = _track_image(track_id) or _upgrade_artist_image(artist_image)
    status = _LOOP_STATUS.get(cache_key) or {}
    return {"loopUrl": loop_url, "backdropUrl": backdrop_url, "clipSeconds": CLIP_SECONDS,
            "status": status.get("state") or ("done" if loop_url else "queued"),
            "step": status.get("step", ""), "error": status.get("error", "")}


@media_engine_bp.get("/api/media/prepare")
def media_prepare():
    """Warm a direct track loop without requiring Theatre Mode to be open."""
    track_id = str(request.args.get("videoId") or request.args.get("video_id") or "").strip()
    if not _YOUTUBE_ID.fullmatch(track_id):
        return jsonify({"ready": False, "error": "Invalid YouTube video id"}), 400
    media = get_media_backdrop(track_id=track_id)
    return jsonify({"ready": bool(media.get("loopUrl")), **media})


@media_engine_bp.get("/api/media/backdrop")
def media_backdrop():
    track_id = request.args.get("trackId") or request.args.get("track_id")
    artist_id = request.args.get("artistId") or request.args.get("artist_id")
    title = request.args.get("title") or ""
    artist = request.args.get("artistName") or request.args.get("artist_name") or ""
    quality = request.args.get("quality") or "default"
    return jsonify(get_media_backdrop(track_id, artist_id, title, artist, quality))


@media_engine_bp.get("/api/media/diagnostics")
def media_diagnostics():
    """Loop-cutting tools and the latest jobs, for Settings > About > Diagnostics."""
    jobs = [{"key": key, **value} for key, value in list(_LOOP_STATUS.items())[-15:]]
    return jsonify({"tools": loop_tools(), "jobs": jobs, "loop_dir": str(LOOP_DIR),
                    "cached_loops": len(list(LOOP_DIR.glob("*.mp4")))})


@media_engine_bp.get("/media/loops/<path:filename>")
def media_loop(filename):
    """Serve only generated MP4 loop assets with the correct MIME type."""
    safe_name = Path(filename).name
    if safe_name != filename or not safe_name.lower().endswith(".mp4"):
        return jsonify({"error": "Invalid loop filename"}), 400
    return send_from_directory(LOOP_DIR, safe_name, mimetype="video/mp4", conditional=True)
