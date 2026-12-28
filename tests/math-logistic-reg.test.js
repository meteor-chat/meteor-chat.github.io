import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { loadKatex } from "../scripts/lib/load-katex.mjs";
import {
    DEFAULT_LOGREG_POINTS,
    sigmoid,
    computeLogisticIteration,
    computeLogisticRegression
} from "../src/math/calculators/math-calc-40-engine.js";
import { FORMULAS } from "../src/math/math-formulas.js";
import { FORMULA_NAMES } from "../src/math/math-formula-names.js";
import { FORM_COUNT } from "../src/math/math-refs.js";
import { getFormulaUrl, parseFormulaUrl } from "../src/math/math-routes.js";
import { hasForm } from "../src/math/math-modules.js";
import { initMath40 } from "../src/math/calculators/math-calc-40.js";
import { wrapNeg } from "../src/math/calculators/math-calc-39-cards.js";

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
    "perlu diperhatikan"
];

function visibleText(el) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll(".katex-mathml").forEach((n) => n.remove());
    return clone.textContent.replace(/\s+/g, " ").trim();
}

function proseOnlyText(el) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll(".katex, .lr-explain-tag").forEach((n) => n.remove());
    return clone.textContent.replace(/\s+/g, " ").trim();
}

function assertStyleText(prose) {
    expect(FORBIDDEN_STYLE_SYMBOLS.test(prose), prose).toBe(false);
    expect(FORBIDDEN_STYLE_WORDS.test(prose), prose).toBe(false);
    const lower = prose.toLowerCase();
    FORBIDDEN_STYLE_PHRASES.forEach((phrase) => {
        expect(lower.includes(phrase), `${phrase} in ${prose}`).toBe(false);
    });
}

function assertAllLogisticExplanationsUseKatex(form) {
    const boxes = form.querySelectorAll(".mono-sidenote");
    expect(boxes.length).toBeGreaterThan(0);
    const hasDigit = /\d/;
    const hasOp = new RegExp("[=+*\\/<>^]|\\B-|\\s-\\s");
    const hasMathVar = /\b(x|y|z|w0|w1|gw0|gw1|lr|eta|theta|ln|alpha)\b/;
    boxes.forEach((box) => {
        expect(box.querySelectorAll(".katex").length).toBeGreaterThan(0);
        const list = box.querySelector("ul.mono-sidenote-list");
        expect(list).not.toBeNull();
        const items = list.querySelectorAll(":scope > li.mono-sidenote-item");
        expect(items.length).toBeGreaterThanOrEqual(2);
        items.forEach((item) => {
            expect(proseOnlyText(item).length).toBeGreaterThan(0);
        });
        const prose = proseOnlyText(list);
        expect(hasDigit.test(prose)).toBe(false);
        expect(hasOp.test(prose)).toBe(false);
        expect(hasMathVar.test(prose)).toBe(false);
        assertStyleText(prose);
    });
}

describe("Formula 40: Logistic Regression", () => {
    it("matches CSV manual spreadsheet and Slide 35 iterations accurately", () => {
        const res = computeLogisticRegression(DEFAULT_LOGREG_POINTS, 0, 0, 1, 0.5, 5);
        expect(res.valid).toBe(true);
        expect(res.n).toBe(5);
        expect(res.avgLoss).toBeCloseTo(Math.log(2), 6);
        expect(res.avgGw0).toBeCloseTo(0.1, 6);
        expect(res.avgGw1).toBeCloseTo(-0.4, 6);
        expect(res.newW0).toBeCloseTo(-0.1, 6);
        expect(res.newW1).toBeCloseTo(0.4, 6);
        expect(res.afterLoss).toBeCloseTo(0.5634, 3);
        expect(res.afterRows.map((r) => Number(r.alpha.toFixed(4)))).toEqual([0.2891, 0.3775, 0.475, 0.5744, 0.6682]);
        expect(res.trace.length).toBe(5);
        expect(res.trace[2].avgLoss).toBeCloseTo(0.5234, 3);
        expect(res.trace[3].avgLoss).toBeCloseTo(0.5069, 3);
    });

    it("handles extreme sigmoid logits, empty rows, and invalid binary targets safely", () => {
        expect(sigmoid(1000)).toBe(1);
        expect(sigmoid(-1000)).toBe(0);
        expect(Number.isFinite(sigmoid(1e6))).toBe(true);
        expect(wrapNeg(-0.00001, 4)).toBe("0");
        expect(wrapNeg(-0.5, 4)).toBe("(-0.5)");

        const withBlank = computeLogisticIteration([...DEFAULT_LOGREG_POINTS, { x: "", y: "" }], 0, 0, 0.5);
        expect(withBlank.valid).toBe(true);
        expect(withBlank.n).toBe(5);

        expect(computeLogisticIteration([], 0, 0, 0.5).valid).toBe(false);
        expect(computeLogisticIteration([{ x: 1, y: 2 }], 0, 0, 0.5).valid).toBe(false);
        expect(computeLogisticIteration(DEFAULT_LOGREG_POINTS, 0, 0, 1.5).valid).toBe(false);
        expect(computeLogisticRegression(DEFAULT_LOGREG_POINTS, 0, 0, -1, 0.5, 5).valid).toBe(false);
    });

    it("registers Formula 40 routes and builds /math/ai/12", () => {
        expect(FORM_COUNT).toBe(44);
        expect(FORMULA_NAMES[40]).toBe("Logistic Regression");
        expect(FORMULAS[40]).toBe("p = \\sigma(w_0 + w_1 x)");
        expect(hasForm(40)).toBe(true);
        expect(getFormulaUrl(40)).toBe("/math/ai/12");
        expect(parseFormulaUrl("/math/ai/12")).toEqual({ id: 40, category: "Kecerdasan Artifisial" });
        expect(fs.existsSync(path.resolve(process.cwd(), "math/ai/12/index.html"))).toBe(true);
    });

    describe("Auto-row tabulate, always-on bullet KaTeX explanations, and live parameter recalculation", () => {
        const katexLib = loadKatex(pathToFileURL(path.resolve(process.cwd(), "vendor/katex/katex.min.js")));
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), "math.html"), "utf-8");
        const start40 = rawHtml.indexOf("<div id=\"math-calc-form-40\"");
        const end40 = rawHtml.indexOf("<div id=\"math-calc-form-41\"", start40);
        const form40Html = rawHtml.slice(start40, end40);
        const texCache = new Map();

        beforeEach(() => {
            document.body.innerHTML = form40Html;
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

        it("renders 5 active rows + 1 blank row, single back button, and always-on bullet KaTeX explanations", () => {
            initMath40();
            const form = document.getElementById("math-calc-form-40");
            const tbody = document.getElementById("math40-tabulate-body");
            const steps = document.getElementById("math40-steps-container");

            const nHtml = () => document.getElementById("math40-n-val").querySelector(".katex-html").textContent;
            expect(form.querySelectorAll("button").length).toBe(3);
            expect(document.getElementById("math40-btn-explain-toggle")).toBeNull();
            expect(document.getElementById("math40-btn-basics-toggle")).toBeNull();
            expect(document.getElementById("math40-btn-practice-toggle")).toBeNull();
            expect(document.getElementById("math40-btn-preset-default")).toBeNull();
            expect(document.getElementById("math40-basics-panel")).toBeNull();
            expect(document.getElementById("math40-practice-panel")).toBeNull();
            expect(form.classList.contains("lr-explain-open")).toBe(true);
            expect(form.querySelectorAll(".mono-sidenote").length).toBe(10);
            expect(form.querySelectorAll(".lr-explain-tag").length).toBe(0);
            expect(visibleText(form)).not.toContain("Intinya:");
            assertAllLogisticExplanationsUseKatex(form);

            expect(tbody.children.length).toBe(6);
            expect(nHtml()).toBe("5");
            expect(document.getElementById("lr40-title-tab").querySelector(".katex-html").textContent).toBe("1.");
            expect(document.getElementById("lr40-th-i").querySelector(".katex-html").textContent).toBe("i");
            expect(tbody.querySelectorAll(".lr-tab-label .katex").length).toBe(6);
            expect(visibleText(steps)).toContain("linear score (z) and sigmoid probability");
            expect(visibleText(steps)).toContain("gradient descent iterations");
            expect(visibleText(form.querySelectorAll(".mono-sidenote")[2])).toContain("melempar koin");
            expect(visibleText(form.querySelectorAll(".mono-sidenote")[8])).toContain("turun dari");
            expect(visibleText(form.querySelectorAll(".mono-sidenote")[9])).toContain("terus menyusut");
            expect(steps.querySelectorAll(".lr40-upd-grid").length).toBe(1);
            expect(steps.querySelectorAll(".lr-diagram-unit").length).toBe(5);
            expect(steps.querySelectorAll("tfoot .sf-err").length).toBe(2);
            const iterTable = steps.querySelector(".mono-band-iter table tbody");
            expect(iterTable.querySelectorAll(".sf-w0").length).toBe(5);
            expect(iterTable.querySelectorAll(".sf-w1").length).toBe(5);
            expect(iterTable.querySelectorAll(".sf-err").length).toBe(5);

            const lastInputs = tbody.lastElementChild.querySelectorAll("input");
            lastInputs[0].value = "3";
            lastInputs[0].dispatchEvent(new window.Event("input"));
            lastInputs[1].value = "1";
            lastInputs[1].dispatchEvent(new window.Event("input"));
            expect(tbody.children.length).toBe(7);
            expect(nHtml()).toBe("6");

            const firstInputs = tbody.firstElementChild.querySelectorAll("input");
            firstInputs[0].value = "";
            firstInputs[0].dispatchEvent(new window.Event("input"));
            firstInputs[1].value = "";
            firstInputs[1].dispatchEvent(new window.Event("input"));
            expect(tbody.children.length).toBe(6);
            expect(nHtml()).toBe("5");

            const w0In = document.getElementById("math40-in-w0");
            w0In.value = "-0.2";
            w0In.dispatchEvent(new window.Event("input"));
            expect(steps.textContent).toContain("-0.2");
            expect(visibleText(form.querySelectorAll(".mono-sidenote")[2])).not.toContain("melempar koin");
            assertAllLogisticExplanationsUseKatex(form);

            const lrIn = document.getElementById("math40-in-lr");
            lrIn.value = "0";
            lrIn.dispatchEvent(new window.Event("input"));
            expect(visibleText(form.querySelectorAll(".mono-sidenote")[1])).toContain("tidak akan berubah");
            expect(visibleText(form.querySelectorAll(".mono-sidenote")[6])).toContain("bertahan di");
            assertAllLogisticExplanationsUseKatex(form);

            lrIn.value = "50";
            lrIn.dispatchEvent(new window.Event("input"));
            expect(visibleText(form.querySelectorAll(".mono-sidenote")[8])).toContain("kebablasan");
            assertAllLogisticExplanationsUseKatex(form);

            const rowInputs = tbody.firstElementChild.querySelectorAll("input");
            rowInputs[1].value = "2";
            rowInputs[1].dispatchEvent(new window.Event("input"));
            const warnTarget = steps.querySelector(".lr-subnote-warn");
            expect(warnTarget).not.toBeNull();
            expect(nHtml()).toBe("5");
            assertAllLogisticExplanationsUseKatex(form);
            assertStyleText(proseOnlyText(warnTarget));
        });

        it("traces every number with arrows from its source and pins on click", () => {
            initMath40();
            const form = document.getElementById("math-calc-form-40");
            const rect = { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 };
            const spy = vi.spyOn(window.Element.prototype, "getBoundingClientRect").mockReturnValue(rect);
            const styleSpy = vi.spyOn(window, "getComputedStyle").mockReturnValue({ getPropertyValue: () => "" });
            const over = (selector) => form.querySelector(selector).dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            const esc = () => form.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
            const arrows = () => form.querySelectorAll(".mono-link-layer path[marker-end]").length;
            const lit = (selector) => ["is-hot", "is-feed", "is-fxt"].some((c) => form.querySelector(selector).classList.contains(c));

            ["x0", "y0", "z0", "al0", "tl", "n", "J", "gz0", "tg0", "tg1", "ag0", "ag1", "lr", "th", "w0", "w1", "nw0", "nw1", "zn0", "an0", "ln0", "jn", "iw0k2", "ig0k1"].forEach((key) => {
                over(`.src-${key}`);
                expect(arrows(), key).toBeGreaterThan(0);
                esc();
            });
            over(".src-ll0");
            expect(lit(".src-tl")).toBe(true);
            esc();
            over(".an-it-w0-1 .mono-src");
            expect(lit(".an-it-w0-0 .mono-src")).toBe(true);
            expect(lit(".an-it-g0-0 .mono-src")).toBe(true);
            expect(lit(".mono-src-cell.src-lr")).toBe(true);
            esc();
            over(".fx-zf-0");
            expect(form.querySelectorAll(".is-fxt").length).toBe(3);
            esc();
            form.querySelector(".fx-up0-g").click();
            expect(form.querySelectorAll(".is-fxt").length).toBe(1);
            esc();
            expect(arrows()).toBe(0);

            const linksBtn = document.getElementById("math40-btn-links");
            linksBtn.click();
            expect(arrows()).toBeGreaterThan(60);
            linksBtn.click();
            expect(arrows()).toBe(0);
            document.getElementById("math40-btn-theme").click();
            expect(document.documentElement.dataset.monoTheme).toBe("light");
            document.getElementById("math40-btn-theme").click();
            styleSpy.mockRestore();
            spy.mockRestore();
        }, 400000);

        it("renders compliant bullet points and warnings for empty rows and invalid parameters", () => {
            initMath40();
            const form = document.getElementById("math-calc-form-40");
            const tbody = document.getElementById("math40-tabulate-body");
            while (tbody.children.length > 1) {
                const inputs = tbody.firstElementChild.querySelectorAll("input");
                inputs[0].value = "";
                inputs[0].dispatchEvent(new window.Event("input"));
                inputs[1].value = "";
                inputs[1].dispatchEvent(new window.Event("input"));
            }
            assertAllLogisticExplanationsUseKatex(form);
            const warnEmpty = form.querySelector(".lr-subnote-warn");
            expect(warnEmpty).not.toBeNull();
            assertStyleText(proseOnlyText(warnEmpty));

            const thIn = document.getElementById("math40-in-th");
            thIn.value = "2";
            thIn.dispatchEvent(new window.Event("input"));
            assertAllLogisticExplanationsUseKatex(form);

            const lrIn = document.getElementById("math40-in-lr");
            lrIn.value = "-1";
            lrIn.dispatchEvent(new window.Event("input"));
            assertAllLogisticExplanationsUseKatex(form);
        });
    });

    it("complies with zero-comment, zero-em-dash, line-limit, and TeX font rules", () => {
        const files = [
            "src/math/calculators/math-calc-40-engine.js",
            "src/math/calculators/math-calc-40-explain.js",
            "src/math/calculators/math-calc-40-cards.js",
            "src/math/calculators/math-calc-40.js",
            "tests/math-logistic-reg.test.js"
        ];
        const blockComment = new RegExp("\\/\\*[\\s\\S]*?\\*\\/");
        const lineComment = new RegExp("(^|\\s)\\/\\/");
        for (const rel of files) {
            const c = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
            expect(c.split(/\r?\n/).length).toBeLessThanOrEqual(1000);
            expect(c.includes("\u2014")).toBe(false);
            expect(blockComment.test(c)).toBe(false);
            expect(lineComment.test(c)).toBe(false);
        }
        expect(fs.existsSync(path.resolve(process.cwd(), "src/math/calculators/math-calc-40-basics.js"))).toBe(false);
        expect(fs.existsSync(path.resolve(process.cwd(), "src/math/calculators/math-calc-40-practice.js"))).toBe(false);
        const css = fs.readFileSync(path.resolve(process.cwd(), "styles/math.css"), "utf-8");
        const lrCss = css.slice(css.indexOf(".lr-page"));
        expect(lrCss.includes("KaTeX_Main")).toBe(true);
        expect(lrCss.includes("Roboto Mono")).toBe(false);
        expect(lrCss.includes("700")).toBe(false);
    });
});
