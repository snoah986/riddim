"""Word timing parsers: NetEase YRC and Musixmatch rich sync."""
from __future__ import annotations

import json
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

import lyrics_yrc  # noqa: E402
from lyrics_yrc import join_timed_tokens, parse_richsync, parse_yrc  # noqa: E402


def test_syllables_without_a_space_join_into_one_word_with_parts():
    words = join_timed_tokens([("Hel", 1.0, 1.2), ("lo ", 1.2, 1.6), ("world", 1.7, 2.3)])
    assert [w["text"] for w in words] == ["Hello", "world"]
    assert words[0]["start"] == 1.0 and words[0]["end"] == 1.6
    assert [p["text"] for p in words[0]["parts"]] == ["Hel", "lo"]
    assert "parts" not in words[1]


def test_cjk_characters_stay_separate_words():
    words = join_timed_tokens([("你", 0.0, 0.3), ("好", 0.3, 0.6)])
    assert [w["text"] for w in words] == ["你", "好"]


def test_parse_yrc_keeps_word_boundaries():
    yrc = "[1000,2000](0,300,0)Hel(300,200,0)lo (600,500,0)there"
    (line,) = parse_yrc(yrc)
    assert line["text"] == "Hello there"
    assert line["words"][0]["parts"][1] == {"text": "lo", "start": 1.3, "end": 1.5}


def test_parse_yrc_handles_song_absolute_offsets():
    yrc = "[6190,4440](6190,2190,0)Hello(8380,540,0), (8920,360,0)it's (9280,1350,0)me"
    (line,) = parse_yrc(yrc)
    assert line["start"] == 6.19 and line["end"] == 10.63
    assert line["text"] == "Hello, it's me"
    assert line["words"][0]["text"] == "Hello,"
    assert line["words"][0]["start"] == 6.19 and line["words"][0]["end"] == 8.92
    assert [part["text"] for part in line["words"][0]["parts"]] == ["Hello", ","]
    assert line["words"][1]["start"] == 8.92 and line["words"][1]["end"] == 9.28


def test_parse_richsync_times_each_word_to_the_next_chunk():
    body = json.dumps([
        {"ts": 10.0, "te": 12.0, "x": "Let it go",
         "l": [{"c": "Let", "o": 0}, {"c": " ", "o": 0.4}, {"c": "it", "o": 0.5}, {"c": " ", "o": 0.8}, {"c": "go", "o": 1.0}]},
        {"ts": 13.0, "te": 14.0, "x": "Written by: Someone", "l": [{"c": "Written", "o": 0}]},
    ])
    lines = parse_richsync(body)
    assert len(lines) == 1, "credit lines are dropped"
    words = lines[0]["words"]
    assert [w["text"] for w in words] == ["Let", "it", "go"]
    assert words[0]["start"] == 10.0 and words[0]["end"] == 10.4
    assert words[2]["end"] == 12.0


def test_musixmatch_failure_is_quiet(monkeypatch):
    def boom(*args, **kwargs):
        raise OSError("offline")
    monkeypatch.setattr(lyrics_yrc.requests, "get", boom)
    monkeypatch.setitem(lyrics_yrc._MXM_STATE, "token", None)
    monkeypatch.setitem(lyrics_yrc._MXM_STATE, "blocked_until", 0.0)
    assert lyrics_yrc.fetch_musixmatch_richsync("Some Song", "Some Artist", 200) is None
