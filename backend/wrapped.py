"""Riddim Wrapped: weekly and yearly listening recaps from the local history.

Everything is computed from the SQLite ``listens`` table, in UK time
(Europe/London). The routes are registered by ``register(app, ...)`` from
app.py so this module has no import cycle with it.

Routes
  GET  /api/stats/wrapped?period=week|year&offset=0   the recap
  GET  /api/stats/wrapped/art?u=<cover url>            cover bytes for share cards
  POST /api/track/listen/progress                      real time heard for a listen
"""
from __future__ import annotations

import urllib.parse
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

PERIODS = ("week", "year")
TOP_N = 5
MAX_LISTEN_SECONDS = 4 * 3600
ART_HOSTS = ("googleusercontent.com", "ggpht.com", "ytimg.com", "sndcdn.com")
ART_MAX_BYTES = 3 * 1024 * 1024
DAY_NAMES = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


# ---- UK time -----------------------------------------------------------------
# The rule is written out instead of using zoneinfo: Windows Python ships no
# tz database unless the tzdata package is installed, and the packaged
# backend must not depend on it. British Summer Time runs from 01:00 UTC on
# the last Sunday of March to 01:00 UTC on the last Sunday of October.

def _last_sunday(year, month):
    day = datetime(year, month + 1, 1) - timedelta(days=1)  # March and October only
    return day - timedelta(days=(day.weekday() - 6) % 7)


def uk_offset(moment_utc):
    """UTC offset of UK local time at an aware or naive-UTC moment."""
    naive = moment_utc.replace(tzinfo=None) if moment_utc.tzinfo else moment_utc
    start = _last_sunday(naive.year, 3).replace(hour=1)
    end = _last_sunday(naive.year, 10).replace(hour=1)
    return timedelta(hours=1) if start <= naive < end else timedelta(0)


def to_london(moment_utc):
    """Naive UK local time for an aware UTC moment."""
    naive = moment_utc.astimezone(timezone.utc).replace(tzinfo=None)
    return naive + uk_offset(naive)


def london_to_utc(local_naive):
    """Aware UTC moment for a UK local wall time (used for midnights only,
    which are never inside a clock change)."""
    summer = local_naive - timedelta(hours=1)
    utc = summer if uk_offset(summer) else local_naive
    return utc.replace(tzinfo=timezone.utc)


def parse_played_at(value):
    try:
        moment = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc)


def period_bounds(period, offset=0, now=None):
    """(start, end) as naive UK local midnights. Weeks run Monday to Sunday."""
    today = to_london(now or datetime.now(timezone.utc)).replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "week":
        start = today - timedelta(days=today.weekday()) - timedelta(weeks=offset)
        return start, start + timedelta(days=7)
    year = today.year - offset
    return datetime(year, 1, 1), datetime(year + 1, 1, 1)


def period_label(period, start, end, offset):
    if period == "year":
        return str(start.year)
    last = end - timedelta(days=1)
    if start.month == last.month:
        span = f"{start.day}–{last.day} {MONTHS[start.month - 1]} {start.year}"
    elif start.year == last.year:
        span = f"{start.day} {MONTHS[start.month - 1]} – {last.day} {MONTHS[last.month - 1]} {start.year}"
    else:
        span = f"{start.day} {MONTHS[start.month - 1]} {start.year} – {last.day} {MONTHS[last.month - 1]} {last.year}"
    return span


# ---- the recap ---------------------------------------------------------------

def heard_seconds(row):
    """Time actually heard for one listen.

    Clients used to log a flat 30 seconds at the 30-second mark. Newer clients
    report the real time with /api/track/listen/progress. For an old row that
    was marked completed, the song's own length is the better estimate.
    """
    heard = int(row["listen_duration_seconds"] or 0)
    length = int(row["duration_sec"] or 0) if "duration_sec" in row.keys() else 0
    if heard <= 30 and row["completed"] and length > heard:
        heard = length
    return max(0, min(heard, MAX_LISTEN_SECONDS))


def vibe_for(hours, plays, unique_artists, top_artist_share, top_song_plays, period):
    """A one-line listening personality from simple, explainable signals."""
    if not plays:
        return None
    night = sum(hours.get(h, 0) for h in (22, 23, 0, 1, 2, 3, 4)) / plays
    morning = sum(hours.get(h, 0) for h in range(5, 11)) / plays
    repeat_bar = 10 if period == "week" else 60
    if top_artist_share >= 0.4 and plays >= 10:
        return {"name": "Superfan", "line": "One artist ran the show. Loyalty like that is rare."}
    if top_song_plays >= repeat_bar:
        return {"name": "On repeat", "line": "You found a song and refused to let it go."}
    if night >= 0.35:
        return {"name": "Night owl", "line": "Your best listening happens after dark."}
    if morning >= 0.35:
        return {"name": "Early riser", "line": "You soundtrack the morning before most people wake up."}
    if plays >= 10 and unique_artists / plays >= 0.55:
        return {"name": "Explorer", "line": "Always chasing something new. Few repeats, lots of discoveries."}
    return {"name": "All-rounder", "line": "A bit of everything, and it all works."}


def build_recap(rows, previous_rows, first_heard, period, offset, start, end, has_earlier, stat_track):
    """Pure aggregation, so it is testable without Flask or SQLite.

    rows / previous_rows: listen rows in this period and the one before it.
    first_heard: {artist: aware UTC datetime of the first ever listen}.
    """
    total = 0
    plays = 0
    songs = {}
    artists = {}
    albums = {}
    day_seconds = defaultdict(int)
    hours = Counter()
    for row in rows:
        moment = parse_played_at(row["played_at_timestamp"])
        if moment is None:
            continue
        local = to_london(moment)
        if not (start <= local < end):
            continue
        seconds = heard_seconds(row)
        total += seconds
        plays += 1
        day_seconds[local.date()] += seconds
        hours[local.hour] += 1

        key = row["video_id"]
        song = songs.setdefault(key, {"row": row, "plays": 0, "seconds": 0})
        song["plays"] += 1
        song["seconds"] += seconds
        if (song["row"]["artist"] or "").strip() in ("", "Unknown artist"):
            song["row"] = row

        name = (row["artist"] or "").strip()
        if not name or name == "Unknown artist":
            continue  # a listen saved without its artist must not top the chart
        artist = artists.setdefault(name, {"artist": name, "plays": 0, "seconds": 0, "tracks": Counter(), "rows": {}})
        artist["plays"] += 1
        artist["seconds"] += seconds
        artist["tracks"][key] += 1
        artist["rows"][key] = row

        album_name = (row["album"] or "").strip()
        if album_name:
            album = albums.setdefault((album_name, name), {"album": album_name, "artist": name, "plays": 0, "seconds": 0, "row": row})
            album["plays"] += 1
            album["seconds"] += seconds

    def as_track(row):
        # stat_track drops rows without a cover; Wrapped still counts them.
        track = stat_track(row)
        if track:
            return track
        title, artist = (row["title"] or "").strip(), (row["artist"] or "").strip()
        if not row["video_id"] or not title or not artist:
            return None
        return {"videoId": row["video_id"], "id": row["video_id"], "title": title, "artist": artist,
                "album": (row["album"] or "").strip(), "thumbnail": None}

    def rank(items):
        return sorted(items, key=lambda item: (item["plays"], item["seconds"]), reverse=True)

    top_songs = []
    for song in rank(songs.values()):
        track = as_track(song["row"])
        if track:
            top_songs.append(dict(track, plays=song["plays"], seconds=song["seconds"]))
        if len(top_songs) >= TOP_N:
            break

    top_artists = []
    for artist in rank(artists.values())[:TOP_N]:
        best_id = artist["tracks"].most_common(1)[0][0]
        track = as_track(artist["rows"][best_id]) or {}
        top_artists.append({"artist": artist["artist"], "plays": artist["plays"], "seconds": artist["seconds"],
                            "thumbnail": track.get("thumbnail"), "videoId": track.get("videoId"),
                            "topSong": track.get("title")})

    top_album = None
    ranked_albums = rank(albums.values())
    if ranked_albums:
        album = ranked_albums[0]
        track = as_track(album["row"]) or {}
        top_album = {"album": album["album"], "artist": album["artist"], "plays": album["plays"],
                     "seconds": album["seconds"], "thumbnail": track.get("thumbnail")}

    # Timeline: seven days for a week, twelve months for a year.
    if period == "week":
        timeline = []
        for index in range(7):
            day = (start + timedelta(days=index)).date()
            timeline.append({"label": DAY_NAMES[index][:3], "date": day.isoformat(),
                             "minutes": round(day_seconds.get(day, 0) / 60)})
    else:
        months = defaultdict(int)
        for day, seconds in day_seconds.items():
            months[day.month] += seconds
        timeline = [{"label": MONTHS[m - 1], "month": m, "minutes": round(months.get(m, 0) / 60)} for m in range(1, 13)]

    peak_day = None
    if day_seconds:
        day, seconds = max(day_seconds.items(), key=lambda item: item[1])
        peak_day = {"date": day.isoformat(), "weekday": DAY_NAMES[day.weekday()], "minutes": round(seconds / 60),
                    "label": f"{DAY_NAMES[day.weekday()]} {day.day} {MONTHS[day.month - 1]}"}
    peak_hour = None
    if hours:
        hour, count = hours.most_common(1)[0]
        peak_hour = {"hour": hour, "plays": count}

    streak = best = 0
    previous_day = None
    for day in sorted(day_seconds):
        streak = streak + 1 if previous_day and day - previous_day == timedelta(days=1) else 1
        best = max(best, streak)
        previous_day = day

    start_utc = london_to_utc(start)
    new_artists = [a["artist"] for a in rank(artists.values())
                   if first_heard.get(a["artist"]) and first_heard[a["artist"]] >= start_utc]

    previous_total = 0
    for row in previous_rows:
        previous_total += heard_seconds(row)
    previous_minutes = round(previous_total / 60)
    minutes = round(total / 60)
    percent = round((minutes - previous_minutes) / previous_minutes * 100) if previous_minutes else None

    top_share = (top_artists[0]["plays"] / plays) if plays and top_artists else 0
    top_song_plays = top_songs[0]["plays"] if top_songs else 0

    last = end - timedelta(days=1)
    return {
        "period": period,
        "offset": offset,
        "label": period_label(period, start, end, offset),
        "title": ("This week" if offset == 0 else "Last week" if offset == 1 else "Your week") if period == "week"
                 else ("This year" if offset == 0 else str(start.year)),
        "start": start.date().isoformat(),
        "end": last.date().isoformat(),
        "hasPrevious": bool(has_earlier),
        "hasNext": offset > 0,
        "empty": plays == 0,
        "totals": {"seconds": total, "minutes": minutes, "plays": plays, "songs": len(songs),
                   "artists": len(artists), "days": len(day_seconds), "newArtists": len(new_artists)},
        "change": {"previousMinutes": previous_minutes, "percent": percent},
        "topArtists": top_artists,
        "topSongs": top_songs,
        "topAlbum": top_album,
        "timeline": timeline,
        "peakDay": peak_day,
        "peakHour": peak_hour,
        "streak": best,
        "newArtists": new_artists[:TOP_N],
        "vibe": vibe_for(hours, plays, len(artists), top_share, top_song_plays, period),
        "timeZone": "Europe/London",
    }


# ---- Flask routes ------------------------------------------------------------

def register(app, *, db_connection, stat_track, rate_limit, clean, valid_video_id, jsonify, request, Response):
    """Attach the Wrapped routes to the Flask app."""

    listen_columns = """l.video_id, l.title, l.artist, l.album, l.thumbnail_url,
        l.played_at_timestamp, l.listen_duration_seconds, l.completed, c.duration_sec"""

    def listens_between(db, start_utc, end_utc):
        # A day of margin either side of the string comparison: rows stored by
        # older clients may use a different ISO spelling. Exact bounds are
        # applied in Python after parsing.
        low = (start_utc - timedelta(days=1)).isoformat()
        high = (end_utc + timedelta(days=1)).isoformat()
        return db.execute(f"""SELECT {listen_columns}
            FROM listens l LEFT JOIN canonical_tracks c ON c.id = l.canonical_id
            WHERE l.video_id != '' AND l.played_at_timestamp >= ? AND l.played_at_timestamp < ?""",
            (low, high)).fetchall()

    @app.get("/api/stats/wrapped")
    def stats_wrapped():
        period = clean(request.args.get("period") or "week").lower()
        if period not in PERIODS:
            return jsonify({"error": "period must be week or year"}), 400
        try:
            offset = max(0, min(int(request.args.get("offset") or 0), 520))
        except (TypeError, ValueError):
            return jsonify({"error": "offset must be a whole number"}), 400

        start, end = period_bounds(period, offset)
        previous_start, _ = period_bounds(period, offset + 1)
        start_utc, end_utc = london_to_utc(start), london_to_utc(end)
        previous_utc = london_to_utc(previous_start)
        with db_connection() as db:
            rows = listens_between(db, start_utc, end_utc)
            previous = [row for row in listens_between(db, previous_utc, start_utc)
                        if (moment := parse_played_at(row["played_at_timestamp"])) and previous_utc <= moment < start_utc]
            first_rows = db.execute("""SELECT COALESCE(NULLIF(TRIM(artist), ''), 'Unknown artist') artist,
                MIN(played_at_timestamp) first FROM listens WHERE video_id != '' GROUP BY 1""").fetchall()
            earliest = db.execute("SELECT MIN(played_at_timestamp) FROM listens WHERE video_id != ''").fetchone()[0]
        first_heard = {row["artist"]: parse_played_at(row["first"]) for row in first_rows}
        earliest_at = parse_played_at(earliest) if earliest else None
        has_earlier = bool(earliest_at and earliest_at < start_utc)
        return jsonify(build_recap(rows, previous, first_heard, period, offset, start, end, has_earlier, stat_track))

    @app.get("/api/stats/wrapped/art")
    @rate_limit("wrapped-art", 60, 10)
    def stats_wrapped_art():
        """Cover bytes for the share-card canvas, so drawing a cover never
        taints it. Only the music image hosts Riddim already shows."""
        import requests  # noqa: PLC0415  (only needed here)

        url = clean(request.args.get("u"))
        parts = urllib.parse.urlparse(url)
        host = (parts.hostname or "").lower()
        if parts.scheme != "https" or not any(host == h or host.endswith("." + h) for h in ART_HOSTS):
            return jsonify({"error": "Unsupported image"}), 400
        try:
            upstream = requests.get(url, timeout=8, stream=True, allow_redirects=False,
                                    headers={"User-Agent": "Mozilla/5.0"})
            kind = upstream.headers.get("Content-Type", "")
            if upstream.status_code != 200 or not kind.startswith("image/"):
                return jsonify({"error": "Image unavailable"}), 404
            data = b""
            for chunk in upstream.iter_content(65536):
                data += chunk
                if len(data) > ART_MAX_BYTES:
                    return jsonify({"error": "Image too large"}), 413
        except requests.RequestException:
            return jsonify({"error": "Image unavailable"}), 502
        return Response(data, mimetype=kind.split(";")[0],
                        headers={"Cache-Control": "private, max-age=86400"})

    @app.post("/api/track/listen/progress")
    @rate_limit("listen-progress", 30, 10)
    def record_listen_progress():
        """Raise the latest listen of a song to the time actually heard. The
        30-second listen row is written first; this only ever grows it."""
        body = request.get_json(silent=True) or {}
        video_id = clean(body.get("video_id"))
        if not valid_video_id(video_id):
            return jsonify({"error": "Invalid video id"}), 400
        try:
            seconds = max(0, min(int(body.get("listen_duration_seconds") or 0), MAX_LISTEN_SECONDS))
        except (TypeError, ValueError):
            return jsonify({"error": "listen_duration_seconds must be a number"}), 400
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=12)).isoformat()
        with db_connection() as db:
            row = db.execute("""SELECT id FROM listens WHERE video_id = ? AND played_at_timestamp >= ?
                ORDER BY id DESC LIMIT 1""", (video_id, cutoff)).fetchone()
            if row is None:
                return jsonify({"ok": False, "updated": False}), 200
            db.execute("UPDATE listens SET listen_duration_seconds = MAX(listen_duration_seconds, ?) WHERE id = ?",
                       (seconds, row["id"]))
        return jsonify({"ok": True, "updated": True})
