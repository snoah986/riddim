"""Forced alignment: per-character timing from the song's own audio."""
from __future__ import annotations

import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

import lyrics_align  # noqa: E402


def _reply(chars):
    return {"characters": [{"text": ch, "start": start, "end": end} for ch, start, end in chars]}


def test_aligned_lines_keeps_exact_letter_times():
    payload = _reply([
        ("H", 1.0, 1.05), ("e", 1.05, 1.12), ("l", 1.12, 1.18), ("l", 1.18, 1.26), ("o", 1.26, 1.5),
        (" ", 1.5, 1.5),
        ("w", 1.6, 1.66), ("o", 1.66, 1.8), ("r", 1.8, 1.84), ("l", 1.84, 1.88), ("d", 1.88, 1.95),
    ])
    lines = lyrics_align.aligned_lines(payload, ["Hello world"])
    assert len(lines) == 1
    word = lines[0]["words"][0]
    assert word["text"] == "Hello"
    assert word["start"] == 1.0 and word["end"] == 1.5
    # One timed part per character: the sweep follows the real recording.
    assert [part["text"] for part in word["parts"]] == ["H", "e", "l", "l", "o"]
    assert word["parts"][1] == {"text": "e", "start": 1.05, "end": 1.12}
    assert lines[0]["words"][1]["parts"][0]["text"] == "w"


def test_aligned_lines_groups_words_into_their_own_lines():
    payload = _reply([
        ("L", 1.0, 1.1), ("e", 1.1, 1.15), ("t", 1.15, 1.2),
        (" ", 1.2, 1.2),
        ("g", 1.3, 1.35), ("o", 1.35, 1.6),
        (" ", 1.6, 1.6),
        ("f", 2.0, 2.05), ("a", 2.05, 2.2), ("r", 2.2, 2.3),
    ])
    lines = lyrics_align.aligned_lines(payload, ["Let go", "far"])
    assert [line["text"] for line in lines] == ["Let go", "far"]
    assert lines[0]["start"] == 1.0 and lines[0]["end"] == 1.6
    assert lines[1]["start"] == 2.0 and lines[1]["end"] == 2.3


def test_aligned_lines_refuses_a_mismatched_transcript():
    payload = _reply([("n", 0.0, 0.1), ("o", 0.1, 0.2), ("p", 0.2, 0.3), ("e", 0.3, 0.4)])
    assert lyrics_align.aligned_lines(payload, ["different words here"]) is None


def test_align_lyrics_posts_audio_and_transcript(monkeypatch, tmp_path):
    audio = tmp_path / "song.m4a"
    audio.write_bytes(b"fake-audio")
    calls = []

    class Reply:
        status_code = 200

        @staticmethod
        def json():
            return _reply([("H", 0.0, 0.1), ("i", 0.1, 0.2)])

    def fake_post(url, headers=None, files=None, data=None, timeout=None):
        calls.append({"url": url, "headers": headers, "files": files, "data": data, "timeout": timeout})
        return Reply()

    monkeypatch.setattr(lyrics_align.requests, "post", fake_post)
    lines = lyrics_align.align_lyrics(["Hi"], audio, "key-123")
    assert lines and lines[0]["text"] == "Hi"
    assert calls and calls[0]["url"] == lyrics_align.ALIGN_URL
    assert calls[0]["headers"]["xi-api-key"] == "key-123"
    assert calls[0]["data"] == {"text": "Hi"}
    assert "file" in calls[0]["files"]


def test_alignment_failure_is_quiet(monkeypatch, tmp_path):
    audio = tmp_path / "song.m4a"
    audio.write_bytes(b"fake-audio")

    def boom(*args, **kwargs):
        raise OSError("offline")

    monkeypatch.setattr(lyrics_align.requests, "post", boom)
    assert lyrics_align.align_lyrics(["Hi"], audio, "key-123") is None
    assert lyrics_align.align_lyrics(["Hi"], tmp_path / "missing.m4a", "key-123") is None


def test_cached_alignment_round_trip(tmp_path):
    lines = [{"start": 1.0, "end": 2.0, "text": "Hi", "words": []}]
    assert lyrics_align.read_cached_alignment(tmp_path, "../bad/id") is None
    assert lyrics_align.save_cached_alignment(tmp_path, "dQw4w9WgXcQ", lines)
    assert lyrics_align.read_cached_alignment(tmp_path, "dQw4w9WgXcQ") == lines


def test_karaoke_route_prefers_forced_alignment(monkeypatch):
    import app as app_module  # noqa: PLC0415

    forced = [{
        "start": 1.0, "end": 1.5, "text": "Hello",
        "words": [{"text": "Hello", "start": 1.0, "end": 1.5,
                   "parts": [
                       {"text": "H", "start": 1.0, "end": 1.05},
                       {"text": "e", "start": 1.05, "end": 1.12},
                       {"text": "l", "start": 1.12, "end": 1.18},
                       {"text": "l", "start": 1.18, "end": 1.26},
                       {"text": "o", "start": 1.26, "end": 1.5},
                   ]}],
    }]
    monkeypatch.setattr(app_module.lyrics_align, "get_api_key", lambda data_dir=None: "key-123")
    monkeypatch.setattr(app_module.lyrics_align, "read_cached_alignment", lambda cache_dir, key: None)
    monkeypatch.setattr(app_module, "_line_lyrics_for_alignment", lambda *a: ([{"text": "Hello", "time": 1.0}], 180.0))
    monkeypatch.setattr(app_module, "cached_audio", lambda video_id: Path("song.m4a"))
    monkeypatch.setattr(app_module.lyrics_align, "align_lyrics", lambda *a, **k: forced)
    saved = {}
    monkeypatch.setattr(app_module.lyrics_align, "save_cached_alignment",
                        lambda cache_dir, key, lines: saved.update(key=key, lines=lines) or True)
    monkeypatch.setattr(app_module, "fetch_netease_yrc", lambda *a, **k: None)
    monkeypatch.setattr(app_module, "fetch_musixmatch_richsync", lambda *a, **k: None)

    client = app_module.app.test_client()
    response = client.get("/api/karaoke-lyrics?title=Hello&artist=Adele&duration=180&track_id=dQw4w9WgXcQ")
    data = response.get_json()
    assert response.status_code == 200
    assert data["source"] == "elevenlabs_forced"
    assert data["precise"] is True and data["aligned"] is True
    assert data["lines"] == forced
    assert saved["key"] == "dQw4w9WgXcQ"
