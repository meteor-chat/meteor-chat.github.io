import { RADAR_CASES } from "./think-cases-radar.js";
import { mountStandaloneArenaApp } from "./think-ui-shared.js";
import { mountRadarView } from "./think-views-radar.js";

export function createRadarApp(doc = document, opts = {}) {
    return mountStandaloneArenaApp(doc, {
        axis: "radar",
        title: "Slop & Consensus Radar",
        description: "Deteksi rekayasa ilusi konsensus, pemicu emosi primitif, dan hilangnya penyebut statistik tanpa menjadi sinis pada laporan valid.",
        cases: RADAR_CASES,
        mountView: mountRadarView,
        ...opts
    });
}

if (typeof document !== "undefined" && document.getElementById("arena-main")?.dataset?.arena === "radar") {
    createRadarApp(document);
}
