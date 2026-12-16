import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./style.css";

// Register the existing notification service worker for every visitor,
// including signed-out users, so the app shell can meet PWA requirements.
// Keep the worker itself unchanged: it owns the current push/click handlers.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker
      .register("/service-worker.js", { scope: "/" })
      .catch((error) => {
        console.error("Dental World service worker registration failed:", error);
      });
  }, { once: true });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
