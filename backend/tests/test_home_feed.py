"""The endless Home feed (/api/home/feed) and the phone's access to it."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

TUNNEL = {"Host": "riddim-test.trycloudflare.com"}


@pytest.fixture(scope="module")
def app_module():
    import app  # noqa: PLC0415

    return app


class FakeClient:
    def __init__(self):
        self.queries = []

    def search(self, query, filter=None, limit=None):  # noqa: A002 - ytmusicapi's name
        self.queries.append(query)
        slug = "".join(ch for ch in query if ch.isalnum())[:6].ljust(6, "x")
        return [{"videoId": f"{slug}{i:05d}", "title": f"{query} {i}",
                 "artists": [{"name": "Someone"}], "duration_seconds": 180,
                 "thumbnails": [{"url": "https://i.ytimg.com/vi/x/hq.jpg"}]} for i in range(5)]

    def get_home(self, limit=20):
        return [{"title": f"Shelf {n}", "contents": [
            {"videoId": f"home{n}abcde{i}", "title": f"Home {n}-{i}", "artists": [{"name": "A"}],
             "thumbnails": [{"url": "https://i.ytimg.com/vi/y/hq.jpg"}]} for i in range(3)]} for n in range(5)]


ARTISTS = [{"name": n, "thumbnail": None} for n in ("Nines", "Skrapz", "Rimzee", "Potter Payper", "CB", "Loski")]
HISTORY = [{"videoId": f"hist{i:07d}", "id": f"hist{i:07d}", "title": f"Song {i}", "artist": "Nines",
            "album": "", "thumbnail": None} for i in range(80)]


@pytest.fixture()
def feed(app_module, monkeypatch):
    fake = FakeClient()
    monkeypatch.setattr(app_module, "get_yt", lambda: fake)
    monkeypatch.setattr(app_module, "_feed_top_artists", lambda limit, offset=0: ARTISTS[offset:offset + limit])
    monkeypatch.setattr(app_module, "_feed_history", lambda limit, offset: HISTORY[offset:offset + limit])
    app_module.HOME_FEED_CACHE.clear()
    app_module.YTM_FEED_CACHE.update({"at": 0.0, "payload": None})
    app_module._rate_buckets.clear()
    return fake


def test_first_page_mixes_youtube_shelves_mixes_and_songs(app_module, feed):
    data = app_module.app.test_client().get("/api/home/feed?page=0").get_json()
    kinds = [section["kind"] for section in data["sections"]]
    assert kinds[:2] == ["cards", "cards"]
    assert "mixes" in kinds and "tracks" in kinds
    assert data["has_more"] is True
    titles = [section["title"] for section in data["sections"]]
    assert "Because you listen to Nines" in titles
    # Two provider searches a page at most (artist shelf + genre shelf).
    assert len(feed.queries) <= 2


def test_mix_cards_carry_what_the_client_needs(app_module, feed):
    data = app_module.app.test_client().get("/api/home/feed?page=0").get_json()
    mixes = next(s for s in data["sections"] if s["kind"] == "mixes")["items"]
    types = {card["type"] for card in mixes}
    assert {"artists", "radio", "genre"} <= types
    blend = next(card for card in mixes if card["type"] == "artists")
    assert 2 <= len(blend["artists"]) <= 5
    radio = next(card for card in mixes if card["type"] == "radio")
    assert radio["seed"].startswith("hist")
    genre = next(card for card in mixes if card["type"] == "genre")
    assert genre["genre"] in app_module.GENRE_ARTIST_SEEDS


def test_later_pages_differ_and_bring_history(app_module, feed):
    client = app_module.app.test_client()
    first = client.get("/api/home/feed?page=0").get_json()
    second = client.get("/api/home/feed?page=1").get_json()
    ids_first = {s["id"] for s in first["sections"]}
    ids_second = {s["id"] for s in second["sections"]}
    assert not ids_first & ids_second
    assert any(s["id"].startswith("history-") for s in second["sections"])


def test_feed_ends_and_rejects_bad_pages(app_module, feed):
    client = app_module.app.test_client()
    last = app_module.HOME_FEED_PAGES - 1
    assert client.get(f"/api/home/feed?page={last}").get_json()["has_more"] is False
    beyond = client.get(f"/api/home/feed?page={last + 1}").get_json()
    assert beyond["sections"] == [] and beyond["has_more"] is False
    assert client.get("/api/home/feed?page=x").status_code == 400


def test_guest_without_history_still_gets_blends(app_module, monkeypatch):
    monkeypatch.setattr(app_module, "get_yt", lambda: None)
    monkeypatch.setattr(app_module, "_feed_client", lambda: None)
    monkeypatch.setattr(app_module, "_feed_top_artists", lambda limit, offset=0: [])
    monkeypatch.setattr(app_module, "_feed_history", lambda limit, offset: [])
    app_module.HOME_FEED_CACHE.clear()
    app_module._rate_buckets.clear()
    data = app_module.app.test_client().get("/api/home/feed?page=0").get_json()
    mixes = next(s for s in data["sections"] if s["kind"] == "mixes")["items"]
    assert any(card["type"] == "artists" for card in mixes)


def test_primary_artist_splits_joint_credits(app_module):
    assert app_module._primary_artist("M Huncho, D-Block Europe") == "M Huncho"
    assert app_module._primary_artist("Central Cee feat. Dave") == "Central Cee"
    assert app_module._primary_artist("Nines") == "Nines"


@pytest.mark.parametrize("path", ["/api/home/feed?page=0", "/api/mix/compile", "/api/discover/artists"])
def test_unpaired_tunnel_callers_cannot_read_the_feed(app_module, monkeypatch, path):
    monkeypatch.setattr(app_module.REMOTE_ACCESS, "authorized", lambda token: token == "paired-token")
    response = app_module.app.test_client().get(path, headers=TUNNEL)
    assert response.status_code == 401


@pytest.mark.parametrize("method,path", [("get", "/api/home/feed?page=999"),
                                         ("post", "/api/mix/compile"),
                                         ("get", "/api/home/recommendations?genre=Nope")])
def test_paired_phone_reaches_the_feed_and_mixes(app_module, monkeypatch, method, path):
    monkeypatch.setattr(app_module.REMOTE_ACCESS, "authorized", lambda token: token == "paired-token")
    app_module._rate_buckets.clear()
    response = getattr(app_module.app.test_client(), method)(
        path, headers={**TUNNEL, "X-Remote-Token": "paired-token"}, json={} if method == "post" else None)
    assert response.status_code not in (401, 403)
