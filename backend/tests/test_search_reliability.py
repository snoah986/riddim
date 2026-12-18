"""YouTube and SoundCloud search must keep answering.

Every provider call is faked: no test touches the network.
"""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))


@pytest.fixture(scope="session")
def app_module():
    import app  # noqa: PLC0415

    return app


@pytest.fixture()
def client(app_module):
    app_module.SEARCH_CACHE.clear()
    app_module.SOUNDCLOUD_SEARCH_CACHE.clear()
    app_module.SOUNDCLOUD_AUDIO_CACHE.clear()
    app_module._rate_buckets.clear()
    return app_module.app.test_client()


SONG = {"resultType": "song", "videoId": "dQw4w9WgXcQ", "title": "Never Gonna",
        "artists": [{"name": "Rick", "id": "UC1"}], "thumbnails": [{"url": "https://i.ytimg.com/x.jpg"}],
        "duration": "3:33"}


class GoodYT:
    def search(self, query, filter=None, limit=20):
        return [SONG] if filter in (None, "songs") else []


class BrokenYT:
    def search(self, query, filter=None, limit=20):
        raise RuntimeError("Sign in to confirm you're not a bot")


# --- yt-dlp options ------------------------------------------------------------
def test_ytdlp_options_offer_every_js_runtime(app_module):
    options = app_module.ytdlp_options(format="ba")
    assert "js_engine" not in options
    assert set(options["js_runtimes"]) >= {"deno", "node"}
    assert "ejs:github" in options["remote_components"]
    assert options["format"] == "ba"


def test_ytdlp_accepts_the_options(app_module):
    import yt_dlp
    with yt_dlp.YoutubeDL(app_module.ytdlp_options()) as ydl:
        assert set(ydl.params["js_runtimes"]) >= {"deno", "node"}


# --- YouTube search fallbacks --------------------------------------------------
def test_search_works_signed_out(client, app_module, monkeypatch):
    monkeypatch.setattr(app_module, "get_yt", lambda: None)
    monkeypatch.setattr(app_module, "get_anonymous_yt", lambda fresh=False: GoodYT())
    response = client.get("/api/search?q=rick&filter=songs")
    assert response.status_code == 200
    body = response.get_json()
    assert body["route"] == "guest"
    assert body["songs"][0]["videoId"] == "dQw4w9WgXcQ"


def test_search_falls_back_when_the_account_fails(client, app_module, monkeypatch):
    monkeypatch.setattr(app_module, "get_yt", lambda: BrokenYT())
    monkeypatch.setattr(app_module, "get_anonymous_yt", lambda fresh=False: GoodYT())
    body = client.get("/api/search?q=rick").get_json()
    assert body["route"] == "guest"
    assert body["songs"]


def test_search_uses_ytdlp_when_youtube_music_is_down(client, app_module, monkeypatch):
    monkeypatch.setattr(app_module, "get_yt", lambda: BrokenYT())
    monkeypatch.setattr(app_module, "get_anonymous_yt", lambda fresh=False: BrokenYT())
    monkeypatch.setattr(app_module, "_ytdlp_search_items", lambda q, limit=20: [
        app_module.search_item(SONG, "song")])
    body = client.get("/api/search?q=rick&filter=songs").get_json()
    assert body["route"] == "youtube"
    assert body["songs"][0]["videoId"] == "dQw4w9WgXcQ"


def test_search_failure_is_friendly_and_serves_stale_results(client, app_module, monkeypatch):
    def down(q, limit=20):
        raise RuntimeError("HTTP Error 429: Too Many Requests")
    monkeypatch.setattr(app_module, "get_yt", lambda: BrokenYT())
    monkeypatch.setattr(app_module, "get_anonymous_yt", lambda fresh=False: BrokenYT())
    monkeypatch.setattr(app_module, "_ytdlp_search_items", down)
    response = client.get("/api/search?q=nothing")
    assert response.status_code == 503
    body = response.get_json()
    assert "429" not in body["error"] and body["retryable"] is True

    # A query that worked recently comes back marked stale instead of failing.
    app_module.SEARCH_CACHE[("rick", "")] = (0.0 + __import__("time").time() - 600,
                                             {"query": "rick", "results": [], "songs": [{"x": 1}]})
    body = client.get("/api/search?q=rick").get_json()
    assert body["stale"] is True and body["songs"]


def test_ytdlp_search_shapes_songs(app_module, monkeypatch):
    class FakeYDL:
        def __init__(self, options):
            assert options["extract_flat"]

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def extract_info(self, url, download=False):
            assert url.startswith("ytsearch")
            return {"entries": [{"id": "dQw4w9WgXcQ", "title": "Never Gonna", "channel": "Rick",
                                 "duration": 213}, {"id": "bad"}]}

    import yt_dlp
    monkeypatch.setattr(yt_dlp, "YoutubeDL", FakeYDL)
    items = app_module._ytdlp_search_items("rick")
    assert [item["videoId"] for item in items] == ["dQw4w9WgXcQ"]
    assert items[0]["thumbnail"].startswith("https://i.ytimg.com/")


# --- SoundCloud ----------------------------------------------------------------
class FakeResponse:
    def __init__(self, status=200, payload=None, content=b"", text="", headers=None):
        self.status_code = status
        self.ok = 200 <= status < 300
        self._payload = payload
        self.content = content
        self.text = text
        self.headers = headers or {}

    def json(self):
        if self._payload is None:
            raise ValueError("no json")
        return self._payload


class FakeSession:
    def __init__(self, handler):
        self.handler = handler
        self.calls = []

    def get(self, url, params=None, headers=None, timeout=None):
        self.calls.append((url, dict(params or {})))
        return self.handler(url, dict(params or {}))


@pytest.fixture()
def soundcloud(monkeypatch):
    from providers import soundcloud as module
    monkeypatch.setattr(module.time, "sleep", lambda s: None)
    monkeypatch.delenv("SOUNDCLOUD_CLIENT_ID", raising=False)
    module._CLIENT.update({"id": "a" * 32, "at": module.time.time(), "failed_at": 0.0})
    return module


def test_soundcloud_refreshes_a_rotated_client_id(soundcloud, monkeypatch):
    monkeypatch.setattr(soundcloud, "resolve_client_id",
                        lambda force=False: ("b" * 32) if force else ("a" * 32))

    def handler(url, params):
        if params.get("client_id") == "a" * 32:
            return FakeResponse(401)
        return FakeResponse(200, {"collection": [{"id": 123, "title": "Song", "user": {"username": "DJ"}}]})

    provider = soundcloud.SoundCloudProvider()
    provider.session = FakeSession(handler)
    songs = provider.search_songs("x")
    assert songs and songs[0]["id"] == "123"
    assert provider.client_id == "b" * 32


def test_soundcloud_retries_rate_limits_then_reports_down(soundcloud):
    provider = soundcloud.SoundCloudProvider()
    provider.session = FakeSession(lambda url, params: FakeResponse(429))
    with pytest.raises(soundcloud.SoundCloudUnavailable):
        provider.search_songs("x")
    assert len(provider.session.calls) == 4


def test_soundcloud_sends_track_authorization_and_joins_mp3_parts(soundcloud):
    track = {"id": 5, "track_authorization": "AUTH", "policy": "ALLOW", "media": {"transcodings": [
        {"url": "https://api/t/enc", "format": {"protocol": "ctr-encrypted-hls", "mime_type": "audio/mp4"}},
        {"url": "https://api/t/hls-mp3", "format": {"protocol": "hls", "mime_type": "audio/mpeg"}},
    ]}}

    def handler(url, params):
        if url.endswith("/tracks/5"):
            return FakeResponse(200, track)
        if url == "https://api/t/hls-mp3":
            if params.get("track_authorization") != "AUTH":
                return FakeResponse(403)
            return FakeResponse(200, {"url": "https://cdn/list.m3u8"})
        if url == "https://cdn/list.m3u8":
            return FakeResponse(200, text="#EXTM3U\n#EXTINF:10\np1.mp3\n#EXTINF:10\np2.mp3\n")
        if url.endswith("p1.mp3"):
            return FakeResponse(200, content=b"one")
        if url.endswith("p2.mp3"):
            return FakeResponse(200, content=b"two")
        return FakeResponse(404)

    provider = soundcloud.SoundCloudProvider()
    provider.session = FakeSession(handler)
    data, mime = provider.fetch_audio("5")
    assert data == b"onetwo" and mime == "audio/mpeg"


def test_soundcloud_encrypted_only_is_not_playable(soundcloud):
    track = {"id": 6, "media": {"transcodings": [
        {"url": "https://api/t/enc", "format": {"protocol": "hls", "mime_type": "audio/mp4; encrypted"}}]}}
    provider = soundcloud.SoundCloudProvider()
    provider.session = FakeSession(lambda url, params: FakeResponse(200, track))
    with pytest.raises(soundcloud.SoundCloudNotPlayable):
        provider.fetch_audio("6")


def test_soundcloud_search_outage_is_503_not_unconfigured(client, app_module, monkeypatch):
    from providers.soundcloud import SoundCloudUnavailable

    def down(self, query, limit=20):
        raise SoundCloudUnavailable("down")
    monkeypatch.setattr(app_module.SoundCloudProvider, "search_songs", down)
    response = client.get("/api/soundcloud/search?q=x")
    assert response.status_code == 503
    body = response.get_json()
    assert "configured" not in body and body["retryable"] is True


def test_soundcloud_audio_supports_range_and_caches(client, app_module, monkeypatch):
    calls = []

    def fetch(self, track_id):
        calls.append(track_id)
        return b"0123456789", "audio/mpeg"
    monkeypatch.setattr(app_module.SoundCloudProvider, "fetch_audio", fetch)
    full = client.get("/api/soundcloud/audio/12345")
    assert full.status_code == 200 and full.data == b"0123456789"
    part = client.get("/api/soundcloud/audio/12345", headers={"Range": "bytes=2-4"})
    assert part.status_code == 206 and part.data == b"234"
    assert calls == ["12345"]


def test_soundcloud_audio_gone_is_410(client, app_module, monkeypatch):
    def fetch(self, track_id):
        raise app_module.SoundCloudNotPlayable("not available")
    monkeypatch.setattr(app_module.SoundCloudProvider, "fetch_audio", fetch)
    assert client.get("/api/soundcloud/audio/12345").status_code == 410
