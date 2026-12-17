import { isUnsupportedDevice } from "./voxel-device-guard.js";

const root = document.getElementById("voxel-app-root");
const guard = document.querySelector("[data-voxel-mobile-guard]");
if (isUnsupportedDevice(window)) {
    if (guard) guard.hidden = false;
    if (root) root.inert = true;
} else if (root) {
    import("./voxel-controller.js")
        .then((mod) => mod.createVoxelApp(root))
        .catch((err) => {
            console.error("Voxel boot failed:", err);
            const fallback = root.querySelector("[data-voxel-fallback]");
            if (fallback) {
                const detail = err && err.message ? err.message : "Module load failed";
                fallback.textContent = `Unable to start Voxel World (${detail}). Press Ctrl+Shift+R to refresh.`;
                fallback.hidden = false;
            }
        });
}
