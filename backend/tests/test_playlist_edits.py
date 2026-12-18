"""Playlist edits: phones may add, remove, reorder and create (not rename or
delete), rows carry setVideoId, and reorder/remove/add talk to ytmusicapi with
the right row ids."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

TUNNEL = {"Host": "riddim-test.trycloudflare.com"}
PAIRED = {**TUNNEL, "X-Remote-Token": "paired-token"}
LOCAL = {"Host": "127.0.0.1"}
PID = "PLabcdefghijklmnop"


@pytest.fixture(scope="module")
def app_module():
    import app  # noqa: PLC0415

    return app


class FakeYT:
    def __init__(self):
        self.rows = [("aaaaaaaaaaa", "SET_AAAAAAAA"), ("bbbbbbbbbbb", "SET_BBBBBBBB"),
                     ("ccccccccccc", "SET_CCCCCCCC"), ("aaaaaaaaaaa", "SET_AAAA2222")]
        self.calls = []
        self.add_status = "STATUS_SUCCEEDED"

    def get_playlist(self, pid, limit=None):
        return {"tracks": [{"videoId": v, "setVideoId": s} for v, s in self.rows]}

    def edit_playlist(self, pid, **kwargs):
        self.calls.append(("edit", pid, kwargs))
        return "STATUS_SUCCEEDED"

    def remove_playlist_items(self, pid, items):
        self.calls.append(("remove", pid, items))
        return "STATUS_SUCCEEDED"

    def add_playlist_items(self, pid, ids, duplicates=False):
        self.calls.append(("add", pid, ids, duplicates))
        return {"status": self.add_status, "playlistEditResults": [{"videoId": ids[0], "setVideoId": "SET_NEW00000"}]}


@pytest.fixture()
def yt(app_module, monkeypatch):
    fake = FakeYT()
    monkeypatch.setattr(app_module, "get_yt", lambda: fake)
    monkeypatch.setattr(app_module.REMOTE_ACCESS, "authorized", lambda token: token == "paired-token")
    monkeypatch.setattr(app_module, "_is_local_client", lambda: False)
    return fake


@pytest.fixture()
def client(app_module):
    return app_module.app.test_client()


@pytest.mark.parametrize("path", ["/api/playlist/add-track", "/api/playlist/remove-track",
                                  "/api/playlist/move-track", "/api/playlist/create"])
def test_unpaired_phone_cannot_edit_playlists(client, yt, path):
    assert client.post(path, json={}, headers=TUNNEL).status_code == 401


@pytest.mark.parametrize("path", ["/api/playlist/edit", "/api/playlist/delete"])
def test_paired_phone_cannot_rename_or_delete(client, yt, path):
    assert client.post(path, json={"playlist_id": PID}, headers=PAIRED).status_code == 403


def test_move_by_set_video_id_before_another(client, yt):
    r = client.post("/api/playlist/move-track", headers=PAIRED, json={
        "playlist_id": PID, "set_video_id": "SET_CCCCCCCC", "before_set_video_id": "SET_AAAAAAAA"})
    assert r.status_code == 200, r.get_json()
    assert yt.calls == [("edit", PID, {"moveItem": ("SET_CCCCCCCC", "SET_AAAAAAAA")})]


def test_move_to_end_resolves_video_id(client, yt):
    r = client.post("/api/playlist/move-track", headers=PAIRED, json={"playlist_id": PID, "video_id": "bbbbbbbbbbb"})
    assert r.status_code == 200
    assert yt.calls == [("edit", PID, {"moveItem": "SET_BBBBBBBB"})]


def test_move_unknown_song_is_404(client, yt):
    r = client.post("/api/playlist/move-track", headers=PAIRED, json={"playlist_id": PID, "video_id": "zzzzzzzzzzz"})
    assert r.status_code == 404


def test_remove_uses_the_rows_own_id_for_duplicates(client, yt):
    r = client.post("/api/playlist/remove-track", headers=PAIRED, json={
        "playlist_id": PID, "video_id": "aaaaaaaaaaa", "set_video_id": "SET_AAAA2222"})
    assert r.status_code == 200
    assert yt.calls == [("remove", PID, [{"videoId": "aaaaaaaaaaa", "setVideoId": "SET_AAAA2222"}])]


def test_remove_without_row_id_takes_first_match(client, yt):
    r = client.post("/api/playlist/remove-track", headers=PAIRED, json={"playlist_id": PID, "video_id": "aaaaaaaaaaa"})
    assert r.status_code == 200
    assert yt.calls[-1][2] == [{"videoId": "aaaaaaaaaaa", "setVideoId": "SET_AAAAAAAA"}]


def test_add_duplicate_is_409_until_allowed(client, yt):
    yt.add_status = "STATUS_FAILED"
    r = client.post("/api/playlist/add-track", headers=PAIRED, json={"playlist_id": PID, "video_id": "aaaaaaaaaaa"})
    assert r.status_code == 409 and r.get_json()["duplicate"] is True
    yt.add_status = "STATUS_SUCCEEDED"
    r = client.post("/api/playlist/add-track", headers=PAIRED, json={
        "playlist_id": PID, "video_id": "aaaaaaaaaaa", "allow_duplicate": True})
    assert r.status_code == 200
    assert yt.calls[-1] == ("add", PID, ["aaaaaaaaaaa"], True)


def test_track_data_keeps_set_video_id(app_module):
    row = {"videoId": "aaaaaaaaaaa", "setVideoId": "SET_AAAAAAAA", "title": "Song",
           "artists": [{"name": "Artist", "id": "UC1"}], "thumbnails": [{"url": "https://lh3.googleusercontent.com/x", "width": 60}]}
    assert app_module.track_data(row)["setVideoId"] == "SET_AAAAAAAA"


def test_add_returns_the_new_row_id(client, yt):
    r = client.post("/api/playlist/add-track", headers=PAIRED, json={"playlist_id": PID, "video_id": "ddddddddddd"})
    assert r.get_json() == {"ok": True, "setVideoId": "SET_NEW00000"}
