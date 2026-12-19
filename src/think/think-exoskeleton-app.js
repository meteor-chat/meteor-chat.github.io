import { EXOSKELETON_CASES } from "./think-cases-exoskeleton.js";
import { mountStandaloneArenaApp } from "./think-ui-shared.js";
import { mountExoskeletonView } from "./think-views-exoskeleton.js";

export function createExoskeletonApp(doc = document, opts = {}) {
    return mountStandaloneArenaApp(doc, {
        axis: "exoskeleton",
        title: "AI Exoskeleton Lab (Think-First)",
        description: "Kunci hipotesis pribadi terlebih dahulu sebelum membuka draf otomatis, lalu audit keakuratan angka, konteks, dan kalibrasi keyakinan Anda.",
        cases: EXOSKELETON_CASES,
        mountView: mountExoskeletonView,
        ...opts
    });
}

if (typeof document !== "undefined" && document.getElementById("arena-main")?.dataset?.arena === "exoskeleton") {
    createExoskeletonApp(document);
}
