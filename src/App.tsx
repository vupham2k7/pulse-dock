import React, { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  AppWindow,
  CaretDown,
  ChartBar,
  Check,
  CircleHalf,
  Minus,
  Monitor,
  Moon,
  PictureInPicture,
  Plugs,
  Pulse,
  Square,
  Stack,
  Sun,
  Timer,
  X,
} from "@phosphor-icons/react";
import {
  api,
  type DistractionRule,
  type FocusNudgeEvent,
  type LiveStatus,
  type WorkspaceProfile,
} from "./lib/api";
import { FocusView } from "./components/FocusView";
import { TelemetryView } from "./components/TelemetryView";
import { PortsView } from "./components/PortsView";
import { ProfilesView } from "./components/ProfilesView";

export type Tab = "focus" | "telemetry" | "ports" | "profiles";
type ThemePref = "auto" | "gnome-light" | "gnome-dark" | "gnome-oled";

const THEME_PREFS: ThemePref[] = ["auto", "gnome-light", "gnome-dark", "gnome-oled"];

const DEFAULT_LIVE: LiveStatus = {
  focus: {
    status: "idle",
    guard_mode: "hard",
    target_min: 25,
    remaining_sec: 25 * 60,
    profile_name: "Deep Work",
    distractions_blocked: 0,
    started_at: 0,
  },
  current_app: "",
  current_title: "",
  current_category: "other",
  is_idle: false,
  active_workspaces: [],
  open_window_count: 0,
  open_apps: [],
  app_deltas: {},
  ws_deltas: {},
};

export const App: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const demoTab = params.get("demo") as Tab | null;
  const queryTheme = params.get("theme") as ThemePref | null;
  const [tab, setTab] = useState<Tab>(
    demoTab && ["focus", "telemetry", "ports", "profiles"].includes(demoTab) ? demoTab : "focus"
  );
  const [themePref, setThemePref] = useState<ThemePref>(() => {
    if (queryTheme && THEME_PREFS.includes(queryTheme)) return queryTheme;
    const saved = localStorage.getItem("pulsedock_theme") as ThemePref | null;
    return saved && THEME_PREFS.includes(saved) ? saved : "auto";
  });
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true
  );
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);
  const [autostart, setAutostart] = useState(false);
  const [widgetAutopen, setWidgetAutopen] = useState(false);
  const [live, setLive] = useState<LiveStatus>(DEFAULT_LIVE);
  const [profiles, setProfiles] = useState<WorkspaceProfile[]>([]);
  const [rules, setRules] = useState<DistractionRule[]>([]);
  const [lastNudge, setLastNudge] = useState<FocusNudgeEvent | null>(null);
  const [toast, setToast] = useState<string>("");

  const resolvedTheme =
    themePref === "auto" ? (systemDark ? "gnome-dark" : "gnome-light") : themePref;

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 2600);
  };

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    localStorage.setItem("pulsedock_theme", themePref);
    api.setWindowTheme(resolvedTheme !== "gnome-light").catch(() => {});
  }, [themePref, resolvedTheme]);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setThemeMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onEsc);
    };
  }, [themeMenuOpen]);

  useEffect(() => {
    api.getLiveStatus().then(setLive).catch(() => {});
    api.listProfiles().then(setProfiles).catch(() => {});
    api.listRules().then(setRules).catch(() => {});
    api.getAutostart().then(setAutostart).catch(() => {});
    api.getWidgetAutopen().then(setWidgetAutopen).catch(() => {});

    let unLive: (() => void) | undefined;
    let unNudge: (() => void) | undefined;
    let unDone: (() => void) | undefined;
    let unProfiles: (() => void) | undefined;

    api.onLiveStatus(setLive).then((u) => (unLive = u));
    api.onFocusNudge((ev) => setLastNudge(ev)).then((u) => (unNudge = u));
    api
      .onFocusComplete((mins) => notify(`Focus session complete (${mins}m)`))
      .then((u) => (unDone = u));
    api
      .onProfilesUpdated(() => {
        api.listProfiles().then(setProfiles).catch(() => {});
      })
      .then((u) => (unProfiles = u));

    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === "1") setTab("focus");
      if (e.ctrlKey && e.key === "2") setTab("telemetry");
      if (e.ctrlKey && e.key === "3") setTab("ports");
      if (e.ctrlKey && e.key === "4") setTab("profiles");
    };
    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
      unLive?.();
      unNudge?.();
      unDone?.();
      unProfiles?.();
    };
  }, []);

  const openCaptureModal = async () => {
    try {
      await api.openCaptureOverlay();
    } catch (e) {
      notify(`Failed to open overlay: ${e}`);
    }
  };

  const handleToggleAutostart = async (checked: boolean) => {
    try {
      const actual = await api.setAutostart(checked);
      setAutostart(actual);
      notify(actual ? "Start with Windows enabled" : "Start with Windows disabled");
    } catch (e) {
      notify(`${e}`);
    }
  };

  const themeLabel =
    themePref === "auto"
      ? "Auto"
      : themePref === "gnome-light"
        ? "Light"
        : themePref === "gnome-oled"
          ? "OLED"
          : "Dark";

  const themeOptions: Array<{
    id: ThemePref;
    label: string;
    hint?: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "auto",
      label: "Follow Windows",
      hint: systemDark ? "Dark" : "Light",
      icon: <Monitor size={16} aria-hidden="true" />,
    },
    { id: "gnome-light", label: "Light", icon: <Sun size={16} aria-hidden="true" /> },
    { id: "gnome-dark", label: "Dark", icon: <Moon size={16} aria-hidden="true" /> },
    { id: "gnome-oled", label: "OLED", icon: <CircleHalf size={16} aria-hidden="true" /> },
  ];

  const isTauri = "__TAURI_INTERNALS__" in window;
  const callWindow = (fn: (w: ReturnType<typeof getCurrentWindow>) => unknown) => {
    if (!isTauri) return;
    try {
      fn(getCurrentWindow());
    } catch {
      // ignore outside Tauri
    }
  };

  return (
    <div className="pd-shell">
      <header className="pd-header" data-tauri-drag-region>
        <div className="pd-brand" data-tauri-drag-region>
          <span className="pd-logo" aria-hidden="true">
            <Pulse size={14} />
          </span>
          <span className="pd-brand-name">PulseDock</span>
          <span
            className={`pd-status-dot ${
              live.focus.status === "focus"
                ? "is-focus"
                : live.focus.status === "paused"
                  ? "is-paused"
                  : ""
            }`}
            title={`Status: ${live.focus.status}`}
            aria-label={`Focus status: ${live.focus.status}`}
          />
        </div>

        <nav className="pd-nav" aria-label="Primary navigation">
          <button
            type="button"
            className={`pd-nav-btn ${tab === "focus" ? "active" : ""}`}
            aria-current={tab === "focus" ? "page" : undefined}
            onClick={() => setTab("focus")}
          >
            <Timer size={16} aria-hidden="true" />
            <span>Focus</span>
          </button>
          <button
            type="button"
            className={`pd-nav-btn ${tab === "telemetry" ? "active" : ""}`}
            aria-current={tab === "telemetry" ? "page" : undefined}
            onClick={() => setTab("telemetry")}
          >
            <ChartBar size={16} aria-hidden="true" />
            <span>Telemetry</span>
          </button>
          <button
            type="button"
            className={`pd-nav-btn ${tab === "ports" ? "active" : ""}`}
            aria-current={tab === "ports" ? "page" : undefined}
            onClick={() => setTab("ports")}
          >
            <Plugs size={16} aria-hidden="true" />
            <span>Ports</span>
          </button>
          <button
            type="button"
            className={`pd-nav-btn ${tab === "profiles" ? "active" : ""}`}
            aria-current={tab === "profiles" ? "page" : undefined}
            onClick={() => setTab("profiles")}
          >
            <Stack size={16} aria-hidden="true" />
            <span>Profiles</span>
          </button>
        </nav>

        <div className="pd-header-right">
          <button
            type="button"
            className="pd-header-btn"
            onClick={() => api.toggleDesktopWidget().catch((e) => notify(`${e}`))}
            title="Toggle desktop widget"
            aria-label="Toggle desktop widget"
          >
            <PictureInPicture size={14} aria-hidden="true" />
            <span>Widget</span>
          </button>

          <button
            type="button"
            className="pd-header-btn"
            onClick={openCaptureModal}
            title="Capture open windows (Ctrl+Alt+S)"
            aria-label="Capture open windows"
          >
            <AppWindow size={14} aria-hidden="true" />
            <span>Save</span>
          </button>

          <div className="pd-theme-wrap" ref={themeMenuRef}>
            <button
              type="button"
              className="pd-header-btn pd-theme-trigger"
              onClick={() => setThemeMenuOpen((o) => !o)}
              aria-expanded={themeMenuOpen}
              aria-haspopup="menu"
              aria-label="Appearance and startup"
            >
              <span>{themeLabel}</span>
              <CaretDown size={14} aria-hidden="true" />
            </button>

            {themeMenuOpen && (
              <div className="pd-theme-popover" role="menu" aria-label="Appearance theme">
                {themeOptions.map((opt) => {
                  const active = themePref === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      className={`pd-theme-option ${active ? "active" : ""}`}
                      onClick={() => {
                        setThemePref(opt.id);
                        setThemeMenuOpen(false);
                      }}
                    >
                      <span className="pd-theme-opt-left">
                        {opt.icon}
                        <span>{opt.label}</span>
                      </span>
                      <span className="pd-theme-opt-right">
                        {opt.hint && <span className="pd-theme-opt-hint">{opt.hint}</span>}
                        {active && <Check size={14} aria-hidden="true" />}
                      </span>
                    </button>
                  );
                })}
                <div className="pd-popover-divider" />
                <label className="pd-switch-row">
                  <span>Start with Windows</span>
                  <input
                    type="checkbox"
                    checked={autostart}
                    onChange={(e) => handleToggleAutostart(e.target.checked)}
                  />
                </label>
                <label className="pd-switch-row">
                  <span>Open widget on startup</span>
                  <input
                    type="checkbox"
                    checked={widgetAutopen}
                    onChange={async (e) => {
                      const next = e.target.checked;
                      try {
                        const actual = await api.setWidgetAutopen(next);
                        setWidgetAutopen(actual);
                        notify(
                          actual ? "Widget auto-open enabled" : "Widget auto-open disabled"
                        );
                      } catch (err) {
                        notify(`${err}`);
                      }
                    }}
                  />
                </label>
              </div>
            )}
          </div>

          <div className="pd-win-controls">
            <button
              type="button"
              className="pd-win-btn"
              onClick={() => callWindow((w) => w.minimize())}
              aria-label="Minimize"
            >
              <Minus size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="pd-win-btn"
              onClick={() => callWindow((w) => w.toggleMaximize())}
              aria-label="Maximize"
            >
              <Square size={12} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="pd-win-btn close"
              onClick={() => callWindow((w) => w.hide())}
              aria-label="Hide to tray"
              title="Hide to system tray"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="pd-main">
        {tab === "focus" && (
          <FocusView
            live={live}
            profiles={profiles}
            lastNudge={lastNudge}
            onStart={async (m, mode, pName) => {
              const res = await api.startFocus(m, mode, pName);
              setLive(res);
            }}
            onPause={async () => {
              await api.pauseFocus();
              setLive(await api.getLiveStatus());
            }}
            onResume={async () => {
              await api.resumeFocus();
              setLive(await api.getLiveStatus());
            }}
            onStop={async () => {
              await api.stopFocus();
              setLive(await api.getLiveStatus());
              setLastNudge(null);
            }}
            onSetGuardMode={async (mode) => {
              await api.setGuardMode(mode);
              setLive(await api.getLiveStatus());
            }}
            onLaunchProfile={async (id, name) => {
              try {
                const count = await api.launchProfile(id);
                setLive(await api.getLiveStatus());
                notify(`Launched ${name} (${count} item${count === 1 ? "" : "s"})`);
              } catch (e) {
                notify(`${e}`);
              }
            }}
            onOpenCapture={openCaptureModal}
            onManageProfiles={() => setTab("profiles")}
            onDismissNudge={() => setLastNudge(null)}
          />
        )}

        {tab === "telemetry" && <TelemetryView onNotify={notify} />}
        {tab === "ports" && <PortsView onNotify={notify} />}
        {tab === "profiles" && (
          <ProfilesView
            profiles={profiles}
            rules={rules}
            onProfilesChange={setProfiles}
            onRulesChange={setRules}
            onNotify={notify}
          />
        )}
      </main>

      {toast && (
        <div className="pd-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
};
