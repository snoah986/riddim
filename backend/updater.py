"""Self-update for a source checkout of Riddim (Settings > About > Update).

What "Update now" does, in a background thread so the UI can show progress:

1. Refuses a checkout with uncommitted changes to tracked files, no upstream,
   or history that has diverged from the remote. Nothing is ever merged,
   stashed or reset: only ``git pull --ff-only``.
2. Pulls.
3. Looks at which files changed and only then runs the slow steps:
   ``npm install`` (package files), ``pip install`` (backend requirements),
   ``npm run build`` (front end, only when a ``dist`` folder is already there).
4. Restarts the backend when backend code changed: a fresh copy of this
   Python starts, waits for this process to let go of the port, and this
   process exits. The page reloads once the new backend answers.

The packaged installer (PyInstaller backend, no ``.git``) reports
``mode: "packaged"``; that build gets its updates from the Tauri updater.
"""
from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

NO_WINDOW = 0x08000000 if os.name == "nt" else 0  # CREATE_NO_WINDOW
NEW_GROUP = 0x00000200 if os.name == "nt" else 0  # CREATE_NEW_PROCESS_GROUP

FRONTEND_PATHS = ("src/", "public/", "index.html", "vite.config.js", "package.json", "package-lock.json")
NODE_PATHS = ("package.json", "package-lock.json")
PY_REQUIREMENTS = "backend/requirements.txt"


def _changed(files, prefixes):
    return any(f == p or (p.endswith("/") and f.startswith(p)) for f in files for p in prefixes)


def _sha256_upper(path: Path) -> str:
    # Same format as PowerShell's Get-FileHash, so the launcher's stamps match.
    return hashlib.sha256(path.read_bytes()).hexdigest().upper()


class Updater:
    def __init__(self, root: Path, backend_script: Path, port: int):
        self.root = Path(root)
        self.backend_script = Path(backend_script)
        self.port = port
        self._lock = threading.Lock()
        self._job = None
        self.state = {
            "state": "idle",      # idle | checking | updating | restarting | done | failed
            "step": "",
            "message": "",
            "log": [],
            "restart": False,
            "reload": False,
        }
        self.last_check = None

    # ---- helpers -----------------------------------------------------------
    @property
    def mode(self):
        if getattr(sys, "frozen", False) or not (self.root / ".git").exists():
            return "packaged"
        return "source"

    def _run(self, args, timeout=30, cwd=None):
        env = dict(os.environ, GIT_TERMINAL_PROMPT="0")
        return subprocess.run(
            args, cwd=str(cwd or self.root), capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=timeout, check=False,
            env=env, creationflags=NO_WINDOW,
        )

    def _git(self, *args, timeout=20):
        return self._run(["git", *args], timeout=timeout)

    def head(self):
        try:
            out = self._git("rev-parse", "--short", "HEAD", timeout=5)
            return out.stdout.strip() if out.returncode == 0 else ""
        except (OSError, subprocess.SubprocessError):
            return ""

    def _set(self, **kw):
        with self._lock:
            self.state.update(kw)

    def _log(self, line):
        with self._lock:
            self.state["log"] = (self.state["log"] + [line])[-40:]

    def status(self):
        with self._lock:
            data = dict(self.state)
            data["log"] = list(self.state["log"])
        data["mode"] = self.mode
        data["commit"] = self.head()
        data["check"] = self.last_check
        return data

    # ---- check -------------------------------------------------------------
    def check(self, fetch=True):
        """Compare HEAD with its upstream. Never changes files."""
        result = {"mode": self.mode, "current": self.head(), "checked_at": time.time()}
        if result["mode"] == "packaged":
            result.update(available=False, can_update=False, code="packaged",
                          message="This install updates through the Riddim installer.")
            self.last_check = result
            return result
        try:
            upstream = self._git("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}")
            if upstream.returncode != 0 or not upstream.stdout.strip():
                result.update(available=False, can_update=False, code="no_upstream",
                              message="This branch doesn't track a remote branch, so there's nothing to update from.")
                self.last_check = result
                return result
            up = upstream.stdout.strip()
            result["branch"] = self._git("branch", "--show-current").stdout.strip()
            result["upstream"] = up
            if fetch:
                remote = up.split("/", 1)[0]
                fetched = self._git("fetch", "--prune", remote, timeout=45)
                if fetched.returncode != 0:
                    result.update(available=False, can_update=False, code="fetch_failed",
                                  message="Couldn't reach GitHub. Check your connection and try again.",
                                  error=fetched.stderr.strip()[-600:])
                    self.last_check = result
                    return result
            counts = self._git("rev-list", "--left-right", "--count", f"HEAD...{up}")
            ahead, behind = (int(v) for v in counts.stdout.split())
            result["ahead"], result["behind"] = ahead, behind
            result["latest"] = self._git("rev-parse", "--short", up).stdout.strip()
            log = self._git("log", "--format=%h%x09%s", "-n", "12", f"HEAD..{up}")
            result["commits"] = [
                dict(zip(("id", "title"), line.split("\t", 1)))
                for line in log.stdout.splitlines() if "\t" in line
            ]
            dirty = self._git("status", "--porcelain=v1", "--untracked-files=no")
            result["dirty"] = dirty.stdout.splitlines()[:20]
            result["available"] = behind > 0
            if behind == 0:
                result.update(can_update=False, code="up_to_date", message="Riddim is up to date.")
            elif ahead:
                result.update(can_update=False, code="diverged",
                              message="This copy has its own commits that aren't on GitHub, so it can't update automatically.")
            elif result["dirty"]:
                result.update(can_update=False, code="dirty",
                              message="Some files were changed by hand. Commit or undo them, then update.")
            else:
                n = behind
                result.update(can_update=True, code="available",
                              message=f"{n} new change{'s' if n != 1 else ''} ready to install.")
        except FileNotFoundError:
            result.update(available=False, can_update=False, code="git_missing",
                          message="Git isn't installed, so Riddim can't update itself.")
        except (subprocess.SubprocessError, ValueError, OSError) as exc:
            result.update(available=False, can_update=False, code="check_failed",
                          message="Couldn't check for updates.", error=str(exc)[:300])
        self.last_check = result
        return result

    # ---- apply -------------------------------------------------------------
    def start(self):
        """Start the update in the background. Returns (ok, message)."""
        with self._lock:
            if self._job and self._job.is_alive():
                return False, "An update is already running."
            self.state.update(state="updating", step="Checking", message="", log=[], target=None,
                              restart=False, reload=False)
            self._job = threading.Thread(target=self._apply, name="riddim-update", daemon=True)
            self._job.start()
        return True, "Update started."

    def _fail(self, message, detail=""):
        if detail:
            self._log(detail[-800:])
        self._set(state="failed", step="", message=message)

    def _apply(self):
        try:
            check = self.check(fetch=True)
            if not check.get("can_update"):
                if check.get("code") == "up_to_date":
                    self._set(state="done", step="", message=check["message"], reload=False)
                else:
                    self._fail(check.get("message", "Can't update."), check.get("error", ""))
                return

            before = self._git("rev-parse", "HEAD").stdout.strip()
            self._set(step="Downloading")
            pull = self._git("pull", "--ff-only", timeout=120)
            if pull.returncode != 0:
                return self._fail("The update couldn't be downloaded. Nothing was changed.", pull.stderr)
            after = self._git("rev-parse", "HEAD").stdout.strip()
            files = self._git("diff", "--name-only", before, after).stdout.splitlines()
            self._log(f"Pulled {before[:7]} → {after[:7]} ({len(files)} files)")

            warnings = []
            npm = shutil.which("npm")
            if _changed(files, NODE_PATHS):
                self._set(step="Installing app packages")
                if not npm:
                    warnings.append("npm isn't on PATH: run the Riddim shortcut to install new packages.")
                else:
                    out = self._run([npm, "install", "--no-audit", "--no-fund"], timeout=600)
                    if out.returncode != 0:
                        self._log(out.stderr[-800:])
                        warnings.append("New app packages couldn't install while Riddim is open. Quit Riddim and open it from the shortcut to finish.")
                    else:
                        self._stamp("npm.sha", self.root / "package-lock.json")

            if _changed(files, (PY_REQUIREMENTS,)):
                self._set(step="Installing engine packages")
                req = self.root / PY_REQUIREMENTS
                out = self._run([sys.executable, "-m", "pip", "install", "-r", str(req), "--quiet"], timeout=600)
                if out.returncode != 0:
                    self._log(out.stderr[-800:])
                    warnings.append("Engine packages couldn't install. Open Riddim from the shortcut to retry.")
                else:
                    self._stamp("python.sha", req)

            if (self.root / "dist").is_dir() and npm and _changed(files, FRONTEND_PATHS):
                self._set(step="Building")
                out = self._run([npm, "run", "build"], timeout=600)
                if out.returncode != 0:
                    self._log(out.stderr[-800:])
                    warnings.append("The app build failed; the running window still updates.")

            restart = _changed(files, ("backend/",))
            shell = _changed(files, ("src-tauri/",))
            if shell:
                warnings.append("The desktop shell changed too: it rebuilds on its own, or quit and reopen Riddim.")
            msg = " ".join(warnings) or f"Updated to {after[:7]}."
            if restart:
                self._set(state="restarting", step="Restarting", message=msg, restart=True, reload=True,
                          target=after[:7])
                self._restart()
            else:
                self._set(state="done", step="", message=msg, reload=True, target=after[:7])
        except subprocess.TimeoutExpired:
            self._fail("The update took too long and stopped.")
        except FileNotFoundError:
            self._fail("Git isn't installed, so Riddim can't update itself.")
        except Exception as exc:  # noqa: BLE001 - surfaced to the UI, never raised
            self._fail("The update failed.", repr(exc))

    def _stamp(self, name, source: Path):
        """Tell the Start-Riddim launcher these packages are already installed."""
        try:
            folder = self.root / ".riddim-deps"
            folder.mkdir(exist_ok=True)
            (folder / name).write_text(_sha256_upper(source) + "\n", encoding="utf-8")
        except OSError:
            pass

    # ---- restart -----------------------------------------------------------
    def _restart(self):
        """Start a fresh backend, then leave so it can take the port."""
        env = dict(os.environ)
        env["RIDDIM_RESTART_AFTER_PID"] = str(os.getpid())
        kwargs = dict(cwd=str(self.backend_script.parent), env=env, close_fds=True,
                      stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if os.name == "nt":
            kwargs["creationflags"] = NO_WINDOW | NEW_GROUP
        else:
            kwargs["start_new_session"] = True
        subprocess.Popen([sys.executable, str(self.backend_script)], **kwargs)

        def leave():
            time.sleep(1.0)  # let the status response reach the UI
            if self.on_exit:
                try:
                    self.on_exit()
                except Exception:  # noqa: BLE001
                    pass
            os._exit(0)

        threading.Thread(target=leave, daemon=True).start()

    on_exit = None


# ---- used by app.py's __main__ ------------------------------------------------
def pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if os.name == "nt":
        import ctypes
        kernel32 = ctypes.windll.kernel32
        handle = kernel32.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
        if not handle:
            return False
        try:
            return kernel32.WaitForSingleObject(handle, 0) == 0x102  # WAIT_TIMEOUT
        finally:
            kernel32.CloseHandle(handle)
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def wait_for_predecessor(port_in_use, port, timeout=30.0):
    """A restarted backend waits for the old one to exit and free the port."""
    old = int(os.environ.pop("RIDDIM_RESTART_AFTER_PID", "0") or 0)
    if not old:
        return
    deadline = time.time() + timeout
    while time.time() < deadline and (pid_alive(old) or port_in_use(port)):
        time.sleep(0.25)


def watch_shell(on_gone, interval=2.0):
    """Exit when the desktop shell that started us is gone.

    The shell kills the backend it started on Quit, but after a self-restart
    the running backend is a different process, so it watches the shell's PID
    (RIDDIM_SHELL_PID, set by src-tauri) and leaves when the shell does.
    """
    try:
        pid = int(os.environ.get("RIDDIM_SHELL_PID", "0") or 0)
    except ValueError:
        return
    if not pid:
        return

    def loop():
        while pid_alive(pid):
            time.sleep(interval)
        on_gone()

    threading.Thread(target=loop, name="riddim-shell-watch", daemon=True).start()
