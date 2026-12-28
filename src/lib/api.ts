import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";

export interface FocusSnapshot {
  status: "idle" | "focus" | "paused";
  guard_mode: "soft" | "hard";
  target_min: number;
  remaining_sec: number;
  profile_name: string;
  distractions_blocked: number;
  started_at: number;
}

export interface LiveStatus {
  focus: FocusSnapshot;
  current_app: string;
  current_title: string;
  current_category: "study" | "code" | "distraction" | "other";
  is_idle: boolean;
  active_workspaces: string[];
  open_window_count: number;
  open_apps: string[];
  app_deltas: Record<string, number>;
  ws_deltas: Record<string, number>;
}

export interface FocusNudgeEvent {
  app_name: string;
  title: string;
  mode: string;
  minimized: boolean;
  count: number;
}

export interface AppBreakdown {
  app_name: string;
  category: string;
  seconds: number;
}

export interface DailyBucket {
  date: string;
  study_sec: number;
  code_sec: number;
  other_sec: number;
  distraction_sec: number;
}

export interface WorkspaceBreakdown {
  profile_id: string;
  profile_name: string;
  badge_color: string;
  seconds: number;
}

export interface TelemetrySummary {
  days: number;
  total_sec: number;
  study_sec: number;
  code_sec: number;
  other_sec: number;
  distraction_sec: number;
  deep_work_sec: number;
  focus_score: number;
  sessions_count: number;
  distractions_blocked: number;
  top_apps: AppBreakdown[];
  workspaces: WorkspaceBreakdown[];
  daily: DailyBucket[];
}

export interface PortEntry {
  port: number;
  pid: number;
  process_name: string;
  memory_mb: number;
  local_addr: string;
  is_dev_port: boolean;
  is_protected: boolean;
}

export interface CapturedWindow {
  app_name: string;
  exe_path: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
  screen_x: number;
  screen_y: number;
  screen_width: number;
  screen_height: number;
  z_order: number;
}

export interface CaptureSession {
  virtual_x: number;
  virtual_y: number;
  virtual_width: number;
  virtual_height: number;
  windows: CapturedWindow[];
}

export interface WorkspaceProfile {
  id: string;
  name: string;
  badge_color: string;
  auto_focus_min: number;
  targets: string[];
  windows: CapturedWindow[];
}

export interface DistractionRule {
  id: number;
  pattern: string;
  enabled: boolean;
}

const isDemo =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("demo");

const DEMO_PROFILES: WorkspaceProfile[] = [
  {
    id: "backend-api",
    name: "Backend API",
    badge_color: "mint",
    auto_focus_min: 50,
    targets: [],
    windows: [
      {
        app_name: "Code.exe",
        exe_path: "C:\\Program Files\\Microsoft VS Code\\Code.exe",
        title: "server.rs - api-gateway",
        x: 0,
        y: 0,
        width: 1280,
        height: 760,
        maximized: true,
        screen_x: 0,
        screen_y: 0,
        screen_width: 1280,
        screen_height: 760,
        z_order: 0,
      },
      {
        app_name: "WindowsTerminal.exe",
        exe_path: "WindowsTerminal.exe",
        title: "cargo watch",
        x: 0,
        y: 0,
        width: 900,
        height: 540,
        maximized: false,
        screen_x: 0,
        screen_y: 0,
        screen_width: 900,
        screen_height: 540,
        z_order: 1,
      },
      {
        app_name: "Obsidian.exe",
        exe_path: "Obsidian.exe",
        title: "API Spec",
        x: 0,
        y: 0,
        width: 900,
        height: 640,
        maximized: false,
        screen_x: 0,
        screen_y: 0,
        screen_width: 900,
        screen_height: 640,
        z_order: 2,
      },
    ],
  },
  {
    id: "frontend-ui",
    name: "Frontend UI",
    badge_color: "blue",
    auto_focus_min: 50,
    targets: [],
    windows: [
      {
        app_name: "Code.exe",
        exe_path: "Code.exe",
        title: "Dashboard.tsx",
        x: 0,
        y: 0,
        width: 1280,
        height: 760,
        maximized: false,
        screen_x: 0,
        screen_y: 0,
        screen_width: 1280,
        screen_height: 760,
        z_order: 0,
      },
      {
        app_name: "msedge.exe",
        exe_path: "msedge.exe",
        title: "localhost:5173",
        x: 0,
        y: 0,
        width: 1280,
        height: 760,
        maximized: false,
        screen_x: 0,
        screen_y: 0,
        screen_width: 1280,
        screen_height: 760,
        z_order: 1,
      },
    ],
  },
  {
    id: "docs-notes",
    name: "Docs & Notes",
    badge_color: "amber",
    auto_focus_min: 25,
    targets: [],
    windows: [
      {
        app_name: "Obsidian.exe",
        exe_path: "Obsidian.exe",
        title: "Architecture",
        x: 0,
        y: 0,
        width: 1000,
        height: 700,
        maximized: false,
        screen_x: 0,
        screen_y: 0,
        screen_width: 1000,
        screen_height: 700,
        z_order: 0,
      },
      {
        app_name: "msedge.exe",
        exe_path: "msedge.exe",
        title: "Reference Docs",
        x: 0,
        y: 0,
        width: 1000,
        height: 700,
        maximized: false,
        screen_x: 0,
        screen_y: 0,
        screen_width: 1000,
        screen_height: 700,
        z_order: 1,
      },
    ],
  },
];

const DEMO_RULES: DistractionRule[] = [
  { id: 1, pattern: "youtube", enabled: true },
  { id: 2, pattern: "reddit", enabled: true },
  { id: 3, pattern: "x.com", enabled: true },
  { id: 4, pattern: "discord", enabled: true },
  { id: 5, pattern: "netflix", enabled: false },
];

const DEMO_LIVE: LiveStatus = {
  focus: {
    status: "focus",
    guard_mode: "hard",
    target_min: 50,
    remaining_sec: 1965,
    profile_name: "Backend API",
    distractions_blocked: 3,
    started_at: 0,
  },
  current_app: "Code.exe",
  current_title: "server.rs - api-gateway",
  current_category: "code",
  is_idle: false,
  active_workspaces: ["Backend API", "Docs & Notes"],
  open_window_count: 6,
  open_apps: ["code.exe", "windowsterminal.exe", "obsidian.exe"],
  app_deltas: {},
  ws_deltas: {},
};

const DEMO_TELEMETRY: TelemetrySummary = {
  days: 1,
  total_sec: 18000,
  study_sec: 4680,
  code_sec: 10800,
  other_sec: 1800,
  distraction_sec: 720,
  deep_work_sec: 15480,
  focus_score: 86,
  sessions_count: 4,
  distractions_blocked: 5,
  top_apps: [
    { app_name: "Code.exe", category: "code", seconds: 8220 },
    { app_name: "Obsidian.exe", category: "study", seconds: 4680 },
    { app_name: "WindowsTerminal.exe", category: "code", seconds: 2580 },
    { app_name: "msedge.exe", category: "other", seconds: 1200 },
    { app_name: "Figma.exe", category: "other", seconds: 600 },
    { app_name: "chrome.exe", category: "distraction", seconds: 720 },
  ],
  workspaces: [
    { profile_id: "backend-api", profile_name: "Backend API", badge_color: "mint", seconds: 9420 },
    { profile_id: "frontend-ui", profile_name: "Frontend UI", badge_color: "blue", seconds: 5160 },
    { profile_id: "docs-notes", profile_name: "Docs & Notes", badge_color: "amber", seconds: 2700 },
  ],
  daily: [],
};

const DEMO_PORTS: PortEntry[] = [
  { port: 3000, pid: 14208, process_name: "node.exe", memory_mb: 142.6, local_addr: "127.0.0.1", is_dev_port: true, is_protected: false },
  { port: 5173, pid: 18912, process_name: "node.exe", memory_mb: 98.4, local_addr: "127.0.0.1", is_dev_port: true, is_protected: false },
  { port: 8080, pid: 22404, process_name: "cargo.exe", memory_mb: 64.2, local_addr: "127.0.0.1", is_dev_port: true, is_protected: false },
  { port: 5432, pid: 6120, process_name: "postgres.exe", memory_mb: 51.8, local_addr: "127.0.0.1", is_dev_port: true, is_protected: false },
  { port: 6379, pid: 7340, process_name: "redis-server.exe", memory_mb: 18.5, local_addr: "127.0.0.1", is_dev_port: true, is_protected: false },
];

const noopUnlisten: UnlistenFn = () => {};

export const api = {
  setWindowTheme: (dark: boolean) =>
    isDemo ? Promise.resolve() : invoke<void>("set_window_theme", { dark }),
  getLiveStatus: () =>
    isDemo ? Promise.resolve(DEMO_LIVE) : invoke<LiveStatus>("get_live_status"),
  startFocus: (minutes: number, mode: "soft" | "hard", profileName: string) =>
    isDemo
      ? Promise.resolve({
          ...DEMO_LIVE,
          focus: { ...DEMO_LIVE.focus, status: "focus" as const, target_min: minutes, remaining_sec: minutes * 60, guard_mode: mode, profile_name: profileName },
        })
      : invoke<LiveStatus>("start_focus", { minutes, mode, profileName }),
  pauseFocus: () => (isDemo ? Promise.resolve() : invoke<void>("pause_focus")),
  resumeFocus: () => (isDemo ? Promise.resolve() : invoke<void>("resume_focus")),
  stopFocus: () => (isDemo ? Promise.resolve() : invoke<void>("stop_focus")),
  setGuardMode: (mode: "soft" | "hard") =>
    isDemo ? Promise.resolve() : invoke<void>("set_guard_mode", { mode }),

  getTelemetry: (days: number) =>
    isDemo ? Promise.resolve({ ...DEMO_TELEMETRY, days }) : invoke<TelemetrySummary>("get_telemetry", { days }),
  exportTelemetryMd: (days: number) =>
    isDemo ? Promise.resolve("# PulseDock Focus Report") : invoke<string>("export_telemetry_md", { days }),

  listPorts: () => (isDemo ? Promise.resolve(DEMO_PORTS) : invoke<PortEntry[]>("list_ports")),
  killPort: (pid: number) => (isDemo ? Promise.resolve() : invoke<void>("kill_port", { pid })),
  openPort: (port: number) => (isDemo ? Promise.resolve() : invoke<void>("open_port", { port })),

  listProfiles: () =>
    isDemo ? Promise.resolve(DEMO_PROFILES) : invoke<WorkspaceProfile[]>("list_profiles"),
  saveProfile: (profile: WorkspaceProfile) =>
    isDemo ? Promise.resolve([...DEMO_PROFILES, profile]) : invoke<WorkspaceProfile[]>("save_profile", { profile }),
  deleteProfile: (id: string) =>
    isDemo ? Promise.resolve(DEMO_PROFILES.filter((p) => p.id !== id)) : invoke<WorkspaceProfile[]>("delete_profile", { id }),
  launchProfile: (id: string) =>
    isDemo ? Promise.resolve(DEMO_PROFILES.find((p) => p.id === id)?.windows.length || 0) : invoke<number>("launch_profile", { id }),

  listRules: () => (isDemo ? Promise.resolve(DEMO_RULES) : invoke<DistractionRule[]>("list_rules")),
  addRule: (pattern: string) =>
    isDemo ? Promise.resolve(DEMO_RULES) : invoke<DistractionRule[]>("add_rule", { pattern }),
  toggleRule: (id: number, enabled: boolean) =>
    isDemo
      ? Promise.resolve(DEMO_RULES.map((r) => (r.id === id ? { ...r, enabled } : r)))
      : invoke<DistractionRule[]>("toggle_rule", { id, enabled }),
  deleteRule: (id: number) =>
    isDemo ? Promise.resolve(DEMO_RULES.filter((r) => r.id !== id)) : invoke<DistractionRule[]>("delete_rule", { id }),

  captureOpenWindows: () => invoke<CapturedWindow[]>("capture_open_windows"),
  openCaptureOverlay: () =>
    isDemo ? Promise.resolve() : invoke<void>("open_capture_overlay_cmd"),
  getCaptureSession: () => invoke<CaptureSession>("get_capture_session"),
  refreshCaptureSession: () => invoke<CaptureSession>("refresh_capture_session"),
  closeCaptureOverlay: () =>
    isDemo ? Promise.resolve() : invoke<void>("close_capture_overlay"),
  toggleDesktopWidget: () =>
    isDemo ? Promise.resolve(true) : invoke<boolean>("toggle_desktop_widget_cmd"),
  setWidgetPinned: (pinned: boolean) =>
    isDemo ? Promise.resolve() : invoke<void>("set_widget_pinned", { pinned }),
  saveCapturedWorkspace: (args: {
    targetProfileId: string | null;
    newName: string | null;
    autoFocusMin: number;
    windows: CapturedWindow[];
  }) => invoke<WorkspaceProfile>("save_captured_workspace", args),
  getAutostart: () => (isDemo ? Promise.resolve(false) : invoke<boolean>("get_autostart")),
  setAutostart: (enabled: boolean) =>
    isDemo ? Promise.resolve(enabled) : invoke<boolean>("set_autostart", { enabled }),
  getWidgetAutopen: () => (isDemo ? Promise.resolve(false) : invoke<boolean>("get_widget_autopen")),
  setWidgetAutopen: (enabled: boolean) =>
    isDemo ? Promise.resolve(enabled) : invoke<boolean>("set_widget_autopen", { enabled }),

  pickFolder: async (): Promise<string | null> => {
    if (isDemo) return null;
    const res = await open({ directory: true, multiple: false });
    return typeof res === "string" ? res : null;
  },

  onLiveStatus: (cb: (status: LiveStatus) => void): Promise<UnlistenFn> =>
    isDemo ? Promise.resolve(noopUnlisten) : listen<LiveStatus>("live-status", (e) => cb(e.payload)),
  onFocusNudge: (cb: (ev: FocusNudgeEvent) => void): Promise<UnlistenFn> =>
    isDemo ? Promise.resolve(noopUnlisten) : listen<FocusNudgeEvent>("focus-nudge", (e) => cb(e.payload)),
  onFocusComplete: (cb: (mins: number) => void): Promise<UnlistenFn> =>
    isDemo ? Promise.resolve(noopUnlisten) : listen<number>("focus-complete", (e) => cb(e.payload)),
  onOverlaySession: (cb: (session: CaptureSession) => void): Promise<UnlistenFn> =>
    isDemo ? Promise.resolve(noopUnlisten) : listen<CaptureSession>("overlay-session", (e) => cb(e.payload)),
  onProfilesUpdated: (cb: () => void): Promise<UnlistenFn> =>
    isDemo ? Promise.resolve(noopUnlisten) : listen<void>("profiles-updated", () => cb()),
};

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

export function formatRealtimeDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s >= 3600) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${h}h ${m}m`;
  }
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

export function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(clamped / 60)).padStart(2, "0");
  const ss = String(clamped % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}
