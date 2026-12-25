"""Forced alignment: put every character of the lyric on the song's clock.

The lyric newsgroups time whole lines or words. This module asks an audio
forced aligner (ElevenLabs Cue) where each character is really sung, using the
song's own audio and the lyric text. ElevenLabs returns per-character
``start``/``end`` values; the result is turned into the same word/part shape
the rest of the player uses, with one timed part per character so the letter
sweep follows the real recording instead of an estimate.

It is optional: with no API key or no audio it returns ``None`` and the
existing sources (NetEase YRC, Musixmatch rich sync, cadence) are used.
No audio or text is ever sent without an explicit key in the environment or
in the user's data folder (``elevenlabs.json``).
"""
from __future__ import annotations

import json
import os
import re
import unicodedata
from pathlib import Path

import requests

ALIGN_URL = "https://api.elevenlabs.io/v1/forced-alignment"
_KEY_NAMES = ("ELEVENLABS_API_KEY", "YTM_ELEVENLABS_KEY", "RIDDIM_ALIGN_KEY")
_NORM_RE = re.compile(r"[^\w']+", re.UNICODE)


def get_api_key(data_dir=None):
    """Return the ElevenLabs key from the environment or the data folder."""
    for name in _KEY_NAMES:
        value = os.getenv(name)
        if value and value.strip():
            return value.strip()
    if data_dir:
        path = Path(data_dir) / "elevenlabs.json"
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = None
        if isinstance(data, dict):
            for name in ("api_key", "ELEVENLABS_API_KEY", "key"):
                value = data.get(name)
                if isinstance(value, str) and value.strip():
                    return value.strip()
    return ""


def _norm(value):
    text = unicodedata.normalize("NFKC", str(value or "")).lower()
    return _NORM_RE.sub("", text)


def _r3(value):
    try:
        return round(float(value), 3)
    except (TypeError, ValueError):
        return 0.0


def _timer(value):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if number == number else None  # not NaN


def request_alignment(audio_path, text, api_key, timeout=180.0):
    """POST the audio and transcript to the forced aligner, or return None."""
    path = Path(audio_path)
    if not api_key or not path.is_file() or not str(text or "").strip():
        return None
    try:
        with path.open("rb") as audio:
            response = requests.post(
                ALIGN_URL,
                headers={"xi-api-key": api_key, "Accept": "application/json"},
                files={"file": (path.name, audio, "application/octet-stream")},
                data={"text": str(text)},
                timeout=timeout,
            )
        if response.status_code != 200:
            return None
        payload = response.json()
    except Exception:
        return None
    return payload if isinstance(payload, dict) else None


def _aligned_words(payload):
    """Group the aligner's characters into words, keeping each char's clock."""
    characters = payload.get("characters") if isinstance(payload, dict) else None
    if not isinstance(characters, list) or not characters:
        return []
    words, current = [], []
    for item in characters:
        if not isinstance(item, dict):
            continue
        ch = str(item.get("text") or "")
        start = _timer(item.get("start"))
        end = _timer(item.get("end"))
        if not ch or start is None:
            continue
        if end is None or end < start:
            end = start
        for piece in ch:
            if piece.isspace():
                if current:
                    words.append(current)
                    current = []
            else:
                current.append({"text": piece, "start": start, "end": end})
    if current:
        words.append(current)
    return words


def _display_word(source_token, letters):
    """Keep the lyric's own spelling and punctuation where it lines up."""
    text = "".join(letter["text"] for letter in letters)
    if not text:
        return None
    if text == source_token:
        return text, letters
    if _norm(text) == _norm(source_token):
        # Same sounded characters: keep the lyric's spelling and ride extra
        # punctuation on the letter beside it at the same moment.
        out, index = [], 0
        for source_ch in source_token:
            if _norm(source_ch):
                if index >= len(letters):
                    return text, letters
                out.append({"text": source_ch, "start": letters[index]["start"], "end": letters[index]["end"]})
                index += 1
            elif index < len(letters):
                at = letters[index]["start"]
                out.append({"text": source_ch, "start": at, "end": at})
            elif out:
                at = out[-1]["end"]
                out.append({"text": source_ch, "start": at, "end": at})
        if index == len(letters) and "".join(item["text"] for item in out) == source_token:
            return source_token, out
    return text, letters


def aligned_lines(payload, source_lines):
    """Turn an aligner reply into lyric lines with per-character timings.

    ``source_lines`` is the lyric text that was uploaded, one string per line.
    The aligner returns every character in order, so words are matched line by
    line against that text. Any mismatch returns ``None``: a partly aligned
    lyric is worse than the existing word timing.
    """
    if not isinstance(payload, dict) or not isinstance(source_lines, (list, tuple)):
        return None
    tokens_by_line = [str(line or "").split() for line in source_lines]
    tokens_by_line = [tokens for tokens in tokens_by_line if tokens]
    if not tokens_by_line:
        return None
    aligned = _aligned_words(payload)
    if not aligned:
        return None

    cursor = 0
    lines = []
    for tokens in tokens_by_line:
        line_words = []
        for token in tokens:
            want = _norm(token)
            found = None
            for probe in range(cursor, min(len(aligned), cursor + 6)):
                if _norm("".join(letter["text"] for letter in aligned[probe])) == want:
                    found = probe
                    break
            if found is None:
                return None
            letters = aligned[found]
            cursor = found + 1
            shown = _display_word(token, letters)
            if not shown:
                return None
            text, timed_letters = shown
            word = {
                "text": text,
                "start": _r3(timed_letters[0]["start"]),
                "end": _r3(max(letter["end"] for letter in timed_letters)),
            }
            if len(timed_letters) > 1:
                word["parts"] = [
                    {"text": letter["text"], "start": _r3(letter["start"]), "end": _r3(letter["end"])}
                    for letter in timed_letters
                ]
            else:
                word["start"] = _r3(timed_letters[0]["start"])
                word["end"] = _r3(timed_letters[0]["end"])
            line_words.append(word)
        if line_words:
            lines.append({
                "start": line_words[0]["start"],
                "end": max(word["end"] for word in line_words),
                "text": " ".join(word["text"] for word in line_words),
                "words": line_words,
            })
    return lines or None


def align_lyrics(source_lines, audio_path, api_key, timeout=180.0):
    """Force-align ``source_lines`` to ``audio_path``; per-character lines or None."""
    texts = [str(line).strip() for line in source_lines or [] if str(line or "").strip()]
    if not texts:
        return None
    payload = request_alignment(audio_path, "\n".join(texts), api_key, timeout=timeout)
    if not payload:
        return None
    return aligned_lines(payload, texts)


def read_cached_alignment(cache_dir, key):
    """Return saved aligned lines for a track id, if this song was aligned before."""
    if not cache_dir or not key:
        return None
    safe = re.sub(r"[^A-Za-z0-9_-]", "", str(key))[:80]
    if not safe:
        return None
    path = Path(cache_dir) / f"{safe}.json"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    lines = data.get("lines") if isinstance(data, dict) else None
    return lines if isinstance(lines, list) and lines else None


def save_cached_alignment(cache_dir, key, lines):
    """Store aligned lines next to the audio cache so replay is instant."""
    if not cache_dir or not key or not lines:
        return False
    safe = re.sub(r"[^A-Za-z0-9_-]", "", str(key))[:80]
    if not safe:
        return False
    try:
        root = Path(cache_dir)
        root.mkdir(parents=True, exist_ok=True)
        (root / f"{safe}.json").write_text(
            json.dumps({"source": "elevenlabs_forced", "lines": lines}), encoding="utf-8"
        )
        return True
    except OSError:
        return False
