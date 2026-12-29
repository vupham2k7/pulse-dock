# Architecture — PulseDock

PulseDock (`dev.pulsedock.app`) is a local-first Windows desktop application combining a React 18 / TypeScript frontend with a native Rust backend via Tauri v2.

## System Overview

```mermaid
flowchart TD
    subgraph UI["Frontend WebView Windows (React 18 + Vite)"]
        MainUI["Main Window (940x640, frameless transparent)"]
        WidgetUI["DesktopWidget (Always-on-top status)"]
        CaptureUI["DesktopCaptureOverlay (Ctrl+Alt+S)"]
        API["src/lib/api.ts"]
    end

    subgraph Core["src-tauri/src/lib.rs (SharedState)"]
        StateDB["Arc&lt;Mutex&lt;Connection&gt;&gt;"]
        StateRT["Arc&lt;Mutex&lt;RuntimeState&gt;&gt;"]
        StateCap["Arc&lt;Mutex&lt;CaptureSession&gt;&gt;"]
        Tray["TrayIconBuilder &amp; Menu"]
        Backdrop["window-vibrancy (Mica -> Acrylic fallback)"]
    end

    subgraph Modules["Domain Modules"]
        DB["db.rs (SQLite WAL)"]
        Tel["telemetry.rs (Background Monitor &amp; Classifier)"]
        Ports["ports.rs (netstat -ano -p tcp + sysinfo)"]
        Prof["profiles.rs (Workspace Restore)"]
        Win["win_inspect.rs (windows-sys HWND APIs)"]
        Start["startup.rs (winreg Run Key)"]
    end

    MainUI --> API
    WidgetUI --> API
    CaptureUI --> API
    API <-->|"Tauri IPC Commands &amp; Events"| Core
    StateDB --> DB
    StateRT --> Tel
    StateCap --> Win
    Tel --> DB
    Tel --> Win
    Prof --> Win
    Ports --> OS["OS Processes &amp; TCP Sockets"]
    Start --> Reg["HKCU Run Registry"]
```

## Shared State Model

`SharedState` in `src-tauri/src/lib.rs` coordinates three thread-safe mutexes managed by Tauri:

1. **`db: Arc<Mutex<Connection>>`** — Single bundled SQLite connection opened in WAL mode (`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;`).
2. **`runtime: Arc<Mutex<RuntimeState>>`** — Holds the live `FocusSnapshot`, current foreground app/title/category, idle state, active workspaces, open window count, and per-app/per-workspace time deltas.
3. **`capture_session: Arc<Mutex<CaptureSession>>`** — Buffers enumerated windows while the user selects which windows to save into a workspace profile.

## Database Schema (`src-tauri/src/db.rs`)

Database path: `<AppConfigDir>/dev.pulsedock.app/pulsedock.db`.

| Table | Purpose | Key Columns |
| --- | --- | --- |
| `activity_logs` | Per-interval foreground activity history | `id`, `ts_start` (indexed), `duration_sec`, `app_name`, `window_title`, `category` |
| `focus_sessions` | Completed focus timer records | `id`, `started_at`, `ended_at`, `target_min`, `mode`, `profile_name`, `distractions_blocked` |
| `distraction_rules` | Substring rules for Focus Guard classification | `id`, `pattern` (UNIQUE), `enabled` |
| `workspace_profiles` | Saved window layouts and matching rules | `id` (PK), `name`, `badge_color`, `auto_focus_min`, `targets_json`, `windows_json` |

An in-memory initializer (`init_memory_db`) exists under `#[cfg(test)]` for fast unit testing.

## Backend Modules

### Telemetry & Focus Guard (`src-tauri/src/telemetry.rs`)

- Tracks active foreground window metadata and computes live deltas (`app_deltas`, `ws_deltas`).
- Automatically pauses tracking after idle threshold (2 minutes).
- `classify_window(app_name, title, rules)` explicitly exempts PulseDock itself (`pulsedock` / `pulse-dock`) so the app never blocks or flags itself as a distraction.
- Focus modes:
  - **`soft`**: Logs distraction and emits a `FocusNudgeEvent`.
  - **`hard`**: Emits `FocusNudgeEvent` and minimizes the offending window via Win32 APIs.
- Duration is clamped between `1` and `180` minutes in `start_focus`.

### Dev Port Inspector (`src-tauri/src/ports.rs`)

- Runs `netstat -ano -p tcp` with `CREATE_NO_WINDOW` (`0x0800_0000`) on Windows so no console window flashes.
- Deduplicates `(port, pid)` pairs for `LISTENING` TCP rows and enriches process name and memory usage via `sysinfo`.
- Flags common developer ports (`is_dev_port`):
  - `1420–1430` (Tauri / Vite dev servers)
  - `3000–3099` (React / Next / Express)
  - `4000–4999` (Angular / dev APIs)
  - `5000–5999` (Vite / Flask / ASP.NET)
  - `8000–8999` (Django / FastAPI / HTTP)
  - `9000–9999` (Local services)
- **Protected process safeguard (`is_protected_process`):** Blocks termination for PIDs `< 100` and critical Windows/self executables (`system`, `csrss.exe`, `wininit.exe`, `services.exe`, `lsass.exe`, `svchost.exe`, `explorer.exe`, `dwm.exe`, `pulse-dock.exe`, `pulsedock.exe`).

### Native Backdrop & Window Chrome (`src-tauri/src/lib.rs`)

`apply_native_backdrop` clears previous effects and tries Windows 11 **Mica** first (`window_vibrancy::apply_mica`). If unavailable (e.g., Windows 10), it gracefully falls back to tinted **Acrylic**. Main window opens at `940×640` (min `720×500`), centered, frameless (`decorations: false`), transparent, and shadowed.

## Security & Privacy Boundaries

- **100% local data:** No cloud backend, telemetry upload, or user accounts.
- **Single-instance lock:** `tauri-plugin-single-instance` prevents concurrent processes from contending on `pulsedock.db`.
- **Safe process kill:** Hardcoded protected PID/process guard prevents accidental OS crashes.
- **No external secrets:** No API keys, OAuth flows, or remote endpoints required.
