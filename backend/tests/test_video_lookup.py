"""Music-video lookup: linked video first, wider search, expiring misses, manual pick."""
from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

SONG = "aaaaaaaaaa1"


def video(vid, title, artist, seconds, kind="MUSIC_VIDEO_TYPE_OMV"):
    return {"videoId": vid, "title": title, "artists": [{"name": artist}],
            "duration_seconds": seconds, "videoType": kind, "thumbnails": []}


class FakeYT:
    def __init__(self, results, counterpart=None):
        self.results, self.counterpart, self.queries = results, counterpart, []

    def search(self, query, filter=None, limit=None):
        self.queries.append(query)
        return list(self.results)

    def get_watch_playlist(self, videoId=None, limit=None, **_):
        track = {"videoId": videoId}
        if self.counterpart:
            track["counterpart"] = {"videoId": self.counterpart}
        return {"tracks": [track]}


@pytest.fixture()
def env(tmp_path, monkeypatch):
    os.environ.setdefault("YTM_DATA_DIR", str(tmp_path))
    import app  # noqa: PLC0415
    app.app.config["TESTING"] = True
    with app.db_connection() as db:
        db.execute("DELETE FROM video_resolutions")
    app.companion_video_cache.clear()
    monkeypatch.setattr(app, "rate_limit", lambda *a, **k: (lambda f: f), raising=False)
    return app


def lookup(app, fake, monkeypatch, title="Get Rich Or Die Trying", artist="Marnz Malone", seconds=200):
    monkeypatch.setattr(app, "get_yt", lambda: fake)
    with app.app.test_request_context(f"/?title={title}&artist={artist}&audio_duration={seconds}"):
        return app.companion_video.__wrapped__(SONG).get_json() if hasattr(app.companion_video, "__wrapped__") \
            else app.companion_video(SONG).get_json()


def test_linked_video_wins(env, monkeypatch):
    fake = FakeYT([video("bbbbbbbbbb2", "Marnz Malone - Get Rich Or Die Trying", "Marnz Malone", 200)], counterpart="ccccccccc33")
    out = lookup(env, fake, monkeypatch)
    assert out["video_id"] == "ccccccccc33" and out["source"] == "linked"


def test_long_intro_video_is_accepted_and_found_past_the_top_three(env, monkeypatch):
    noise = [video(f"noise{i:06d}", f"Other song {i}", "Someone", 200) for i in range(5)]
    real = video("realvideo01", "Marnz Malone - Get Rich Or Die Trying (Official Video)", "MarnzMaloneVEVO", 200 + 75)
    out = lookup(env, FakeYT(noise + [real]), monkeypatch)
    assert out["has_video"] and out["video_id"] == "realvideo01"


def test_feat_and_brackets_do_not_block_a_match(env, monkeypatch):
    real = video("realvideo02", "Marnz Malone - Get Rich Or Die Trying", "Marnz Malone", 200)
    out = lookup(env, FakeYT([real]), monkeypatch, title="Get Rich Or Die Trying (feat. Someone) [Remix]")
    assert out["video_id"] == "realvideo02"


def test_old_negative_answers_are_searched_again(env, monkeypatch):
    env._video_cache_save(SONG, None, "t", "a", "negative")
    real = video("realvideo03", "Marnz Malone - Get Rich Or Die Trying", "Marnz Malone", 200)
    assert lookup(env, FakeYT([real]), monkeypatch)["video_id"] == "realvideo03"


def test_fresh_misses_are_remembered_but_expire(env, monkeypatch):
    env._video_cache_save(SONG, None, "t", "a", "miss")
    fake = FakeYT([video("realvideo04", "Marnz Malone - Get Rich Or Die Trying", "Marnz Malone", 200)])
    assert lookup(env, fake, monkeypatch)["has_video"] is False and not fake.queries
    with env.db_connection() as db:
        db.execute("UPDATE video_resolutions SET resolved_at = '2020-01-01 00:00:00'")
    assert lookup(env, fake, monkeypatch)["video_id"] == "realvideo04"


def test_manual_choice_from_a_link_sticks(env, monkeypatch):
    c = env.app.test_client()
    r = c.post(f"/api/track-video/{SONG}/choose", json={"url": "https://youtu.be/manualvid01?si=x"})
    assert r.get_json()["video_id"] == "manualvid01"
    out = lookup(env, FakeYT([], counterpart="ccccccccc33"), monkeypatch)
    assert out["video_id"] == "manualvid01" and out["source"] == "manual"
    assert c.post(f"/api/track-video/{SONG}/choose", json={"url": "not a link"}).status_code == 400
    c.post(f"/api/track-video/{SONG}/choose", json={"none": True})
    assert lookup(env, FakeYT([], counterpart="ccccccccc33"), monkeypatch)["has_video"] is False


def test_candidates_list_includes_ones_the_scorer_refuses(env, monkeypatch):
    monkeypatch.setattr(env, "get_yt", lambda: FakeYT([
        video("goodvideo01", "Marnz Malone - Get Rich Or Die Trying", "Marnz Malone", 200),
        video("oddvideo002", "GRODT visualiser", "fan page", 90),
    ], counterpart="linkedvid01"))
    body = env.app.test_client().get(f"/api/track-video/{SONG}/candidates?title=Get Rich Or Die Trying&artist=Marnz Malone&audio_duration=200").get_json()
    ids = [c["videoId"] for c in body["candidates"]]
    assert body["linked"] == "linkedvid01" and ids[0] == "linkedvid01"
    assert ids.index("goodvideo01") < ids.index("oddvideo002")
