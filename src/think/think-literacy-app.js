import { LITERACY_CASES } from "./think-cases-literacy.js";
import { mountStandaloneArenaApp } from "./think-ui-shared.js";
import { mountLiteracyView } from "./think-views-literacy.js";

export function createLiteracyApp(doc = document, opts = {}) {
    return mountStandaloneArenaApp(doc, {
        axis: "literacy",
        title: "Think Literacy (PISA Level 5)",
        description: "Latih daya tahan membaca teks panjang abstrak, pembedaan fakta vs opini, dan penarikan inferensi tanpa ringkasan instan.",
        cases: LITERACY_CASES,
        mountView: mountLiteracyView,
        ...opts
    });
}

if (typeof document !== "undefined" && document.getElementById("arena-main")?.dataset?.arena === "literacy") {
    createLiteracyApp(document);
}
