import React, { useEffect, useState } from "react";
import { ArrowsClockwise, Check, FloppyDisk, List, X } from "@phosphor-icons/react";
import { api, type CaptureSession, type WorkspaceProfile } from "../lib/api";

const NEW_WS_VALUE = "__new__";

export const DesktopCaptureOverlay: React.FC = () => {
  const [session, setSession] = useState<CaptureSession | null>(null);
  const [profiles, setProfiles] = useState<WorkspaceProfile[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [listOpen, setListOpen] = useState(false);
  const [targetId, setTargetId] = useState<string>(NEW_WS_VALUE);
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<{ name: string; count: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const dpr = window.devicePixelRatio || 1;

  const hydrate = (next: CaptureSession) => {
    setSession(next);
    setSelected(new Set());
    setSavedBanner(null);
    setErrorMsg("");
    setListOpen(false);
  };

  useEffect(() => {
    api.getCaptureSession().then(hydrate).catch(() => {});
    api
      .listProfiles()
      .then((list) => {
        setProfiles(list);
        if (list.length > 0) setTargetId(NEW_WS_VALUE);
      })
      .catch(() => {});

    let unSession: (() => void) | undefined;
    api
      .onOverlaySession((s) => {
        hydrate(s);
        api.listProfiles().then(setProfiles).catch(() => {});
      })
      .then((u) => (unSession = u));

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        api.closeCaptureOverlay().catch(() => {});
      }
    };
    window.addEventListener("keydown", onEsc);
    return () => {
      window.removeEventListener("keydown", onEsc);
      unSession?.();
    };
  }, []);

  const toggleIdx = (idx: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
    setErrorMsg("");
  };

  const handleRefresh = async () => {
    try {
      const next = await api.refreshCaptureSession();
      hydrate(next);
    } catch {
      setErrorMsg("Failed to refresh windows");
    }
  };

  const handleSave = async () => {
    if (!session) return;
    const chosen = session.windows.filter((_, idx) => selected.has(idx));
    if (chosen.length === 0) return;

    const isOverwrite = targetId !== NEW_WS_VALUE;
    const fallbackName = newName.trim();
    if (!isOverwrite && !fallbackName) {
      setErrorMsg("Enter a workspace name");
      return;
    }

    setSaving(true);
    setErrorMsg("");
    try {
      const saved = await api.saveCapturedWorkspace({
        targetProfileId: isOverwrite ? targetId : null,
        newName: isOverwrite ? null : fallbackName,
        autoFocusMin: 50,
        windows: chosen,
      });
      setSavedBanner({ name: saved.name, count: chosen.length });
      window.setTimeout(() => {
        setSavedBanner(null);
        setNewName("");
        api.closeCaptureOverlay().catch(() => {});
      }, 950);
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setSaving(false);
    }
  };

  const windows = session?.windows || [];
  const canSave =
    !saving &&
    selected.size > 0 &&
    (targetId !== NEW_WS_VALUE || newName.trim().length > 0);

  return (
    <div
      className="ov-root"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && listOpen) {
          setListOpen(false);
        }
      }}
    >
      <div className="ov-hint">
        <span>Click windows to select</span>
        <span>
          <kbd>Esc</kbd> to cancel
        </span>
      </div>

      {session &&
        windows.map((w, idx) => {
          const isSel = selected.has(idx);
          const isHov = hoveredIdx === idx;
          const left = (w.screen_x - session.virtual_x) / dpr;
          const top = (w.screen_y - session.virtual_y) / dpr;
          const width = w.screen_width / dpr;
          const height = w.screen_height / dpr;

          return (
            <button
              key={`${w.exe_path}-${idx}-${w.z_order}`}
              type="button"
              className={`ov-win-box ${isSel ? "is-selected" : ""} ${isHov ? "is-hovered" : ""}`}
              style={{
                left,
                top,
                width,
                height,
                zIndex: Math.max(10, 1000 - w.z_order),
              }}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx((cur) => (cur === idx ? null : cur))}
              onClick={(e) => {
                e.stopPropagation();
                toggleIdx(idx);
              }}
              aria-pressed={isSel}
              aria-label={`${isSel ? "Deselect" : "Select"} ${w.app_name}: ${w.title}`}
            >
              {(isSel || isHov) && (
                <span className="ov-win-label">
                  <span>{w.app_name}</span>
                  <span className="ov-win-title">{w.title}</span>
                </span>
              )}
              {isSel && (
                <span className="ov-win-check" aria-hidden="true">
                  <Check size={14} />
                </span>
              )}
            </button>
          );
        })}

      {savedBanner ? (
        <div className="ov-saved-pill" role="status" aria-live="polite">
          <span className="ov-saved-dot" aria-hidden="true">
            <Check size={14} />
          </span>
          <span>
            Saved {savedBanner.count} window{savedBanner.count === 1 ? "" : "s"} to{" "}
            {savedBanner.name}
          </span>
        </div>
      ) : (
        <div className="ov-dock-wrap">
          {listOpen && (
            <div className="ov-list-pop" role="region" aria-label="Open windows list">
              <div className="ov-list-head">
                <span className="num">Open windows ({windows.length})</span>
                <button
                  type="button"
                  className="ov-icon-btn"
                  onClick={handleRefresh}
                  title="Refresh window list"
                  aria-label="Refresh window list"
                >
                  <ArrowsClockwise size={14} aria-hidden="true" />
                </button>
              </div>
              <div className="ov-list-scroll">
                {!session ? (
                  <div className="ov-list-empty">Loading windows…</div>
                ) : windows.length === 0 ? (
                  <div className="ov-list-empty">No eligible windows found</div>
                ) : (
                  windows.map((w, idx) => {
                    const isSel = selected.has(idx);
                    return (
                      <button
                        key={`list-${w.exe_path}-${idx}`}
                        type="button"
                        className={`ov-list-row ${isSel ? "selected" : ""}`}
                        onClick={() => toggleIdx(idx)}
                      >
                        <span className={`ov-cb ${isSel ? "checked" : ""}`} aria-hidden="true">
                          {isSel && <Check size={12} />}
                        </span>
                        <span className="ov-list-meta">
                          <span className="ov-list-app">{w.app_name}</span>
                          <span className="ov-list-title" title={w.title}>
                            {w.title}
                          </span>
                        </span>
                        <span className="ov-list-dim">
                          {w.maximized ? "Max" : `${w.width}x${w.height}`}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div className="ov-dock" role="toolbar" aria-label="Capture workspace controls">
            {errorMsg && (
              <div className="ov-error" role="alert">
                {errorMsg}
              </div>
            )}

            <span className="ov-count">{selected.size} selected</span>

            <span className="ov-div" aria-hidden="true" />

            <button
              type="button"
              className={`ov-dock-btn ${listOpen ? "active" : ""}`}
              onClick={() => setListOpen((o) => !o)}
            >
              <List size={16} aria-hidden="true" />
              <span>List</span>
            </button>
            <button
              type="button"
              className="ov-dock-btn"
              disabled={windows.length === 0}
              onClick={() => setSelected(new Set(windows.map((_, i) => i)))}
            >
              Select all
            </button>
            <button
              type="button"
              className="ov-dock-btn"
              disabled={selected.size === 0}
              onClick={() => setSelected(new Set())}
            >
              Clear
            </button>

            <span className="ov-div" aria-hidden="true" />

            <select
              className="ov-select"
              value={targetId}
              onChange={(e) => {
                setTargetId(e.target.value);
                setErrorMsg("");
              }}
              aria-label="Destination workspace"
            >
              <option value={NEW_WS_VALUE}>New workspace…</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  Overwrite: {p.name}
                </option>
              ))}
            </select>

            {targetId === NEW_WS_VALUE && (
              <input
                type="text"
                className="ov-name-input"
                aria-label="New workspace name"
                placeholder="Name…"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setErrorMsg("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && canSave) handleSave();
                }}
              />
            )}

            <button
              type="button"
              className="ov-save-btn"
              disabled={!canSave}
              onClick={handleSave}
            >
              <FloppyDisk size={16} aria-hidden="true" />
              <span>{saving ? "Saving…" : targetId === NEW_WS_VALUE ? "Save" : "Overwrite"}</span>
            </button>

            <button
              type="button"
              className="ov-icon-btn"
              onClick={() => api.closeCaptureOverlay().catch(() => {})}
              aria-label="Close overlay"
              title="Cancel (Esc)"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
