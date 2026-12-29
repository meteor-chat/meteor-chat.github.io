import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadKatex } from "../scripts/lib/load-katex.mjs";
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
import { leaveMath39 } from "../src/math/calculators/math-calc-39.js";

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

const FORBIDDEN_STYLE_SYMBOLS = /[;\u2014\u2013\u2192]/;
const FORBIDDEN_STYLE_WORDS = /\b(?:(?:anda|kamu|kalian|justru|kerap|sah|nunjukin|antarmuka|peramban|daring|pustaka|penamaan|memungkinkan|mendelegasikan|komprehensif|mendalam|harfiah|harafiah|keajaiban|konseptual|teoritis|mempersepsikan|canggih|mumpuni|terdepan|mutakhir|dinamika|produktif|membangkitkan|diperluas|eksplisit|bersifat|menusuk|andal|handal|konservatif|berorientasi|sempurna|toleran|baku|perspektif|konservasi|intra-segmen|pedagogis|tersegmentasi|interkoneksi|konektivitas|hierarki|hierarkis|end-to-end|terverifikasi|verifikasi|mengindikasikan|membuktikan|domain)|(?:mem|men|meng|meny|me|pem|pen|peng|peny|pe|di|ter|ber|per|ke)?(?:pakai|memakai|pemakai|bikin|jendela|mutlak|pemutlakan|distribusi|validasi|valid|signifikan|akurat|efektif|efisiensi|efisien|pembelajaran|karakteristik|strategi|mekanisme|nyata|sederhana|identik|dinamis|praktik|serial)(?:an|kan|i|nya|itas)?)\b/i;
const FORBIDDEN_STYLE_PHRASES = [
    "teknologi penting",
    "yang memungkinkan",
    "yang memudahkan",
    "di layar",
    "secara luas",
    "menjadi bukti",
    "ke layar",
    "pada layar",
    "ditampilkan ke layar",
    "dicetak pada layar",
    "menegaskan bahwa",
    "menunjukkan bahwa",
    "menunjukkan penerapan",
    "tangkapan layar",
    "tanpa ini",
    "bersifat tertutup",
    "secara visual",
    "namun perlu diperhatikan",
    "berbeda dengan itu",
    "memungkinkan algoritma untuk",
    "inti algoritma ada pada",
    "pemecahan solusi dilakukan dengan",
    "program ini menyelesaikan masalah",
    "perlu diperhatikan",
    "intinya:"
];

function assertStyleText(text) {
    expect(FORBIDDEN_STYLE_SYMBOLS.test(text), text).toBe(false);
    expect(FORBIDDEN_STYLE_WORDS.test(text), text).toBe(false);
    const low = text.toLowerCase();
    for (const phrase of FORBIDDEN_STYLE_PHRASES) {
        expect(low.includes(phrase), `banned phrase "${phrase}" in "${text}"`).toBe(false);
    }
}

function assertAllKnnExplanationsUseKatex(root) {
    const notes = root.querySelectorAll(".mono-sidenote");
    expect(notes.length).toBeGreaterThan(0);
    for (const note of notes) {
        const list = note.querySelector("ul.mono-sidenote-list");
        expect(list).not.toBeNull();
        const items = list.querySelectorAll("li.mono-sidenote-item");
        expect(items.length).toBeGreaterThanOrEqual(2);
        for (const li of items) {
            expect(li.querySelectorAll(".katex").length).toBeGreaterThan(0);
            const prose = proseOnlyText(li);
            expect(prose.length).toBeGreaterThan(0);
            expect(prose).not.toMatch(/[0-9%=+*/<>^]/);
            expect(prose).not.toMatch(/(?<![a-zA-Z])[a-zA-Z](?![a-zA-Z])/);
            assertStyleText(prose);
        }
    }
}

describe("Formula 44: K-Nearest Neighbours (Kecerdasan Artifisial)", () => {
    it("matches Week 13 Session 1 S1-S8 defaults, dx2/dy2, ties, sensitivity, and 1/d^2 weighted vote", () => {
        expect(DEFAULT_KNN_QUERY).toEqual({ att: 72, asg: 58, k: 3 });
        const res = computeKnn(
            DEFAULT_KNN_POINTS,
            DEFAULT_KNN_QUERY.att,
            DEFAULT_KNN_QUERY.asg,
            DEFAULT_KNN_QUERY.k
        );
        expect(res.valid).toBe(true);
        expect(res.n).toBe(8);
        expect(res.rows[0].dx2).toBe(64);
        expect(res.rows[0].dy2).toBe(289);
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
        expect(res.weighted.wPass.toFixed(6)).toBe("0.005882");
        expect(res.weighted.wFail.toFixed(6)).toBe("0.017241");

        const k5 = computeKnn(DEFAULT_KNN_POINTS, 72, 58, 5);
        expect(k5.weighted.wPass.toFixed(6)).toBe("0.007246");
        expect(k5.weighted.wFail.toFixed(6)).toBe("0.020074");
        expect(k5.weighted.prediction).toBe("fail");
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

    describe("Monograph KNN flow, provenance arrows, and Tufte KaTeX sidenotes", () => {
        const katexLib = loadKatex(pathToFileURL(path.resolve(process.cwd(), "vendor/katex/katex.min.js")));
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), "math.html"), "utf-8");
        const start44 = rawHtml.indexOf("<div id=\"math-calc-form-44\"");
        const end44 = rawHtml.indexOf("</template>", start44);
        const form44Html = rawHtml.slice(start44, end44);
        const texCache = new Map();
        const fragCache = new Map();

        beforeEach(() => {
            if (typeof localStorage !== "undefined") localStorage.clear();
            leaveMath39();
            document.body.innerHTML = form44Html;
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
            leaveMath39();
            delete globalThis.katex;
        });

        it("renders monograph layout with 3 buttons, dark/light toggle, 3-dec distances, steps 1-6 only, and live updates", () => {
            initMath44();
            const form = document.getElementById("math-calc-form-44");
            const tbody = document.getElementById("math44-tabulate-body");
            const steps = document.getElementById("math44-steps-container");
            const themeBtn = document.getElementById("math44-btn-theme");

            expect(form.classList.contains("mono-page")).toBe(true);
            expect(form.querySelectorAll("button").length).toBe(3);
            expect(document.documentElement.dataset.monoTheme).toBe("dark");
            themeBtn.click();
            expect(document.documentElement.dataset.monoTheme).toBe("light");
            themeBtn.click();
            expect(document.documentElement.dataset.monoTheme).toBe("dark");

            expect(form.querySelectorAll(".lr-explain-box").length).toBe(0);
            expect(form.querySelectorAll(".lr-step-arrow").length).toBe(0);
            expect(form.querySelectorAll(".mono-sidenote").length).toBe(6);
            expect(visibleText(form)).not.toContain("Intinya:");
            expect(visibleText(form)).not.toContain("Catatan");
            expect(tbody.children.length).toBe(9);
            expect(tbody.lastElementChild.querySelector("input").placeholder).toBe("+");
            expect(document.getElementById("knn44-th-att").querySelector(".lr-th-cap").textContent).toBe("fitur");
            expect(document.getElementById("knn44-th-out").querySelector(".lr-th-cap").textContent).toBe("target");
            expect(document.getElementById("math44-n-val").querySelector(".katex-html").textContent).toBe("8");
            expect(visibleText(steps)).toContain("18.788");
            expect(visibleText(steps)).not.toContain("18.7883");
            expect(steps.textContent).toContain("4. urutkan peringkat tetangga");
            expect(steps.textContent).toContain("6. voting mayoritas");
            expect(steps.textContent).not.toContain("voting berbobot");
            expect(document.getElementById("math44-weighted-badge")).toBeNull();
            expect(steps.querySelectorAll(".knn-chart-svg")).toHaveLength(1);
            expect(steps.querySelectorAll(".knn-pt").length).toBe(8);
            expect(form.querySelectorAll(".dt-check-strip").length).toBe(0);
            expect(form.querySelectorAll(".dt-check-pill").length).toBe(0);
            expect(document.getElementById("math44-query-note")).toBeNull();
            expect(document.getElementById("math44-plot-pred-pill")).toBeNull();
            expect(document.getElementById("math44-vote-badge")).toBeNull();
            expect(visibleText(form.querySelectorAll(".mono-sidenote")[5])).toContain("keputusan PASS");
            assertAllKnnExplanationsUseKatex(form);

            const inK = document.getElementById("math44-in-k");
            inK.value = "5";
            inK.dispatchEvent(new window.Event("input"));
            expect(visibleText(form.querySelectorAll(".mono-sidenote")[5])).toContain("keputusan PASS");
            assertAllKnnExplanationsUseKatex(form);

            inK.value = "1";
            inK.dispatchEvent(new window.Event("input"));
            expect(visibleText(form.querySelectorAll(".mono-sidenote")[5])).toContain("keputusan FAIL");
            assertAllKnnExplanationsUseKatex(form);

            const inAtt = document.getElementById("math44-in-att");
            inAtt.value = "250";
            inAtt.dispatchEvent(new window.Event("input"));
            expect(visibleText(form.querySelectorAll(".mono-sidenote")[5])).toContain("jauh melampaui");
            assertAllKnnExplanationsUseKatex(form);

            inK.value = "0";
            inK.dispatchEvent(new window.Event("input"));
            const warn = steps.querySelector(".lr-subnote-warn");
            expect(warn).not.toBeNull();
            assertStyleText(proseOnlyText(warn));
        }, 40000);

        it("draws thin interactive provenance arrows for cells, derived values, hero formula, and show-all toggle", () => {
            initMath44();
            const form = document.getElementById("math-calc-form-44");
            const rect = { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 };
            const spy = vi.spyOn(window.Element.prototype, "getBoundingClientRect").mockReturnValue(rect);
            const thin = () => {
                const paths = Array.from(form.querySelectorAll(".mono-link-layer path"));
                expect(paths.length).toBeGreaterThan(0);
                paths.forEach((p) => {
                    expect(p.hasAttribute("marker-end")).toBe(true);
                    expect(p.getAttribute("stroke-width")).toBe("1.1");
                    expect(p.getAttribute("opacity")).toBe("0.5");
                });
            };
            const esc = () => form.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

            expect(form.querySelector(".mono-fx.fx-hero-d2-den")).toBeNull();
            expect(form.querySelector(".mono-fx.fx-wf-d2-den")).toBeNull();

            form.querySelector(".mono-fx.fx-hero-d").dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            expect(form.querySelectorAll(".is-fxt").length).toBe(8);
            thin();
            esc();

            form.querySelector(".mono-fx.fx-hero-att").click();
            expect(form.querySelectorAll(".is-fxt").length).toBe(8);
            thin();
            esc();

            const dx2 = form.querySelector(".mono-src.src-knx20");
            dx2.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            expect(form.querySelector(".mono-src.src-kndx0").classList.contains("is-feed")).toBe(true);
            thin();
            esc();

            const d2 = form.querySelector(".mono-src.src-knd26");
            d2.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            expect(form.querySelectorAll(".mono-src.src-knd26.is-hot").length).toBe(2);
            thin();
            esc();

            expect(form.querySelector(".mono-src.src-knpred")).toBeNull();
            expect(form.querySelector(".mono-src.src-knWp")).toBeNull();

            const allBtn = document.getElementById("math44-btn-links");
            allBtn.click();
            expect(allBtn.getAttribute("aria-pressed")).toBe("true");
            thin();
            allBtn.click();
            expect(form.querySelectorAll(".mono-link-layer path").length).toBe(0);
            spy.mockRestore();
        }, 40000);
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
        expect(css.split(/\r?\n/).length).toBeLessThanOrEqual(1000);
        const lrCss = css.slice(css.indexOf(".lr-page"));
        expect(lrCss.includes("KaTeX_Main")).toBe(true);
        expect(lrCss.includes("Roboto Mono")).toBe(false);
        expect(lrCss.includes("700")).toBe(false);
    });
});
