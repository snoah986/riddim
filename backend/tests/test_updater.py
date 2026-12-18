"""Self-update: check and apply against a real throwaway Git remote."""
from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

import updater as updater_mod  # noqa: E402
from updater import Updater  # noqa: E402


def git(cwd, *args):
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True)


def commit(repo, name, text, msg):
    path = Path(repo) / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    git(repo, "add", name)
    git(repo, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-m", msg)


@pytest.fixture()
def repos(tmp_path):
    origin = tmp_path / "origin.git"
    author = tmp_path / "author"
    local = tmp_path / "local"
    git(tmp_path, "init", "--bare", "-b", "main", str(origin))
    git(tmp_path, "clone", str(origin), str(author))
    git(author, "checkout", "-b", "main")
    commit(author, "README.md", "one", "first")
    git(author, "push", "-u", "origin", "main")
    git(tmp_path, "clone", str(origin), str(local))
    return author, local


def make(local):
    return Updater(local, Path(local) / "backend" / "app.py", 5178)


def wait_done(up, timeout=20):
    end = time.time() + timeout
    while time.time() < end:
        st = up.status()
        if st["state"] in ("done", "failed", "restarting"):
            return st
        time.sleep(0.05)
    raise AssertionError("update did not finish")


def test_up_to_date(repos):
    _, local = repos
    result = make(local).check()
    assert result["code"] == "up_to_date" and result["behind"] == 0


def test_check_lists_new_commits(repos):
    author, local = repos
    commit(author, "src/a.js", "x", "Add a thing")
    git(author, "push")
    result = make(local).check()
    assert result["can_update"] and result["behind"] == 1
    assert result["commits"][0]["title"] == "Add a thing"


def test_apply_front_end_change_reloads_without_restart(repos, monkeypatch):
    author, local = repos
    commit(author, "src/a.js", "x", "Front end only")
    git(author, "push")
    up = make(local)
    restarted = []
    monkeypatch.setattr(up, "_restart", lambda: restarted.append(True))
    ok, _ = up.start()
    st = wait_done(up)
    assert ok and st["state"] == "done" and st["reload"] and not restarted
    assert (Path(local) / "src" / "a.js").exists()


def test_apply_backend_change_restarts(repos, monkeypatch):
    author, local = repos
    commit(author, "backend/x.py", "x = 1", "Backend change")
    git(author, "push")
    up = make(local)
    restarted = []
    monkeypatch.setattr(up, "_restart", lambda: restarted.append(True))
    up.start()
    st = wait_done(up)
    assert st["state"] == "restarting" and restarted == [True]


def test_dirty_checkout_is_refused(repos):
    author, local = repos
    commit(author, "src/a.js", "x", "New")
    git(author, "push")
    (Path(local) / "README.md").write_text("edited by hand")
    up = make(local)
    assert up.check()["code"] == "dirty"
    up.start()
    st = wait_done(up)
    assert st["state"] == "failed"
    assert (Path(local) / "README.md").read_text() == "edited by hand"


def test_untracked_files_do_not_block(repos):
    author, local = repos
    commit(author, "src/a.js", "x", "New")
    git(author, "push")
    (Path(local) / "notes.txt").write_text("mine")
    assert make(local).check()["can_update"]


def test_diverged_is_refused(repos):
    author, local = repos
    commit(author, "src/a.js", "x", "Remote")
    git(author, "push")
    commit(local, "src/b.js", "y", "Local")
    assert make(local).check()["code"] == "diverged"


def test_packaged_mode_without_git(tmp_path):
    up = Updater(tmp_path, tmp_path / "app.py", 5178)
    assert up.check()["code"] == "packaged"


def test_pid_alive():
    import os
    assert updater_mod.pid_alive(os.getpid())
    assert not updater_mod.pid_alive(0)


def test_update_endpoints_need_nonce_and_local(monkeypatch):
    import app as app_module
    client = app_module.app.test_client()
    assert client.get("/api/system/update/status").status_code == 200
    assert client.post("/api/system/update").status_code == 403
    remote = client.get("/api/system/update/status", headers={"Host": "abc.trycloudflare.com"})
    assert remote.status_code == 403
