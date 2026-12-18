"""SoundCloud source adapter.

The public web API needs a client id. SoundCloud prints one inside its own
player scripts, so this adapter reads it from there at runtime and keeps it for
a few hours. No key has to be configured, and nothing about a YouTube-only
install changes until the SoundCloud source is used.

Playback rules mirror the phone page:
  * a plain progressive file plays as the full song,
  * a policy "SNIP" track is a 30 second preview,
  * plain HLS parts are joined into one file (the full song),
  * encrypted HLS needs a licence, so it is reported as not available.
"""
from __future__ import annotations

import os
import re
import threading
import time
from typing import Any

import requests

from .base import MusicProvider

SOUNDCLOUD_HOME = "https://soundcloud.com/"
SOUNDCLOUD_API = "https://api-v2.soundcloud.com"
BROWSER_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
CLIENT_TTL_SECONDS = 6 * 60 * 60
# After a failed lookup, wait a little before scraping SoundCloud again, so a
# burst of searches during an outage does not fetch the home page each time.
CLIENT_RETRY_SECONDS = 45
MAX_AUDIO_BYTES = 40 * 1024 * 1024
# Statuses worth one more try: SoundCloud's own rate limit and server hiccups.
RETRY_STATUSES = {429, 500, 502, 503, 504}
# Statuses that mean the scraped client id has been rotated out.
AUTH_STATUSES = {401, 403}
CLIENT_ID_PATTERNS = (
    re.compile(r'[?&,{\s]client_id\s*[:=]\s*["\']([0-9a-zA-Z]{32})["\']'),
    re.compile(r'client_id["\']?\s*[:=]\s*["\']([0-9a-zA-Z]{32})'),
    re.compile(r'client_id=([0-9a-zA-Z]{32})'),
)

_CLIENT: dict[str, Any] = {"id": None, "at": 0.0, "failed_at": 0.0}
_CLIENT_LOCK = threading.Lock()


class SoundCloudUnavailable(RuntimeError):
    """SoundCloud did not answer (network, outage, or no client id)."""


class SoundCloudNotPlayable(RuntimeError):
    """The track exists but has no stream a plain player can use."""


def _find_client_id(text: str) -> str | None:
    for pattern in CLIENT_ID_PATTERNS:
        found = pattern.search(text or "")
        if found:
            return found.group(1)
    return None


def resolve_client_id(force: bool = False) -> str | None:
    """Read the public client id from SoundCloud's own player scripts.

    The id lives in one of the app's script bundles, usually the last ones on
    the page, so they are searched from the end. A forced refresh replaces an
    id SoundCloud has rotated out (it then answers 401/403).
    """
    with _CLIENT_LOCK:
        now = time.time()
        if not force and _CLIENT["id"] and now - _CLIENT["at"] < CLIENT_TTL_SECONDS:
            return _CLIENT["id"]
        if not force and not _CLIENT["id"] and now - _CLIENT["failed_at"] < CLIENT_RETRY_SECONDS:
            return None
        headers = {"User-Agent": BROWSER_UA, "Accept-Language": "en-US,en;q=0.9"}
        client_id = None
        for attempt in range(2):
            try:
                page = requests.get(SOUNDCLOUD_HOME, headers=headers, timeout=12)
                page.raise_for_status()
                html = page.text
            except Exception:
                time.sleep(0.6 * (attempt + 1))
                continue
            client_id = _find_client_id(html)
            if not client_id:
                scripts = re.findall(r'<script[^>]+src="(https://[^"]+\.js)"', html)
                for script in reversed(scripts[-30:]):
                    try:
                        asset = requests.get(script, headers=headers, timeout=12)
                        if not asset.ok:
                            continue
                    except Exception:
                        continue
                    client_id = _find_client_id(asset.text)
                    if client_id:
                        break
            if client_id:
                break
        if not client_id:
            _CLIENT["failed_at"] = time.time()
            # Keep a known id over nothing: it may still work.
            return _CLIENT["id"]
        _CLIENT["id"] = client_id
        _CLIENT["at"] = time.time()
        _CLIENT["failed_at"] = 0.0
        return client_id


class SoundCloudProvider(MusicProvider):
    name = "soundcloud"
    base_url = SOUNDCLOUD_API

    def __init__(self, client_id: str | None = None, oauth_token: str | None = None, timeout: float = 15):
        self.client_id = client_id or os.getenv("SOUNDCLOUD_CLIENT_ID")
        # A configured id is the user's choice: never swap it for a scraped one.
        self._fixed_client_id = bool(self.client_id)
        self.oauth_token = oauth_token or os.getenv("SOUNDCLOUD_OAUTH_TOKEN")
        self.timeout = timeout
        self.session = requests.Session()

    @property
    def enabled(self) -> bool:
        if not self.client_id:
            self.client_id = resolve_client_id()
        return bool(self.client_id)

    def _headers(self) -> dict[str, str]:
        headers = {"User-Agent": BROWSER_UA, "Accept": "application/json"}
        if self.oauth_token:
            headers["Authorization"] = f"OAuth {self.oauth_token}"
        return headers

    def _get(self, url: str, params: dict[str, Any] | None = None, *, with_client: bool = True,
             headers: dict[str, str] | None = None) -> requests.Response:
        """GET with the fixes SoundCloud needs to stay reliable.

        * 401/403: the scraped client id was rotated out. Scrape a fresh one
          and try again once (only for env-less, scraped ids).
        * 429/5xx and network errors: wait briefly and try again.
        Raises SoundCloudUnavailable when SoundCloud still does not answer.
        """
        refreshed = False
        last_error: Exception | None = None
        for attempt in range(4):
            query = dict(params or {})
            if with_client:
                if not self.client_id:
                    self.client_id = resolve_client_id()
                if not self.client_id:
                    raise SoundCloudUnavailable("SoundCloud isn't answering right now")
                query["client_id"] = self.client_id
            try:
                response = self.session.get(url, params=query, headers=headers or self._headers(),
                                            timeout=self.timeout)
            except requests.RequestException as exc:
                last_error = exc
                time.sleep(0.5 * (attempt + 1))
                continue
            if response.status_code in AUTH_STATUSES and with_client and not refreshed \
                    and not self._fixed_client_id:
                refreshed = True
                self.client_id = resolve_client_id(force=True)
                continue
            if response.status_code in RETRY_STATUSES and attempt < 3:
                last_error = requests.HTTPError(f"SoundCloud answered {response.status_code}")
                wait = 0.6 * (attempt + 1)
                if response.status_code == 429:
                    try:
                        wait = min(4.0, max(wait, float(response.headers.get("Retry-After") or 0)))
                    except ValueError:
                        pass
                time.sleep(wait)
                continue
            return response
        raise SoundCloudUnavailable("SoundCloud isn't answering right now") from last_error

    def _request(self, path: str, **params: Any) -> Any:
        if not self.enabled:
            raise SoundCloudUnavailable("SoundCloud isn't answering right now")
        params = {key: value for key, value in params.items() if value is not None}
        response = self._get(f"{self.base_url}{path}", params)
        if response.status_code == 404:
            raise SoundCloudNotPlayable("not available")
        if not response.ok:
            raise SoundCloudUnavailable(f"SoundCloud answered {response.status_code}")
        try:
            return response.json()
        except ValueError as exc:
            raise SoundCloudUnavailable("SoundCloud sent an unreadable answer") from exc

    @staticmethod
    def stream_kind(raw: dict[str, Any]) -> str:
        """full, preview or none: what a plain audio player can actually play."""
        if not isinstance(raw, dict) or raw.get("streamable") is False:
            return "none"
        formats = ((raw.get("media") or {}).get("transcodings")) or []

        def plain(protocol: str):
            for item in formats:
                shape = item.get("format") or {}
                if shape.get("protocol") == protocol and "encrypted" not in str(shape.get("mime_type") or ""):
                    return item
            return None

        if str(raw.get("policy")) == "SNIP":
            return "preview" if plain("progressive") else "none"
        if plain("progressive"):
            return "full"
        if plain("hls"):
            return "full"
        return "none"

    @staticmethod
    def normalize(raw: dict[str, Any]) -> dict[str, Any]:
        user = raw.get("user") or {}
        duration = raw.get("duration")
        try:
            duration_sec = max(0, int(round(float(duration or 0) / 1000)))
        except (TypeError, ValueError):
            duration_sec = 0
        artwork = raw.get("artwork_url") or user.get("avatar_url") or ""
        return {
            "source": "soundcloud",
            "source_id": str(raw.get("id") or ""),
            "title": str(raw.get("title") or "Unknown title"),
            "artist": str(user.get("username") or (raw.get("publisher_metadata") or {}).get("artist")
                          or "Unknown artist"),
            "duration_sec": duration_sec,
            "isrc": (raw.get("publisher_metadata") or {}).get("isrc") or raw.get("isrc"),
            "thumbnail": str(artwork).replace("-large", "-t500x500"),
            "permalink_url": raw.get("permalink_url"),
            "stream": SoundCloudProvider.stream_kind(raw),
            "raw": raw,
        }

    def search(self, query: str, limit: int = 20) -> list[dict[str, Any]]:
        data = self._request("/search/tracks", q=query, limit=min(max(int(limit), 1), 200))
        return [self.normalize(item) for item in (data.get("collection", []) if isinstance(data, dict) else [])]

    def search_songs(self, query: str, limit: int = 20) -> list[dict[str, Any]]:
        """Search in the shape the app's song rows already use."""
        songs = []
        for track in self.search(query, limit):
            if not track["source_id"]:
                continue
            songs.append({
                "id": track["source_id"],
                "videoId": track["source_id"],
                "type": "song",
                "source": "soundcloud",
                "stream": track["stream"],
                "title": track["title"],
                "artist": track["artist"],
                "duration": track["duration_sec"],
                "thumbnail": track["thumbnail"],
                "permalink": track["permalink_url"] or "",
            })
        return songs

    @staticmethod
    def _playable_transcodings(raw: dict[str, Any]) -> list[dict[str, Any]]:
        """Unencrypted transcodings, best for a plain player first:
        one progressive MP3 file, then HLS MP3 (parts join into a clean MP3),
        then HLS AAC (fMP4 parts with an init segment)."""
        formats = ((raw.get("media") or {}).get("transcodings")) or []
        usable = []
        for item in formats:
            shape = item.get("format") or {}
            protocol = str(shape.get("protocol") or "")
            mime = str(shape.get("mime_type") or "")
            if protocol not in ("progressive", "hls") or "encrypted" in mime or not item.get("url"):
                continue
            rank = 0 if protocol == "progressive" else (1 if "mpeg" in mime else 2)
            usable.append((rank, item))
        return [item for _, item in sorted(usable, key=lambda pair: pair[0])]

    def _resolve_transcoding(self, raw: dict[str, Any], item: dict[str, Any]) -> str | None:
        """Turn one transcoding into a signed media URL. SoundCloud refuses many
        tracks unless the request carries the track's own authorization."""
        params = {}
        if raw.get("track_authorization"):
            params["track_authorization"] = raw["track_authorization"]
        try:
            response = self._get(item["url"], params)
        except SoundCloudUnavailable:
            return None
        if not response.ok:
            return None
        try:
            return response.json().get("url") or None
        except ValueError:
            return None

    def _transcoding_url(self, raw: dict[str, Any], protocol: str) -> str | None:
        for item in self._playable_transcodings(raw):
            if (item.get("format") or {}).get("protocol") == protocol:
                url = self._resolve_transcoding(raw, item)
                if url:
                    return url
        return None

    def fetch_audio(self, track_id: str) -> tuple[bytes, str]:
        """Return (bytes, mime).

        Raises SoundCloudNotPlayable when the track has no usable stream and
        SoundCloudUnavailable when SoundCloud does not answer.
        """
        raw = self._request(f"/tracks/{track_id}")
        if not isinstance(raw, dict):
            raise SoundCloudUnavailable("SoundCloud isn't answering right now")
        if self.stream_kind(raw) == "none":
            raise SoundCloudNotPlayable("not available")
        candidates = self._playable_transcodings(raw)
        if not candidates:
            raise SoundCloudNotPlayable("not available")
        last_error: Exception | None = None
        for item in candidates:
            shape = item.get("format") or {}
            mime = str(shape.get("mime_type") or "")
            media_url = self._resolve_transcoding(raw, item)
            if not media_url:
                continue
            try:
                if shape.get("protocol") == "progressive":
                    response = self._get(media_url, with_client=False, headers={"User-Agent": BROWSER_UA})
                    if response.ok and response.content:
                        return response.content, "audio/mpeg"
                    continue
                return self._join_hls(media_url), ("audio/mpeg" if "mpeg" in mime
                                                   else "audio/ogg" if "ogg" in mime else "audio/mp4")
            except SoundCloudUnavailable as exc:
                last_error = exc
            except RuntimeError as exc:
                last_error = exc
        if last_error is not None:
            raise SoundCloudUnavailable("SoundCloud isn't answering right now") from last_error
        raise SoundCloudNotPlayable("not available")

    def _fetch_part(self, url: str) -> bytes:
        response = self._get(url, with_client=False, headers={"User-Agent": BROWSER_UA})
        if not response.ok:
            raise RuntimeError(f"SoundCloud part failed ({response.status_code})")
        return response.content

    def _join_hls(self, playlist_url: str) -> bytes:
        from concurrent.futures import ThreadPoolExecutor
        from urllib.parse import urljoin
        listing = self._get(playlist_url, with_client=False, headers={"User-Agent": BROWSER_UA})
        if not listing.ok:
            raise RuntimeError(f"SoundCloud playlist failed ({listing.status_code})")
        text = listing.text
        init = re.search(r'#EXT-X-MAP:URI="([^"]+)"', text)
        parts = [line.strip() for line in text.splitlines() if line.strip() and not line.startswith("#")]
        if not parts or len(parts) > 400:
            raise SoundCloudNotPlayable("SoundCloud stream is too long")
        urls = [urljoin(playlist_url, part) for part in ([init.group(1)] if init else []) + parts]
        # Fetch six parts at a time (each with its own retries) and join them
        # in order: a four minute song starts in a couple of seconds instead
        # of waiting for thirty requests one after another.
        blob = bytearray()
        with ThreadPoolExecutor(max_workers=6) as pool:
            for chunk in pool.map(self._fetch_part, urls):
                blob.extend(chunk)
                if len(blob) > MAX_AUDIO_BYTES:
                    raise SoundCloudNotPlayable("SoundCloud stream is too big")
        if not blob:
            raise SoundCloudNotPlayable("not available")
        return bytes(blob)

    def get_stream_url(self, track_id: str) -> str | None:
        return self._transcoding_url(self._request(f"/tracks/{track_id}"), "progressive")

    def get_user_saved(self) -> list[dict[str, Any]]:
        """Return liked tracks, reposts, and tracks from the user's playlists."""
        if not self.oauth_token:
            return []
        saved: list[dict[str, Any]] = []
        for path in ("/users/me/track_likes/tracks", "/users/me/reposts/tracks"):
            data = self._request(path, limit=200)
            collection = data.get("collection", []) if isinstance(data, dict) else []
            for item in collection:
                raw = item.get("track") if isinstance(item, dict) and item.get("track") else item
                if isinstance(raw, dict):
                    saved.append(self.normalize(raw))
        playlists = self._request("/users/me/playlists", limit=200)
        for playlist in (playlists.get("collection", []) if isinstance(playlists, dict) else []):
            playlist_id = playlist.get("id")
            if not playlist_id:
                continue
            data = self._request(f"/playlists/{playlist_id}/tracks", limit=200)
            for item in (data.get("collection", []) if isinstance(data, dict) else []):
                raw = item.get("track") if isinstance(item, dict) and item.get("track") else item
                if isinstance(raw, dict):
                    saved.append(self.normalize(raw))
        unique: dict[str, dict[str, Any]] = {}
        for item in saved:
            if item["source_id"]:
                unique[item["source_id"]] = item
        return list(unique.values())
