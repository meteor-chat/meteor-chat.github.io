import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { FORMULAS } from "../src/math/math-formulas.js";
import { FORMULA_NAMES } from "../src/math/math-formula-names.js";
import { FORM_COUNT } from "../src/math/math-refs.js";
import { hasForm } from "../src/math/math-modules.js";
import { getFormulaUrl, parseFormulaUrl, FORMULA_CATEGORIES } from "../src/math/math-routes.js";
import {
    DEFAULT_KNN_POINTS,
    DEFAULT_KNN_QUERY,
    computeKnn
} from "../src/math/calculators/math-calc-44-engine.js";
import { initMath44 } from "../src/math/calculators/math-calc-44.js";

function loadKatex(fileUrl) {
    const code = fs.readFileSync(fileUrl, "utf-8");
    const mod = { exports: {} };
    const fn = new Function("module", "exports", code);
    fn(mod, mod.exports);
    return mod.exports;
}

function visibleText(root) {
    if (!root) return "";
    const clone = root.cloneNode(true);
    clone.querySelectorAll(".katex-mathml, style, script").forEach((el) => el.remove());
    return (clone.textContent || "").replace(/\s+/g, " ").trim();
}

function proseOnlyText(root) {
    if (!root) return "";
    const clone = root.cloneNode(true);
    clone.querySelectorAll(".katex, .katex-mathml, style, script").forEach((el) => el.remove());
    return (clone.textContent || "").replace(/\s+/g, " ").trim();
}

const BANNED_STEMS = [
    "anda", "kamu", "kalian",
    "pakai", "dipakai", "memakai", "nunjukin", "bikin",
    "jendela", "antarmuka", "peramban", "daring", "pustaka", "penamaan",
    "memungkinkan", "mendelegasikan", "komprehensif", "mendalam",
    "harfiah", "harafiah", "keajaiban", "konseptual", "teoritis",
    "mempersepsikan", "canggih", "mumpuni", "terdepan", "mutakhir",
    "dinamika", "produktif", "membangkitkan", "diperluas", "eksplisit",
    "sah", "justru", "bersifat", "menusuk", "andal", "handal",
    "konservatif", "berorientasi", "kerap", "sempurna", "toleran",
    "baku", "perspektif", "konservasi", "intra-segmen", "mutlak",
    "pedagogis", "tersegmentasi", "interkoneksi", "konektivitas",
    "hierarki", "hierarkis",
    "distribusi", "validasi", "valid", "signifikan", "akurat",
    "efektif", "efisiensi", "end-to-end", "terverifikasi",
    "pembelajaran", "karakteristik", "mengindikasikan", "membuktikan",
    "strategi", "mekanisme", "domain", "nyata", "sederhana",
    "identik", "dinamis", "praktik", "serial"
];

const BANNED_PHRASES = [
    "teknologi penting", "yang memungkinkan", "yang memudahkan",
    "di layar", "secara luas", "menjadi bukti", "ke layar", "pada layar",
    "ditampilkan ke layar", "dicetak pada layar", "menegaskan bahwa",
    "menunjukkan bahwa", "menunjukkan penerapan", "tangkapan layar",
    "tanpa ini", "bersifat tertutup", "secara visual",
    "namun perlu diperhatikan", "berbeda dengan itu",
    "memungkinkan algoritma untuk", "inti algoritma ada pada",
    "pemecahan solusi dilakukan dengan", "program ini menyelesaikan masalah",
    "perlu diperhatikan", "intinya:"
];

function assertStyleText(text) {
    const low = text.toLowerCase();
    expect(text.includes(";")).toBe(false);
    expect(text.includes("\u2014")).toBe(false);
    expect(text.includes("\u2013")).toBe(false);
    expect(text.includes("\u2192")).toBe(false);
    for (const phrase of BANNED_PHRASES) {
        expect(low.includes(phrase), `banned phrase "${phrase}" in "${text}"`).toBe(false);
    }
    for (const stem of BANNED_STEMS) {
        const re = new RegExp(`(?<![a-z])${stem}(?![a-z])`, "i");
        expect(re.test(low), `banned stem "${stem}" in "${text}"`).toBe(false);
    }
}

function assertAllKnnExplanationsUseKatex(root) {
    const boxes = root.querySelectorAll(".lr-explain-box");
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) {
        const items = box.querySelectorAll(".lr-explain-item");
        expect(items.length).toBeGreaterThanOrEqual(2);
        const prose = proseOnlyText(box);
        expect(prose).not.toMatch(/[0-9%=+*/<>]/);
        expect(prose).not.toMatch(/(?<![a-zA-Z])[a-zA-Z](?![a-zA-Z])/);
        assertStyleText(prose);
    }
}

describe("Formula 44: K-Nearest Neighbours (Kecerdasan Artifisial)", () => {
    it("matches Week 13 Session 1 S1-S8 defaults, ties, sensitivity, and 1/d^2 weighted vote", () => {
        const res = computeKnn(
            DEFAULT_KNN_POINTS,
            DEFAULT_KNN_QUERY.att,
            DEFAULT_KNN_QUERY.asg,
            DEFAULT_KNN_QUERY.k
        );
        expect(res.valid).toBe(true);
        expect(res.n).toBe(8);
        expect(res.sorted.map((r) => r.id)).toEqual(["S7", "S5", "S1", "S4", "S3", "S8", "S2", "S6"]);
        expect(res.sorted.map((r) => r.d2)).toEqual([58, 328, 353, 353, 733, 1033, 1053, 1418]);
        expect(res.boundaryTie).toBe(true);
        expect(res.selected.map((r) => r.id)).toEqual(["S7", "S5", "S1"]);
        expect(res.prediction).toBe("pass");
        expect(res.passCount).toBe(2);
        expect(res.failCount).toBe(1);
        expect(res.kSummary.map((item) => [item.k, item.prediction])).toEqual([
            [1, "fail"],
            [3, "pass"],
            [5, "pass"],
            [7, "pass"]
        ]);
        expect(res.weighted.prediction).toBe("fail");
        expect(res.weightedFlipped).toBe(true);
    });

    it("handles zero-distance exact matches, vote ties on even k, clamping, and validation errors", () => {
        const exact = computeKnn(DEFAULT_KNN_POINTS, 65, 55, 3);
        expect(exact.valid).toBe(true);
        expect(exact.weighted.exactMatch).toBe(true);
        expect(exact.weighted.prediction).toBe("fail");

        const evenTie = computeKnn(DEFAULT_KNN_POINTS, 72, 58, 2);
        expect(evenTie.valid).toBe(true);
        expect(evenTie.isVoteTie).toBe(true);
        expect(evenTie.prediction).toBe("fail");

        const clamped = computeKnn(DEFAULT_KNN_POINTS, 72, 58, 20);
        expect(clamped.valid).toBe(true);
        expect(clamped.kEff).toBe(8);
        expect(clamped.kClamped).toBe(true);

        expect(computeKnn([], 72, 58, 3).code).toBe("empty");
        expect(computeKnn(DEFAULT_KNN_POINTS, Number.NaN, 58, 3).code).toBe("query");
        expect(computeKnn(DEFAULT_KNN_POINTS, 72, 58, 0).code).toBe("k");
    });

    it("registers Formula 44 routes and builds static /math/ai/14", () => {
        expect(FORM_COUNT).toBe(44);
        expect(FORMULA_NAMES[44]).toBe("K-Nearest Neighbours");
        expect(FORMULAS[44]).toContain("x_j - q_j");
        expect(FORMULA_CATEGORIES[44]).toBe("Kecerdasan Artifisial");
        expect(hasForm(44)).toBe(true);
        expect(getFormulaUrl(44)).toBe("/math/ai/14");
        expect(parseFormulaUrl("/math/ai/14")).toEqual({ id: 44, category: "Kecerdasan Artifisial" });
        expect(parseFormulaUrl("/math/ai/44")).toEqual({ id: 44, category: "Kecerdasan Artifisial" });
        expect(parseFormulaUrl("/math/44")).toEqual({ id: 44, category: "Kecerdasan Artifisial" });
        expect(fs.existsSync(path.resolve(process.cwd(), "math/ai/14/index.html"))).toBe(true);
    });

    describe("Single-back-button KNN flow, 2D concentric plot, and always-on bullet KaTeX explanations", () => {
        const katexLib = loadKatex(pathToFileURL(path.resolve(process.cwd(), "vendor/katex/katex.min.js")));
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), "math.html"), "utf-8");
        const start44 = rawHtml.indexOf("<div id=\"math-calc-form-44\"");
        const end44 = rawHtml.indexOf("</template>", start44);
        const form44Html = rawHtml.slice(start44, end44);
        const texCache = new Map();

        beforeEach(() => {
            document.body.innerHTML = form44Html;
            const fragCache = new Map();
            globalThis.katex = {
                render: (expr, el, opts) => {
                    const key = `${opts && opts.displayMode ? 1 : 0}:${expr}`;
                    let frag = fragCache.get(key);
                    if (frag === undefined) {
                        let html = texCache.get(key);
                        if (html === undefined) {
                            html = katexLib.renderToString(expr, opts);
                            texCache.set(key, html);
                        }
                        const tpl = document.createElement("template");
                        tpl.innerHTML = html;
                        frag = tpl.content;
                        fragCache.set(key, frag);
                    }
                    el.textContent = "";
                    el.appendChild(frag.cloneNode(true));
                }
            };
        });

        afterEach(() => {
            delete globalThis.katex;
        });

        it("renders default S1-S8 KNN flow with 1 button, concentric rings SVG, and live query recalculation", () => {
            initMath44();
            const form = document.getElementById("math-calc-form-44");
            const tbody = document.getElementById("math44-tabulate-body");
            const steps = document.getElementById("math44-steps-container");

            expect(form.querySelectorAll("button").length).toBe(1);
            expect(form.classList.contains("lr-explain-open")).toBe(true);
            expect(form.querySelectorAll(".lr-explain-box").length).toBe(6);
            expect(visibleText(form)).not.toContain("Intinya:");
            expect(tbody.children.length).toBe(9);
            expect(document.getElementById("math44-n-val").querySelector(".katex-html").textContent).toBe("8");
            expect(steps.querySelectorAll(".knn-chart-svg")).toHaveLength(1);
            expect(steps.querySelectorAll(".knn-pt").length).toBe(8);
            expect(document.getElementById("math44-vote-badge").textContent).toContain("PASS");
            expect(document.getElementById("math44-weighted-badge").textContent).toContain("FAIL");
            assertAllKnnExplanationsUseKatex(form);

            const inK = document.getElementById("math44-in-k");
            inK.value = "1";
            inK.dispatchEvent(new window.Event("input"));
            expect(document.getElementById("math44-vote-badge").textContent).toContain("FAIL");
            assertAllKnnExplanationsUseKatex(form);

            const inAtt = document.getElementById("math44-in-att");
            inAtt.value = "250";
            inAtt.dispatchEvent(new window.Event("input"));
            expect(steps.textContent).toContain("Sinyal jarak jauh");
            assertAllKnnExplanationsUseKatex(form);

            inK.value = "0";
            inK.dispatchEvent(new window.Event("input"));
            const warn = steps.querySelector(".lr-subnote-warn");
            expect(warn).not.toBeNull();
            assertStyleText(proseOnlyText(warn));
        }, 25000);
    });

    it("complies with zero-comment, zero-em-dash, line-limit, and TeX CSS rules", () => {
        const files = [
            "src/math/calculators/math-calc-44-engine.js",
            "src/math/calculators/math-calc-44-visuals.js",
            "src/math/calculators/math-calc-44-explain.js",
            "src/math/calculators/math-calc-44-cards.js",
            "src/math/calculators/math-calc-44.js",
            "tests/math-knn.test.js"
        ];
        const blockComment = new RegExp("\\/\\*[\\s\\S]*?\\*\\/");
        const lineComment = new RegExp("(^|\\s)\\/\\/");
        for (const rel of files) {
            const c = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
            expect(c.split(/\r?\n/).length, `${rel} too long`).toBeLessThanOrEqual(1000);
            expect(c.includes("\u2014"), `${rel} has em-dash`).toBe(false);
            expect(blockComment.test(c), `${rel} has block comment`).toBe(false);
            expect(lineComment.test(c), `${rel} has line comment`).toBe(false);
        }
        const css = fs.readFileSync(path.resolve(process.cwd(), "styles/math.css"), "utf-8");
        const lrCss = css.slice(css.indexOf(".lr-page"));
        expect(lrCss.includes("KaTeX_Main")).toBe(true);
        expect(lrCss.includes("Roboto Mono")).toBe(false);
        expect(lrCss.includes("700")).toBe(false);
    });
});
