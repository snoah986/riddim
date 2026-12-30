"""Search ranking: exact song and artist first, noise pushed down.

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


def raw(video_id, title, artist, duration="3:30"):
    return {
        "resultType": "song",
        "videoId": video_id,
        "title": title,
        "artists": [{"name": artist, "id": "UC1"}],
        "thumbnails": [{"url": f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"}],
        "duration": duration,
    }


def ids(items, key="videoId"):
    return [item[key] for item in items]


def test_exact_song_comes_first_and_noise_is_pushed_down(app_module):
    songs = [
        app_module.search_item(raw("cover000001", "Hello (Cover)", "Random Singer"), "song"),
        app_module.search_item(raw("live0000001", "Hello - Live at Wembley", "Adele"), "song"),
        app_module.search_item(raw("sped0000001", "Hello (Sped Up)", "Adele"), "song"),
        app_module.search_item(raw("remix000001", "Hello (Remix)", "DJ X"), "song"),
        app_module.search_item(raw("karaoke0001", "Hello (Karaoke Version)", "Sing Along"), "song"),
        app_module.search_item(raw("mix00000001", "Hello 1 Hour Loop", "Loops"), "song"),
        app_module.search_item(raw("exact000001", "Hello", "Adele"), "song"),
        app_module.search_item(raw("other000001", "Hello", "Lionel Richie"), "song"),
    ]
    ranked = app_module.rank_songs("Adele Hello", songs)
    assert ranked[0]["videoId"] == "exact000001"
    order = ids(ranked)
    exact_at = order.index("exact000001")
    for noisy in ("cover000001", "live0000001", "sped0000001", "remix000001",
                  "karaoke0001", "mix00000001"):
        # Alternate versions by the same artist are removed as duplicates;
        # versions that stay must sit below the exact song.
        assert noisy not in order or order.index(noisy) > exact_at


def test_official_video_duplicate_is_removed_and_vevo_matches_artist(app_module):
    songs = [
        app_module.search_item(raw("vevo0000001", "Hello (Official Video)", "AdeleVEVO", "6:06"), "song"),
        app_module.search_item(raw("exact000001", "Hello", "Adele", "4:55"), "song"),
        app_module.search_item(raw("cover000001", "Hello (Cover)", "Random Singer"), "song"),
    ]
    ranked = app_module.rank_songs("Adele Hello", songs)
    # The official VEVO upload and the album track are the same song: keep one.
    assert len(ranked) == 2
    assert ranked[-1]["videoId"] == "cover000001"
    assert ranked[0]["videoId"] in ("vevo0000001", "exact000001")


def test_asked_version_is_not_treated_as_noise(app_module):
    songs = [
        app_module.search_item(raw("exact000001", "Hello", "Adele"), "song"),
        app_module.search_item(raw("live0000001", "Hello (Live)", "Adele"), "song"),
    ]
    ranked = app_module.rank_songs("Adele Hello Live", songs)
    assert ranked[0]["videoId"] == "live0000001"
    assert "exact000001" not in ids(ranked)


def test_long_mix_and_short_clip_are_penalised(app_module):
    long_mix = {"title": "Hello Mix", "artist": "DJ", "duration": "45:00", "videoId": "long0000001"}
    clip = {"title": "Hello", "artist": "Adele", "duration": 15, "videoId": "clip0000001"}
    exact = {"title": "Hello", "artist": "Adele", "duration": "4:55", "videoId": "exact000001"}
    ranked = app_module.rank_songs("Adele Hello", [long_mix, clip, exact])
    assert ranked[0]["videoId"] == "exact000001"
    assert ranked[-1]["videoId"] == "long0000001"


def test_artist_and_song_names_in_any_order(app_module):
    items = [
        {"type": "song", "title": "Hello", "artist": "Adele", "videoId": "exact000001"},
        {"type": "song", "title": "Adele", "artist": "Hello Band", "videoId": "wrong000001"},
    ]
    for query in ("Adele Hello", "Hello Adele"):
        ranked = app_module.rank_songs(query, items)
        assert ranked[0]["videoId"] == "exact000001"


def test_named_results_put_exact_artist_first(app_module):
    items = [
        {"type": "artist", "title": "Adele Tribute Band", "artist": "", "id": "a1"},
        {"type": "artist", "title": "Adele", "artist": "", "id": "a2"},
    ]
    ranked = app_module.rank_named("Adele", items)
    assert [item["id"] for item in ranked] == ["a2", "a1"]


class RankedYT:
    def search(self, query, filter=None, limit=20):
        if filter in (None, "songs"):
            return [
                raw("noise000001", "Hello (Remix)", "DJ X"),
                raw("exact000001", "Hello", "Adele", "4:55"),
                raw("cover000001", "Hello (Cover)", "Someone Else"),
            ]
        return []


def test_search_route_returns_ranked_songs(client, app_module, monkeypatch):
    monkeypatch.setattr(app_module, "get_yt", lambda: None)
    monkeypatch.setattr(app_module, "get_anonymous_yt", lambda fresh=False: RankedYT())
    body = client.get("/api/search?q=Adele%20Hello&filter=songs").get_json()
    assert body["songs"][0]["videoId"] == "exact000001"
    order = ids(body["songs"])
    assert order.index("exact000001") < order.index("noise000001")
    assert order.index("exact000001") < order.index("cover000001")


def test_soundcloud_route_uses_the_same_ranking(client, app_module, monkeypatch):
    calls = []

    def fake_search(self, query, limit=20):
        calls.append((query, limit))
        return [
            {"id": "1", "videoId": "1", "type": "song", "source": "soundcloud",
             "title": "Hello (Cover)", "artist": "Random Singer", "duration": 200},
            {"id": "2", "videoId": "2", "type": "song", "source": "soundcloud",
             "title": "Hello", "artist": "Adele", "duration": 295},
            {"id": "3", "videoId": "3", "type": "song", "source": "soundcloud",
             "title": "Hello (Sped Up)", "artist": "Adele", "duration": 180},
            {"id": "4", "videoId": "4", "type": "song", "source": "soundcloud",
             "title": "Hello (Live)", "artist": "Adele", "duration": 300},
        ]

    monkeypatch.setattr(app_module.SoundCloudProvider, "search_songs", fake_search)
    body = client.get("/api/soundcloud/search?q=Adele%20Hello&limit=10").get_json()
    assert body["songs"][0]["id"] == "2"
    # Extra tracks are fetched so ranking can choose the best matches.
    assert calls == [("Adele Hello", 30)]
    order = ids(body["songs"], "id")
    assert order.index("2") < order.index("1")
    # The sped-up version by the same artist is a near-duplicate: it goes.
    assert "3" not in order
