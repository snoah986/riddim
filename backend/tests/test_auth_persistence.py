"""Keeping the PC app signed in across restarts and sleep.

The saved browser.json goes stale when Google rotates its session cookies, so
the backend refreshes it from the app's own Chrome profile before asking the
user to connect again. Chrome itself is faked: no test opens a browser or
touches the network.
"""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))


@pytest.fixture(scope="session")
def app_module():
    import app  # noqa: PLC0415  (import after sys.path is set)

    return app


# --- chrome_login.refresh_session misses -------------------------------------
def test_refresh_session_returns_none_without_a_saved_profile(tmp_path):
    import chrome_login

    called = []
    assert chrome_login.refresh_session(tmp_path, lambda headers: called.append(headers)) is None
    assert called == []


def test_refresh_session_returns_none_when_no_browser_is_installed(tmp_path, monkeypatch):
    import chrome_login

    cookie_db = tmp_path / "Default" / "Network" / "Cookies"
    cookie_db.parent.mkdir(parents=True)
    cookie_db.write_bytes(b"")
    monkeypatch.setattr(chrome_login, "find_chromium", lambda: None)
    assert chrome_login.refresh_session(tmp_path, lambda headers: {"name": "x"}) is None


def test_active_is_false_with_no_interactive_window(monkeypatch):
    import chrome_login

    monkeypatch.setitem(chrome_login._ACTIVE, "proc", None)
    monkeypatch.setitem(chrome_login._ACTIVE, "stop", None)
    assert chrome_login.active() is False


# --- session refresh from the profile -----------------------------------------
class FlappingClient:
    """Fails the probe until the session is refreshed."""

    def __init__(self):
        self.calls = 0
        self.fresh = False

    def get_liked_songs(self, limit=1):
        self.calls += 1
        if not self.fresh:
            raise RuntimeError("Looking for what you've liked?")
        return {"tracks": []}


def test_session_state_refreshes_from_saved_profile_before_giving_up(app_module, monkeypatch):
    fake = FlappingClient()
    monkeypatch.setattr(app_module, "get_yt", lambda: fake)
    monkeypatch.setattr(app_module, "_AUTH_REFRESH_LAST", 0.0)
    seen = []

    def fake_refresh(profile, activate, timeout=20):
        seen.append((profile, timeout))
        fake.fresh = True
        return {"name": "Test Channel"}

    monkeypatch.setattr(app_module.chrome_login, "refresh_session", fake_refresh)
    assert app_module.session_state() == "ok"
    assert seen and seen[0][0] == app_module.CHROME_PROFILE
    assert seen[0][1] <= 20


def test_session_state_stays_expired_when_refresh_finds_nothing(app_module, monkeypatch):
    fake = FlappingClient()
    monkeypatch.setattr(app_module, "get_yt", lambda: fake)
    monkeypatch.setattr(app_module, "_AUTH_REFRESH_LAST", 0.0)
    monkeypatch.setattr(app_module.chrome_login, "refresh_session", lambda *args, **kwargs: None)
    assert app_module.session_state() == "expired"


def test_session_state_can_skip_refresh(app_module, monkeypatch):
    fake = FlappingClient()
    monkeypatch.setattr(app_module, "get_yt", lambda: fake)
    monkeypatch.setattr(app_module, "_AUTH_REFRESH_LAST", 0.0)
    called = []
    monkeypatch.setattr(app_module.chrome_login, "refresh_session", lambda *a, **k: called.append(1))
    assert app_module.session_state(auto_refresh=False) == "expired"
    assert called == []


def test_auto_refresh_runs_once_then_cools_down(app_module, monkeypatch):
    monkeypatch.setattr(app_module, "get_yt", lambda: object())
    monkeypatch.setattr(app_module, "_AUTH_REFRESH_LAST", 0.0)
    monkeypatch.setattr(app_module.chrome_login, "active", lambda: False)
    calls = []

    def fake_refresh(profile, activate, timeout=20):
        calls.append(profile)
        return {"name": "Test"}

    monkeypatch.setattr(app_module.chrome_login, "refresh_session", fake_refresh)
    assert app_module.auto_refresh_session() is True
    assert app_module.auto_refresh_session() is False
    assert len(calls) == 1


def test_auto_refresh_skips_when_an_interactive_sign_in_is_open(app_module, monkeypatch):
    monkeypatch.setattr(app_module, "get_yt", lambda: object())
    monkeypatch.setattr(app_module, "_AUTH_REFRESH_LAST", 0.0)
    monkeypatch.setattr(app_module.chrome_login, "active", lambda: True)
    called = []
    monkeypatch.setattr(app_module.chrome_login, "refresh_session", lambda *a, **k: called.append(1))
    assert app_module.auto_refresh_session() is False
    assert called == []


def test_auto_refresh_skips_when_there_is_no_session_file(app_module, monkeypatch):
    monkeypatch.setattr(app_module, "get_yt", lambda: None)
    monkeypatch.setattr(app_module, "_AUTH_REFRESH_LAST", 0.0)
    called = []
    monkeypatch.setattr(app_module.chrome_login, "refresh_session", lambda *a, **k: called.append(1))
    assert app_module.auto_refresh_session() is False
    assert called == []


def test_health_reports_ok_after_refreshing_the_session(app_module, monkeypatch):
    fake = FlappingClient()
    monkeypatch.setattr(app_module, "get_yt", lambda: fake)
    monkeypatch.setattr(app_module, "AUTHENTICATED", True)
    monkeypatch.setattr(app_module, "_AUTH_REFRESH_LAST", 0.0)

    def fake_refresh(profile, activate, timeout=20):
        fake.fresh = True
        return {"name": "Test Channel"}

    monkeypatch.setattr(app_module.chrome_login, "refresh_session", fake_refresh)
    response = app_module.app.test_client().get("/api/health")
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["session"] == "ok"
    assert payload["authenticated"] is True
