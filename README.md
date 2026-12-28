# PulseDock

Local-first Windows focus guard, activity telemetry, dev port manager, and workspace launcher built with Rust and Tauri v2.

## Download

- [PulseDock_0.1.0_x64-setup.exe](https://github.com/vupham2k7/pulse-dock/releases/latest/download/PulseDock_0.1.0_x64-setup.exe) (Windows x64 installer)
- [pulse-dock.exe](https://github.com/vupham2k7/pulse-dock/releases/latest/download/pulse-dock.exe) (standalone executable)
- [Project page](https://vupham2k7.github.io/pulse-dock/)

## Screenshots

![PulseDock Focus view](docs/assets/screen-focus.png)

![PulseDock Telemetry view](docs/assets/screen-telemetry.png)

## Features

- Focus Guard with Soft (notify) and Hard (auto-minimize distraction windows) modes.
- Local-only SQLite activity telemetry with automatic idle pause after 2 minutes.
- Multi-window workspace capture (`Ctrl+Alt+S`) and one-click restore.
- Live TCP dev port inspector with one-click localhost open and protected process termination.
- Compact always-on-top desktop widget showing live focus timer, top apps, and active workspaces.
- Markdown report export to clipboard.

## Usage

1. Install using `PulseDock_0.1.0_x64-setup.exe` or run `pulse-dock.exe` directly.
2. Arrange your project windows, press `Ctrl+Alt+S` (or click Save in the header), select the windows to keep, and save as a workspace.
3. Choose a focus duration (`25m`, `50m`, or `90m`), switch Guard between `Soft` and `Hard`, and start a session.
4. Open the Ports tab to inspect listening dev ports, open them in your browser, or terminate stuck processes safely.

## Shortcuts

- `Ctrl+1` Focus
- `Ctrl+2` Telemetry
- `Ctrl+3` Ports
- `Ctrl+4` Profiles
- `Ctrl+Alt+S` Capture open windows into a workspace

## Privacy

All activity logs, distraction rules, focus sessions, and workspace snapshots are stored locally in SQLite inside your Windows app configuration directory (`dev.pulsedock.app/pulsedock.db`). Nothing leaves your machine.

## Build from source

Requires Node.js 20+, Rust stable, and the Windows WebView2 runtime.

```powershell
npm install
npm run tauri build
```

## Contributing

Issues and pull requests are welcome at [github.com/vupham2k7/pulse-dock](https://github.com/vupham2k7/pulse-dock).

## License

MIT
