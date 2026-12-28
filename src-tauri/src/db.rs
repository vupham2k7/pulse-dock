use crate::win_inspect::CapturedWindow;
use chrono::{DateTime, Local, TimeZone, Utc};
use rusqlite::{params, Connection, Result as SqlResult};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DistractionRule {
    pub id: i64,
    pub pattern: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceProfile {
    pub id: String,
    pub name: String,
    pub badge_color: String,
    pub auto_focus_min: i64,
    pub targets: Vec<String>,
    #[serde(default)]
    pub windows: Vec<CapturedWindow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppBreakdown {
    pub app_name: String,
    pub category: String,
    pub seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DailyBucket {
    pub date: String,
    pub study_sec: i64,
    pub code_sec: i64,
    pub other_sec: i64,
    pub distraction_sec: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceBreakdown {
    pub profile_id: String,
    pub profile_name: String,
    pub badge_color: String,
    pub seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TelemetrySummary {
    pub days: i64,
    pub total_sec: i64,
    pub study_sec: i64,
    pub code_sec: i64,
    pub other_sec: i64,
    pub distraction_sec: i64,
    pub deep_work_sec: i64,
    pub focus_score: u32,
    pub sessions_count: i64,
    pub distractions_blocked: i64,
    pub top_apps: Vec<AppBreakdown>,
    pub workspaces: Vec<WorkspaceBreakdown>,
    pub daily: Vec<DailyBucket>,
}

pub fn init_db(path: &Path) -> SqlResult<Connection> {
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let conn = Connection::open(path)?;
    conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;")?;
    setup_schema_and_seed(&conn)?;
    Ok(conn)
}

#[cfg(test)]
pub fn init_memory_db() -> SqlResult<Connection> {
    let conn = Connection::open_in_memory()?;
    setup_schema_and_seed(&conn)?;
    Ok(conn)
}

fn setup_schema_and_seed(conn: &Connection) -> SqlResult<()> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS activity_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ts_start INTEGER NOT NULL,
            duration_sec INTEGER NOT NULL,
            app_name TEXT NOT NULL,
            window_title TEXT NOT NULL,
            category TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_activity_ts ON activity_logs(ts_start);

        CREATE TABLE IF NOT EXISTS focus_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            started_at INTEGER NOT NULL,
            ended_at INTEGER NOT NULL,
            target_min INTEGER NOT NULL,
            mode TEXT NOT NULL,
            profile_name TEXT NOT NULL,
            distractions_blocked INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS distraction_rules (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            pattern TEXT NOT NULL UNIQUE,
            enabled INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS workspace_profiles (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            badge_color TEXT NOT NULL,
            auto_focus_min INTEGER NOT NULL DEFAULT 0,
            targets_json TEXT NOT NULL DEFAULT '[]',
            windows_json TEXT NOT NULL DEFAULT '[]'
        );

        CREATE TABLE IF NOT EXISTS workspace_time_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ts_start INTEGER NOT NULL,
            duration_sec INTEGER NOT NULL,
            profile_id TEXT NOT NULL,
            profile_name TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_ws_time_ts ON workspace_time_logs(ts_start);

        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        "#,
    )?;

    // Seamless migration for existing DBs created before window snapshot support
    let _ = conn.execute(
        "ALTER TABLE workspace_profiles ADD COLUMN windows_json TEXT NOT NULL DEFAULT '[]'",
        [],
    );

    let rule_count: i64 =
        conn.query_row("SELECT COUNT(*) FROM distraction_rules", [], |r| r.get(0))?;
    if rule_count == 0 {
        let defaults = [
            "youtube",
            "facebook",
            "tiktok",
            "instagram",
            "reddit",
            "twitch",
            "netflix",
            "x.com",
            "discord",
        ];
        for pat in defaults {
            conn.execute(
                "INSERT OR IGNORE INTO distraction_rules (pattern, enabled) VALUES (?1, 1)",
                params![pat],
            )?;
        }
    }

    Ok(())
}

pub fn record_activity(
    conn: &Connection,
    ts_start: i64,
    duration_sec: i64,
    app_name: &str,
    window_title: &str,
    category: &str,
) -> SqlResult<()> {
    if duration_sec <= 0 {
        return Ok(());
    }
    conn.execute(
        "INSERT INTO activity_logs (ts_start, duration_sec, app_name, window_title, category) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![ts_start, duration_sec, app_name, window_title, category],
    )?;
    Ok(())
}

pub fn record_workspace_time(
    conn: &Connection,
    ts_start: i64,
    duration_sec: i64,
    profile_id: &str,
    profile_name: &str,
) -> SqlResult<()> {
    if duration_sec <= 0 {
        return Ok(());
    }
    conn.execute(
        "INSERT INTO workspace_time_logs (ts_start, duration_sec, profile_id, profile_name) VALUES (?1, ?2, ?3, ?4)",
        params![ts_start, duration_sec, profile_id, profile_name],
    )?;
    Ok(())
}

pub fn record_focus_session(
    conn: &Connection,
    started_at: i64,
    ended_at: i64,
    target_min: i64,
    mode: &str,
    profile_name: &str,
    distractions_blocked: i64,
) -> SqlResult<()> {
    conn.execute(
        "INSERT INTO focus_sessions (started_at, ended_at, target_min, mode, profile_name, distractions_blocked) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![started_at, ended_at, target_min, mode, profile_name, distractions_blocked],
    )?;
    Ok(())
}

pub fn list_rules(conn: &Connection) -> SqlResult<Vec<DistractionRule>> {
    let mut stmt =
        conn.prepare("SELECT id, pattern, enabled FROM distraction_rules ORDER BY pattern ASC")?;
    let rows = stmt.query_map([], |r| {
        Ok(DistractionRule {
            id: r.get(0)?,
            pattern: r.get(1)?,
            enabled: r.get::<_, i64>(2)? != 0,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn add_rule(conn: &Connection, pattern: &str) -> SqlResult<DistractionRule> {
    let cleaned = pattern.trim().to_lowercase();
    conn.execute(
        "INSERT OR IGNORE INTO distraction_rules (pattern, enabled) VALUES (?1, 1)",
        params![cleaned],
    )?;
    conn.query_row(
        "SELECT id, pattern, enabled FROM distraction_rules WHERE pattern = ?1",
        params![cleaned],
        |r| {
            Ok(DistractionRule {
                id: r.get(0)?,
                pattern: r.get(1)?,
                enabled: r.get::<_, i64>(2)? != 0,
            })
        },
    )
}

pub fn toggle_rule(conn: &Connection, id: i64, enabled: bool) -> SqlResult<()> {
    conn.execute(
        "UPDATE distraction_rules SET enabled = ?1 WHERE id = ?2",
        params![if enabled { 1 } else { 0 }, id],
    )?;
    Ok(())
}

pub fn delete_rule(conn: &Connection, id: i64) -> SqlResult<()> {
    conn.execute("DELETE FROM distraction_rules WHERE id = ?1", params![id])?;
    Ok(())
}

pub fn list_profiles(conn: &Connection) -> SqlResult<Vec<WorkspaceProfile>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, badge_color, auto_focus_min, targets_json, windows_json FROM workspace_profiles ORDER BY name ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        let targets_json: String = r.get(4)?;
        let windows_json: String = r.get(5)?;
        let targets: Vec<String> = serde_json::from_str(&targets_json).unwrap_or_default();
        let windows: Vec<CapturedWindow> = serde_json::from_str(&windows_json).unwrap_or_default();
        Ok(WorkspaceProfile {
            id: r.get(0)?,
            name: r.get(1)?,
            badge_color: r.get(2)?,
            auto_focus_min: r.get(3)?,
            targets,
            windows,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn save_profile_row(conn: &Connection, profile: &WorkspaceProfile) -> SqlResult<()> {
    let targets_json = serde_json::to_string(&profile.targets).unwrap_or_else(|_| "[]".to_string());
    let windows_json = serde_json::to_string(&profile.windows).unwrap_or_else(|_| "[]".to_string());
    conn.execute(
        r#"
        INSERT INTO workspace_profiles (id, name, badge_color, auto_focus_min, targets_json, windows_json)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            badge_color = excluded.badge_color,
            auto_focus_min = excluded.auto_focus_min,
            targets_json = excluded.targets_json,
            windows_json = excluded.windows_json
        "#,
        params![
            profile.id,
            profile.name,
            profile.badge_color,
            profile.auto_focus_min,
            targets_json,
            windows_json
        ],
    )?;
    Ok(())
}

pub fn delete_profile(conn: &Connection, id: &str) -> SqlResult<()> {
    conn.execute("DELETE FROM workspace_profiles WHERE id = ?1", params![id])?;
    Ok(())
}

pub fn get_setting_bool(conn: &Connection, key: &str, default: bool) -> bool {
    conn.query_row(
        "SELECT value FROM app_settings WHERE key = ?1",
        params![key],
        |r| r.get::<_, String>(0),
    )
    .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
    .unwrap_or(default)
}

pub fn set_setting_bool(conn: &Connection, key: &str, val: bool) -> SqlResult<()> {
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, if val { "1" } else { "0" }],
    )?;
    Ok(())
}

pub fn get_telemetry_summary(conn: &Connection, days: i64) -> SqlResult<TelemetrySummary> {
    let days_clamped = days.clamp(1, 30);
    let now_local = Local::now();
    let cutoff_ts = if days_clamped <= 1 {
        let naive = now_local
            .date_naive()
            .and_hms_opt(0, 0, 0)
            .unwrap_or_else(|| now_local.naive_local());
        Local
            .from_local_datetime(&naive)
            .single()
            .map(|d| d.timestamp())
            .unwrap_or_else(|| Utc::now().timestamp() - 86_400)
    } else {
        Utc::now().timestamp() - (days_clamped * 86_400)
    };

    let mut study_sec = 0i64;
    let mut code_sec = 0i64;
    let mut other_sec = 0i64;
    let mut distraction_sec = 0i64;
    let mut app_map: HashMap<(String, String), i64> = HashMap::new();
    let mut day_map: HashMap<String, DailyBucket> = HashMap::new();

    let mut stmt = conn.prepare(
        "SELECT ts_start, duration_sec, app_name, category FROM activity_logs WHERE ts_start >= ?1",
    )?;
    let rows = stmt.query_map(params![cutoff_ts], |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
        ))
    })?;

    for row in rows {
        let (ts, dur, app_name, category) = row?;
        match category.as_str() {
            "study" => study_sec += dur,
            "code" => code_sec += dur,
            "distraction" => distraction_sec += dur,
            _ => other_sec += dur,
        }
        *app_map.entry((app_name, category.clone())).or_insert(0) += dur;

        let date_key = DateTime::from_timestamp(ts, 0)
            .map(|dt| dt.with_timezone(&Local).format("%Y-%m-%d").to_string())
            .unwrap_or_else(|| now_local.format("%Y-%m-%d").to_string());
        let bucket = day_map.entry(date_key.clone()).or_insert(DailyBucket {
            date: date_key,
            study_sec: 0,
            code_sec: 0,
            other_sec: 0,
            distraction_sec: 0,
        });
        match category.as_str() {
            "study" => bucket.study_sec += dur,
            "code" => bucket.code_sec += dur,
            "distraction" => bucket.distraction_sec += dur,
            _ => bucket.other_sec += dur,
        }
    }

    let (sessions_count, distractions_blocked): (i64, i64) = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(distractions_blocked), 0) FROM focus_sessions WHERE ended_at >= ?1",
        params![cutoff_ts],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let total_sec = study_sec + code_sec + other_sec + distraction_sec;
    let deep_work_sec = study_sec + code_sec;
    let focus_score = if total_sec == 0 {
        0
    } else {
        ((deep_work_sec as f64 / total_sec as f64) * 100.0).round() as u32
    };

    let mut top_apps: Vec<AppBreakdown> = app_map
        .into_iter()
        .map(|((app_name, category), seconds)| AppBreakdown {
            app_name,
            category,
            seconds,
        })
        .collect();
    top_apps.sort_by(|a, b| b.seconds.cmp(&a.seconds));
    top_apps.truncate(8);

    let mut daily: Vec<DailyBucket> = day_map.into_values().collect();
    daily.sort_by(|a, b| a.date.cmp(&b.date));

    // Aggregate workspace time attributed from multi-window matching
    let mut ws_colors: HashMap<String, String> = HashMap::new();
    for p in list_profiles(conn).unwrap_or_default() {
        ws_colors.insert(p.id, p.badge_color);
    }
    let mut ws_map: HashMap<(String, String), i64> = HashMap::new();
    let mut ws_stmt = conn.prepare(
        "SELECT profile_id, profile_name, duration_sec FROM workspace_time_logs WHERE ts_start >= ?1",
    )?;
    let ws_rows = ws_stmt.query_map(params![cutoff_ts], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?))
    })?;
    for row in ws_rows {
        let (pid, pname, dur) = row?;
        *ws_map.entry((pid, pname)).or_insert(0) += dur;
    }
    let mut workspaces: Vec<WorkspaceBreakdown> = ws_map
        .into_iter()
        .map(|((profile_id, profile_name), seconds)| WorkspaceBreakdown {
            badge_color: ws_colors
                .get(&profile_id)
                .cloned()
                .unwrap_or_else(|| "blue".to_string()),
            profile_id,
            profile_name,
            seconds,
        })
        .collect();
    workspaces.sort_by(|a, b| b.seconds.cmp(&a.seconds));

    Ok(TelemetrySummary {
        days: days_clamped,
        total_sec,
        study_sec,
        code_sec,
        other_sec,
        distraction_sec,
        deep_work_sec,
        focus_score,
        sessions_count,
        distractions_blocked,
        top_apps,
        workspaces,
        daily,
    })
}

fn fmt_dur(sec: i64) -> String {
    let h = sec / 3600;
    let m = (sec % 3600) / 60;
    if h > 0 {
        format!("{h}h {m}m")
    } else {
        format!("{m}m")
    }
}

pub fn export_weekly_markdown(conn: &Connection, days: i64) -> SqlResult<String> {
    let s = get_telemetry_summary(conn, days)?;
    let title_range = if s.days <= 1 {
        "Today".to_string()
    } else {
        format!("Last {} Days", s.days)
    };
    let mut md = format!(
        "# PulseDock Focus Report ({title_range})\n\n\
         - **Deep Work:** {}\n\
         - **Focus Score:** {}%\n\
         - **Study Time:** {}\n\
         - **Coding Time:** {}\n\
         - **Distraction Time:** {}\n\
         - **Focus Sessions Completed:** {}\n\
         - **Distractions Blocked:** {}\n\n\
         ## Top Applications\n\n\
         | App | Category | Duration |\n\
         | --- | --- | --- |\n",
        fmt_dur(s.deep_work_sec),
        s.focus_score,
        fmt_dur(s.study_sec),
        fmt_dur(s.code_sec),
        fmt_dur(s.distraction_sec),
        s.sessions_count,
        s.distractions_blocked
    );
    for app in &s.top_apps {
        md.push_str(&format!(
            "| {} | {} | {} |\n",
            app.app_name,
            app.category,
            fmt_dur(app.seconds)
        ));
    }
    if !s.workspaces.is_empty() {
        md.push_str("\n## Workspaces\n\n| Workspace | Duration |\n| --- | --- |\n");
        for ws in &s.workspaces {
            md.push_str(&format!("| {} | {} |\n", ws.profile_name, fmt_dur(ws.seconds)));
        }
    }
    Ok(md)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seeds_defaults_and_aggregates_telemetry() {
        let conn = init_memory_db().expect("memory db");
        assert!(!list_rules(&conn).unwrap().is_empty());
        assert_eq!(list_profiles(&conn).unwrap().len(), 0);

        let now = Utc::now().timestamp();
        record_activity(&conn, now - 600, 300, "Code.exe", "main.rs - VS Code", "code").unwrap();
        record_activity(&conn, now - 300, 200, "Obsidian.exe", "Architecture Notes", "study").unwrap();
        record_activity(&conn, now - 100, 100, "chrome.exe", "YouTube", "distraction").unwrap();
        record_focus_session(&conn, now - 1500, now, 25, "hard", "Backend API", 2).unwrap();
        record_workspace_time(&conn, now - 400, 360, "backend-api", "Backend API").unwrap();

        let summary = get_telemetry_summary(&conn, 7).unwrap();
        assert_eq!(summary.deep_work_sec, 500);
        assert_eq!(summary.distraction_sec, 100);
        assert_eq!(summary.focus_score, 83);
        assert_eq!(summary.sessions_count, 1);
        assert_eq!(summary.distractions_blocked, 2);
        assert_eq!(summary.workspaces.len(), 1);
        assert_eq!(summary.workspaces[0].seconds, 360);

        let md = export_weekly_markdown(&conn, 7).unwrap();
        assert!(md.contains("PulseDock Focus Report"));
        assert!(md.contains("Code.exe"));
        assert!(md.contains("Backend API"));
    }

    #[test]
    fn rule_and_profile_crud_works() {
        let conn = init_memory_db().unwrap();
        let rule = add_rule(&conn, "  Netflix  ").unwrap();
        assert_eq!(rule.pattern, "netflix");
        toggle_rule(&conn, rule.id, false).unwrap();
        let updated = list_rules(&conn)
            .unwrap()
            .into_iter()
            .find(|r| r.id == rule.id)
            .unwrap();
        assert!(!updated.enabled);
        delete_rule(&conn, rule.id).unwrap();
        assert!(list_rules(&conn).unwrap().into_iter().all(|r| r.id != rule.id));

        let custom = WorkspaceProfile {
            id: "test-prof".to_string(),
            name: "Test".to_string(),
            badge_color: "sky".to_string(),
            auto_focus_min: 25,
            targets: vec!["C:\\Work\\api".to_string()],
            windows: vec![CapturedWindow {
                app_name: "Code.exe".to_string(),
                exe_path: "C:\\Program Files\\Microsoft VS Code\\Code.exe".to_string(),
                title: "pulse-dock".to_string(),
                x: 100,
                y: 80,
                width: 1200,
                height: 800,
                maximized: false,
                screen_x: 100,
                screen_y: 80,
                screen_width: 1200,
                screen_height: 800,
                z_order: 0,
            }],
        };
        save_profile_row(&conn, &custom).unwrap();
        let loaded = list_profiles(&conn)
            .unwrap()
            .into_iter()
            .find(|p| p.id == "test-prof")
            .unwrap();
        assert_eq!(loaded.windows.len(), 1);
        assert_eq!(loaded.windows[0].app_name, "Code.exe");
        delete_profile(&conn, "test-prof").unwrap();
        assert!(list_profiles(&conn).unwrap().iter().all(|p| p.id != "test-prof"));
    }
}
