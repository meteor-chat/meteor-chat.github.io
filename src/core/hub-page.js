import { renderHub } from "./hub-render.js";

const PAGE_HUB = document.body?.dataset?.hub;

if (PAGE_HUB) {
    renderHub(document, PAGE_HUB);
}
