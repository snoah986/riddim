"""Riddim Wrapped: UK-time periods, the recap numbers, real listen time and
the phone gate."""
from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

import wrapped  # noqa: E402

TUNNEL = {"Host": "riddim-test.trycloudflare.com"}


@pytest.fixture(scope="module")
def app_module():
    import app  # noqa: PLC0415

    return app


@pytest.fixture()
def client(app_module, monkeypatch, tmp_path):
    monkeypatch.setattr(app_module, "STATS_PATH", str(tmp_path / "stats.db"))
    monkeypatch.setattr(app_module.REMOTE_ACCESS, "authorized", lambda token: token == "paired-token")
    with app_module.app.app_context():
        app_module.init_stats_db()
    return app_module.app.test_client()


def add_listen(app_module, video_id, artist, when, seconds=30, completed=0, title=None, album="Album"):
    with app_module.app.app_context():
        with app_module.db_connection() as db:
            db.execute("""INSERT INTO listens (video_id, title, artist, album, thumbnail_url,
                played_at_timestamp, listen_duration_seconds, completed)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                (video_id, title or f"Song {video_id}", artist, album,
                 "https://lh3.googleusercontent.com/x=w120-h120", when.isoformat(), seconds, completed))


# ---- UK time --------------------------------------------------------------------

def test_uk_offset_follows_british_summer_time():
    assert wrapped.uk_offset(datetime(2026, 1, 10, 12)) == timedelta(0)
    assert wrapped.uk_offset(datetime(2026, 7, 10, 12)) == timedelta(hours=1)
    # 2026 clocks go forward 29 March, back 25 October, both at 01:00 UTC.
    assert wrapped.uk_offset(datetime(2026, 3, 29, 0, 59)) == timedelta(0)
    assert wrapped.uk_offset(datetime(2026, 3, 29, 1, 0)) == timedelta(hours=1)
    assert wrapped.uk_offset(datetime(2026, 10, 25, 0, 59)) == timedelta(hours=1)
    assert wrapped.uk_offset(datetime(2026, 10, 25, 1, 0)) == timedelta(0)


def test_week_runs_monday_to_sunday_in_uk_time():
    # Sunday 23:30 UTC in summer is already Monday in London.
    now = datetime(2026, 7, 12, 23, 30, tzinfo=timezone.utc)
    start, end = wrapped.period_bounds("week", 0, now)
    assert start == datetime(2026, 7, 13) and end == datetime(2026, 7, 20)
    assert wrapped.london_to_utc(start) == datetime(2026, 7, 12, 23, tzinfo=timezone.utc)
    last_start, _ = wrapped.period_bounds("week", 1, now)
    assert last_start == datetime(2026, 7, 6)


def test_year_bounds():
    now = datetime(2026, 12, 18, tzinfo=timezone.utc)
    assert wrapped.period_bounds("year", 0, now) == (datetime(2026, 1, 1), datetime(2027, 1, 1))
    assert wrapped.period_bounds("year", 1, now) == (datetime(2025, 1, 1), datetime(2026, 1, 1))


# ---- routes ---------------------------------------------------------------------

def test_empty_history_gives_an_empty_recap(client):
    data = client.get("/api/stats/wrapped?period=week").get_json()
    assert data["empty"] is True
    assert data["totals"]["plays"] == 0
    assert len(data["timeline"]) == 7
    assert data["vibe"] is None


def test_bad_period_is_rejected(client):
    assert client.get("/api/stats/wrapped?period=decade").status_code == 400
    assert client.get("/api/stats/wrapped?offset=soon").status_code == 400


def test_week_recap_counts_tops_and_new_artists(client, app_module):
    now = datetime.now(timezone.utc)
    start, _ = wrapped.period_bounds("week", 0)
    inside = wrapped.london_to_utc(start) + timedelta(hours=12)
    if inside > now:
        inside = now - timedelta(minutes=5)
    # An artist first heard long ago, and two first heard this week.
    add_listen(app_module, "oldoldold01", "Veteran", now - timedelta(days=400))
    for _ in range(3):
        add_listen(app_module, "aaaaaaaaaaa", "Alpha", inside, seconds=200)
    add_listen(app_module, "bbbbbbbbbbb", "Beta", inside, seconds=100)
    add_listen(app_module, "ccccccccccc", "Veteran", inside, seconds=60)

    data = client.get("/api/stats/wrapped?period=week").get_json()
    assert data["totals"]["plays"] == 5
    assert data["totals"]["seconds"] == 760
    assert data["totals"]["artists"] == 3
    assert data["topArtists"][0]["artist"] == "Alpha"
    assert data["topArtists"][0]["topSong"] == "Song aaaaaaaaaaa"
    assert data["topSongs"][0]["videoId"] == "aaaaaaaaaaa"
    assert data["topSongs"][0]["plays"] == 3
    assert set(data["newArtists"]) == {"Alpha", "Beta"}
    assert data["hasPrevious"] is True and data["hasNext"] is False
    assert sum(day["minutes"] for day in data["timeline"]) in (12, 13)


def test_old_completed_listens_use_the_song_length(app_module):
    row = {"listen_duration_seconds": 30, "completed": 1, "duration_sec": 215}

    class FakeRow(dict):
        def keys(self):
            return super().keys()

    assert wrapped.heard_seconds(FakeRow(row)) == 215
    assert wrapped.heard_seconds(FakeRow(row, completed=0)) == 30
    assert wrapped.heard_seconds(FakeRow(row, listen_duration_seconds=999999)) == wrapped.MAX_LISTEN_SECONDS


def test_listen_progress_only_grows_the_latest_listen(client, app_module):
    now = datetime.now(timezone.utc)
    add_listen(app_module, "ddddddddddd", "Delta", now - timedelta(minutes=3))
    assert client.post("/api/track/listen/progress", json={"video_id": "ddddddddddd", "listen_duration_seconds": 184}).get_json()["updated"]
    client.post("/api/track/listen/progress", json={"video_id": "ddddddddddd", "listen_duration_seconds": 40})
    with app_module.app.app_context():
        with app_module.db_connection() as db:
            seconds = db.execute("SELECT listen_duration_seconds FROM listens WHERE video_id = 'ddddddddddd'").fetchone()[0]
    assert seconds == 184
    missing = client.post("/api/track/listen/progress", json={"video_id": "eeeeeeeeeee", "listen_duration_seconds": 50})
    assert missing.get_json()["updated"] is False
    assert client.post("/api/track/listen/progress", json={"video_id": "bad id"}).status_code == 400


def test_art_proxy_only_fetches_music_image_hosts(client):
    for url in ("http://lh3.googleusercontent.com/x", "https://example.com/a.png",
                "https://googleusercontent.com.evil.test/a.png", "file:///etc/passwd"):
        assert client.get("/api/stats/wrapped/art", query_string={"u": url}).status_code == 400


def test_phone_needs_pairing_for_wrapped(client):
    assert client.get("/api/stats/wrapped", headers=TUNNEL).status_code == 401
    paired = client.get("/api/stats/wrapped", headers={**TUNNEL, "X-Remote-Token": "paired-token"})
    assert paired.status_code == 200
    listen = client.post("/api/track/listen/progress", headers={**TUNNEL, "X-Remote-Token": "paired-token"},
                         json={"video_id": "ddddddddddd", "listen_duration_seconds": 50})
    assert listen.status_code == 200
