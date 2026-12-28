import React, { useEffect, useState } from "react";
import { ArrowsClockwise, Check, Copy, WarningCircle } from "@phosphor-icons/react";
import { api, formatDuration, type TelemetrySummary } from "../lib/api";

interface TelemetryViewProps {
  onNotify: (msg: string) => void;
}

export const TelemetryView: React.FC<TelemetryViewProps> = ({ onNotify }) => {
  const [days, setDays] = useState<1 | 7>(1);
  const [data, setData] = useState<TelemetrySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const load = async (d: number) => {
    setLoading(true);
    setError("");
    try {
      const res = await api.getTelemetry(d);
      setData(res);
    } catch (e) {
      setError(`Failed to load telemetry: ${e}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(days);
  }, [days]);

  const handleExport = async () => {
    try {
      const md = await api.exportTelemetryMd(days);
      await navigator.clipboard.writeText(md);
      setCopied(true);
      onNotify("Copied report to clipboard");
      window.setTimeout(() => setCopied(false), 1800);
    } catch (e) {
      onNotify(`Export failed: ${e}`);
    }
  };

  const total = data?.total_sec || 0;
  const pct = (n: number) => (total > 0 ? `${(n / total) * 100}%` : "0%");
  const maxAppSec = Math.max(1, ...(data?.top_apps.map((a) => a.seconds) || [1]));
  const maxWsSec = Math.max(1, ...(data?.workspaces.map((w) => w.seconds) || [1]));

  return (
    <div className="pd-container">
      <div className="pd-section-head">
        <h1 className="pd-title">Telemetry</h1>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div className="pd-seg" role="group" aria-label="Time range">
            <button
              type="button"
              className={`pd-seg-btn ${days === 1 ? "active" : ""}`}
              onClick={() => setDays(1)}
            >
              Today
            </button>
            <button
              type="button"
              className={`pd-seg-btn ${days === 7 ? "active" : ""}`}
              onClick={() => setDays(7)}
            >
              7 days
            </button>
          </div>
          <button
            type="button"
            className="pd-btn icon-only"
            disabled={loading}
            onClick={() => load(days)}
            aria-label="Refresh telemetry"
          >
            <ArrowsClockwise size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="pd-btn primary pd-btn-export"
            onClick={handleExport}
          >
            {copied ? (
              <Check size={16} aria-hidden="true" />
            ) : (
              <Copy size={16} aria-hidden="true" />
            )}
            <span>{copied ? "Copied" : "Export"}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="pd-error-box" role="alert">
          <span className="pd-error-text">
            <WarningCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </span>
          <button type="button" className="pd-btn sm" onClick={() => load(days)}>
            Retry
          </button>
        </div>
      )}

      <div className="pd-metrics-bar">
        <div className="pd-metric-cell">
          <span className="pd-metric-label">Deep work</span>
          <span className="pd-metric-value">
            {loading && !data ? "0m" : formatDuration(data?.deep_work_sec || 0)}
          </span>
        </div>
        <div className="pd-metric-cell">
          <span className="pd-metric-label">Focus score</span>
          <span className="pd-metric-value">{data?.focus_score || 0}%</span>
        </div>
        <div className="pd-metric-cell">
          <span className="pd-metric-label">Sessions</span>
          <span className="pd-metric-value">{data?.sessions_count || 0}</span>
        </div>
        <div className="pd-metric-cell">
          <span className="pd-metric-label">Blocked</span>
          <span className="pd-metric-value">{data?.distractions_blocked || 0}</span>
        </div>
      </div>

      <div className="pd-card">
        <span className="pd-card-title">Breakdown</span>
        <div className="pd-dist-bar">
          <div className="pd-dist-seg study" style={{ width: pct(data?.study_sec || 0) }} />
          <div className="pd-dist-seg code" style={{ width: pct(data?.code_sec || 0) }} />
          <div className="pd-dist-seg other" style={{ width: pct(data?.other_sec || 0) }} />
          <div
            className="pd-dist-seg distraction"
            style={{ width: pct(data?.distraction_sec || 0) }}
          />
        </div>
        <div className="pd-legend">
          <span className="pd-legend-item">
            <span className="pd-tag-dot study" aria-hidden="true" />
            <span>Study</span>
            <span className="pd-legend-val">{formatDuration(data?.study_sec || 0)}</span>
          </span>
          <span className="pd-legend-item">
            <span className="pd-tag-dot code" aria-hidden="true" />
            <span>Code</span>
            <span className="pd-legend-val">{formatDuration(data?.code_sec || 0)}</span>
          </span>
          <span className="pd-legend-item">
            <span className="pd-tag-dot" aria-hidden="true" />
            <span>Other</span>
            <span className="pd-legend-val">{formatDuration(data?.other_sec || 0)}</span>
          </span>
          <span className="pd-legend-item">
            <span className="pd-tag-dot distraction" aria-hidden="true" />
            <span>Distraction</span>
            <span className="pd-legend-val">
              {formatDuration(data?.distraction_sec || 0)}
            </span>
          </span>
        </div>
      </div>

      <div className="pd-card">
        <span className="pd-card-title">Workspaces</span>
        {loading && !data ? (
          <div className="pd-app-list" aria-label="Loading workspaces">
            <div className="pd-skeleton pd-skeleton-row" />
            <div className="pd-skeleton pd-skeleton-row" />
          </div>
        ) : !data || data.workspaces.length === 0 ? (
          <div className="pd-empty">
            <span>No workspace time recorded in this period</span>
          </div>
        ) : (
          <div className="pd-app-list">
            {data.workspaces.map((ws) => (
              <div key={ws.profile_id} className="pd-app-row ws-row">
                <span className="pd-app-name" title={ws.profile_name}>
                  {ws.profile_name}
                </span>
                <div className="pd-app-track">
                  <div
                    className="pd-app-fill"
                    style={{ width: `${Math.max(4, (ws.seconds / maxWsSec) * 100)}%` }}
                  />
                </div>
                <span className="pd-app-time">{formatDuration(ws.seconds)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="pd-card">
        <span className="pd-card-title">Applications</span>
        {loading && !data ? (
          <div className="pd-app-list" aria-label="Loading applications">
            <div className="pd-skeleton pd-skeleton-row" />
            <div className="pd-skeleton pd-skeleton-row" />
            <div className="pd-skeleton pd-skeleton-row" />
          </div>
        ) : !data || data.top_apps.length === 0 ? (
          <div className="pd-empty">
            <span>No activity recorded in this period</span>
          </div>
        ) : (
          <div className="pd-app-list">
            {data.top_apps.map((app) => (
              <div key={`${app.app_name}-${app.category}`} className="pd-app-row">
                <span className="pd-app-name" title={app.app_name}>
                  {app.app_name}
                </span>
                <span className="pd-tag">
                  <span className={`pd-tag-dot ${app.category}`} aria-hidden="true" />
                  <span>{app.category}</span>
                </span>
                <div className="pd-app-track">
                  <div
                    className="pd-app-fill"
                    style={{
                      width: `${Math.max(4, (app.seconds / maxAppSec) * 100)}%`,
                      background:
                        app.category === "study"
                          ? "var(--category-study)"
                          : app.category === "code"
                            ? "var(--category-code)"
                            : app.category === "distraction"
                              ? "var(--category-distraction)"
                              : "var(--category-other)",
                    }}
                  />
                </div>
                <span className="pd-app-time">{formatDuration(app.seconds)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
