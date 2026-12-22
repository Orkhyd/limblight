import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { installDemo } from "./demo";
import { inPlexHub, PlexHub } from "./pages/PlexHub";
import "./styles.css";
import "./programme.css";
import "./interior.css";
import { programme } from "./programme";
import { followSystemTheme } from "./theme";

// The demo site answers the API itself (demo.ts); dropped from the real
// build, where MODE is "production".
if (import.meta.env.MODE === "demo") installDemo();

// The Plex hub wears Plex's colour (styles.css, [data-hub="plex"]).
if (inPlexHub()) document.documentElement.dataset.hub = "plex";
else if (programme) document.documentElement.dataset.edition = "programme";

// Nuit or Rose (theme.ts); public/theme.js already set it for the paint.
followSystemTheme();

const root = document.getElementById("root");
if (root) {
    createRoot(root).render(
        <StrictMode>{inPlexHub() ? <PlexHub /> : <App />}</StrictMode>,
    );
}

// Installable PWA (public/sw.js). Not in `vite dev`, where a worker
// caching the shell would fight hot reload.
if (
    import.meta.env.PROD &&
    import.meta.env.MODE !== "demo" &&
    "serviceWorker" in navigator
) {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
}
