import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import "./aurora.css";
import "./interaction.css";

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => {
      // The app remains usable when a browser disables offline storage.
    });
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

