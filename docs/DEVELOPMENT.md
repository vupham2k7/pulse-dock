# Development Guide — PulseDock

This guide covers local setup, running Tauri v2 in dev mode, executing tests, and building release installers for Windows.

## Prerequisites

- **OS:** Windows 10 or Windows 11 (x64)
- **Node.js:** v20+ and npm
- **Rust:** Stable toolchain (`x86_64-pc-windows-msvc`)
- **Build Tools:** Visual Studio Build Tools (C++ Desktop workload)
- **Runtime:** Microsoft Edge WebView2 Runtime (preinstalled on Windows 11)

## Environment Variables

PulseDock requires **no environment variables** or `.env` files to develop or build.

## Local Setup & Commands

```powershell
# Clone repository
git clone https://github.com/vupham2k7/pulse-dock.git
cd pulse-dock

# Install frontend dependencies
npm install

# Run frontend only (Vite dev server at http://localhost:1421)
npm run dev

# Launch full desktop app in hot-reload dev mode
npm run tauri dev

# Type-check and build frontend assets (emits to dist/)
npm run build

# Run Rust unit tests (includes in-memory SQLite & port parser tests)
cargo test --manifest-path src-tauri/Cargo.toml

# Build production Windows NSIS installer & standalone executable
npm run tauri build
```

## Build & Bundle Configuration

Key settings from `src-tauri/tauri.conf.json`:

- **Product name / version:** `PulseDock` `0.1.0` (`dev.pulsedock.app`)
- **Dev server:** `http://localhost:1421` (`beforeDevCommand: "npm run dev"`)
- **Frontend dist:** `../dist` (`beforeBuildCommand: "npm run build"`)
- **Bundle target:** `nsis` (`installMode: "currentUser"`, `displayLanguageSelector: false`)
- **Icons:** `src-tauri/icons/{32x32.png,128x128.png,128x128@2x.png,icon.ico}`

Key Rust release optimizations in `src-tauri/Cargo.toml`:

```toml
[profile.release]
opt-level = "s"
lto = true
codegen-units = 1
strip = true
panic = "abort"
```

Outputs are generated under `src-tauri/target/release/`:
- Standalone executable: `pulse-dock.exe`
- NSIS installer: `bundle/nsis/PulseDock_0.1.0_x64-setup.exe`

## GitHub Pages Showcase (`docs/`)

The `docs/` folder serves the live showcase at [vupham2k7.github.io/pulse-dock](https://vupham2k7.github.io/pulse-dock/). It uses static HTML/CSS/JS with paired dark/light screenshots in `docs/assets/`. Keep screenshot filenames consistent across `docs/index.html` and `README.md`.
