import React, { useState } from "react";
import {
  AppWindow,
  Pause,
  Play,
  Shield,
  ShieldWarning,
  Stop,
} from "@phosphor-icons/react";
import {
  formatClock,
  type FocusNudgeEvent,
  type LiveStatus,
  type WorkspaceProfile,
} from "../lib/api";

interface FocusViewProps {
  live: LiveStatus;
  profiles: WorkspaceProfile[];
  lastNudge: FocusNudgeEvent | null;
  onStart: (minutes: number, mode: "soft" | "hard", profileName: string) => Promise<void>;
  onPause: () => Promise<void>;
  onResume: () => Promise<void>;
  onStop: () => Promise<void>;
  onSetGuardMode: (mode: "soft" | "hard") => Promise<void>;
  onLaunchProfile: (id: string, name: string) => Promise<void>;
  onOpenCapture: () => void;
  onManageProfiles: () => void;
  onDismissNudge: () => void;
}

const PRESETS = [25, 50, 90];

const PROFILE_DOT_COLORS: Record<string, string> = {
  amber: "#d97706",
  blue: "#3b82f6",
  mint: "#14b8a6",
  slate: "#71717a",
  sky: "#0ea5e9",
  orange: "#f97316",
};

function getProfileDotColor(color: string): string {
  return PROFILE_DOT_COLORS[color] || "#71717a";
}

export const FocusView: React.FC<FocusViewProps> = ({
  live,
  profiles,
  lastNudge,
  onStart,
  onPause,
  onResume,
  onStop,
  onSetGuardMode,
  onLaunchProfile,
  onOpenCapture,
  onManageProfiles,
  onDismissNudge,
}) => {
  const [selectedMin, setSelectedMin] = useState(live.focus.target_min || 25);
  const [busy, setBusy] = useState(false);

  const { focus } = live;
  const isIdle = focus.status === "idle";
  const isPaused = focus.status === "paused";
  const isFocusing = focus.status === "focus";

  const runAction = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pd-container">
      <div className="pd-focus-hero">
        <div className="pd-card pd-clock-card">
          <div className="pd-clock-status">
            <span
              className={`pd-tag-dot ${
                isFocusing ? "focus" : isPaused ? "paused" : ""
              }`}
              aria-hidden="true"
            />
            <span>{isIdle ? "Idle" : isPaused ? "Paused" : "Focus"}</span>
            {!isIdle && <span>{focus.profile_name}</span>}
          </div>

          <div className="pd-clock">
            {formatClock(isIdle ? selectedMin * 60 : focus.remaining_sec)}
          </div>

          <div className="pd-seg" role="group" aria-label="Focus duration presets">
            {PRESETS.map((m) => (
              <button
                key={m}
                type="button"
                className={`pd-seg-btn num ${selectedMin === m ? "active" : ""}`}
                onClick={() => setSelectedMin(m)}
              >
                {m}m
              </button>
            ))}
          </div>

          <div className="pd-clock-actions">
            {isIdle ? (
              <button
                type="button"
                className="pd-btn primary"
                disabled={busy}
                onClick={() =>
                  runAction(() => onStart(selectedMin, focus.guard_mode, "Deep Work"))
                }
              >
                <Play size={16} aria-hidden="true" />
                <span>Start</span>
              </button>
            ) : (
              <>
                {isFocusing ? (
                  <button
                    type="button"
                    className="pd-btn"
                    disabled={busy}
                    onClick={() => runAction(onPause)}
                  >
                    <Pause size={16} aria-hidden="true" />
                    <span>Pause</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="pd-btn primary"
                    disabled={busy}
                    onClick={() => runAction(onResume)}
                  >
                    <Play size={16} aria-hidden="true" />
                    <span>Resume</span>
                  </button>
                )}
                <button
                  type="button"
                  className="pd-btn danger"
                  disabled={busy}
                  onClick={() => runAction(onStop)}
                >
                  <Stop size={16} aria-hidden="true" />
                  <span>Stop</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="pd-card pd-guard-card">
          <div className="pd-section-head">
            <span className="pd-card-title">Guard</span>
            <div className="pd-seg" role="group" aria-label="Guard mode">
              <button
                type="button"
                className={`pd-seg-btn ${focus.guard_mode === "soft" ? "active" : ""}`}
                disabled={busy}
                onClick={() => runAction(() => onSetGuardMode("soft"))}
              >
                <Shield size={14} aria-hidden="true" />
                <span>Soft</span>
              </button>
              <button
                type="button"
                className={`pd-seg-btn ${focus.guard_mode === "hard" ? "active" : ""}`}
                disabled={busy}
                onClick={() => runAction(() => onSetGuardMode("hard"))}
              >
                <ShieldWarning size={14} aria-hidden="true" />
                <span>Hard</span>
              </button>
            </div>
          </div>

          <div className="pd-live-box">
            <div className="pd-live-app">
              <span className="pd-live-app-name">
                {live.is_idle ? "Idle" : live.current_app || "Waiting…"}
              </span>
              <span className="pd-tag">
                <span
                  className={`pd-tag-dot ${
                    live.is_idle ? "paused" : live.current_category
                  }`}
                  aria-hidden="true"
                />
                <span>{live.is_idle ? "paused" : live.current_category}</span>
              </span>
            </div>
            <div className="pd-live-title" title={live.current_title}>
              {live.is_idle
                ? "Tracking paused while away"
                : live.current_title || "No window title"}
            </div>
          </div>

          <div className="pd-guard-footer">
            <span>Blocked this session</span>
            <span className="num" style={{ color: "var(--text-primary)", fontWeight: 500 }}>
              {focus.distractions_blocked}
            </span>
          </div>
        </div>
      </div>

      <section className="pd-container" style={{ margin: 0, maxWidth: "none" }}>
        <div className="pd-section-head">
          <span className="pd-card-title">Workspaces</span>
          <button type="button" className="pd-btn sm" onClick={onOpenCapture}>
            <AppWindow size={14} aria-hidden="true" />
            <span>Capture windows</span>
          </button>
        </div>

        {profiles.length === 0 ? (
          <div className="pd-card pd-empty">
            <span>No workspaces saved yet</span>
            <div className="pd-empty-actions">
              <button type="button" className="pd-btn sm primary" onClick={onOpenCapture}>
                Capture windows
              </button>
              <button type="button" className="pd-btn sm" onClick={onManageProfiles}>
                Open profiles
              </button>
            </div>
          </div>
        ) : (
          <div className="pd-profile-grid">
            {profiles.map((p) => {
              const winCount = p.windows?.length || 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  className="pd-profile-tile"
                  onClick={() => onLaunchProfile(p.id, p.name)}
                >
                  <span
                    className="pd-profile-dot"
                    style={{ background: getProfileDotColor(p.badge_color) }}
                    aria-hidden="true"
                  />
                  <span className="pd-profile-meta">
                    <span className="pd-profile-name">{p.name}</span>
                    <span className="pd-profile-sub num">
                      <span>
                        {winCount > 0
                          ? `${winCount} window${winCount === 1 ? "" : "s"}`
                          : `${p.targets.length} target${p.targets.length === 1 ? "" : "s"}`}
                      </span>
                      {p.auto_focus_min > 0 && <span>{p.auto_focus_min}m</span>}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {lastNudge && (
        <div className="pd-nudge-banner" role="status" aria-live="polite">
          <div className="pd-nudge-body">
            <span>
              {lastNudge.minimized ? "Minimized" : "Detected"} {lastNudge.app_name}
            </span>
            <span className="pd-nudge-title">{lastNudge.title.slice(0, 64)}</span>
          </div>
          <button type="button" className="pd-btn sm" onClick={onDismissNudge}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
};
