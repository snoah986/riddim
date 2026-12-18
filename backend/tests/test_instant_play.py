"""Songs start at once: warm-up resolves streams before the click.

Every provider call is faked: no test touches the network.
"""
from __future__ import annotations

import sys
import threading
import time
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))


@pytest.fixture(scope="session")
def app_module():
    import app  # noqa: PLC0415

    return app


@pytest.fixture()
def fresh(app_module, monkeypatch):
    app_module.audio_stream_cache.clear()
    app_module._warm_inflight.clear()
    app_module._rate_buckets.clear()
    monkeypatch.setattr(app_module, "cached_audio", lambda vid: None)
    monkeypatch.setattr(app_module, "_known_unavailable", lambda vid: False)
    yield app_module
    # Let background warm-ups finish while the fakes are still in place.
    wait_for(lambda: not app_module._warm_inflight)


def wait_for(predicate, timeout=3.0):
    end = time.time() + timeout
    while time.time() < end:
        if predicate():
            return True
        time.sleep(0.02)
    return False


def test_warm_endpoint_resolves_in_background(fresh, monkeypatch):
    calls = []

    def resolve(vid, quality="high"):
        calls.append(vid)
        return f"https://media/{vid}", "Title"
    monkeypatch.setattr(fresh, "resolve_stream_url", resolve)
    client = fresh.app.test_client()
    body = client.post("/api/stream/warm", json={"ids": ["dQw4w9WgXcQ", "bad id", 5]}).get_json()
    assert body["queued"] == ["dQw4w9WgXcQ"]
    assert wait_for(lambda: "dQw4w9WgXcQ" in fresh.audio_stream_cache)
    # Already warm: not queued again, and the click is served from the cache.
    assert client.post("/api/stream/warm", json={"ids": ["dQw4w9WgXcQ"]}).get_json()["queued"] == []
    assert fresh._cached_stream_url("dQw4w9WgXcQ", "high")[0] == "https://media/dQw4w9WgXcQ"
    assert calls == ["dQw4w9WgXcQ"]


def test_click_during_warm_up_waits_instead_of_resolving_twice(fresh, monkeypatch):
    started = threading.Event()
    release = threading.Event()
    calls = []

    def slow(vid, quality="high"):
        calls.append(vid)
        started.set()
        release.wait(2)
        return "https://media/x", None
    monkeypatch.setattr(fresh, "resolve_stream_url", slow)
    assert fresh.warm_stream("aaaaaaaaaaa")
    assert started.wait(2)
    result = {}
    clicker = threading.Thread(target=lambda: result.update(url=fresh._cached_stream_url("aaaaaaaaaaa", "high")[0]))
    clicker.start()
    time.sleep(0.1)
    release.set()
    clicker.join(2)
    assert result["url"] == "https://media/x"
    assert calls == ["aaaaaaaaaaa"]


def test_warm_skips_cached_and_unavailable(fresh, monkeypatch):
    monkeypatch.setattr(fresh, "cached_audio", lambda vid: Path("x.webm") if vid == "ccccccccccc" else None)
    monkeypatch.setattr(fresh, "_known_unavailable", lambda vid: vid == "ggggggggggg")
    assert not fresh.warm_stream("ccccccccccc")
    assert not fresh.warm_stream("ggggggggggg")


def test_phone_can_reach_warm_with_its_token(app_module):
    assert "/api/stream/warm" in app_module.REMOTE_TOKEN_PATHS
