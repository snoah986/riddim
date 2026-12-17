"""Cadence lyric timing around breaks, and the Downloads page endpoints."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from lyrics_yrc import build_cadence_lines  # noqa: E402


def test_words_do_not_stretch_across_an_instrumental_break():
    lines = [
        {"time": 12.0, "text": "I keep on running through the night"},
        {"time": 15.0, "text": "Never looking back again tonight"},
        {"time": 48.0, "text": "Here we go again"},  # 30s guitar solo before this
        {"time": 50.5, "text": "One more time"},
    ]
    out = build_cadence_lines(lines, duration=60)
    before_break = out[1]
    assert before_break["words"][-1]["end"] < 22, "last word must finish near the line, not at the solo's end"
    assert before_break["gapAfter"] > 20
    # Intro: nothing is highlighted before the first timestamp.
    assert out[0]["words"][0]["start"] >= 12.0
    # Normal back-to-back lines keep their full window.
    assert out[0]["gapAfter"] == pytest.approx(0, abs=0.5)


def test_outro_is_capped_too():
    out = build_cadence_lines([{"time": 5.0, "text": "short line"}], duration=200)
    assert out[0]["end"] < 10


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    import os
    os.environ.setdefault("YTM_DATA_DIR", str(tmp_path_factory.mktemp("data")))
    import app  # noqa: PLC0415
    app.app.config["TESTING"] = True
    return app.app.test_client(), app


def test_downloads_list_and_remove(client):
    test_client, app = client
    app.CACHE_DIR.mkdir(parents=True, exist_ok=True)
    song = app.CACHE_DIR / "dQw4w9WgXcQ.webm"
    song.write_bytes(b"x" * 2048)
    body = test_client.get("/api/downloads/list").get_json()
    entry = next(t for t in body["tracks"] if t["videoId"] == "dQw4w9WgXcQ")
    assert entry["format"] == "Opus" and entry["bytes"] == 2048
    assert "disk" in body and "cache" in body
    removed = test_client.delete("/api/downloads/dQw4w9WgXcQ").get_json()
    assert removed["removed"] is True and not song.exists()
    assert test_client.delete("/api/downloads/not..valid").status_code in (400, 404)


def test_saved_songs_prefer_the_live_high_quality_format(client):
    _, app = client
    import inspect
    assert 'QUALITY_FORMATS["high"]' in inspect.getsource(app.download_to_cache)
