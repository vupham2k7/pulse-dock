import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "./styles/tokens.css";
import "./styles/app.css";
import { App } from "./App";
import { DesktopCaptureOverlay } from "./components/DesktopCaptureOverlay";
import { DesktopWidget } from "./components/DesktopWidget";

const viewParam = new URLSearchParams(window.location.search).get("view");
const isOverlay = viewParam === "overlay";
const isWidget = viewParam === "widget";

function syncStoredTheme() {
  const queryTheme = new URLSearchParams(window.location.search).get("theme");
  const pref = queryTheme || localStorage.getItem("pulsedock_theme") || "auto";
  const sysDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true;
  const resolved = pref === "auto" ? (sysDark ? "gnome-dark" : "gnome-light") : pref;
  document.documentElement.dataset.theme = resolved;
}

if (isOverlay || isWidget) {
  document.documentElement.classList.add(isOverlay ? "is-overlay-window" : "is-widget-window");
  syncStoredTheme();
  window.addEventListener("storage", (e) => {
    if (e.key === "pulsedock_theme") syncStoredTheme();
  });
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener("change", syncStoredTheme);
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {isOverlay ? (
      <DesktopCaptureOverlay />
    ) : isWidget ? (
      <DesktopWidget />
    ) : (
      <App />
    )}
  </React.StrictMode>
);
