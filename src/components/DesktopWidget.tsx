import React, { useEffect, useMemo, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Pulse, PushPin, X } from "@phosphor-icons/react";
import {
  api,
  formatClock,
  formatDuration,
  formatRealtimeDuration,
  type LiveStatus,
  type TelemetrySummary,
} from "../lib/api";

const BADGE_HEX: Record<string, string> = {
  amber: "#d97706",
  blue: "#3b82f6",
  mint: "#14b8a6",
  slate: "#71717a",
  sky: "#0ea5e9",
  orange: "#f97316",
};

const CAT_HEX: Record<string, string> = {
  study: "var(--category-study)",
  code: "var(--category-code)",
  distraction: "var(--category-distraction)",
  other: "var(--category-other)",
};

export const DesktopWidget: React.FC = () => {
  const [days, setDays] = useState<1 | 7>(1);
  const [pinned, setPinned] = useState(false);
  const [data, setData] = useState<TelemetrySummary | null>(null);
  const [live, setLive] = useState<LiveStatus | null>(null);

  const loadTelemetry = (d: number) => {
    api.getTelemetry(d).then(setData).catch(() => {});
  };

  useEffect(() => {
    loadTelemetry(days);
    const id = window.setInterval(() => loadTelemetry(days), 5_000);
    return () => window.clearInterval(id);
  }, [days]);

  useEffect(() => {
    api.getLiveStatus().then(setLive).catch(() => {});
    let unLive: (() => void) | undefined;
    api.onLiveStatus(setLive).then((u) => (unLive = u));
    return () => unLive?.();
  }, []);

  const togglePin = async () => {
    const next = !pinned;
    setPinned(next);
    await api.setWidgetPinned(next).catch(() => {});
  };

  const openAppsSet = useMemo(() => new Set(live?.open_apps || []), [live?.open_apps]);
  const activeWsSet = useMemo(
    () => new Set(live?.active_workspaces || []),
    [live?.active_workspaces]
  );

  const topAppsLive = useMemo(() => {
    const map = new Map<string, { app_name: string; category: string; seconds: number }>();
    for (const a of data?.top_apps || []) {
      const key = a.app_name.toLowerCase();
      const prev = map.get(key);
      if (!prev || a.seconds > prev.seconds) {
        map.set(key, {
          app_name: a.app_name,
          category: a.category,
          seconds: (prev?.seconds || 0) + a.seconds,
        });
      } else {
        prev.seconds += a.seconds;
      }
    }
    const deltas = live?.app_deltas || {};
    for (const [appKey, sec] of Object.entries(deltas)) {
      const existing = map.get(appKey);
      if (existing) {
        existing.seconds += sec;
      } else {
        map.set(appKey, {
          app_name: appKey,
          category:
            live?.current_app.toLowerCase() === appKey ? live.current_category : "other",
          seconds: sec,
        });
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 5);
  }, [data?.top_apps, live?.app_deltas, live?.current_app, live?.current_category]);

  const topWsLive = useMemo(() => {
    const deltas = live?.ws_deltas || {};
    return (data?.workspaces || [])
      .map((w) => ({
        ...w,
        seconds: w.seconds + (deltas[w.profile_id] || 0),
      }))
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 3);
  }, [data?.workspaces, live?.ws_deltas]);

  const total = data?.total_sec || 0;
  const pct = (n: number) => (total > 0 ? `${(n / total) * 100}%` : "0%");

  return (
    <div className="wd-card">
      <header className="wd-head" data-tauri-drag-region>
        <div className="wd-brand" data-tauri-drag-region>
          <span className="wd-dot" aria-hidden="true">
            <Pulse size={12} />
          </span>
          <span className="wd-title">PulseDock</span>
          {live?.focus.status === "focus" && (
            <span className="wd-focus-pill">{formatClock(live.focus.remaining_sec)}</span>
          )}
        </div>

        <div className="wd-controls">
          <div className="wd-seg" role="group" aria-label="Widget period">
            <button
              type="button"
              className={`wd-seg-btn ${days === 1 ? "active" : ""}`}
              onClick={() => setDays(1)}
            >
              1d
            </button>
            <button
              type="button"
              className={`wd-seg-btn ${days === 7 ? "active" : ""}`}
              onClick={() => setDays(7)}
            >
              7d
            </button>
          </div>
          <button
            type="button"
            className={`wd-icon-btn ${pinned ? "active" : ""}`}
            onClick={togglePin}
            title={pinned ? "Unpin widget" : "Keep on top"}
            aria-label={pinned ? "Unpin widget" : "Keep on top"}
          >
            <PushPin size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="wd-icon-btn"
            onClick={() => getCurrentWindow().hide()}
            title="Hide widget"
            aria-label="Hide widget"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="wd-body">
        <div className="wd-hero">
          <div>
            <div className="wd-label">Deep work</div>
            <div className="wd-big">{formatDuration(data?.deep_work_sec || 0)}</div>
          </div>
          <div className="wd-hero-right">
            <span className="wd-score">{data?.focus_score || 0}%</span>
            <span className="wd-open-meta">
              {live?.is_idle ? "idle" : `${live?.open_window_count || 0} open`}
            </span>
          </div>
        </div>

        <div className="wd-bar" aria-label="Category breakdown">
          <div className="pd-dist-seg study" style={{ width: pct(data?.study_sec || 0) }} />
          <div className="pd-dist-seg code" style={{ width: pct(data?.code_sec || 0) }} />
          <div className="pd-dist-seg other" style={{ width: pct(data?.other_sec || 0) }} />
          <div
            className="pd-dist-seg distraction"
            style={{ width: pct(data?.distraction_sec || 0) }}
          />
        </div>

        <div className="wd-section">
          <div className="wd-label">Top apps</div>
          {topAppsLive.length === 0 ? (
            <div className="wd-empty">Collecting activity…</div>
          ) : (
            <div className="wd-ws-list">
              {topAppsLive.map((app) => {
                const isLive = !live?.is_idle && openAppsSet.has(app.app_name.toLowerCase());
                return (
                  <div key={app.app_name} className="wd-ws-row">
                    <span
                      className="wd-ws-dot"
                      style={{ background: CAT_HEX[app.category] || "var(--category-other)" }}
                      aria-hidden="true"
                    />
                    <span className="wd-ws-name" title={app.app_name}>
                      {app.app_name}
                    </span>
                    {isLive && <span className="wd-live-dot" title="Open now" />}
                    <span className="wd-ws-time">{formatRealtimeDuration(app.seconds)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="wd-divider" />

        <div className="wd-section">
          <div className="wd-label">Workspaces</div>
          {topWsLive.length === 0 ? (
            <div className="wd-empty">No workspace matched yet</div>
          ) : (
            <div className="wd-ws-list">
              {topWsLive.map((ws) => {
                const isLive = !live?.is_idle && activeWsSet.has(ws.profile_name);
                return (
                  <div key={ws.profile_id} className="wd-ws-row">
                    <span
                      className="wd-ws-dot"
                      style={{ background: BADGE_HEX[ws.badge_color] || "#71717a" }}
                      aria-hidden="true"
                    />
                    <span className="wd-ws-name" title={ws.profile_name}>
                      {ws.profile_name}
                    </span>
                    {isLive && <span className="wd-live-dot" title="Active now" />}
                    <span className="wd-ws-time">{formatRealtimeDuration(ws.seconds)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
