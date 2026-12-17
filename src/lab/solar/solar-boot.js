import { createSolarSystemApp } from "./solar-controller.js";

const root = document.getElementById("solar-app-root");
const app = createSolarSystemApp(root);
window.addEventListener("pagehide", () => {
    if (app) app.destroy();
});
