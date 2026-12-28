use crate::db::{self, DistractionRule, WorkspaceProfile};
use crate::win_inspect::{self, CapturedWindow};
use chrono::Utc;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FocusSnapshot {
    pub status: String,     // "idle" | "focus" | "paused"
    pub guard_mode: String, // "soft" | "hard"
    pub target_min: i64,
    pub remaining_sec: i64,
    pub profile_name: String,
    pub distractions_blocked: i64,
    pub started_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveStatus {
    pub focus: FocusSnapshot,
    pub current_app: String,
    pub current_title: String,
    pub current_category: String,
    pub is_idle: bool,
    pub active_workspaces: Vec<String>,
    pub open_window_count: usize,
    pub open_apps: Vec<String>,
    pub app_deltas: HashMap<String, i64>,
    pub ws_deltas: HashMap<String, i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FocusNudgeEvent {
    pub app_name: String,
    pub title: String,
    pub mode: String,
    pub minimized: bool,
    pub count: i64,
}

pub struct RuntimeState {
    pub focus: FocusSnapshot,
    pub current_app: String,
    pub current_title: String,
    pub current_category: String,
    pub is_idle: bool,
    pub active_workspaces: Vec<String>,
    pub open_window_count: usize,
    pub open_apps: Vec<String>,
    pub app_deltas: HashMap<String, i64>,
    pub ws_deltas: HashMap<String, i64>,
    pub last_nudge_ts: i64,
}

impl Default for RuntimeState {
    fn default() -> Self {
        Self {
            focus: FocusSnapshot {
                status: "idle".to_string(),
                guard_mode: "hard".to_string(),
                target_min: 25,
                remaining_sec: 25 * 60,
                profile_name: "Deep Work".to_string(),
                distractions_blocked: 0,
                started_at: 0,
            },
            current_app: String::new(),
            current_title: String::new(),
            current_category: "other".to_string(),
            is_idle: false,
            active_workspaces: Vec::new(),
            open_window_count: 0,
            open_apps: Vec::new(),
            app_deltas: HashMap::new(),
            ws_deltas: HashMap::new(),
            last_nudge_ts: 0,
        }
    }
}

pub fn classify_window(app_name: &str, title: &str, rules: &[DistractionRule]) -> &'static str {
    let app_l = app_name.to_lowercase();
    let title_l = title.to_lowercase();

    // Never classify PulseDock itself as a distraction
    if app_l.contains("pulsedock") || app_l.contains("pulse-dock") {
        return "other";
    }

    for r in rules {
        if !r.enabled {
            continue;
        }
        let pat = r.pattern.trim().to_lowercase();
        if !pat.is_empty() && (app_l.contains(&pat) || title_l.contains(&pat)) {
            return "distraction";
        }
    }

    const STUDY_APPS: &[&str] = &[
        "obsidian",
        "anki",
        "acrobat",
        "sumatrapdf",
        "foxit",
        "notion",
    ];
    if STUDY_APPS.iter().any(|k| app_l.contains(k)) {
        return "study";
    }

    const STUDY_TITLES: &[&str] = &[
        "canvas",
        ".pdf",
        "lecture",
        "lab sheet",
        "docs",
    ];
    if STUDY_TITLES.iter().any(|k| title_l.contains(k)) {
        return "study";
    }

    const CODE_APPS: &[&str] = &[
        "code.exe",
        "cursor.exe",
        "antigravity",
        "windowsterminal",
        "powershell",
        "pwsh",
        "cmd.exe",
        "devenv.exe",
        "rider",
        "rustrover",
        "sqlite",
    ];
    if CODE_APPS.iter().any(|k| app_l.contains(k))
        || title_l.contains("armlite")
        || title_l.contains("visual studio")
    {
        return "code";
    }

    "other"
}

fn is_browser_app(app_name: &str) -> bool {
    let a = app_name.to_lowercase();
    ["msedge", "chrome", "firefox", "brave", "opera", "arc"]
        .iter()
        .any(|b| a.contains(b))
}

fn title_matches_saved(open_title: &str, saved_title: &str) -> bool {
    let ot = open_title.trim().to_lowercase();
    let st = saved_title.trim().to_lowercase();
    if ot.is_empty() || st.is_empty() {
        return false;
    }
    if ot == st || ot.contains(&st) || st.contains(&ot) {
        return true;
    }
    // Compare primary page/tab segment before " - " (e.g. "Canvas - Microsoft Edge")
    let o_seg = ot.split(" - ").next().unwrap_or("").trim();
    let s_seg = st.split(" - ").next().unwrap_or("").trim();
    o_seg.len() >= 4 && s_seg.len() >= 4 && (o_seg.contains(s_seg) || s_seg.contains(o_seg))
}

/// Returns `(profile_id, profile_name)` for every workspace that has at least 1 matching
/// window or tab currently open on screen.
pub fn match_active_workspaces(
    open_windows: &[CapturedWindow],
    profiles: &[WorkspaceProfile],
) -> Vec<(String, String)> {
    let mut matched = Vec::new();
    for p in profiles {
        let mut hit = false;

        // 1. Direct match against saved snapshot windows
        for sw in &p.windows {
            let sw_app = sw.app_name.trim().to_lowercase();
            let sw_is_browser = is_browser_app(&sw_app);
            if open_windows.iter().any(|ow| {
                let ow_app = ow.app_name.trim().to_lowercase();
                if ow_app != sw_app && !ow.exe_path.eq_ignore_ascii_case(&sw.exe_path) {
                    return false;
                }
                if sw_is_browser {
                    title_matches_saved(&ow.title, &sw.title)
                } else {
                    true
                }
            }) {
                hit = true;
                break;
            }
        }

        // 2. Fallback match for folder/target-based profiles (e.g. backend-api, docs)
        if !hit {
            let first_token = p
                .name
                .split(|c: char| !c.is_ascii_alphanumeric())
                .next()
                .unwrap_or("")
                .to_lowercase();
            let has_course_code = first_token.len() >= 5 && first_token.chars().any(|c| c.is_ascii_digit());

            for ow in open_windows {
                let ot = ow.title.to_lowercase();
                if has_course_code && ot.contains(&first_token) {
                    hit = true;
                    break;
                }
                for target in &p.targets {
                    if let Some(base) = Path::new(target).file_name().map(|n| n.to_string_lossy().to_lowercase()) {
                        if base.len() >= 4 && ot.contains(&base) {
                            hit = true;
                            break;
                        }
                    }
                }
                if hit {
                    break;
                }
            }
        }

        if hit {
            matched.push((p.id.clone(), p.name.clone()));
        }
    }
    matched
}

pub fn spawn_daemon(
    app: AppHandle,
    db: Arc<Mutex<Connection>>,
    runtime: Arc<Mutex<RuntimeState>>,
) {
    std::thread::spawn(move || {
        // Buffers flushed every 10s to minimize SQLite writes
        let mut app_buf: HashMap<(String, String), (i64, i64, String)> = HashMap::new();
        let mut ws_buf: HashMap<(String, String), (i64, i64)> = HashMap::new();
        let mut tick_count: u64 = 0;

        loop {
            std::thread::sleep(Duration::from_secs(1));
            tick_count += 1;
            let now = Utc::now().timestamp();
            let is_idle = win_inspect::get_idle_seconds() > 120;

            let (rules, profiles) = db
                .lock()
                .ok()
                .map(|c| {
                    (
                        db::list_rules(&c).unwrap_or_default(),
                        db::list_profiles(&c).unwrap_or_default(),
                    )
                })
                .unwrap_or_default();

            let fg = if is_idle {
                None
            } else {
                win_inspect::get_foreground_window_info()
            };

            let open_windows = if is_idle {
                Vec::new()
            } else {
                win_inspect::enumerate_open_windows()
            };

            let mut completed_payload: Option<(i64, i64, i64, String, String, i64)> = None;
            let mut nudge_payload: Option<FocusNudgeEvent> = None;
            let mut live_snapshot: Option<LiveStatus> = None;

            if !is_idle {
                // Multi-window telemetry: deduplicate by (app_name_lower, category) per second
                let mut seen_apps: HashSet<(String, String)> = HashSet::new();
                for ow in &open_windows {
                    let cat = classify_window(&ow.app_name, &ow.title, &rules);
                    let key = (ow.app_name.to_lowercase(), cat.to_string());
                    if seen_apps.insert(key.clone()) {
                        let entry = app_buf
                            .entry(key)
                            .or_insert_with(|| (now, 0, ow.title.clone()));
                        entry.1 += 1;
                        entry.2 = ow.title.clone();
                    }
                }

                // Attribute time to every matching workspace
                let matched_ws = match_active_workspaces(&open_windows, &profiles);
                for (pid, pname) in &matched_ws {
                    let entry = ws_buf
                        .entry((pid.clone(), pname.clone()))
                        .or_insert((now, 0));
                    entry.1 += 1;
                }

                if let Ok(mut rt) = runtime.lock() {
                    rt.is_idle = false;
                    rt.open_window_count = open_windows.len();
                    rt.active_workspaces = matched_ws.into_iter().map(|(_, n)| n).collect();
                    let mut uniq_apps: Vec<String> =
                        seen_apps.iter().map(|(a, _)| a.clone()).collect();
                    uniq_apps.sort();
                    uniq_apps.dedup();
                    rt.open_apps = uniq_apps;

                    if let Some(ref info) = fg {
                        let cat = classify_window(&info.app_name, &info.title, &rules);
                        rt.current_app = info.app_name.clone();
                        rt.current_title = info.title.clone();
                        rt.current_category = cat.to_string();

                        // Focus Guard still monitors the foreground window so it only minimizes active distractions
                        if rt.focus.status == "focus"
                            && cat == "distraction"
                            && now - rt.last_nudge_ts >= 8
                        {
                            rt.last_nudge_ts = now;
                            rt.focus.distractions_blocked += 1;
                            let is_hard = rt.focus.guard_mode == "hard";
                            if is_hard {
                                win_inspect::minimize_window(info.hwnd);
                            }
                            nudge_payload = Some(FocusNudgeEvent {
                                app_name: info.app_name.clone(),
                                title: info.title.clone(),
                                mode: rt.focus.guard_mode.clone(),
                                minimized: is_hard,
                                count: rt.focus.distractions_blocked,
                            });
                        }
                    }
                }
            } else if let Ok(mut rt) = runtime.lock() {
                rt.is_idle = true;
                rt.open_window_count = 0;
                rt.active_workspaces.clear();
                rt.open_apps.clear();
            }

            // Flush accumulated buffers every 5s (or when entering idle)
            if tick_count % 5 == 0 || (is_idle && (!app_buf.is_empty() || !ws_buf.is_empty())) {
                if let Ok(conn) = db.lock() {
                    for ((app_l, cat), (ts, dur, title)) in app_buf.drain() {
                        let _ = db::record_activity(&conn, ts, dur, &app_l, &title, &cat);
                    }
                    for ((pid, pname), (ts, dur)) in ws_buf.drain() {
                        let _ = db::record_workspace_time(&conn, ts, dur, &pid, &pname);
                    }
                }
            }

            // Build realtime unflushed deltas for smooth 1s widget ticking
            let mut cur_app_deltas: HashMap<String, i64> = HashMap::new();
            for ((app_l, _), (_, dur, _)) in &app_buf {
                *cur_app_deltas.entry(app_l.clone()).or_insert(0) += *dur;
            }
            let mut cur_ws_deltas: HashMap<String, i64> = HashMap::new();
            for ((pid, _), (_, dur)) in &ws_buf {
                *cur_ws_deltas.entry(pid.clone()).or_insert(0) += *dur;
            }

            if let Ok(mut rt) = runtime.lock() {
                rt.app_deltas = cur_app_deltas;
                rt.ws_deltas = cur_ws_deltas;
                if rt.focus.status == "focus" {
                    if rt.focus.remaining_sec > 1 {
                        rt.focus.remaining_sec -= 1;
                    } else {
                        completed_payload = Some((
                            rt.focus.started_at,
                            now,
                            rt.focus.target_min,
                            rt.focus.guard_mode.clone(),
                            rt.focus.profile_name.clone(),
                            rt.focus.distractions_blocked,
                        ));
                        rt.focus.status = "idle".to_string();
                        rt.focus.remaining_sec = rt.focus.target_min * 60;
                        rt.focus.distractions_blocked = 0;
                    }
                }

                live_snapshot = Some(LiveStatus {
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
                });
            }

            if let Some((st, en, target, mode, prof, blocked)) = completed_payload {
                if let Ok(conn) = db.lock() {
                    let _ = db::record_focus_session(&conn, st, en, target, &mode, &prof, blocked);
                }
                let _ = app.emit("focus-complete", target);
            }

            if let Some(nudge) = nudge_payload {
                let _ = app.emit("focus-nudge", nudge);
            }

            if let Some(snap) = live_snapshot {
                let _ = app.emit("live-status", snap);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_rules() -> Vec<DistractionRule> {
        vec![
            DistractionRule {
                id: 1,
                pattern: "youtube".to_string(),
                enabled: true,
            },
            DistractionRule {
                id: 2,
                pattern: "discord".to_string(),
                enabled: false,
            },
        ]
    }

    fn make_win(app: &str, title: &str) -> CapturedWindow {
        CapturedWindow {
            app_name: app.to_string(),
            exe_path: format!("C:\\Apps\\{app}"),
            title: title.to_string(),
            x: 0,
            y: 0,
            width: 800,
            height: 600,
            maximized: false,
            screen_x: 0,
            screen_y: 0,
            screen_width: 800,
            screen_height: 600,
            z_order: 0,
        }
    }

    #[test]
    fn classifies_windows_accurately() {
        let rules = sample_rules();
        assert_eq!(
            classify_window("msedge.exe", "Funny Cat - YouTube", &rules),
            "distraction"
        );
        assert_eq!(classify_window("Discord.exe", "General", &rules), "other");
        assert_eq!(
            classify_window("pulse-dock.exe", "YouTube Rule Editor", &rules),
            "other"
        );
        assert_eq!(
            classify_window("Obsidian.exe", "Architecture Notes", &rules),
            "study"
        );
        assert_eq!(
            classify_window("msedge.exe", "Lecture W04.pdf", &rules),
            "study"
        );
        assert_eq!(
            classify_window("Code.exe", "lib.rs - pulse-dock", &rules),
            "code"
        );
    }

    #[test]
    fn matches_workspaces_across_multiple_open_windows() {
        let profiles = vec![
            WorkspaceProfile {
                id: "backend-api".to_string(),
                name: "Backend API".to_string(),
                badge_color: "amber".to_string(),
                auto_focus_min: 50,
                targets: vec![r"C:\Work\backend-api".to_string()],
                windows: vec![],
            },
            WorkspaceProfile {
                id: "web-study".to_string(),
                name: "Research Tab".to_string(),
                badge_color: "blue".to_string(),
                auto_focus_min: 25,
                targets: vec![],
                windows: vec![make_win("msedge.exe", "Canvas Dashboard - Microsoft Edge")],
            },
        ];

        // Unrelated YouTube tab should NOT match "Research Tab", while Backend API matches by target folder
        let open = vec![
            make_win("msedge.exe", "YouTube - Microsoft Edge"),
            make_win("Code.exe", "server.rs - backend-api"),
        ];
        let matched = match_active_workspaces(&open, &profiles);
        assert_eq!(matched.len(), 1);
        assert_eq!(matched[0].0, "backend-api");

        // Now Canvas tab is open alongside YouTube — both match!
        let open2 = vec![
            make_win("msedge.exe", "Canvas Dashboard - Personal - Microsoft Edge"),
            make_win("Code.exe", "server.rs - backend-api"),
        ];
        let matched2 = match_active_workspaces(&open2, &profiles);
        assert_eq!(matched2.len(), 2);
    }
}
