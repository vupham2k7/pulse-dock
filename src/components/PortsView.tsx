import React, { useEffect, useMemo, useState } from "react";
import { ArrowsClockwise, Globe, Trash, WarningCircle } from "@phosphor-icons/react";
import { api, type PortEntry } from "../lib/api";

interface PortsViewProps {
  onNotify: (msg: string) => void;
}

export const PortsView: React.FC<PortsViewProps> = ({ onNotify }) => {
  const [ports, setPorts] = useState<PortEntry[]>([]);
  const [query, setQuery] = useState("");
  const [devOnly, setDevOnly] = useState(true);
  const [confirmPid, setConfirmPid] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const list = await api.listPorts();
      setPorts(list);
    } catch (e) {
      setError(`Port scan failed: ${e}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const id = window.setInterval(load, 4000);
    return () => window.clearInterval(id);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ports.filter((p) => {
      if (devOnly && !p.is_dev_port) return false;
      if (!q) return true;
      return (
        String(p.port).includes(q) ||
        p.process_name.toLowerCase().includes(q) ||
        String(p.pid).includes(q)
      );
    });
  }, [ports, query, devOnly]);

  const handleKill = async (entry: PortEntry) => {
    try {
      await api.killPort(entry.pid);
      onNotify(`Terminated ${entry.process_name} (PID ${entry.pid})`);
      setConfirmPid(null);
      window.setTimeout(load, 400);
    } catch (e) {
      onNotify(`${e}`);
    }
  };

  const handleOpen = async (port: number) => {
    try {
      await api.openPort(port);
    } catch (e) {
      onNotify(`${e}`);
    }
  };

  return (
    <div className="pd-container">
      <div className="pd-section-head">
        <h1 className="pd-title">Ports</h1>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <input
            type="text"
            aria-label="Filter ports or processes"
            placeholder="Filter port or process…"
            spellCheck={false}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ width: 200 }}
          />
          <div className="pd-seg" role="group" aria-label="Port filter">
            <button
              type="button"
              className={`pd-seg-btn ${devOnly ? "active" : ""}`}
              onClick={() => setDevOnly(true)}
            >
              Dev
            </button>
            <button
              type="button"
              className={`pd-seg-btn pd-seg-all num ${!devOnly ? "active" : ""}`}
              onClick={() => setDevOnly(false)}
            >
              All ({ports.length})
            </button>
          </div>
          <button
            type="button"
            className="pd-btn"
            onClick={load}
            disabled={loading}
            aria-label="Refresh ports"
          >
            <ArrowsClockwise size={16} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="pd-error-box" role="alert">
          <span className="pd-error-text">
            <WarningCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </span>
          <button type="button" className="pd-btn sm" onClick={load}>
            Retry
          </button>
        </div>
      )}

      <div className="pd-card pd-table-card">
        {loading && ports.length === 0 ? (
          <div className="pd-app-list" style={{ padding: "12px 0" }} aria-label="Loading ports">
            <div className="pd-skeleton pd-skeleton-row" />
            <div className="pd-skeleton pd-skeleton-row" />
            <div className="pd-skeleton pd-skeleton-row" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="pd-empty">
            <span>
              {devOnly ? "No dev ports listening right now" : "No matching ports found"}
            </span>
            {devOnly && ports.length > 0 && (
              <button
                type="button"
                className="pd-btn sm"
                onClick={() => setDevOnly(false)}
              >
                Show all ports
              </button>
            )}
          </div>
        ) : (
          <div className="pd-table-wrap">
            <table className="pd-table">
              <thead>
                <tr>
                  <th>Port</th>
                  <th>Process</th>
                  <th>PID</th>
                  <th style={{ textAlign: "right" }}>RAM</th>
                  <th className="pd-ports-actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={`${p.port}-${p.pid}`}>
                    <td>
                      <span className={`pd-port-num ${p.is_dev_port ? "is-dev" : ""}`}>
                        :{p.port}
                      </span>
                    </td>
                    <td>{p.process_name}</td>
                    <td className="num pd-secondary">{p.pid}</td>
                    <td className="num pd-secondary" style={{ textAlign: "right" }}>
                      {p.memory_mb.toFixed(1)} MB
                    </td>
                    <td className="pd-ports-actions-col">
                      <div className="pd-ports-actions">
                        {!p.is_protected && confirmPid === p.pid ? (
                          <>
                            <button
                              type="button"
                              className="pd-btn sm danger"
                              onClick={() => handleKill(p)}
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              className="pd-btn sm"
                              onClick={() => setConfirmPid(null)}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="pd-btn sm"
                              onClick={() => handleOpen(p.port)}
                              title={`Open http://localhost:${p.port}`}
                            >
                              <Globe size={14} aria-hidden="true" />
                              <span>Open</span>
                            </button>
                            {!p.is_protected && (
                              <button
                                type="button"
                                className="pd-btn sm icon-only"
                                onClick={() => setConfirmPid(p.pid)}
                                aria-label={`Terminate ${p.process_name} PID ${p.pid}`}
                                title={`Terminate PID ${p.pid}`}
                              >
                                <Trash size={14} aria-hidden="true" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
