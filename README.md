<div align="center">

# PulseDock

**Local-first Windows focus guard, SQLite activity telemetry, dev port manager, and multi-window workspace launcher built with Rust and Tauri v2.**

[![Version](https://img.shields.io/badge/version-v0.1.0-141415?style=flat-square)](https://github.com/vupham2k7/pulse-dock/releases/latest)
[![Rust](https://img.shields.io/badge/Rust-Tauri%20v2-CE422B?style=flat-square&logo=rust&logoColor=white)](https://tauri.app/)
[![React](https://img.shields.io/badge/React-18%20%2B%20TypeScript-3178C6?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-Local%20WAL-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Platform](https://img.shields.io/badge/Windows-10%20%7C%2011%20(x64)-0078D4?style=flat-square&logo=windows&logoColor=white)](https://github.com/vupham2k7/pulse-dock/releases/latest)
[![License](https://img.shields.io/badge/license-MIT-22c55e?style=flat-square)](LICENSE)
[![Landing Page](https://img.shields.io/badge/site-vupham2k7.github.io%2Fpulse--dock-141415?style=flat-square&logo=githubpages&logoColor=white)](https://vupham2k7.github.io/pulse-dock/)

[Overview](#overview) • [Visual Showcase](#visual-showcase) • [Features](#features) • [Architecture](#architecture) • [Getting Started](#getting-started) • [Privacy](#privacy) • [Documentation](#documentation)

</div>

---

## Overview

PulseDock consolidates three daily Windows developer workflows into a single lightweight desktop utility powered by Rust, Win32 APIs, and Tauri v2:

1. **Focus Guard** — Enforces distraction rules in `Soft` (notify/log) or `Hard` (auto-minimize) mode during timed sessions.
2. **Activity Telemetry** — Logs foreground applications and matched workspaces locally in SQLite (WAL mode) with automatic idle pause after 2 minutes.
3. **Dev Ports & Workspaces** — Inspects listening TCP localhost ports with protected process filtering and captures/restores multi-window layouts with `Ctrl+Alt+S`.

- **Installer:** [PulseDock_0.1.0_x64-setup.exe](https://github.com/vupham2k7/pulse-dock/releases/latest/download/PulseDock_0.1.0_x64-setup.exe) (Windows x64 per-user NSIS)
- **Portable executable:** [pulse-dock.exe](https://github.com/vupham2k7/pulse-dock/releases/latest/download/pulse-dock.exe)
- **Live project page:** [vupham2k7.github.io/pulse-dock](https://vupham2k7.github.io/pulse-dock/)

---

## Visual Showcase

Screenshots automatically adapt to GitHub's dark or light theme:

<table>
  <tr>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screen-focus.png" />
        <source media="(prefers-color-scheme: light)" srcset="docs/assets/screen-focus-light.png" />
        <img alt="PulseDock Focus view" src="docs/assets/screen-focus.png" width="440" />
      </picture>
      <br /><sub><strong>Focus Guard</strong> — Timed sessions, Soft/Hard modes &amp; rules</sub>
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screen-telemetry.png" />
        <source media="(prefers-color-scheme: light)" srcset="docs/assets/screen-telemetry-light.png" />
        <img alt="PulseDock Telemetry view" src="docs/assets/screen-telemetry.png" width="440" />
      </picture>
      <br /><sub><strong>Activity Telemetry</strong> — Focus score, daily buckets &amp; Markdown export</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screen-ports.png" />
        <source media="(prefers-color-scheme: light)" srcset="docs/assets/screen-ports-light.png" />
        <img alt="PulseDock Ports view" src="docs/assets/screen-ports.png" width="440" />
      </picture>
      <br /><sub><strong>Dev Ports Inspector</strong> — Listening TCP ports, memory &amp; safe kill</sub>
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screen-widget.png" />
        <source media="(prefers-color-scheme: light)" srcset="docs/assets/screen-widget-light.png" />
        <img alt="PulseDock compact desktop widget" src="docs/assets/screen-widget.png" width="280" />
      </picture>
      <br /><sub><strong>Desktop Widget</strong> — Always-on-top compact focus &amp; app status</sub>
    </td>
  </tr>
</table>

---

## Features

| Module | Capabilities |
| --- | --- |
| **Focus Guard** | `25m`, `50m`, or `90m` sessions (clamped `1–180m`), pause/resume, `Soft` (log/nudge) vs `Hard` (auto-minimize distraction windows) |
| **Telemetry Engine** | Local SQLite WAL logging (`activity_logs`, `focus_sessions`), category classification, focus score, 1-day/7-day breakdowns, clipboard Markdown export |
| **Workspace Profiles** | Multi-window capture overlay (`Ctrl+Alt+S`), one-click workspace restore, target matching, auto-focus duration per profile |
| **Dev Port Inspector** | Parses `netstat -ano -p tcp` listening sockets with `sysinfo` memory stats, highlights common dev ports (`1420–1430`, `3000–3099`, `4000–5999`, `8000–9999`), protects OS processes (`system`, `csrss.exe`, `lsass.exe`, `explorer.exe`, `dwm.exe`, etc.) |
| **Desktop Widget** | Compact always-on-top secondary window showing live countdown, active workspaces, and top app deltas |
| **Native Windows UX** | Mica backdrop with Acrylic fallback (`window-vibrancy`), frameless transparent shell, system tray menu, single-instance guard, optional Windows startup (`winreg`) |

### Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl` + `1` | Switch to Focus view |
| `Ctrl` + `2` | Switch to Telemetry view |
| `Ctrl` + `3` | Switch to Ports view |
| `Ctrl` + `4` | Switch to Profiles view |
| `Ctrl` + `Alt` + `S` | Capture open windows into a workspace profile |

---

## Architecture

```mermaid
flowchart LR
    subgraph Frontend["React 18 + TypeScript (Vite)"]
        App["App.tsx"]
        Views["Focus / Telemetry / Ports / Profiles Views"]
        Widget["DesktopWidget.tsx"]
        Overlay["DesktopCaptureOverlay.tsx"]
        API["src/lib/api.ts"]
    end

    subgraph IPC["Tauri v2 Bridge"]
        Cmds["#[tauri::command] Handlers &amp; Events"]
    end

    subgraph Backend["Rust Core (src-tauri/src/)"]
        Lib["lib.rs (SharedState, Tray, Backdrops)"]
        Telemetry["telemetry.rs (RuntimeState &amp; Classifier)"]
        DB["db.rs (SQLite WAL Storage)"]
        Ports["ports.rs (netstat + sysinfo Inspector)"]
        Profiles["profiles.rs (Workspace Save/Restore)"]
        WinInspect["win_inspect.rs (Win32 Window Capture)"]
        Startup["startup.rs (Windows Registry)"]
    end

    App --> Views --> API
    Widget --> API
    Overlay --> API
    API <-->|"invoke / listen"| Cmds
    Cmds --> Lib
    Lib --> Telemetry
    Lib --> DB
    Lib --> Ports
    Lib --> Profiles
    Lib --> WinInspect
    Lib --> Startup
    Telemetry --> DB
    Telemetry --> WinInspect
    DB --> File["dev.pulsedock.app/pulsedock.db"]
```

---

## Tech Stack & Project Structure

| Layer | Technology |
| --- | --- |
| Desktop Shell | Tauri v2 (`tray-icon`, `image-png`, `single-instance`, `dialog`), `window-vibrancy` `0.6` |
| Backend | Rust 2021, `rusqlite` `0.32` (bundled SQLite), `sysinfo` `0.33`, `windows-sys` `0.59`, `winreg` `0.56`, `chrono`, `serde` |
| Frontend | React `18.3`, TypeScript `5.6`, Vite `5.4`, `@phosphor-icons/react`, `@fontsource/inter` |
| Release Bundle | NSIS per-user installer (`opt-level = "s"`, `lto = true`, `codegen-units = 1`, `strip = true`, `panic = "abort"`) |

```text
pulse-dock/
├── package.json                      # Frontend scripts & dependencies
├── tsconfig.json                     # TypeScript config
├── vite.config.ts                    # Vite config (dev port 1421)
├── src/                              # React 18 frontend
│   ├── App.tsx                       # Main shell & view switcher
│   ├── main.tsx                      # Entry point
│   ├── lib/api.ts                    # Typed Tauri invoke/event bindings
│   ├── styles/{app,tokens}.css       # Design tokens & styling
│   └── components/                   # FocusView, TelemetryView, PortsView,
│                                     # ProfilesView, DesktopWidget, DesktopCaptureOverlay
├── src-tauri/                        # Rust + Tauri v2 backend
│   ├── Cargo.toml                    # Rust crate dependencies & release profile
│   ├── tauri.conf.json               # Window, bundle & NSIS configuration
│   ├── capabilities/default.json     # Tauri v2 capability permissions
│   └── src/
│       ├── main.rs                   # Desktop binary entry
│       ├── lib.rs                    # App setup, commands, tray & backdrops
│       ├── db.rs                     # SQLite WAL schema, queries & seeding
│       ├── telemetry.rs              # Background focus loop & classification
│       ├── ports.rs                  # TCP listener inspection & safe kill
│       ├── profiles.rs               # Workspace profile management
│       ├── win_inspect.rs            # Win32 window enumeration & control
│       └── startup.rs                # Windows autostart registry helper
└── docs/
    ├── ARCHITECTURE.md               # IPC, SQLite schema, security & process guards
    ├── DEVELOPMENT.md                # Local setup, Tauri dev/build & release guide
    ├── index.html                    # GitHub Pages landing page
    └── assets/                       # Dark & light screenshot pairs
```

---

## Getting Started

### Download Prebuilt Release

1. Install using [PulseDock_0.1.0_x64-setup.exe](https://github.com/vupham2k7/pulse-dock/releases/latest/download/PulseDock_0.1.0_x64-setup.exe), or run [pulse-dock.exe](https://github.com/vupham2k7/pulse-dock/releases/latest/download/pulse-dock.exe) directly.
2. Arrange your project windows, press `Ctrl` + `Alt` + `S`, select windows to include, and save as a workspace.
3. Choose a focus duration (`25m`, `50m`, or `90m`), pick `Soft` or `Hard` guard mode, and start a session.
4. Open **Ports** (`Ctrl` + `3`) to inspect listening dev ports, open them in your browser, or terminate stuck servers safely.

### Build from Source

Requires Node.js 20+, Rust stable, and the Windows WebView2 Runtime:

```powershell
git clone https://github.com/vupham2k7/pulse-dock.git
cd pulse-dock
npm install
npm run tauri build
```

---

## Privacy

All activity logs, distraction rules, focus sessions, and workspace snapshots are stored **locally** in SQLite inside your Windows app configuration directory:

```text
dev.pulsedock.app/pulsedock.db
```

Nothing is uploaded, synced, or transmitted off your machine.

---

## Documentation

| Document | Contents |
| --- | --- |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Multi-window Tauri v2 design, SQLite WAL schema, telemetry classifier, port protection rules, and native Win32 backdrop |
| [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) | Prerequisites, dev commands (`vite` on port `1421`), Rust tests, NSIS bundling, and GitHub Pages maintenance |

---

## Contributing & License

Issues and pull requests are welcome at [github.com/vupham2k7/pulse-dock](https://github.com/vupham2k7/pulse-dock).

Released under the [MIT License](LICENSE).
