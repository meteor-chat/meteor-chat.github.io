import { createCrowdController } from "./crowd-controller.js";

const root = document.getElementById("crowd-root");
if (root) {
    window.__crowdController = createCrowdController(root);
}
