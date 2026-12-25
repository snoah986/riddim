"""The endless Home feed (/api/home/feed) and the phone's access to it."""
from __future__ import annotations

import sqlite3
import sys
from datetime import datetime, timedelta, timezone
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
                 "artists": [{"name": query.split()[0]}], "duration_seconds": 180,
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
    app_module.FEED_GENRE_CACHE.clear()
    app_module.YTM_FEED_CACHE.update({"at": 0.0, "payload": None})
    app_module._rate_buckets.clear()
    return fake


def test_first_page_mixes_youtube_shelves_mixes_and_songs(app_module, feed):
    data = app_module.app.test_client().get("/api/home/feed?page=0").get_json()
    kinds = [section["kind"] for section in data["sections"]]
    assert "cards" in kinds and "mixes" in kinds and "tracks" in kinds
    # Personal rows come before YouTube Music's own shelves.
    assert kinds.index("mixes") < kinds.index("cards")
    assert data["has_more"] is True
    titles = [section["title"] for section in data["sections"]]
    assert "Because you listen to Nines" in titles
    # One artist shelf search plus up to four seed searches for the genre shelf.
    assert len(feed.queries) <= 5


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


@pytest.fixture()
def history_db(app_module, tmp_path, monkeypatch):
    """A small listens database so scoring can be checked against real rows."""
    app_module.close_thread_db_connection()
    monkeypatch.setattr(app_module, "STATS_PATH", tmp_path / "stats.db")
    app_module.init_stats_db()
    yield app_module
    app_module.close_thread_db_connection()


def _listen(app_module, video_id, title, artist, days_ago=0, completed=0, skipped=0):
    when = (datetime.now(timezone.utc) - timedelta(days=days_ago)).isoformat()
    db = sqlite3.connect(app_module.STATS_PATH)
    db.execute("""INSERT INTO listens (video_id, title, artist, album, thumbnail_url,
        played_at_timestamp, listen_duration_seconds, completed, skipped)
        VALUES (?, ?, ?, '', 'https://i.ytimg.com/vi/x/hq.jpg', ?, 30, ?, ?)""", (video_id, title, artist, when, completed, skipped))
    db.commit()
    db.close()


def test_top_artists_follow_replays_and_likes_not_raw_plays(history_db):
    app = history_db
    for i in range(10):
        _listen(app, f"raw{i:08d}", f"Raw {i}", "Raw Artist", days_ago=60)
    for i in range(3):
        _listen(app, f"loved{i:06d}", f"Loved {i}", "Loved Artist", completed=1)
    for i in range(20):
        _listen(app, f"skip{i:07d}", f"Skip {i}", "Skipped Artist", skipped=1)
    names = [artist["name"] for artist in app._feed_top_artists(10)]
    assert names[0] == "Loved Artist"
    assert "Skipped Artist" not in names


def test_history_puts_replayed_songs_first_and_drops_skips(history_db):
    app = history_db
    _listen(app, "onceRecent1", "Once", "A", days_ago=0)
    for _ in range(4):
        _listen(app, "replayed001", "Replayed", "B", days_ago=20, completed=1)
    for _ in range(5):
        _listen(app, "skipped00001", "Skipped", "C", days_ago=0, skipped=1)
    titles = [track["title"] for track in app._feed_history(10, 0)]
    assert titles[0] == "Replayed"
    assert "Skipped" not in titles


def test_genres_order_follows_listened_artists():
    import app  # noqa: PLC0415

    assert app._feed_genres([{"name": "SZA"}, {"name": "Brent Faiyaz"}])[0] == "R&B"
    assert app._feed_genres([])[0] == app.HOME_FEED_GENRE_ORDER[0]


def test_artist_match_skips_lookalike_names(app_module):
    match = app_module._feed_artist_match
    assert match("Nines", "Nines")
    assert match("Nines & Tiggs Da Author", "Nines")
    assert match("D-Block Europe, Young Adz", "D-Block Europe")
    assert match("Dblock Europe", "D-Block Europe")
    assert not match("Mavado", "Nines")
    assert not match("The Nines", "Nines")
    assert not match("Loski man", "Loski")
    assert not match("Suspect agb", "Sus")
    assert not match("Autumn Ash P.", "Autumn!")
    assert not match("Twenty One Pilots", "Autumn!")


def test_history_keeps_one_copy_of_duplicate_uploads(history_db):
    app = history_db
    _listen(app, "upload00001", "Turn Off The Light", "D-Block Europe", completed=1)
    _listen(app, "upload00002", "Turn Off The Light", "D-Block Europe")
    _listen(app, "other000001", "Other Song", "Nines")
    titles = [track["title"] for track in app._feed_history(10, 0)]
    assert titles.count("Turn Off The Light") == 1


def test_credit_match_keeps_joint_credits_but_not_lookalikes(app_module):
    match = app_module._artist_credit_match
    assert match("Nines", "Nines")
    assert match("Nines", "Nines & Tiggs Da Author")
    assert match("M Huncho, D-Block Europe", "D-Block Europe")
    assert not match("Sus", "Suspect")
    assert not match("Sus", "Suspect agb")
    assert not match("Nines", "The Nines")
    assert not match("Nines", "Nine Vicious")
    assert not match("Loski", "Loski man")


def test_compile_keeps_lookalike_rappers_out_of_the_queue(app_module, monkeypatch):
    class CompileClient:
        def search(self, query, filter=None, limit=None):  # noqa: A002 - ytmusicapi's name
            if filter == "artists":
                return []
            name = query.split(" top tracks")[0]
            songs = {
                "Sus": [("sus00000001", "Sus Song", "Sus"), ("suspect0001", "Suspect Song", "Suspect")],
                "Nines": [("nines000001", "Nines Song", "Nines"), ("thenines001", "The Nines Song", "The Nines")],
            }.get(name, [])
            return [{"videoId": video_id, "title": title, "artists": [{"name": artist}],
                     "duration_seconds": 180,
                     "thumbnails": [{"url": "https://i.ytimg.com/vi/x/hq.jpg"}]}
                    for video_id, title, artist in songs]

    monkeypatch.setattr(app_module, "get_yt", lambda: CompileClient())
    app_module._rate_buckets.clear()
    response = app_module.app.test_client().post(
        "/api/mix/compile", json={"artists": [{"name": "Sus"}, {"name": "Nines"}]})
    assert response.status_code == 200
    tracks = response.get_json()["tracks"]
    assert tracks
    assert {track["artist"] for track in tracks} <= {"Sus", "Nines"}
    assert "Suspect Song" not in [track["title"] for track in tracks]
    assert "The Nines Song" not in [track["title"] for track in tracks]


def test_compile_uses_the_artist_id_catalog_when_given(app_module, monkeypatch):
    class CatalogClient:
        def __init__(self):
            self.ids = []
            self.searches = []

        def get_artist(self, browse_id):
            self.ids.append(browse_id)
            name = "Sus" if browse_id == "UCsus0000001" else "Nines"
            prefix = "sus0000000" if name == "Sus" else "nines00000"
            songs = [{"videoId": f"{prefix}{i}", "title": f"{name} Song {i}",
                      "artists": [{"name": name}], "duration_seconds": 180,
                      "thumbnails": [{"url": "https://i.ytimg.com/vi/x/hq.jpg"}]} for i in range(6)]
            songs.append({"videoId": "wrongrapper", "title": "Wrong Rapper",
                          "artists": [{"name": "Someone Else"}], "duration_seconds": 180,
                          "thumbnails": [{"url": "https://i.ytimg.com/vi/x/hq.jpg"}]})
            return {"name": name, "songs": songs}

        def search(self, query, filter=None, limit=None):  # noqa: A002 - ytmusicapi's name
            self.searches.append((query, filter))
            return []

    client = CatalogClient()
    monkeypatch.setattr(app_module, "get_yt", lambda: client)
    app_module._rate_buckets.clear()
    response = app_module.app.test_client().post("/api/mix/compile", json={"artists": [
        {"id": "UCsus0000001", "name": "Sus"},
        {"id": "UCnines00001", "name": "Nines"},
    ]})
    assert response.status_code == 200
    assert client.ids == ["UCsus0000001", "UCnines00001"]
    assert client.searches == []
    titles = [track["title"] for track in response.get_json()["tracks"]]
    assert "Wrong Rapper" not in titles


def test_compile_tops_up_a_thin_artist_catalog(app_module, monkeypatch):
    class ThinClient:
        def get_artist(self, browse_id):
            name = "Sus" if browse_id == "UCsus0000001" else "Nines"
            return {"name": name, "songs": [
                {"videoId": "sus00000001" if name == "Sus" else "nines000001",
                 "title": f"{name} Only", "artists": [{"name": name}], "duration_seconds": 180,
                 "thumbnails": [{"url": "https://i.ytimg.com/vi/x/hq.jpg"}]},
            ]}

        def search(self, query, filter=None, limit=None):  # noqa: A002 - ytmusicapi's name
            if filter == "artists":
                return []
            name = query.split(" top tracks")[0]
            return [
                {"videoId": "sus00000002" if name == "Sus" else "nines000002",
                 "title": f"{name} Extra", "artists": [{"name": name}], "duration_seconds": 180,
                 "thumbnails": [{"url": "https://i.ytimg.com/vi/x/hq.jpg"}]},
                {"videoId": "lookalike01", "title": "Lookalike Song",
                 "artists": [{"name": f"The {name}"}], "duration_seconds": 180,
                 "thumbnails": [{"url": "https://i.ytimg.com/vi/x/hq.jpg"}]},
            ]

    monkeypatch.setattr(app_module, "get_yt", lambda: ThinClient())
    app_module._rate_buckets.clear()
    response = app_module.app.test_client().post("/api/mix/compile", json={"artists": [
        {"id": "UCsus0000001", "name": "Sus"},
        {"id": "UCnines00001", "name": "Nines"},
    ]})
    assert response.status_code == 200
    titles = [track["title"] for track in response.get_json()["tracks"]]
    assert "Sus Only" in titles and "Sus Extra" in titles
    assert "Nines Only" in titles and "Nines Extra" in titles
    assert "Lookalike Song" not in titles


def test_artist_shelf_history_drops_lookalike_names(app_module, history_db):
    app = history_db
    _listen(app, "nines000001", "Nines Song", "Nines", completed=1)
    _listen(app, "thenines002", "The Nines Song", "The Nines", completed=1)

    class EmptyClient:
        def search(self, query, filter=None, limit=None):  # noqa: A002 - ytmusicapi's name
            return []

    titles = [track["title"] for track in app._feed_artist_shelf_tracks(EmptyClient(), "Nines")]
    assert titles == ["Nines Song"]


def test_genre_mix_drops_lookalike_artists(app_module, monkeypatch):
    class SeedClient:
        def search(self, query, filter=None, limit=None):  # noqa: A002 - ytmusicapi's name
            if filter == "artists":
                return []
            name = query.split(" top tracks")[0]
            return [
                {"videoId": ({"Nines": "nines000001"}.get(name, name.lower().replace(" ", "")[:10].ljust(11, "0"))),
                 "title": f"{name} Song", "artists": [{"name": name}], "duration_seconds": 180,
                 "thumbnails": [{"url": "https://i.ytimg.com/vi/x/hq.jpg"}]},
                {"videoId": "lookalike01", "title": "Lookalike Song",
                 "artists": [{"name": f"The {name}"}], "duration_seconds": 180,
                 "thumbnails": [{"url": "https://i.ytimg.com/vi/x/hq.jpg"}]},
            ]

    monkeypatch.setattr(app_module, "get_yt", lambda: SeedClient())
    app_module._rate_buckets.clear()
    data = app_module.app.test_client().get(
        "/api/home/recommendations", query_string={"genre": "UK Real Rap"}).get_json()
    tracks = data["tracks"]
    assert tracks
    assert {track["artist"] for track in tracks} <= set(app_module.GENRE_ARTIST_SEEDS["UK Real Rap"])
    assert "Lookalike Song" not in [track["title"] for track in tracks]


def test_genre_shelf_uses_seed_artists_and_drops_other_artists(app_module):
    class SeedClient:
        def __init__(self):
            self.count = 0

        def search(self, query, filter=None, limit=None):  # noqa: A002 - ytmusicapi's name
            artist = query.split(" top tracks")[0]
            self.count += 1
            return [
                {"videoId": f"seed{self.count:05d}aa"[:11], "title": f"{artist} Song {self.count}",
                 "artists": [{"name": artist}], "duration_seconds": 180,
                 "thumbnails": [{"url": "https://i.ytimg.com/vi/x/hq.jpg"}]},
                {"videoId": f"noise{self.count:05d}bb"[:11], "title": "Random Pop Hit",
                 "artists": [{"name": "Mariah Carey"}], "duration_seconds": 180,
                 "thumbnails": [{"url": "https://i.ytimg.com/vi/x/hq.jpg"}]},
            ]

    app_module.FEED_GENRE_CACHE.clear()
    tracks = app_module._feed_genre_tracks(SeedClient(), "UK Real Rap", "top tracks")
    assert tracks
    assert all(track["artist"] in app_module.GENRE_ARTIST_SEEDS["UK Real Rap"] for track in tracks)
    assert "Random Pop Hit" not in [track["title"] for track in tracks]
