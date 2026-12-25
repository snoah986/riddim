"""Low-memory syllable lyric ingestion and cadence fallback.

This module intentionally contains no audio model or forced aligner.  YRC
payloads and Musixmatch rich sync are parsed into small plain dictionaries,
and ordinary line-timed lyrics are expanded into approximate word spans using
a phonotactic heuristic.

Timed word shape: {"text", "start", "end"} plus, when the source timed pieces
of the word separately (syllables), "parts": [{"text", "start", "end"}] whose
texts join to the word's text. The player uses parts to sweep inside a word.
"""
import json
import re
import threading
import time
from statistics import median

import requests


_LINE_RE = re.compile(r"^\[(\d+),(\d+)\](.*)$")
_WORD_RE = re.compile(r"\(([-]?\d+),(\d+),\d+\)([^\(]+)")
_VOWEL_GROUP_RE = re.compile(r"[aeiouy]+", re.IGNORECASE)


def _text(value):
    return " ".join(str(value or "").replace("\\n", " ").split()).strip()


_JOIN_LETTER_RE = re.compile(r"[A-Za-z\u00c0-\u024f\u0400-\u04ff'\u2019-]")
_JOIN_PUNCT_RE = re.compile(r"[^\w\s]")


def join_timed_tokens(tokens):
    """Group timed tokens (syllables or words) into words.

    ``tokens`` are (raw_text, start, end) in order. Whitespace in the raw text
    marks a word boundary; two tokens with no space between them are joined
    into one word when both sides are letters of a spaced script (Latin,
    Cyrillic), so "Hel"+"lo " becomes one word with two timed parts. CJK
    tokens are never joined: each character is its own word.
    """
    words = []
    current = None
    previous_raw = ""
    for raw, start, end in tokens:
        raw = str(raw or "")
        text = raw.strip()
        if not text:
            current = None
            previous_raw = raw
            continue
        glued = (
            current is not None
            and previous_raw
            and not previous_raw[-1].isspace()
            and not raw[0].isspace()
            and (
                (_JOIN_LETTER_RE.match(previous_raw[-1]) and _JOIN_LETTER_RE.match(raw[0]))
                or _JOIN_PUNCT_RE.match(raw[0])
            )
        )
        part = {"text": text, "start": round(start, 3), "end": round(max(start, end), 3)}
        if glued:
            current.setdefault("parts", [dict(text=current["text"], start=current["start"], end=current["end"])])
            current["parts"].append(part)
            current["text"] += text
            current["end"] = part["end"]
        else:
            current = dict(part)
            words.append(current)
        if raw[-1].isspace():
            current = None
        previous_raw = raw
    return words


def parse_yrc(yrc_string):
    """Parse NetEase YRC text into line and word timing spans in seconds.

    Accepts both the line-relative and the song-absolute token offsets that
    NetEase has shipped, so a payload change cannot push every word late.
    """
    lines = []
    for raw_line in str(yrc_string or "").splitlines():
        match = _LINE_RE.match(raw_line.strip())
        if not match:
            continue
        line_start_ms = int(match.group(1))
        line_duration_ms = int(match.group(2))
        line_start = line_start_ms / 1000.0
        line_duration = line_duration_ms / 1000.0
        raw_tokens = []
        for word_match in _WORD_RE.finditer(match.group(3)):
            raw_tokens.append((
                word_match.group(3),
                max(0, int(word_match.group(1))),
                max(0, int(word_match.group(2))),
            ))
        # Newer NetEase YRC payloads time every token from the start of the
        # song; older payloads time them from the start of the line. A token
        # offset at or past the line start (or an end past the line's own
        # length) marks the absolute kind.
        absolute = bool(raw_tokens) and line_start_ms > 0 and (
            raw_tokens[0][1] >= line_start_ms
            or max(offset + duration for _, offset, duration in raw_tokens) > line_duration_ms + 100
        )
        tokens = []
        for text, offset_ms, duration_ms in raw_tokens:
            start_ms = offset_ms if absolute else line_start_ms + offset_ms
            start = start_ms / 1000.0
            tokens.append((text, start, start + duration_ms / 1000.0))
        words = join_timed_tokens(tokens)
        if words:
            lines.append({
                "start": round(line_start, 3),
                "end": round(line_start + line_duration, 3),
                "text": " ".join(word["text"] for word in words).strip(),
                "words": words,
            })
    return lines


def fetch_netease_yrc(clean_title, clean_artist, timeout=3.0, meta=None):
    """Fetch true millisecond lyric spans from NetEase, or return ``None``.

    Neither the word timings nor the words themselves are worth anything if they
    belong to another recording, so a candidate must match this track's title
    and artist first. Every request is bounded and provider errors stay hidden
    from playback: YRC is an enhancement, never a dependency for lyrics.
    """
    title = _text(clean_title)
    artist = _text(clean_artist)
    if not title:
        return None
    try:
        response = requests.get(
            "https://music.163.com/api/cloudsearch/pc",
            # The legacy /api/search/get/web endpoint answers with an encrypted
            # blob now; cloud search is the shape that still returns songs.
            params={"s": f"{artist} {title}".strip(), "type": 1, "limit": 6, "offset": 0},
            timeout=timeout,
            headers=_NETEASE_HEADERS,
        )
        response.raise_for_status()
        body = response.json()
        songs = ((body.get("result") or {}).get("songs") or []) if isinstance(body, dict) else []
    except Exception:
        return None
    for song in songs:
        if not isinstance(song, dict) or not song.get("id") or not _song_matches(title, artist, song):
            continue
        try:
            lyric_response = requests.get(
                "https://music.163.com/api/song/lyric",
                params={"id": song["id"], "lv": 1, "kv": 1, "tv": -1, "yv": 1},
                timeout=timeout,
                headers=_NETEASE_HEADERS,
            )
            lyric_response.raise_for_status()
            payload = lyric_response.json()
            yrc = (payload.get("yrc") or {}).get("lyric") if isinstance(payload, dict) else None
        except Exception:
            continue
        parsed = [line for line in parse_yrc(yrc) if not _CREDIT_RE.match(line.get("text", ""))]
        if parsed:
            if isinstance(meta, dict) and song.get("dt"):
                meta["duration"] = round(float(song["dt"]) / 1000.0, 2)
            return parsed
    return None


_CREDIT_RE = re.compile(
    r"^\s*(?:作词|作曲|编曲|制作人|混音|母带|录音|监制|词|曲|arranger|composer|lyricist|"
    r"producer|written by|mixed by|mastered by)\s*[:：]",
    re.IGNORECASE,
)
_NETEASE_HEADERS = {
    "User-Agent": "Mozilla/5.0",
    "Referer": "https://music.163.com/",
    "Cookie": "appver=2.0.2",
}


def _match_text(value):
    text = _text(value).lower()
    text = re.sub(r"\([^)]*\)|\[[^\]]*\]", " ", text)
    text = re.sub(r"\b(?:feat|ft|featuring|with|remaster(?:ed)?|live|version)\b", " ", text)
    text = re.sub(r"[^\w]+", " ", text, flags=re.UNICODE)
    return " ".join(text.replace("_", " ").split())


def _similarity(left, right):
    first, second = _match_text(left), _match_text(right)
    if not first or not second:
        return 0.0
    if first == second:
        return 1.0
    try:
        from rapidfuzz import fuzz
        return fuzz.token_set_ratio(first, second) / 100.0
    except Exception:
        from difflib import SequenceMatcher
        return SequenceMatcher(None, first, second).ratio()


def _song_artist(song):
    artists = song.get("ar") or song.get("artists") or []
    return ", ".join(a.get("name", "") for a in artists if isinstance(a, dict) and a.get("name"))


def _song_matches(title, artist, song):
    """Reject covers, remixes and name-farm uploads before fetching timings."""
    if _similarity(title, song.get("name")) < 0.82:
        return False
    artist_name = _song_artist(song)
    return not (artist and artist_name) or _similarity(artist, artist_name) >= 0.7


def _syllables(word):
    """Cheap language-agnostic syllable estimate; no model or large tables."""
    token = re.sub(r"[^\w']", "", str(word or ""), flags=re.UNICODE)
    if not token:
        return 0
    groups = len(_VOWEL_GROUP_RE.findall(token))
    if groups:
        # Silent trailing e is a useful correction for English lyrics.
        if token.lower().endswith("e") and groups > 1 and not token.lower().endswith(("le", "ye")):
            groups -= 1
        return max(1, groups)
    return max(1, round(len(token) / 3))


def _words_for_line(text):
    words = [part for part in re.findall(r"\S+", str(text or "")) if part]
    return [(word, _syllables(word)) for word in words]


def build_cadence_lines(lrc_lines, duration=None, genre_hint=""):
    """Expand line-timed lyrics into approximate word/syllable spans.

    The cadence mode is intentionally conservative.  It estimates syllables per
    second from each line's available window, then allocates that window by
    syllable weight.  Dense lines are treated as rapid-flow (rap/drill-like),
    while sparse lines retain longer melodic word spans.
    """
    if not isinstance(lrc_lines, list):
        return []
    source = []
    for index, item in enumerate(lrc_lines[:400]):
        if not isinstance(item, dict):
            continue
        try:
            start = float(item.get("time", item.get("start", 0)))
        except (TypeError, ValueError):
            continue
        text = _text(item.get("text"))
        if not text:
            continue
        try:
            next_start = float(lrc_lines[index + 1].get("time", lrc_lines[index + 1].get("start", start + 4))) if index + 1 < len(lrc_lines) else None
        except (TypeError, ValueError, AttributeError):
            next_start = None
        source.append((max(0.0, start), text, next_start))
    if not source:
        return []

    windows = []
    for index, (start, text, next_start) in enumerate(source):
        fallback_end = source[index + 1][0] if index + 1 < len(source) else None
        end = next_start if next_start is not None else fallback_end
        if end is None:
            try:
                end = float(duration)
            except (TypeError, ValueError):
                end = start + 4.0
        end = max(start + 0.35, end)
        words = _words_for_line(text)
        syllable_count = sum(count for _, count in words) or 1
        windows.append((start, end, text, words, syllable_count))

    sps_values = [count / max(0.35, end - start) for start, end, _, _, count in windows]
    # Windows that run into a break are artificially slow, which would drag a
    # plain median down; the upper quartile reflects how fast lines are sung.
    ordered = sorted(sps_values)
    typical_sps = ordered[min(len(ordered) - 1, int(len(ordered) * 0.75))] if ordered else 3.0
    typical_sps = max(typical_sps, median(sps_values)) if sps_values else 3.0
    # Genre hint only nudges the cadence, never changes timestamps drastically.
    hint = str(genre_hint or "").lower()
    if any(token in hint for token in ("rap", "drill", "hip hop", "hip-hop")):
        typical_sps = max(typical_sps, 4.5)

    result = []
    for index, (start, end, text, words, syllable_count) in enumerate(windows):
        # A line's window runs to the next line's timestamp, so the last line
        # before an instrumental break (or the outro) would otherwise stretch its
        # words across the whole break and lag badly. Cap the window at a
        # generous singing time for its syllables; the remainder is a gap the
        # UI can show as a break. 0.55x the song's typical rate allows for
        # held, melodic notes without letting words crawl through a solo.
        next_line = windows[index + 1][0] if index + 1 < len(windows) else None
        sung = syllable_count / max(0.8, typical_sps * 0.55) + 0.4
        if end - start > max(2.5, sung):
            end = start + max(1.0, sung)
        span = max(0.35, end - start)
        line_sps = syllable_count / span
        # Dense lines need tighter word boundaries; melodic lines keep a small
        # breathing gap at either edge.  This is a presentation hint only.
        density = max(0.65, min(1.25, line_sps / max(1.0, typical_sps)))
        usable_start = start + min(0.08, span * 0.02)
        usable_span = max(0.2, span - (usable_start - start))
        cursor = usable_start
        timed_words = []
        for word, count in words:
            word_span = usable_span * (count / syllable_count)
            # Never stretch past the line (that squeezed the last word to
            # nothing); slower lines keep a little breathing room at the end.
            word_end = min(end, cursor + word_span * min(1.0, density))
            timed_words.append({
                "text": word,
                "start": round(cursor, 3),
                "end": round(max(cursor + 0.04, word_end), 3),
            })
            cursor = word_end
        result.append({
            "start": round(start, 3),
            "end": round(end, 3),
            "text": text,
            "words": timed_words,
            "sps": round(line_sps, 2),
            "cadence": "rapid" if line_sps >= 5.5 else "melodic" if line_sps <= 2.5 else "flow",
            # Seconds of instrumental between this line ending and the next one
            # starting (or the song ending); the UI shows a break indicator.
            "gapAfter": round(max(0.0, (next_line if next_line is not None else end) - end), 3),
        })
    return result


# ---- Musixmatch rich sync ---------------------------------------------------
# Word (often syllable) timing for a large catalogue, through the desktop app's
# anonymous token. It's unofficial: every failure is quiet, a refused token
# backs off for a while, and results are cached per song.

_MXM_BASE = "https://apic-desktop.musixmatch.com/ws/1.1/"
_MXM_APP = "web-desktop-app-v1.0"
_MXM_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Musixmatch/3.14 Chrome/112.0 Safari/537.36",
    "Cookie": "x-mxm-token-guid=",
    "Accept": "application/json",
}
_MXM_LOCK = threading.Lock()
_MXM_STATE = {"token": None, "blocked_until": 0.0}
_MXM_CACHE = {}  # (title, artist, duration) -> (lines or None, source seconds)
_MXM_CACHE_MAX = 300


def _mxm_call(method, params, timeout):
    query = {"format": "json", "app_id": _MXM_APP, **params}
    response = requests.get(_MXM_BASE + method, params=query, headers=_MXM_HEADERS, timeout=timeout)
    response.raise_for_status()
    message = (response.json() or {}).get("message") or {}
    header = message.get("header") or {}
    return int(header.get("status_code") or 0), header, message.get("body")


def _mxm_token(timeout, renew=False):
    with _MXM_LOCK:
        if time.time() < _MXM_STATE["blocked_until"]:
            return None
        if _MXM_STATE["token"] and not renew:
            return _MXM_STATE["token"]
    try:
        status, header, body = _mxm_call("token.get", {}, timeout)
        token = (body or {}).get("user_token") if isinstance(body, dict) else None
    except Exception:
        status, header, token = 0, {}, None
    with _MXM_LOCK:
        if status == 200 and token and "UpgradeOnly" not in token:
            _MXM_STATE["token"] = token
            return token
        # Captcha or rate limit: leave the service alone for a while.
        _MXM_STATE["token"] = None
        _MXM_STATE["blocked_until"] = time.time() + 600
    return None


def _mxm_authed(method, params, timeout):
    """Call with the user token, renewing it once if it was refused."""
    for attempt in range(2):
        token = _mxm_token(timeout, renew=attempt > 0)
        if not token:
            return None
        status, header, body = _mxm_call(method, {**params, "usertoken": token}, timeout)
        if status == 401 and attempt == 0:
            continue
        return body if status == 200 else None
    return None


def parse_richsync(richsync_body):
    """Parse a Musixmatch rich sync body into lines of timed words."""
    try:
        data = json.loads(richsync_body) if isinstance(richsync_body, str) else richsync_body
    except (TypeError, ValueError):
        return []
    lines = []
    for item in data if isinstance(data, list) else []:
        if not isinstance(item, dict):
            continue
        try:
            line_start = float(item.get("ts"))
            line_end = float(item.get("te"))
        except (TypeError, ValueError):
            continue
        chunks = [c for c in (item.get("l") or []) if isinstance(c, dict)]
        tokens = []
        for index, chunk in enumerate(chunks):
            try:
                offset = float(chunk.get("o") or 0)
                next_offset = float(chunks[index + 1].get("o") or 0) if index + 1 < len(chunks) else line_end - line_start
            except (TypeError, ValueError):
                continue
            tokens.append((str(chunk.get("c") or ""), line_start + offset, line_start + max(offset, next_offset)))
        words = join_timed_tokens(tokens)
        if not words:
            continue
        text = _text(item.get("x")) or " ".join(word["text"] for word in words)
        if _CREDIT_RE.match(text):
            continue
        lines.append({"start": round(line_start, 3), "end": round(max(line_start, line_end), 3), "text": text, "words": words})
    return lines


def fetch_musixmatch_richsync(clean_title, clean_artist, duration=None, timeout=4.0, meta=None):
    """Word-timed lyrics from Musixmatch for this exact song, or ``None``.

    ``meta`` (a dict), when given, gets the matched recording's length in
    seconds as ``duration`` so the player can spot a longer upload.
    """
    title = _text(clean_title)
    artist = _text(clean_artist)
    if not title:
        return None
    key = (_match_text(title), _match_text(artist), int(float(duration)) if duration else 0)
    with _MXM_LOCK:
        cached = _MXM_CACHE.get(key)
    if cached is not None:
        if isinstance(meta, dict) and cached[1]:
            meta["duration"] = cached[1]
        return cached[0]
    try:
        params = {"q_track": title, "q_artist": artist}
        if duration:
            params["q_duration"] = str(int(float(duration)))
        body = _mxm_authed("matcher.track.get", params, timeout)
        track = (body or {}).get("track") if isinstance(body, dict) else None
        lines = None
        length = None
        if (
            isinstance(track, dict)
            and track.get("has_richsync")
            and not track.get("instrumental")
            and _song_matches(title, artist, {"name": track.get("track_name"), "ar": [{"name": track.get("artist_name")}]})
        ):
            lengths = {"commontrack_id": track.get("commontrack_id")}
            if track.get("track_length"):
                lengths["f_richsync_length"] = track.get("track_length")
            rich = _mxm_authed("track.richsync.get", lengths, timeout)
            richsync = (rich or {}).get("richsync") if isinstance(rich, dict) else None
            lines = parse_richsync((richsync or {}).get("richsync_body")) or None
            length = float(track.get("track_length") or 0) or None
    except Exception:
        return None  # network trouble: don't remember a miss
    with _MXM_LOCK:
        if len(_MXM_CACHE) >= _MXM_CACHE_MAX:
            _MXM_CACHE.pop(next(iter(_MXM_CACHE)))
        _MXM_CACHE[key] = (lines, length)
    if isinstance(meta, dict) and length:
        meta["duration"] = length
    return lines
