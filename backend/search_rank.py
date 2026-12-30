"""Rank search results the way YouTube and Spotify do.

The exact song and artist come first. Covers, live clips, remixes, sped-up
versions, karaoke, instrumentals, mashups, compilations, reactions, shorts and
long mixes are pushed down. The rules are mirrored in MyRiddim/web/worker.js
so the PC app and the phone site keep the same order.
"""
from __future__ import annotations

import re
import unicodedata

# Descriptor words are removed from a title before it is compared with the
# query. They describe the upload, not the song.
_DESCRIPTOR_RE = re.compile(
    r"\((?:[^()]*)\)|\[[^\]]*\]|\{(?:[^{}]*)\}"
)
_FEAT_RE = re.compile(r"\s*(?:[-–—]\s*)?\b(?:feat\.?|ft\.?|featuring)\b.*$", re.I)

_NOISE_TERMS = (
    ("cover", -55, r"\b(?:cover|covered|remake)\b"),
    ("live", -45, r"\b(?:live|concert|tour|unplugged|session)\b"),
    ("remix", -45, r"\b(?:remix|remixed|rmx|bootleg|flip)\b"),
    ("speed", -45, r"\b(?:sped[\s-]*up|speed[\s-]*up|slowed|nightcore|reverb|bass[\s-]*boosted|8d|pitched)\b"),
    ("karaoke", -55, r"\b(?:karaoke|backing[\s-]*track|minus[\s-]*one|sing[\s-]*along|no[\s-]*vocals|instrumental)\b"),
    ("mix", -45, r"\b(?:mashup|mega[\s-]*mix|megamix|medley|compilation|mix)\b"),
    ("reaction", -65, r"\b(?:reaction|reacts?|review|breakdown|tutorial|lesson|type[\s-]*beat|how[\s-]*to)\b"),
    ("short", -40, r"\b(?:shorts?|clip|snippet|teaser|preview)\b"),
    ("loop", -60, r"\b(?:loop|1[\s-]*hour|[0-9]+[\s-]*hours?|extended)\b"),
    ("acoustic", -15, r"\b(?:acoustic|piano|guitar|violin|lofi|lo[\s-]*fi)\b"),
    ("lyrics", -10, r"\b(?:lyrics?|lyric[\s-]*video)\b"),
)

# Words that only describe the upload, so they are stripped from the base title.
_UPLOAD_WORDS_RE = re.compile(
    r"\b(?:official|music|video|videos|audio|visualizer|visualiser|lyrics?|lyric|"
    r"m/v|mv|hd|hq|4k|explicit|clean|remastered|remaster|version|full|"
    r"live|cover|remix|sped[\s-]*up|slowed|nightcore|karaoke|instrumental|"
    r"mashup|compilation|mix|extended|radio[\s-]*edit)\b",
    re.I,
)


def _plain(value) -> str:
    text = unicodedata.normalize("NFKD", str(value or ""))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return text.lower().replace("&", " and ").replace("’", "'")


def normalize_text(value) -> str:
    """Lowercase words only, for comparing titles, artists and queries."""
    text = _plain(value)
    text = re.sub(r"[^a-z0-9']+", " ", text)
    return " ".join(text.split())


def base_title(title) -> str:
    """The song title without upload descriptors, brackets or featured artists."""
    text = _plain(title)
    text = _DESCRIPTOR_RE.sub(" ", text)
    text = _FEAT_RE.sub(" ", text)
    text = _UPLOAD_WORDS_RE.sub(" ", text)
    return " ".join(re.sub(r"[^a-z0-9']+", " ", text).split())


def base_artist(artist) -> str:
    """The artist without channel suffixes like ' - Topic' or 'VEVO'."""
    text = _plain(artist)
    text = re.sub(r"\s*-\s*topic\b", " ", text)
    text = re.sub(r"\s*vevo\s*$", " ", text)
    text = re.sub(r"\s*\bofficial\b\s*$", " ", text)
    return " ".join(re.sub(r"[^a-z0-9'&]+", " ", text).split())


def primary_artist(artist) -> str:
    text = base_artist(artist)
    return re.split(r"\s*(?:,|&|\band\b|\bfeat\b|\bft\b|\bx\b|\bwith\b)\s*", text)[0].strip()


def _tokens(value: str) -> list[str]:
    return [token for token in value.split() if token]


def _duration_seconds(value) -> int:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        seconds = float(value)
        # Some clients send milliseconds.
        return int(round(seconds / 1000)) if seconds > 100000 else int(round(seconds))
    text = str(value or "").strip()
    if not text:
        return 0
    if text.isdigit():
        return int(text)
    parts = text.split(":")
    try:
        numbers = [int(float(part)) for part in parts]
    except ValueError:
        return 0
    seconds = 0
    for number in numbers:
        seconds = seconds * 60 + number
    return seconds


def _match_ratio(wanted: list[str], available: set[str]) -> float:
    if not wanted:
        return 0.0
    return sum(1 for token in wanted if token in available) / len(wanted)


def _noise_penalty(title_norm: str, artist_norm: str, query_norm: str, query_tokens: set[str]) -> float:
    text = f"{title_norm} {artist_norm}"
    penalty = 0.0
    seen = set()
    for name, cost, pattern in _NOISE_TERMS:
        if name in seen:
            continue
        seen.add(name)
        if re.search(pattern, text):
            # If the user asked for this version, it is not noise.
            if re.search(pattern, query_norm) or any(
                word in query_tokens for word in ("cover", "live", "remix", "remixed", "sped", "slowed",
                                                  "nightcore", "karaoke", "instrumental", "mashup",
                                                  "compilation", "mix", "reaction", "shorts", "short",
                                                  "loop", "acoustic", "piano", "lyrics", "lyric", "8d")
            ):
                continue
            penalty += cost
    return max(-90.0, penalty)


def _asked_version_bonus(text: str, query_norm: str) -> float:
    """When the user asks for a live/remix/sped-up version, prefer that version."""
    bonus = 0.0
    for _, _, pattern in _NOISE_TERMS:
        if re.search(pattern, query_norm) and re.search(pattern, text):
            bonus += 100
    return bonus


def song_score(query: str, item: dict, bonus: float = 0.0) -> float:
    """A higher score means a better match for the search query."""
    query_norm = normalize_text(query)
    title_norm = normalize_text(item.get("title"))
    artist_norm = normalize_text(
        re.sub(r"\s*-\s*topic\s*$", "", str(item.get("artist") or ""), flags=re.I)
    )
    artist_norm = re.sub(r"\s*vevo\s*$", "", artist_norm)
    title_base = base_title(item.get("title"))
    artist_base = base_artist(item.get("artist"))
    title_tokens = _tokens(title_base or title_norm)
    artist_tokens = _tokens(artist_base or artist_norm)
    query_tokens = _tokens(query_norm)
    wanted = set(query_tokens)
    available = set(title_tokens) | set(artist_tokens)

    score = 0.0

    # Exact title / exact artist+song matches come first.
    if title_norm and query_norm == title_norm:
        score += 120
    if title_base and query_norm == title_base:
        score += 20
    joined = {f"{title_base} {artist_base}".strip(), f"{artist_base} {title_base}".strip()}
    if query_norm in joined:
        score += 110
    if title_base and len(title_base) >= 2 and (query_norm in title_norm or title_base in query_norm):
        score += 55

    # Every word the user typed should appear in the title or artist.
    if wanted and wanted <= available:
        score += 35
    if wanted and wanted <= set(title_tokens):
        score += 30
    if wanted and wanted <= set(artist_tokens):
        score += 25
    score += _match_ratio(query_tokens, available) * 25
    score += _match_ratio(query_tokens, set(title_tokens)) * 15

    # Artist matching: exact, contained in the query, or word overlap.
    if artist_base and query_norm == artist_base:
        score += 40
    if artist_base and len(artist_base) >= 3 and artist_base in query_norm:
        score += 30
    if artist_tokens and wanted:
        score += _match_ratio(artist_tokens, wanted) * 25
    if artist_tokens and set(artist_tokens) <= wanted:
        score += 20
    if wanted and artist_tokens and not (wanted & set(artist_tokens)) and query_norm != title_base:
        score -= 18

    # Official channel uploads are usually the real track.
    raw_artist = str(item.get("artist") or "").lower()
    raw_title = str(item.get("title") or "").lower()
    if "topic" in raw_artist or "vevo" in raw_artist or "official" in raw_title or "official" in raw_artist:
        score += 5

    score += _noise_penalty(title_norm, artist_norm, query_norm, wanted)
    score += _asked_version_bonus(f"{title_norm} {artist_norm}", query_norm)

    # Duration: tiny clips and long mixes are rarely the song being searched.
    seconds = _duration_seconds(item.get("duration"))
    if seconds:
        requested_long = any(word in wanted for word in ("mix", "compilation", "album", "live", "set", "concert", "podcast"))
        if seconds < 25:
            score -= 25
        elif seconds > 20 * 60 and not requested_long:
            score -= 55
        elif seconds > 10 * 60 and not requested_long:
            score -= 35
    return score + bonus


def rank_songs(query: str, songs: list[dict], limit: int | None = None, bonus=None) -> list[dict]:
    """Sort songs by relevance, remove near-duplicates, and optionally cap the list."""
    scored = []
    for index, item in enumerate(songs or []):
        if not isinstance(item, dict):
            continue
        extra = 0.0
        if bonus is not None:
            try:
                extra = float(bonus(item) or 0.0)
            except (TypeError, ValueError):
                extra = 0.0
        scored.append((song_score(query, item, extra), index, item))
    scored.sort(key=lambda pair: (-pair[0], pair[1]))

    ranked = []
    seen_ids = set()
    seen_keys = set()
    for _, _, item in scored:
        song_id = str(item.get("videoId") or item.get("id") or "")
        title_key = base_title(item.get("title")) or normalize_text(item.get("title"))
        artist_key = primary_artist(item.get("artist")) or normalize_text(item.get("artist"))
        key = (title_key, artist_key) if title_key else None
        if song_id and song_id in seen_ids:
            continue
        if key and key in seen_keys:
            continue
        if song_id:
            seen_ids.add(song_id)
        if key:
            seen_keys.add(key)
        ranked.append(item)
        if limit is not None and len(ranked) >= limit:
            break
    return ranked


def rank_named(query: str, items: list[dict]) -> list[dict]:
    """Rank artists, albums and playlists: exact names first, then close matches."""
    query_norm = normalize_text(query)
    wanted = set(_tokens(query_norm))
    scored = []
    for index, item in enumerate(items or []):
        name = normalize_text(item.get("title") or item.get("name"))
        artist = normalize_text(item.get("artist"))
        tokens = set(_tokens(name)) | set(_tokens(artist))
        score = 0.0
        if name and name == query_norm:
            score += 120
        elif name and (name.startswith(query_norm) or query_norm in name):
            score += 60
        if wanted and wanted <= tokens:
            score += 40
        score += _match_ratio(_tokens(query_norm), tokens) * 25
        score += _match_ratio(_tokens(query_norm), set(_tokens(name))) * 15
        if item.get("type") == "artist" and artist:
            score += _match_ratio(_tokens(normalize_text(item.get("artist"))), wanted) * 10
        scored.append((score, index, item))
    scored.sort(key=lambda pair: (-pair[0], pair[1]))
    return [item for _, _, item in scored]
