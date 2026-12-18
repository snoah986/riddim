"""The phone surface over the tunnel: search and lyrics for paired phones, and a
manifest that lets the app install from /mobile, /remote and /party."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

TUNNEL = {"Host": "riddim-test.trycloudflare.com"}


@pytest.fixture(scope="module")
def app_module():
    import app  # noqa: PLC0415

    return app


@pytest.fixture()
def client(app_module, monkeypatch):
    monkeypatch.setattr(app_module.REMOTE_ACCESS, "authorized", lambda token: token == "paired-token")
    return app_module.app.test_client()


@pytest.mark.parametrize("path", ["/api/search?q=", "/api/lyrics", "/api/karaoke-lyrics"])
def test_unpaired_tunnel_callers_cannot_search_or_read_lyrics(client, path):
    response = client.get(path, headers=TUNNEL)
    assert response.status_code == 401
    assert response.get_json().get("pair") is True


def test_paired_phone_can_search_over_the_tunnel(client):
    # Only the gate is under test: without a YouTube client the route answers 502.
    response = client.get("/api/search?q=", headers={**TUNNEL, "X-Remote-Token": "paired-token"})
    assert response.status_code not in (401, 403)


@pytest.mark.parametrize("path", ["/api/lyrics", "/api/karaoke-lyrics"])
def test_paired_phone_reaches_the_lyrics_routes(client, path):
    response = client.get(path + "?token=paired-token", headers=TUNNEL)
    assert response.status_code not in (401, 403)


def test_unpaired_tunnel_callers_cannot_ask_for_a_radio_mix(client):
    response = client.get("/api/mix/dQw4w9WgXcQ", headers=TUNNEL)
    assert response.status_code == 401


def test_paired_phone_can_ask_for_a_radio_mix(client):
    # Only the gate is under test: without a YouTube client the route answers 502.
    response = client.get("/api/mix/dQw4w9WgXcQ", headers={**TUNNEL, "X-Remote-Token": "paired-token"})
    assert response.status_code not in (401, 403)


def test_other_desktop_routes_stay_locked(client):
    response = client.get("/api/settings", headers={**TUNNEL, "X-Remote-Token": "paired-token"})
    assert response.status_code == 403


@pytest.mark.parametrize("app_path", ["/mobile", "/remote", "/party"])
def test_manifest_is_scoped_to_the_page(client, app_path):
    response = client.get(f"/mobile-manifest.webmanifest?app={app_path}", headers=TUNNEL)
    assert response.status_code == 200
    manifest = response.get_json(force=True)
    assert manifest["name"] == "Riddim"
    assert manifest["start_url"] == app_path
    assert manifest["scope"] == app_path


def test_manifest_ignores_unknown_paths(client):
    manifest = client.get("/mobile-manifest.webmanifest?app=/api/settings").get_json(force=True)
    assert manifest["scope"] == "/mobile"


def test_service_worker_may_take_each_app_path(client):
    response = client.get("/mobile-sw.js", headers=TUNNEL)
    assert response.headers["Service-Worker-Allowed"] == "/"


def _guest(client):
    room = client.post("/api/party/create", json={"host_name": "Host"}).get_json()
    joined = client.post("/api/party/join", json={"code": room["code"], "name": "Guest"}).get_json()
    return room, joined


def test_party_guest_can_search_with_its_token(client):
    room, joined = _guest(client)
    query = f"/api/search?q=&code={room['code']}&guest_id={joined['guest_id']}"
    assert client.get(query + "&guest_token=forged", headers=TUNNEL).status_code == 401
    assert client.get(query + f"&guest_token={joined['guest_token']}", headers=TUNNEL).status_code not in (401, 403)
    client.post("/api/party/close", json={"code": room["code"], "host_token": room["host_token"]})
