import { isUnsupportedDevice } from "./gta-device-guard.js";

const root = document.getElementById("gta-app-root");
const guard = document.querySelector("[data-gta-mobile-guard]");
if (isUnsupportedDevice(window)) {
    if (guard) guard.hidden = false;
    if (root) root.inert = true;
} else if (root) {
    import("./gta-controller.js")
        .then((mod) => mod.createGtaApp(root))
        .catch((err) => {
            console.error("Los Santos boot failed:", err && err.stack ? err.stack : err);
            const loader = root.querySelector("[data-gta-loader]");
            if (loader) loader.hidden = true;
            const fallback = root.querySelector("[data-gta-fallback]");
            if (fallback) {
                const detail = err && err.message ? err.message : "Module load failed";
                fallback.textContent = `Unable to start Los Santos 3D (${detail}). Press Ctrl+Shift+R to refresh.`;
                fallback.hidden = false;
            }
        });
}
