"""Song colours never create fake "Unknown artist" listens, and old fake rows
are cleaned up or given the real names."""
from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
LOCAL = {"Host": "127.0.0.1"}
VID = "plcHoldr001"


@pytest.fixture()
def env(tmp_path, monkeypatch):
    import app  # noqa: PLC0415
    app.close_thread_db_connection()
    monkeypatch.setattr(app, "STATS_PATH", tmp_path / "stats.db")
    app.init_stats_db()
    yield app, app.app.test_client()
    app.close_thread_db_connection()


def rows(app):
    db = sqlite3.connect(app.STATS_PATH)
    db.row_factory = sqlite3.Row
    return [dict(r) for r in db.execute("SELECT video_id, title, artist FROM listens ORDER BY id")]


def test_palette_before_listen_adds_no_listen(env):
    app, c = env
    assert c.post(f"/api/palette/{VID}", json={"accent": "#112233", "ambient": "#223344"}, headers=LOCAL).status_code == 201
    assert rows(app) == []
    assert c.get(f"/api/palette/{VID}", headers=LOCAL).get_json()["palette"]["accent"] == "#112233"
    c.post("/api/track/listen", json={"video_id": VID, "title": "Nights", "artist": "Frank Ocean"}, headers=LOCAL)
    assert [r["artist"] for r in rows(app)] == ["Frank Ocean"]


def test_old_placeholders_are_repaired(env):
    app, c = env
    db = sqlite3.connect(app.STATS_PATH)
    ins = """INSERT INTO listens (video_id, title, artist, album, played_at_timestamp, listen_duration_seconds,
             completed, skipped, palette_json) VALUES (?, ?, ?, '', '2026-12-01T00:00:00+00:00', ?, ?, 0, ?)"""
    db.execute(ins, (VID, "Unknown title", "Unknown artist", 0, 0, '{"accent":"#abcdef","ambient":"#000000"}'))
    db.execute(ins, ("skippedOne1", "Unknown title", "Unknown artist", 12, 1, None))
    db.execute(ins, ("skippedOne1", "Redbone", "Childish Gambino", 40, 0, None))
    db.commit(); db.close()
    app.close_thread_db_connection()
    app.init_stats_db()
    got = rows(app)
    assert all(r["video_id"] != VID for r in got)               # fake row gone
    assert {(r["title"], r["artist"]) for r in got} == {("Redbone", "Childish Gambino")}
    assert c.get(f"/api/palette/{VID}", headers=LOCAL).get_json()["palette"]["accent"] == "#abcdef"
