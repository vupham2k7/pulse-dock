import React, { useState } from "react";
import { FolderPlus, Plus, Trash, WarningCircle } from "@phosphor-icons/react";
import { api, type DistractionRule, type WorkspaceProfile } from "../lib/api";

interface ProfilesViewProps {
  profiles: WorkspaceProfile[];
  rules: DistractionRule[];
  onProfilesChange: (next: WorkspaceProfile[]) => void;
  onRulesChange: (next: DistractionRule[]) => void;
  onNotify: (msg: string) => void;
}

const BADGE_COLORS = [
  { id: "amber", hex: "#d97706" },
  { id: "blue", hex: "#3b82f6" },
  { id: "mint", hex: "#14b8a6" },
  { id: "slate", hex: "#71717a" },
  { id: "sky", hex: "#0ea5e9" },
  { id: "orange", hex: "#f97316" },
];

function getDotHex(id: string): string {
  return BADGE_COLORS.find((c) => c.id === id)?.hex || "#71717a";
}

export const ProfilesView: React.FC<ProfilesViewProps> = ({
  profiles,
  rules,
  onProfilesChange,
  onRulesChange,
  onNotify,
}) => {
  const [name, setName] = useState("");
  const [autoMin, setAutoMin] = useState(50);
  const [badgeColor, setBadgeColor] = useState("mint");
  const [targetsText, setTargetsText] = useState("");
  const [profileError, setProfileError] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [newRule, setNewRule] = useState("");
  const [ruleError, setRuleError] = useState("");
  const [addingRule, setAddingRule] = useState(false);

  const handleAddFolder = async () => {
    const picked = await api.pickFolder();
    if (!picked) return;
    setTargetsText((prev) => (prev.trim() ? `${prev.trim()}\n${picked}` : picked));
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setProfileError("Enter a profile name");
      return;
    }
    setProfileError("");
    setSavingProfile(true);
    const targets = targetsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const id = `${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}`;
    try {
      const next = await api.saveProfile({
        id,
        name: trimmed,
        badge_color: badgeColor,
        auto_focus_min: Math.max(0, Math.min(180, Number(autoMin) || 0)),
        targets,
        windows: [],
      });
      onProfilesChange(next);
      setName("");
      setTargetsText("");
      onNotify(`Saved profile ${trimmed}`);
    } catch (err) {
      setProfileError(String(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeleteProfile = async (id: string, pName: string) => {
    try {
      const next = await api.deleteProfile(id);
      onProfilesChange(next);
      onNotify(`Deleted profile ${pName}`);
    } catch (err) {
      onNotify(`${err}`);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const pat = newRule.trim();
    if (!pat) {
      setRuleError("Enter a keyword or executable name");
      return;
    }
    setRuleError("");
    setAddingRule(true);
    try {
      const next = await api.addRule(pat);
      onRulesChange(next);
      setNewRule("");
      onNotify(`Added rule ${pat.toLowerCase()}`);
    } catch (err) {
      setRuleError(String(err));
    } finally {
      setAddingRule(false);
    }
  };

  return (
    <div className="pd-container">
      <h1 className="pd-title">Profiles</h1>

      <div className="pd-split">
        <div className="pd-card">
          <span className="pd-card-title">Workspaces</span>

          {profiles.length === 0 ? (
            <div className="pd-empty">
              <span>No workspace profiles created yet</span>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {profiles.map((p) => {
                const winCount = p.windows?.length || 0;
                return (
                  <div key={p.id} className="pd-rule-row">
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        minWidth: 0,
                        flex: 1,
                      }}
                    >
                      <span
                        className="pd-profile-dot"
                        style={{ background: getDotHex(p.badge_color) }}
                        aria-hidden="true"
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="pd-profile-name">{p.name}</div>
                        <div className="pd-profile-row-meta num">
                          {winCount > 0 && (
                            <span>
                              {winCount} window{winCount === 1 ? "" : "s"}
                            </span>
                          )}
                          <span>
                            {p.targets.length} target{p.targets.length === 1 ? "" : "s"}
                          </span>
                          <span>{p.auto_focus_min}m focus</span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="pd-btn sm icon-only"
                      onClick={() => handleDeleteProfile(p.id, p.name)}
                      aria-label={`Delete ${p.name}`}
                    >
                      <Trash size={14} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="pd-form-stack" noValidate>
            <span className="pd-card-title">New profile</span>
            <div className="pd-form-grid">
              <input
                type="text"
                name="profileName"
                aria-label="Profile name"
                aria-invalid={Boolean(profileError)}
                placeholder="Profile name…"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (profileError) setProfileError("");
                }}
              />
              <input
                type="number"
                name="autoFocusMin"
                aria-label="Auto focus minutes"
                min={0}
                max={180}
                value={autoMin}
                onChange={(e) => setAutoMin(Number(e.target.value))}
                title="Auto-focus minutes (0 to disable)"
                placeholder="Minutes"
              />
            </div>

            {profileError && (
              <span className="pd-field-error" role="alert">
                <WarningCircle
                  size={14}
                  aria-hidden="true"
                  style={{ verticalAlign: "-2px", marginRight: 4 }}
                />
                {profileError}
              </span>
            )}

            <div className="pd-color-row">
              {BADGE_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`pd-color-dot ${badgeColor === c.id ? "active" : ""}`}
                  style={{ background: c.hex }}
                  onClick={() => setBadgeColor(c.id)}
                  aria-label={`Dot color ${c.id}`}
                  aria-pressed={badgeColor === c.id}
                />
              ))}
              <button
                type="button"
                className="pd-btn sm"
                style={{ marginLeft: "auto" }}
                onClick={handleAddFolder}
              >
                <FolderPlus size={14} aria-hidden="true" />
                <span>Add folder</span>
              </button>
            </div>

            <textarea
              rows={3}
              name="targets"
              aria-label="Launch targets"
              spellCheck={false}
              placeholder="One folder path, file, or URL per line…"
              value={targetsText}
              onChange={(e) => setTargetsText(e.target.value)}
              style={{ resize: "vertical" }}
            />

            <div>
              <button type="submit" className="pd-btn primary" disabled={savingProfile}>
                <Plus size={16} aria-hidden="true" />
                <span>{savingProfile ? "Saving…" : "Save profile"}</span>
              </button>
            </div>
          </form>
        </div>

        <div className="pd-card">
          <span className="pd-card-title">Distraction rules</span>

          <form
            onSubmit={handleAddRule}
            style={{ display: "flex", flexDirection: "column", gap: 8 }}
            noValidate
          >
            <div style={{ display: "flex", gap: 8 }}>
              <input
                type="text"
                name="rulePattern"
                aria-label="Distraction keyword or executable"
                aria-invalid={Boolean(ruleError)}
                spellCheck={false}
                placeholder="Keyword or .exe…"
                value={newRule}
                onChange={(e) => {
                  setNewRule(e.target.value);
                  if (ruleError) setRuleError("");
                }}
                style={{ flex: 1, minWidth: 0 }}
              />
              <button
                type="submit"
                className="pd-btn primary icon-only"
                disabled={addingRule}
                aria-label="Add distraction rule"
              >
                <Plus size={16} aria-hidden="true" />
              </button>
            </div>
            {ruleError && (
              <span className="pd-field-error" role="alert">
                {ruleError}
              </span>
            )}
          </form>

          {rules.length === 0 ? (
            <div className="pd-empty">
              <span>No distraction rules configured</span>
            </div>
          ) : (
            <div className="pd-rule-list">
              {rules.map((r) => (
                <div key={r.id} className="pd-rule-row">
                  <label className="pd-rule-label">
                    <input
                      type="checkbox"
                      checked={r.enabled}
                      onChange={async (e) => {
                        const next = await api.toggleRule(r.id, e.target.checked);
                        onRulesChange(next);
                      }}
                    />
                    <span
                      style={{
                        opacity: r.enabled ? 1 : 0.45,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {r.pattern}
                    </span>
                  </label>
                  <button
                    type="button"
                    className="pd-btn sm icon-only"
                    onClick={async () => {
                      const next = await api.deleteRule(r.id);
                      onRulesChange(next);
                    }}
                    aria-label={`Delete rule ${r.pattern}`}
                  >
                    <Trash size={14} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
