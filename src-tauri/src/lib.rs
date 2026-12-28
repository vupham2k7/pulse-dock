mod db;
mod ports;
mod profiles;
mod startup;
mod telemetry;
mod win_inspect;

use chrono::Utc;
use db::{DistractionRule, TelemetrySummary, WorkspaceProfile};
use ports::PortEntry;
use rusqlite::Connection;
use std::sync::{Arc, Mutex};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use telemetry::{LiveStatus, RuntimeState};
use win_inspect::{CaptureSession, CapturedWindow};

pub struct SharedState {
    pub db: Arc<Mutex<Connection>>,
    pub runtime: Arc<Mutex<RuntimeState>>,
    pub capture_session: Arc<Mutex<CaptureSession>>,
}

#[cfg(target_os = "windows")]
fn apply_native_backdrop(window: &WebviewWindow, is_dark: bool) {
    let _ = window_vibrancy::clear_mica(window);
    let _ = window_vibrancy::clear_acrylic(window);
    if window_vibrancy::apply_mica(window, Some(is_dark)).is_err() {
        let tint = if is_dark {
            Some((30, 30, 34, 210))
        } else {
            Some((246, 245, 244, 215))
        };
        let _ = window_vibrancy::apply_acrylic(window, tint);
    }
}

#[cfg(not(target_os = "windows"))]
fn apply_native_backdrop(_window: &WebviewWindow, _is_dark: bool) {}

#[tauri::command]
fn set_window_theme(window: WebviewWindow, dark: bool) {
    apply_native_backdrop(&window, dark);
}

#[tauri::command]
fn get_live_status(state: State<'_, SharedState>) -> LiveStatus {
    let rt = state.runtime.lock().unwrap();
    LiveStatus {
        focus: rt.focus.clone(),
        current_app: rt.current_app.clone(),
        current_title: rt.current_title.clone(),
        current_category: rt.current_category.clone(),
        is_idle: rt.is_idle,
        active_workspaces: rt.active_workspaces.clone(),
        open_window_count: rt.open_window_count,
        open_apps: rt.open_apps.clone(),
        app_deltas: rt.app_deltas.clone(),
        ws_deltas: rt.ws_deltas.clone(),
    }
}

#[tauri::command]
fn start_focus(
    state: State<'_, SharedState>,
    minutes: i64,
    mode: String,
    profile_name: String,
) -> LiveStatus {
    let mins = minutes.clamp(1, 180);
    let clean_mode = if mode == "soft" { "soft" } else { "hard" }.to_string();
    let mut rt = state.runtime.lock().unwrap();
    rt.focus.status = "focus".to_string();
    rt.focus.guard_mode = clean_mode;
    rt.focus.target_min = mins;
    rt.focus.remaining_sec = mins * 60;
    rt.focus.profile_name = if profile_name.trim().is_empty() {
        "Deep Work".to_string()
    } else {
        profile_name.trim().to_string()
    };
    rt.focus.distractions_blocked = 0;
    rt.focus.started_at = Utc::now().timestamp();
    LiveStatus {
        focus: rt.focus.clone(),
        current_app: rt.current_app.clone(),
        current_title: rt.current_title.clone(),
        current_category: rt.current_category.clone(),
        is_idle: rt.is_idle,
        active_workspaces: rt.active_workspaces.clone(),
        open_window_count: rt.open_window_count,
        open_apps: rt.open_apps.clone(),
        app_deltas: rt.app_deltas.clone(),
        ws_deltas: rt.ws_deltas.clone(),
    }
}

#[tauri::command]
fn pause_focus(state: State<'_, SharedState>) {
    if let Ok(mut rt) = state.runtime.lock() {
        if rt.focus.status == "focus" {
            rt.focus.status = "paused".to_string();
        }
    }
}

#[tauri::command]
fn resume_focus(state: State<'_, SharedState>) {
    if let Ok(mut rt) = state.runtime.lock() {
        if rt.focus.status == "paused" {
            rt.focus.status = "focus".to_string();
        }
    }
}

#[tauri::command]
fn stop_focus(state: State<'_, SharedState>) {
    if let Ok(mut rt) = state.runtime.lock() {
        rt.focus.status = "idle".to_string();
        rt.focus.remaining_sec = rt.focus.target_min * 60;
        rt.focus.distractions_blocked = 0;
    }
}

#[tauri::command]
fn set_guard_mode(state: State<'_, SharedState>, mode: String) {
    if let Ok(mut rt) = state.runtime.lock() {
        rt.focus.guard_mode = if mode == "soft" { "soft" } else { "hard" }.to_string();
    }
}

#[tauri::command]
fn get_telemetry(state: State<'_, SharedState>, days: i64) -> Result<TelemetrySummary, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    db::get_telemetry_summary(&conn, days).map_err(|e| e.to_string())
}

#[tauri::command]
fn export_telemetry_md(state: State<'_, SharedState>, days: i64) -> Result<String, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    db::export_weekly_markdown(&conn, days).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_ports() -> Vec<PortEntry> {
    ports::list_listening_ports()
}

#[tauri::command]
fn kill_port(pid: u32) -> Result<(), String> {
    ports::kill_port_process(pid)
}

#[tauri::command]
fn open_port(port: u16) -> Result<(), String> {
    ports::open_port_url(port)
}

#[tauri::command]
fn list_profiles(state: State<'_, SharedState>) -> Result<Vec<WorkspaceProfile>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    db::list_profiles(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_profile(
    state: State<'_, SharedState>,
    profile: WorkspaceProfile,
) -> Result<Vec<WorkspaceProfile>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    db::save_profile_row(&conn, &profile).map_err(|e| e.to_string())?;
    db::list_profiles(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_profile(
    state: State<'_, SharedState>,
    id: String,
) -> Result<Vec<WorkspaceProfile>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    db::delete_profile(&conn, &id).map_err(|e| e.to_string())?;
    db::list_profiles(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn launch_profile(state: State<'_, SharedState>, id: String) -> Result<usize, String> {
    let profile = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        db::list_profiles(&conn)
            .map_err(|e| e.to_string())?
            .into_iter()
            .find(|p| p.id == id)
            .ok_or_else(|| "Profile not found".to_string())?
    };

    let mut launched = 0usize;
    for target in &profile.targets {
        if !target.trim().is_empty() {
            profiles::open_target(target)?;
            launched += 1;
        }
    }

    if !profile.windows.is_empty() {
        launched += profile.windows.len();
        profiles::restore_captured_windows(profile.windows);
    }

    if profile.auto_focus_min > 0 {
        if let Ok(mut rt) = state.runtime.lock() {
            rt.focus.status = "focus".to_string();
            rt.focus.target_min = profile.auto_focus_min.clamp(1, 180);
            rt.focus.remaining_sec = rt.focus.target_min * 60;
            rt.focus.profile_name = profile.name.clone();
            rt.focus.distractions_blocked = 0;
            rt.focus.started_at = Utc::now().timestamp();
        }
    }

    Ok(launched)
}

#[tauri::command]
fn list_rules(state: State<'_, SharedState>) -> Result<Vec<DistractionRule>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    db::list_rules(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn add_rule(
    state: State<'_, SharedState>,
    pattern: String,
) -> Result<Vec<DistractionRule>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    db::add_rule(&conn, &pattern).map_err(|e| e.to_string())?;
    db::list_rules(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_rule(
    state: State<'_, SharedState>,
    id: i64,
    enabled: bool,
) -> Result<Vec<DistractionRule>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    db::toggle_rule(&conn, id, enabled).map_err(|e| e.to_string())?;
    db::list_rules(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_rule(state: State<'_, SharedState>, id: i64) -> Result<Vec<DistractionRule>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    db::delete_rule(&conn, id).map_err(|e| e.to_string())?;
    db::list_rules(&conn).map_err(|e| e.to_string())
}

pub fn open_capture_overlay(app: &AppHandle) -> Result<(), String> {
    let session = win_inspect::capture_desktop_session();
    if let Some(shared) = app.try_state::<SharedState>() {
        if let Ok(mut guard) = shared.capture_session.lock() {
            *guard = session.clone();
        }
    }

    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.set_position(PhysicalPosition::new(session.virtual_x, session.virtual_y));
        let _ = win.set_size(PhysicalSize::new(
            session.virtual_width.max(800) as u32,
            session.virtual_height.max(600) as u32,
        ));
        let _ = win.show();
        let _ = win.set_focus();
        let _ = win.emit("overlay-session", session);
        return Ok(());
    }

    let win = WebviewWindowBuilder::new(
        app,
        "overlay",
        WebviewUrl::App("index.html?view=overlay".into()),
    )
    .title("PulseDock Capture Overlay")
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .shadow(false)
    .position(session.virtual_x as f64, session.virtual_y as f64)
    .inner_size(
        session.virtual_width.max(800) as f64,
        session.virtual_height.max(600) as f64,
    )
    .build()
    .map_err(|e| format!("Failed to create capture overlay: {e}"))?;

    let _ = win.set_position(PhysicalPosition::new(session.virtual_x, session.virtual_y));
    let _ = win.set_size(PhysicalSize::new(
        session.virtual_width.max(800) as u32,
        session.virtual_height.max(600) as u32,
    ));
    let _ = win.show();
    let _ = win.set_focus();
    Ok(())
}

#[tauri::command]
fn open_capture_overlay_cmd(app: AppHandle) -> Result<(), String> {
    open_capture_overlay(&app)
}

#[tauri::command]
fn get_capture_session(state: State<'_, SharedState>) -> CaptureSession {
    state
        .capture_session
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default()
}

#[tauri::command]
fn refresh_capture_session(state: State<'_, SharedState>) -> CaptureSession {
    let session = win_inspect::capture_desktop_session();
    if let Ok(mut guard) = state.capture_session.lock() {
        *guard = session.clone();
    }
    session
}

#[tauri::command]
fn close_capture_overlay(app: AppHandle) {
    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.hide();
    }
}

pub fn toggle_desktop_widget(app: &AppHandle) -> Result<bool, String> {
    if let Some(win) = app.get_webview_window("widget") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
            return Ok(false);
        }
        let _ = win.show();
        let _ = win.set_focus();
        return Ok(true);
    }

    let win = WebviewWindowBuilder::new(
        app,
        "widget",
        WebviewUrl::App("index.html?view=widget".into()),
    )
    .title("PulseDock Widget")
    .decorations(false)
    .transparent(true)
    .skip_taskbar(true)
    .resizable(false)
    .shadow(false)
    .inner_size(324.0, 396.0)
    .build()
    .map_err(|e| format!("Failed to create desktop widget: {e}"))?;

    // Position neatly in top-right area of primary monitor
    if let Ok(Some(monitor)) = win.primary_monitor() {
        let size = monitor.size();
        let scale = monitor.scale_factor();
        let x = ((size.width as f64) / scale) - 340.0;
        let _ = win.set_position(tauri::LogicalPosition::new(x.max(24.0), 48.0));
    }

    let _ = win.show();
    Ok(true)
}

#[tauri::command]
fn toggle_desktop_widget_cmd(app: AppHandle) -> Result<bool, String> {
    toggle_desktop_widget(&app)
}

#[tauri::command]
fn set_widget_pinned(app: AppHandle, pinned: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("widget") {
        win.set_always_on_top(pinned)
            .map_err(|e| format!("Failed to pin widget: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn save_captured_workspace(
    app: AppHandle,
    state: State<'_, SharedState>,
    target_profile_id: Option<String>,
    new_name: Option<String>,
    auto_focus_min: i64,
    windows: Vec<CapturedWindow>,
) -> Result<WorkspaceProfile, String> {
    let saved = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        let profile = if let Some(existing_id) =
            target_profile_id.filter(|s| !s.trim().is_empty())
        {
            let mut existing = db::list_profiles(&conn)
                .map_err(|e| e.to_string())?
                .into_iter()
                .find(|p| p.id == existing_id)
                .ok_or_else(|| "Selected workspace not found".to_string())?;
            existing.windows = windows;
            existing
        } else {
            let trimmed = new_name.unwrap_or_default().trim().to_string();
            if trimmed.is_empty() {
                return Err("Workspace name is required".to_string());
            }
            let slug = trimmed
                .to_lowercase()
                .chars()
                .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
                .collect::<String>();
            WorkspaceProfile {
                id: format!("{}-{}", slug.trim_matches('-'), Utc::now().timestamp_millis()),
                name: trimmed,
                badge_color: "mint".to_string(),
                auto_focus_min: auto_focus_min.clamp(0, 180),
                targets: Vec::new(),
                windows,
            }
        };
        db::save_profile_row(&conn, &profile).map_err(|e| e.to_string())?;
        profile
    };

    let _ = app.emit("profiles-updated", ());
    Ok(saved)
}

#[tauri::command]
fn capture_open_windows() -> Vec<CapturedWindow> {
    win_inspect::enumerate_open_windows()
}

#[tauri::command]
fn get_autostart() -> bool {
    startup::is_autostart_enabled()
}

#[tauri::command]
fn set_autostart(enabled: bool) -> Result<bool, String> {
    startup::set_autostart(enabled)
}

#[tauri::command]
fn get_widget_autopen(state: State<'_, SharedState>) -> bool {
    state
        .db
        .lock()
        .map(|c| db::get_setting_bool(&c, "widget_autopen", false))
        .unwrap_or(false)
}

#[tauri::command]
fn set_widget_autopen(state: State<'_, SharedState>, enabled: bool) -> Result<bool, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    db::set_setting_bool(&conn, "widget_autopen", enabled).map_err(|e| e.to_string())?;
    Ok(enabled)
}

fn show_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let db_path = dirs::config_dir()
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join("dev.pulsedock.app")
        .join("pulsedock.db");

    let conn = db::init_db(&db_path).expect("failed to initialize PulseDock SQLite database");
    let db_arc = Arc::new(Mutex::new(conn));
    let runtime_arc = Arc::new(Mutex::new(RuntimeState::default()));

    let shared = SharedState {
        db: db_arc.clone(),
        runtime: runtime_arc.clone(),
        capture_session: Arc::new(Mutex::new(CaptureSession::default())),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(shared)
        .setup(move |app| {
            let start_minimized = std::env::args().any(|a| a == "--minimized");
            if let Some(win) = app.get_webview_window("main") {
                apply_native_backdrop(&win, true);
                if start_minimized {
                    let _ = win.hide();
                }
            }

            // System Tray setup
            let show_item = MenuItem::with_id(app, "show", "Show PulseDock", true, None::<&str>)?;
            let capture_item = MenuItem::with_id(
                app,
                "capture",
                "Capture Windows (Ctrl+Alt+S)",
                true,
                None::<&str>,
            )?;
            let widget_item =
                MenuItem::with_id(app, "widget", "Toggle Desktop Widget", true, None::<&str>)?;
            let start25_item =
                MenuItem::with_id(app, "start_25", "Start 25m Focus", true, None::<&str>)?;
            let stop_item = MenuItem::with_id(app, "stop_focus", "Stop Focus", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[
                    &show_item,
                    &widget_item,
                    &capture_item,
                    &start25_item,
                    &stop_item,
                    &quit_item,
                ],
            )?;

            let rt_menu = runtime_arc.clone();
            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("PulseDock — Focus & Dev Dock")
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "show" => show_main_window(app),
                    "widget" => {
                        let _ = toggle_desktop_widget(app);
                    }
                    "capture" => {
                        let _ = open_capture_overlay(app);
                    }
                    "start_25" => {
                        if let Ok(mut rt) = rt_menu.lock() {
                            rt.focus.status = "focus".to_string();
                            rt.focus.target_min = 25;
                            rt.focus.remaining_sec = 25 * 60;
                            rt.focus.distractions_blocked = 0;
                            rt.focus.started_at = Utc::now().timestamp();
                        }
                    }
                    "stop_focus" => {
                        if let Ok(mut rt) = rt_menu.lock() {
                            rt.focus.status = "idle".to_string();
                            rt.focus.remaining_sec = rt.focus.target_min * 60;
                            rt.focus.distractions_blocked = 0;
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app)?;

            // Start 1s background telemetry + focus guard daemon
            telemetry::spawn_daemon(app.handle().clone(), db_arc.clone(), runtime_arc.clone());

            // Register global hotkey Ctrl+Alt+S to capture open windows into a workspace
            win_inspect::spawn_global_hotkey_listener(app.handle().clone());

            // Auto-open compact desktop widget on startup if enabled
            let should_open_widget = db_arc
                .lock()
                .map(|c| db::get_setting_bool(&c, "widget_autopen", false))
                .unwrap_or(false);
            if should_open_widget {
                let _ = toggle_desktop_widget(app.handle());
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            set_window_theme,
            get_live_status,
            start_focus,
            pause_focus,
            resume_focus,
            stop_focus,
            set_guard_mode,
            get_telemetry,
            export_telemetry_md,
            list_ports,
            kill_port,
            open_port,
            list_profiles,
            save_profile,
            delete_profile,
            launch_profile,
            list_rules,
            add_rule,
            toggle_rule,
            delete_rule,
            capture_open_windows,
            open_capture_overlay_cmd,
            get_capture_session,
            refresh_capture_session,
            close_capture_overlay,
            save_captured_workspace,
            toggle_desktop_widget_cmd,
            set_widget_pinned,
            get_autostart,
            set_autostart,
            get_widget_autopen,
            set_widget_autopen,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PulseDock");
}
