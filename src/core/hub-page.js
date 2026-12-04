import { renderHub } from "./hub-render.js";
import { setupCommandPalette } from "./command-palette.js";

const PAGE_HUB = document.body?.dataset?.hub;

if (PAGE_HUB) {
    renderHub(document, PAGE_HUB);
}
setupCommandPalette(document);
