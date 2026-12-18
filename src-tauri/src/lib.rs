//! Riddim desktop shell.
//!
//! * Frameless window (custom title bar in the web UI).
//! * Starts the Flask backend when Riddim opens and stops it on Quit.
//!   Release: the PyInstaller build bundled under `resources/backend/`.
//!   Debug: `python backend/app.py` from the repo (or set RIDDIM_PYTHON).
//! * Close (X) quits, stopping the backend too. Optional setting: X hides to
//!   the tray and music keeps playing; Quit then lives in the tray.
//! * Starts with Windows (minimised to the tray) by default; switchable later
//!   in Settings via the autostart plugin.
//! * Media keys and the Windows media overlay come from WebView2's
//!   MediaSession support, driven by the web UI.

use std::net::TcpStream;
use std::process::{Child, Command};
use std::sync::Mutex;
use std::time::Duration;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, WindowEvent};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

const BACKEND_PORT: u16 = 5178;
const HIDDEN_FLAG: &str = "--hidden";

struct Backend(Mutex<Option<Child>>);

fn backend_running() -> bool {
    TcpStream::connect_timeout(&([127, 0, 0, 1], BACKEND_PORT).into(), Duration::from_millis(300)).is_ok()
}

fn spawn_backend(app: &AppHandle) -> Option<Child> {
    if backend_running() {
        // Already up (e.g. started by hand in dev): the backend refuses a second copy anyway.
        return None;
    }
    let mut cmd = if cfg!(debug_assertions) {
        let python = std::env::var("RIDDIM_PYTHON").unwrap_or_else(|_| {
            if cfg!(windows) { "python".into() } else { "python3".into() }
        });
        let repo = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let mut c = Command::new(python);
        c.arg(repo.join("backend").join("app.py")).current_dir(repo.join("backend"));
        c
    } else {
        let dir = app.path().resource_dir().ok()?.join("backend");
        let exe = if cfg!(windows) { "riddim-backend.exe" } else { "riddim-backend" };
        let mut c = Command::new(dir.join(exe));
        c.current_dir(&dir);
        c
    };
    cmd.env("YTM_BACKEND_PORT", BACKEND_PORT.to_string());
    // Lets the backend leave with the shell even after it restarted itself to update.
    cmd.env("RIDDIM_SHELL_PID", std::process::id().to_string());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    match cmd.spawn() {
        Ok(child) => Some(child),
        Err(err) => {
            eprintln!("Riddim: could not start the backend: {err}");
            None
        }
    }
}

fn stop_backend(app: &AppHandle) {
    if let Some(state) = app.try_state::<Backend>() {
        if let Some(mut child) = state.0.lock().unwrap().take() {
            // Kill the whole tree, not just the direct child: a venv python.exe
            // is a launcher that runs the real interpreter as its own child,
            // and the backend starts helpers (tunnel, Chrome login). Killing
            // only the top process left those running after Quit.
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                const CREATE_NO_WINDOW: u32 = 0x0800_0000;
                let _ = Command::new("taskkill")
                    .args(["/PID", &child.id().to_string(), "/T", "/F"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .status();
            }
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

// X quits unless Settings › Window › "Keep playing in the tray" is on.
static CLOSE_TO_TRAY: AtomicBool = AtomicBool::new(false);

/// Settings › Window › "Keep playing in the tray when closed".
#[tauri::command]
fn set_close_to_tray(enabled: bool) {
    CLOSE_TO_TRAY.store(enabled, Ordering::Relaxed);
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![HIDDEN_FLAG])))
        .invoke_handler(tauri::generate_handler![set_close_to_tray])
        .setup(|app| {
            let handle = app.handle().clone();
            app.manage(Backend(Mutex::new(spawn_backend(&handle))));

            // Start with Windows by default, once. Settings can turn it off later.
            // Only for an installed (release) build: a dev build started at
            // sign-in has no dev server to load, so it would sit broken in the
            // tray and hold the single-instance lock. Undo any dev entry made
            // by earlier versions.
            let first_run_marker = app.path().app_config_dir()?.join(".autostart-set-release");
            if cfg!(debug_assertions) {
                let _ = app.autolaunch().disable();
            } else if !first_run_marker.exists() {
                let _ = app.autolaunch().enable();
                let _ = std::fs::create_dir_all(first_run_marker.parent().unwrap());
                let _ = std::fs::write(&first_run_marker, b"1");
            }

            // Launched by Windows at sign-in: stay in the tray.
            if std::env::args().any(|a| a == HIDDEN_FLAG) {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }

            let play = MenuItem::with_id(app, "playpause", "Play / pause", true, None::<&str>)?;
            let next = MenuItem::with_id(app, "next", "Next", true, None::<&str>)?;
            let prev = MenuItem::with_id(app, "previous", "Previous", true, None::<&str>)?;
            let open = MenuItem::with_id(app, "open", "Open Riddim", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Riddim", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let menu = Menu::with_items(app, &[&play, &next, &prev, &sep, &open, &sep2, &quit])?;

            TrayIconBuilder::with_id("riddim")
                .icon(app.default_window_icon().cloned().expect("app icon"))
                .tooltip("Riddim")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "playpause" | "next" | "previous" => {
                        let _ = app.emit("tray-command", event.id().as_ref());
                    }
                    "open" => show_main(app),
                    "quit" => {
                        stop_backend(app);
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        show_main(tray.app_handle());
                    }
                })
                .build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // X quits Riddim (and its backend). With Settings › Window ›
            // "Keep playing in the tray" on, X hides to the tray instead.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                if CLOSE_TO_TRAY.load(Ordering::Relaxed) {
                    let _ = window.hide();
                } else {
                    window.app_handle().exit(0);
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Riddim")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                stop_backend(app);
            }
        });
}
