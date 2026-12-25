import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { loadKatex } from "../scripts/lib/load-katex.mjs";
import {
    DEFAULT_LR_POINTS,
    computeLinearRegressionOLS,
    fmtNum
} from "../src/math/calculators/math-calc-39-engine.js";
import { FORMULAS } from "../src/math/math-formulas.js";
import { FORMULA_NAMES } from "../src/math/math-formula-names.js";
import { FORM_COUNT } from "../src/math/math-refs.js";
import { getFormulaUrl, parseFormulaUrl } from "../src/math/math-routes.js";
import { hasForm } from "../src/math/math-modules.js";
import { initMath39, leaveMath39 } from "../src/math/calculators/math-calc-39.js";

function visibleText(el) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll(".katex-mathml").forEach((n) => n.remove());
    return clone.textContent.replace(/\s+/g, " ").trim();
}

function proseOnlyText(el) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll(".katex, .lr-explain-tag, .mono-sidenote-num").forEach((n) => n.remove());
    return clone.textContent.replace(/\s+/g, " ").trim();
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
    "perlu diperhatikan"
];

function assertStyleText(prose) {
    expect(FORBIDDEN_STYLE_SYMBOLS.test(prose), prose).toBe(false);
    expect(FORBIDDEN_STYLE_WORDS.test(prose), prose).toBe(false);
    const lower = prose.toLowerCase();
    FORBIDDEN_STYLE_PHRASES.forEach((phrase) => {
        expect(lower.includes(phrase), `${phrase} in ${prose}`).toBe(false);
    });
}

function assertAllExplanationsUseKatex(form) {
    const notes = form.querySelectorAll(".mono-sidenote");
    expect(notes.length).toBeGreaterThan(0);
    const hasDigit = /\d/;
    const hasOp = new RegExp("[=+*\\/<>^]|\\B-|\\s-\\s");
    const hasMathVar = /\b(x|y|dx|dy|w0|w1|SSE|MSE|RMSE|MAE)\b/;
    notes.forEach((note) => {
        expect(note.querySelectorAll("p.mono-sidenote-p").length).toBe(0);
        const list = note.querySelector("ul.mono-sidenote-list");
        expect(list).not.toBeNull();
        const items = list.querySelectorAll("li.mono-sidenote-item");
        expect(items.length).toBeGreaterThanOrEqual(2);
        items.forEach((li) => {
            expect(li.querySelectorAll(".katex").length).toBeGreaterThan(0);
            const prose = proseOnlyText(li);
            expect(prose.length).toBeGreaterThan(0);
            expect(hasDigit.test(prose)).toBe(false);
            expect(hasOp.test(prose)).toBe(false);
            expect(hasMathVar.test(prose)).toBe(false);
            assertStyleText(prose);
        });
    });
}

describe("Formula 39: Linear Regression", () => {
    it("matches CSV manual calculations accurately", () => {
        const res = computeLinearRegressionOLS(DEFAULT_LR_POINTS);
        expect(res.valid).toBe(true);
        expect(res.n).toBe(5);
        expect(res.meanX).toBeCloseTo(6, 10);
        expect(res.meanY).toBeCloseTo(66, 10);
        expect(res.sxy).toBeCloseTo(152, 10);
        expect(res.sxx).toBeCloseTo(40, 10);
        expect(res.w1).toBeCloseTo(3.8, 10);
        expect(res.w0).toBeCloseTo(43.2, 10);
        expect(res.sse).toBeCloseTo(4.4, 10);
        expect(res.mse).toBeCloseTo(0.88, 10);
        expect(fmtNum(res.rmse, 2)).toBe("0.94");
        expect(res.mae).toBeCloseTo(0.8, 10);
    });

    it("registers Formula 39 routes and builds /math/ai/11", () => {
        expect(FORM_COUNT).toBe(44);
        expect(FORMULA_NAMES[39]).toBe("Linear Regression");
        expect(FORMULAS[39]).toBe("\\hat{y} = w_0 + w_1 x");
        expect(hasForm(39)).toBe(true);
        expect(getFormulaUrl(39)).toBe("/math/ai/11");
        expect(parseFormulaUrl("/math/ai/11")).toEqual({ id: 39, category: "Kecerdasan Artifisial" });
        expect(fs.existsSync(path.resolve(process.cwd(), "math/ai/11/index.html"))).toBe(true);
    });

    describe("Auto-row tabulate, KaTeX explanations, and #after DOM flow", () => {
        const katexLib = loadKatex(pathToFileURL(path.resolve(process.cwd(), "vendor/katex/katex.min.js")));
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), "math.html"), "utf-8");
        const start39 = rawHtml.indexOf("<div id=\"math-calc-form-39\"");
        const end39 = rawHtml.indexOf("<div id=\"math-calc-form-40\"", start39);
        const form39Html = rawHtml.slice(start39, end39);
        const texCache = new Map();
        const fragCache = new Map();

        beforeEach(() => {
            if (typeof localStorage !== "undefined") localStorage.clear();
            leaveMath39();
            document.body.innerHTML = form39Html;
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

        function clearRow(tr) {
            const inputs = tr.querySelectorAll("input");
            inputs[0].value = "";
            inputs[1].value = "";
            inputs[0].dispatchEvent(new window.Event("input"));
        }

        function setRows(tbody, pairs) {
            while (tbody.children.length > pairs.length + 1) {
                clearRow(tbody.firstElementChild);
            }
            pairs.forEach(([x, y], i) => {
                const inputs = tbody.children[i].querySelectorAll("input");
                inputs[0].value = String(x);
                inputs[0].dispatchEvent(new window.Event("input"));
                inputs[1].value = String(y);
                inputs[1].dispatchEvent(new window.Event("input"));
            });
        }

        it("renders Swiss Monograph layout, Figure 1 SVG, Light/Dark toggle, and Tufte sidenotes live", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const tbody = document.getElementById("math39-tabulate-body");
            const steps = document.getElementById("math39-steps-container");
            const meanWrap = document.getElementById("math39-mean-wrap");
            const themeBtn = document.getElementById("math39-btn-theme");

            expect(document.getElementById("math39-btn-explain-toggle")).toBeNull();
            expect(form.querySelectorAll("button").length).toBe(3);
            expect(themeBtn).not.toBeNull();
            expect(document.documentElement.dataset.monoTheme).toBe("dark");
            expect(document.body.classList.contains("mono-page-active")).toBe(true);
            expect(themeBtn.getAttribute("aria-pressed")).toBe("false");

            themeBtn.click();
            expect(document.documentElement.dataset.monoTheme).toBe("light");
            expect(themeBtn.getAttribute("aria-pressed")).toBe("true");
            expect(localStorage.getItem("meteor-math-monograph-theme")).toBe("light");
            themeBtn.click();
            expect(document.documentElement.dataset.monoTheme).toBe("dark");
            expect(localStorage.getItem("meteor-math-monograph-theme")).toBe("dark");

            expect(form.classList.contains("mono-page")).toBe(true);
            expect(document.getElementById("math39-live-eq")).toBeNull();
            expect(tbody.children.length).toBe(6);
            const nTag = document.getElementById("math39-n-tag");
            expect(nTag.closest(".mono-step-bar")).not.toBeNull();
            expect(visibleText(nTag)).toContain("Jumlah data");
            expect(document.getElementById("math39-n-val").querySelector(".katex-html").textContent).toBe("5");
            expect(document.getElementById("lr39-title-tab").querySelector(".katex-html").textContent).toBe("1.");
            expect(form.querySelectorAll(".lr-tab-label .katex").length).toBe(6);
            expect(visibleText(meanWrap)).toContain("2. mean");
            expect(visibleText(meanWrap)).toContain("Titik pusat");
            expect(visibleText(steps)).toContain("3. deviations");
            expect(form.querySelectorAll(".lr-step-arrow").length).toBe(0);
            expect(form.querySelectorAll(".lr-explain-box").length).toBe(0);
            expect(form.querySelectorAll(".mono-sidenote").length).toBe(12);
            expect(visibleText(form)).not.toContain("Intinya:");
            expect(visibleText(form)).not.toContain("Catatan");
            expect(visibleText(form)).not.toContain("Gambar 1.");
            assertAllExplanationsUseKatex(form);
            expect(visibleText(steps)).toContain("3.8");

            expect(steps.querySelectorAll(".mono-plot-svg")).toHaveLength(1);
            expect(steps.querySelectorAll(".mono-plot-dot").length).toBe(5);
            expect(steps.querySelectorAll(".mono-plot-line").length).toBe(1);
            expect(steps.querySelectorAll(".mono-plot-res").length).toBe(5);

            const metSec = steps.querySelector(".lr-metrics-sec");
            expect(metSec).not.toBeNull();
            const metHead = metSec.querySelector(".mono-step-heading");
            expect(visibleText(metHead)).toContain("9.");
            expect(visibleText(metHead)).toContain("SSE");
            const subHeads = Array.from(metSec.querySelectorAll(".mono-sub-heading")).map(visibleText);
            expect(subHeads).toHaveLength(3);
            expect(subHeads[0]).toContain("9.1 Mean Squared Error");
            expect(subHeads[1]).toContain("9.2 Root Mean Squared Error");
            expect(subHeads[2]).toContain("9.3 Mean Absolute Error");
            expect(metSec.querySelectorAll(".lr-step-card").length).toBe(0);
            expect(metSec.querySelectorAll(".lr-step-arrow").length).toBe(0);
            const metNotes = Array.from(metSec.querySelectorAll(".mono-sidenote"));
            expect(metNotes.length).toBe(3);

            const mseExplainInit = visibleText(metNotes[0]);
            const rmseExplainInit = visibleText(metNotes[1]);
            const maeExplainInit = visibleText(metNotes[2]);
            expect(mseExplainInit).toContain("MSE=");
            expect(mseExplainInit).toContain("58.2%");
            expect(mseExplainInit).not.toContain("RMSE");
            expect(mseExplainInit).not.toContain("MAE");
            expect(rmseExplainInit).toContain("RMSE=");
            expect(rmseExplainInit).toContain("0.938");
            expect(rmseExplainInit).toContain("MAE=0.8");
            expect(maeExplainInit).toContain("MAE=");
            expect(maeExplainInit).toContain("40%");
            expect(maeExplainInit).toContain("58.2%");
        });

        it("supports dynamic row add, delete, and live KaTeX recalculation", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const tbody = document.getElementById("math39-tabulate-body");
            const steps = document.getElementById("math39-steps-container");
            const mseExplainInit = visibleText(steps.querySelectorAll(".lr-metrics-sec .mono-sidenote")[0]);

            const lastInputs = tbody.lastElementChild.querySelectorAll("input");
            lastInputs[0].value = "12";
            lastInputs[0].dispatchEvent(new window.Event("input"));
            expect(tbody.children.length).toBe(7);

            const rowAInputs = tbody.firstElementChild.querySelectorAll("input");
            rowAInputs[0].value = "";
            rowAInputs[0].dispatchEvent(new window.Event("input"));
            rowAInputs[1].value = "";
            rowAInputs[1].dispatchEvent(new window.Event("input"));
            expect(tbody.children.length).toBe(6);

            const slopeExplain = visibleText(form.querySelectorAll(".mono-sidenote")[4]);
            expect(slopeExplain).toContain("naik");
            expect(slopeExplain).toContain("3.8");
            const y0In = tbody.firstElementChild.querySelectorAll("input")[1];
            y0In.value = "120";
            y0In.dispatchEvent(new window.Event("input"));
            const slopeUpdated = visibleText(form.querySelectorAll(".mono-sidenote")[4]);
            expect(slopeUpdated).not.toContain("3.8 poin");
            const mseUpdated = visibleText(steps.querySelectorAll(".lr-metrics-sec .mono-sidenote")[0]);
            expect(mseUpdated).not.toBe(mseExplainInit);
            assertAllExplanationsUseKatex(form);
        });

        it("renders the intercept step as an aligned grid with a fit-width brace", () => {
            initMath39();
            const steps = document.getElementById("math39-steps-container");
            const grid = steps.querySelector(".lr-int-grid");
            const cell = (area) => visibleText(grid.querySelector(`.lr-ig-${area}`));
            expect(grid).not.toBeNull();
            expect(document.getElementById("math39-int-svg")).toBeNull();
            expect(document.getElementById("math39-int-stage")).toBeNull();
            expect(grid.children.length).toBe(17);
            expect(grid.querySelectorAll(".lr-int-in").length).toBe(6);
            expect(grid.querySelectorAll(".lr-int-n").length).toBe(2);
            expect(cell("dy")).toContain("66");
            expect(cell("dw")).toContain("3.8");
            expect(cell("dx")).toContain("6");
            expect(cell("sy")).toBe("66");
            expect(cell("sw")).toBe("3.8");
            expect(cell("sx")).toBe("6");
            expect(cell("st")).toContain("43.2");

            const unit = grid.parentElement;
            expect(unit.classList.contains("lr-diagram-unit")).toBe(true);
            const brace = unit.querySelector(".lr-fit-brace");
            expect(brace).not.toBeNull();
            expect(unit.querySelector(".lr-hbrace-svg")).toBeNull();
            expect(visibleText(brace)).toContain("43.2");
            expect(steps.querySelectorAll(".lr-hbrace-svg").length).toBeGreaterThan(0);
        });

        it("wraps negative slope in intercept grid and updates KaTeX explanations for exact fit", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const tbody = document.getElementById("math39-tabulate-body");
            const pairs = [[1, 90], [3, 70], [5, 50]];
            setRows(tbody, pairs);
            const grid = document.querySelector(".lr-int-grid");
            expect(visibleText(grid.querySelector(".lr-ig-sw"))).toMatch(/^\(.+10\)$/);
            expect(visibleText(grid.querySelector(".lr-ig-st"))).toContain("100");
            const txt = visibleText(form);
            expect(txt).toContain("cenderung turun");
            expect(txt).toContain("turun 10");
            expect(txt).toContain("SSE=0");
            const metBoxes = Array.from(form.querySelectorAll(".lr-metrics-sec .mono-sidenote")).map(visibleText);
            expect(metBoxes.length).toBe(3);
            expect(metBoxes[0]).toContain("MSE=0");
            expect(metBoxes[1]).toMatch(/RMSE=0\u200b?=0/);
            expect(metBoxes[2]).toContain("MAE=");
            expect(metBoxes[2]).toContain("berjarak absolut 0");
            assertAllExplanationsUseKatex(form);
        });

        it("links source numbers across steps with hover, pin, and arrows", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const tbody = document.getElementById("math39-tabulate-body");
            const meanWrap = document.getElementById("math39-mean-wrap");
            const steps = document.getElementById("math39-steps-container");
            expect(document.getElementById("lr-th-x").querySelector(".lr-th-cap").textContent).toBe("fitur");
            expect(document.getElementById("lr-th-y").querySelector(".lr-th-cap").textContent).toBe("target");
            expect(tbody.lastElementChild.querySelector("input").placeholder).toBe("+");
            expect(visibleText(meanWrap)).toContain("30");
            expect(visibleText(meanWrap)).toContain("330");
            expect(meanWrap.querySelectorAll(".mono-src.src-n").length).toBe(4);
            expect(steps.querySelectorAll(".mono-src.src-xbar").length).toBeGreaterThan(5);
            expect(steps.querySelectorAll(".mono-src.src-sxy").length).toBeGreaterThan(1);
            expect(steps.querySelectorAll(".mono-src.src-sxx").length).toBeGreaterThan(1);
            expect(steps.querySelectorAll(".mono-src.src-w1").length).toBeGreaterThan(1);

            const rect = { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 };
            const spy = vi.spyOn(window.Element.prototype, "getBoundingClientRect").mockReturnValue(rect);
            const origin = meanWrap.querySelector(".mono-src.src-xbar");
            expect(origin.getAttribute("tabindex")).toBe("0");
            origin.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            expect(form.classList.contains("mono-linking")).toBe(true);
            const hot = form.querySelectorAll(".mono-src.src-xbar.is-hot").length;
            expect(hot).toBe(form.querySelectorAll(".mono-src.src-xbar").length);
            expect(form.querySelectorAll(".mono-link-layer path").length).toBe(form.querySelectorAll(".mono-src.src-xbar").length - 1);

            origin.click();
            origin.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));
            expect(form.classList.contains("mono-linking")).toBe(true);
            form.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
            expect(form.classList.contains("mono-linking")).toBe(false);
            expect(form.querySelectorAll(".is-hot").length).toBe(0);

            origin.click();
            const inX = tbody.firstElementChild.querySelectorAll("input")[0];
            inX.value = "3";
            inX.dispatchEvent(new window.Event("input"));
            expect(form.classList.contains("mono-linking")).toBe(false);
            expect(form.querySelectorAll("button").length).toBe(3);
            spy.mockRestore();
        });

        it("traces raw data, results, prediction and error steps to every use", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const tbody = document.getElementById("math39-tabulate-body");
            const steps = document.getElementById("math39-steps-container");
            const uses = (key) => form.querySelectorAll(`.mono-src.src-${key}, .mono-src-cell.src-${key}`).length;
            const bands = (key) => new Set(Array.from(form.querySelectorAll(`.mono-src.src-${key}`)).map((el) => el.closest(".mono-band"))).size;

            expect(tbody.children[0].querySelector(".lr-tab-input-cell").classList.contains("src-x0")).toBe(true);
            expect(tbody.children[4].querySelectorAll(".lr-tab-input-cell")[1].classList.contains("src-y4")).toBe(true);
            expect(tbody.children[5].querySelector(".mono-src-cell")).toBeNull();
            expect(uses("x0")).toBeGreaterThanOrEqual(5);
            expect(uses("y0")).toBeGreaterThanOrEqual(5);
            expect(uses("n")).toBeGreaterThanOrEqual(7);
            expect(bands("n")).toBeGreaterThanOrEqual(3);
            expect(steps.querySelectorAll(".mono-src.src-w0").length).toBeGreaterThanOrEqual(7);
            expect(steps.querySelector(".lr-ig-st .mono-src.src-w0")).not.toBeNull();
            ["dx0", "dy0", "p0", "q0", "yh0", "r0", "s0", "a0"].forEach((key) => {
                expect(uses(key), key).toBeGreaterThanOrEqual(1);
            });
            ["rmse", "mae"].forEach((key) => {
                expect(uses(key), key).toBe(0);
                expect(form.querySelector(`.src-${key}`), key).not.toBeNull();
            });
            ["sxy", "sxx", "sse", "sabs", "mse"].forEach((key) => {
                expect(uses(key), key).toBeGreaterThanOrEqual(2);
            });
            expect(steps.querySelector(".mono-src.src-sse").classList.contains("from-s0")).toBe(true);

            const rect = { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 };
            const spy = vi.spyOn(window.Element.prototype, "getBoundingClientRect").mockReturnValue(rect);
            const cell = tbody.children[0].querySelector(".lr-tab-input-cell");
            cell.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            expect(form.querySelectorAll(".mono-link-layer path").length).toBe(uses("x0") - 1);
            cell.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));
            expect(form.querySelectorAll(".mono-link-layer path").length).toBe(0);

            const sse = steps.querySelector(".mono-src.src-sse");
            sse.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            expect(form.querySelectorAll(".is-feed").length).toBeGreaterThan(4);
            sse.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));

            const toggleBtn = document.getElementById("math39-btn-links");
            expect(toggleBtn.getAttribute("aria-pressed")).toBe("false");
            toggleBtn.click();
            expect(toggleBtn.getAttribute("aria-pressed")).toBe("true");
            expect(form.querySelectorAll(".mono-link-layer path").length).toBeGreaterThan(60);
            const inX = tbody.firstElementChild.querySelectorAll("input")[0];
            inX.value = "3";
            inX.dispatchEvent(new window.Event("input"));
            expect(form.querySelectorAll(".mono-link-layer path").length).toBeGreaterThan(60);
            toggleBtn.click();
            expect(form.querySelectorAll(".mono-link-layer path").length).toBe(0);
            spy.mockRestore();
        });

        it("writes purpose, worked example, and meaning that follow the user input", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const tbody = document.getElementById("math39-tabulate-body");
            const notes = () => Array.from(form.querySelectorAll(".mono-sidenote")).map(visibleText);
            const before = notes();
            expect(before[0]).toContain("x=2");
            expect(before[2]).toContain("2\u22126=\u22124");
            expect(before[5]).toContain("66\u22123.8");
            expect(before[5]).toContain("=43.2");
            const inX = tbody.firstElementChild.querySelectorAll("input")[0];
            inX.value = "3";
            inX.dispatchEvent(new window.Event("input"));
            const after = notes();
            expect(after[0]).toContain("x=3");
            expect(after[0]).not.toBe(before[0]);
            expect(after[2]).not.toBe(before[2]);
            form.querySelectorAll(".mono-sidenote").forEach((note) => {
                expect(note.querySelectorAll("li.mono-sidenote-item").length).toBeGreaterThanOrEqual(2);
            });
        });

        it("points a pressed formula at every number that enters it", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const rect = { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 };
            const spy = vi.spyOn(window.Element.prototype, "getBoundingClientRect").mockReturnValue(rect);
            const targetTexts = () => Array.from(form.querySelectorAll(".is-fxt")).map(visibleText);
            const press = (selector) => {
                form.querySelector(selector).click();
                return targetTexts();
            };

            const mseNum = press(".fx-mse-num");
            expect(mseNum.slice().sort()).toEqual(["0.04", "0.16", "0.64", "1", "2.56"]);
            expect(form.querySelectorAll(".mono-link-layer path").length).toBe(5);
            expect(form.querySelector(".mono-fx.fx-mse-num").classList.contains("is-hot")).toBe(true);
            form.querySelector(".fx-mse-num").click();
            expect(form.querySelectorAll(".is-fxt").length).toBe(0);
            expect(form.querySelectorAll(".mono-link-layer path").length).toBe(0);
            expect(press(".fx-mse-den")).toEqual(["5"]);

            const maeNum = press(".fx-mae-num");
            expect(maeNum.slice().sort()).toEqual(["0.2", "0.4", "0.8", "1", "1.6"]);
            expect(press(".fx-mae-den").length).toBe(6);
            ["mse-num", "mse-den", "mae-num", "mae-den", "rmse"].forEach((id) => {
                expect(form.querySelector(`.fx-${id}`).classList.contains("mono-fx-part")).toBe(true);
            });
            form.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
            expect(form.querySelectorAll(".is-fxt, .is-hot").length).toBe(0);

            expect(press(".fx-rmse").length).toBe(1);
            expect(press(".fx-meanx").length).toBe(6);
            expect(press(".fx-hero").length).toBe(12);
            const slope = press(".fx-slope");
            expect(slope.sort()).toEqual(["152", "3.8", "40"]);
            const icpt = press(".fx-icpt");
            expect(icpt.sort()).toEqual(["3.8", "43.2", "6", "66"]);
            expect(press(".fx-pr-0").length).toBe(3);
            expect(press(".fx-rs-0").length).toBe(2);
            expect(press(".fx-devx-0").length).toBe(2);
            expect(press(".fx-sp-0").length).toBe(2);
            expect(form.querySelector(".fx-sq2-0")).toBeNull();

            const inner = form.querySelector(".fx-rs-0 .mono-src");
            inner.click();
            expect(form.querySelector(".mono-fx.is-hot")).toBeNull();
            expect(form.classList.contains("mono-linking")).toBe(true);
            form.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

            ["sp", "pr", "rs"].forEach((col) => {
                const targets = press(`.fx-${col}-r`);
                expect(targets.length, col).toBe(5);
                expect(Array.from(form.querySelectorAll(".is-fxt")).every((el) => el.classList.contains(`an-${col}-${Array.from(el.classList).find((c) => c.startsWith(`an-${col}-`)).split("-").pop()}`))).toBe(true);
            });
            expect(press(".fx-sq-r").length).toBe(5);
            expect(form.querySelector(".fx-sq-f")).toBeNull();
            expect(press(".fx-sq2-r").length).toBe(5);
            expect(form.querySelector(".fx-sq2-f")).toBeNull();
            form.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

            const resultPill = form.querySelector(".mono-src.src-s0");
            resultPill.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            expect(form.querySelector(".mono-src.src-r0").classList.contains("is-via")).toBe(true);
            expect(form.querySelectorAll(".mono-link-layer path").length).toBe(1);
            resultPill.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));

            form.querySelector(".fx-mse-num").click();
            const tbody = document.getElementById("math39-tabulate-body");
            const inX = tbody.firstElementChild.querySelectorAll("input")[0];
            inX.value = "3";
            inX.dispatchEvent(new window.Event("input"));
            expect(form.querySelectorAll(".is-fxt, .is-hot").length).toBe(0);
            expect(form.querySelectorAll("button").length).toBe(3);
            spy.mockRestore();
        });

        it("highlights only the source cell and curves arrows between table cells", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const rect = { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 };
            const spy = vi.spyOn(window.Element.prototype, "getBoundingClientRect").mockReturnValue(rect);
            const mainPaths = () => Array.from(form.querySelectorAll(".mono-link-layer path[marker-end]")).map((p) => p.getAttribute("d"));

            const abs = form.querySelector(".mono-src.src-a0");
            abs.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            const fed = Array.from(form.querySelectorAll(".is-feed"));
            expect(fed.some((el) => el.classList.contains("src-r0"))).toBe(true);
            expect(fed.filter((el) => el.classList.contains("src-r0")).length).toBe(1);
            expect(form.querySelector(".an-sq2-0")).toBeNull();
            abs.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));

            const residual = form.querySelector(".mono-src.src-r0");
            residual.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            expect(mainPaths().length).toBe(0);
            expect(form.querySelector(".an-rs-0").classList.contains("is-via")).toBe(false);
            residual.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));

            const predicted = form.querySelector(".mono-src.src-yh0");
            predicted.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            expect(mainPaths().length).toBe(1);
            expect(form.querySelector(".an-pr-0").classList.contains("is-via")).toBe(false);
            predicted.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));

            const product = form.querySelector(".mono-src.src-p0");
            product.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            expect(mainPaths().length).toBe(0);
            expect(form.querySelector(".an-sp-0").classList.contains("is-via")).toBe(false);
            product.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));

            expect(form.querySelector(".mono-src.src-sres")).toBeNull();
            expect(form.querySelector(".src-sres")).not.toBeNull();

            const result = form.querySelector(".mono-src.src-s0");
            result.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            expect(mainPaths().some((d) => d.startsWith("M 50 22 C"))).toBe(true);
            expect(form.querySelector(".mono-src.src-r0").classList.contains("is-via")).toBe(true);
            result.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));
            expect(form.querySelectorAll(".is-via").length).toBe(0);

            form.querySelector(".fx-sq2-r").click();
            expect(form.querySelectorAll(".is-fxt").length).toBe(5);
            expect(mainPaths().length).toBe(5);
            expect(mainPaths()[0]).toBe("M 50 -2 C 50 -18, 50 -18, 50 -4");
            form.querySelector(".fx-sq2-r").click();
            expect(form.querySelectorAll(".mono-link-layer path").length).toBe(0);
            form.querySelector(".fx-sq2-r").click();
            expect(form.querySelector("marker").getAttribute("markerUnits")).toBe("userSpaceOnUse");
            form.querySelector(".fx-sq2-r").click();
            spy.mockRestore();
        });

        it("selects formula symbols one by one and as a group", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const rect = { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 };
            const spy = vi.spyOn(window.Element.prototype, "getBoundingClientRect").mockReturnValue(rect);
            const targets = () => Array.from(form.querySelectorAll(".is-fxt")).map(visibleText).sort();
            const click = (selector) => form.querySelector(selector).click();
            const esc = () => form.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

            click(".fx-hero-w0");
            expect(targets()).toEqual(["43.2"]);
            expect(form.querySelector(".fx-hero-w0").classList.contains("is-hot")).toBe(true);
            expect(form.querySelector(".fx-hero").classList.contains("is-hot")).toBe(false);
            click(".fx-hero-w1");
            expect(targets()).toEqual(["3.8", "43.2"]);
            expect(form.querySelectorAll(".mono-link-layer path[marker-end]").length).toBe(2);
            click(".fx-hero-w0");
            expect(targets()).toEqual(["3.8"]);
            click(".fx-hero-x");
            expect(targets().length).toBe(6);
            click(".fx-hero-yh");
            expect(targets().length).toBe(11);
            expect(form.querySelector(".fx-hero").classList.contains("is-hot")).toBe(false);
            click(".fx-hero-w0");
            expect(targets().length).toBe(12);
            expect(form.querySelector(".fx-hero").classList.contains("is-hot")).toBe(true);
            click(".fx-hero-w0");
            expect(form.querySelector(".fx-hero").classList.contains("is-hot")).toBe(false);
            esc();
            expect(form.querySelectorAll(".is-fxt, .is-hot").length).toBe(0);

            click(".fx-hero");
            expect(targets().length).toBe(12);
            click(".fx-hero");
            expect(targets().length).toBe(0);
            expect(form.querySelectorAll(".mono-link-layer path").length).toBe(0);

            click(".fx-hero-w1");
            click(".fx-icpt-w0");
            expect(targets()).toEqual(["43.2"]);
            click(".fx-icpt");
            expect(targets()).toEqual(["3.8", "43.2", "6", "66"]);
            click(".fx-slope-num");
            expect(targets()).toEqual(["152"]);
            click(".fx-slope-den");
            expect(targets()).toEqual(["152", "40"]);
            esc();

            click(".fx-devx-x");
            expect(targets().length).toBe(5);
            click(".fx-devx-xb");
            expect(targets().length).toBe(6);
            click(".fx-devx-dx");
            expect(targets().length).toBe(11);
            expect(form.querySelector(".fx-devx").classList.contains("is-hot")).toBe(true);
            esc();
            click(".fx-sp-f-dy");
            expect(targets().length).toBe(5);
            click(".fx-rs-f-yh");
            expect(targets().length).toBe(5);
            expect(form.querySelectorAll(".fx-rs-f-y.is-hot").length).toBe(0);

            const pill = form.querySelector(".mono-src.src-w1");
            pill.click();
            expect(form.querySelectorAll(".is-fxt").length).toBe(0);
            expect(form.querySelectorAll("button").length).toBe(3);
            spy.mockRestore();
        });

        it("lands header arrows on the side of cells in the same table", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            let headLeft = 200;
            const spy = vi.spyOn(window.Element.prototype, "getBoundingClientRect").mockImplementation(function () {
                if (this === form) return { left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 };
                if (this.closest("thead")) return { left: headLeft, top: 0, right: headLeft + 60, bottom: 20, width: 60, height: 20 };
                return { left: 400, top: 100, right: 500, bottom: 120, width: 100, height: 20 };
            });
            const mainPaths = () => Array.from(form.querySelectorAll(".mono-link-layer path[marker-end]")).map((p) => p.getAttribute("d"));

            form.querySelector(".fx-sp-r").click();
            expect(mainPaths()).toEqual(Array(5).fill("M 230 22 C 254 38, 356 110, 396 110"));
            form.querySelector(".fx-sp-r").click();
            expect(mainPaths().length).toBe(0);

            headLeft = 600;
            form.querySelector(".fx-sp-r").click();
            expect(mainPaths()).toEqual(Array(5).fill("M 630 22 C 606 38, 544 110, 504 110"));
            form.querySelector(".fx-sp-r").click();

            form.querySelector(".fx-sp-f-dy").click();
            expect(mainPaths().length).toBe(5);
            expect(mainPaths().every((d) => d.startsWith("M 630 23 C 630"))).toBe(true);
            form.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
            spy.mockRestore();
        });

        it("makes the model equation symbols selectable one by one and as a group", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const rect = { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 };
            const spy = vi.spyOn(window.Element.prototype, "getBoundingClientRect").mockReturnValue(rect);
            const targets = () => Array.from(form.querySelectorAll(".is-fxt")).map(visibleText);

            form.querySelector(".fx-model-x").click();
            expect(targets().length).toBe(5);
            expect(form.querySelectorAll(".is-fxt.mono-src-cell").length).toBe(5);
            expect(form.querySelector(".fx-model").classList.contains("is-hot")).toBe(false);
            form.querySelector(".fx-model-yh").click();
            expect(targets().length).toBe(12);
            expect(form.querySelector(".fx-model").classList.contains("is-hot")).toBe(true);
            form.querySelector(".fx-model-x").click();
            expect(targets().length).toBe(7);
            expect(targets()).toContain("43.2");
            expect(targets()).toContain("3.8");
            expect(form.querySelector(".fx-model").classList.contains("is-hot")).toBe(false);
            form.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

            form.querySelector(".fx-model").click();
            expect(targets().length).toBe(12);
            expect(form.querySelectorAll(".mono-link-layer path[marker-end]").length).toBe(12);
            form.querySelector(".fx-model").click();
            expect(targets().length).toBe(0);
            expect(form.querySelectorAll("button").length).toBe(3);
            spy.mockRestore();
        });

        it("previews arrows when a formula is hovered and pins on click", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const rect = { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 };
            const spy = vi.spyOn(window.Element.prototype, "getBoundingClientRect").mockReturnValue(rect);
            const over = (selector) => form.querySelector(selector).dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            const out = (selector, to = null) => form.querySelector(selector).dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true, relatedTarget: to }));
            const targets = () => form.querySelectorAll(".is-fxt").length;
            const arrows = () => form.querySelectorAll(".mono-link-layer path[marker-end]").length;

            over(".fx-devx-dx");
            expect(targets()).toBe(5);
            expect(arrows()).toBe(5);
            expect(form.querySelector(".fx-devx").classList.contains("is-hot")).toBe(false);
            out(".fx-devx-dx", form.querySelector(".fx-devx-x"));
            over(".fx-devx-x");
            expect(targets()).toBe(5);
            expect(form.querySelector(".fx-devx-x").classList.contains("is-hot")).toBe(true);
            expect(form.querySelector(".fx-devx-dx").classList.contains("is-hot")).toBe(false);
            out(".fx-devx-x", form.querySelector(".fx-devx"));
            over(".fx-devx");
            expect(targets()).toBe(11);
            expect(form.querySelector(".fx-devx").classList.contains("is-hot")).toBe(true);
            out(".fx-devx");
            ["mse", "mae"].forEach((id) => {
                over(`.fx-${id}`);
                expect(targets()).toBe(6);
                out(`.fx-${id}`);
            });
            expect(targets()).toBe(0);
            expect(arrows()).toBe(0);
            expect(form.classList.contains("mono-linking")).toBe(false);

            over(".fx-pr-0");
            expect(targets()).toBe(3);
            out(".fx-pr-0");
            over(".fx-hero");
            expect(targets()).toBe(12);
            out(".fx-hero");
            over(".fx-sp-r");
            expect(targets()).toBe(5);
            out(".fx-sp-r");

            over(".fx-devx-dx");
            form.querySelector(".fx-devx-dx").click();
            expect(targets()).toBe(5);
            expect(form.querySelector(".fx-devx").classList.contains("is-hot")).toBe(false);
            over(".fx-meanx");
            expect(targets()).toBe(5);
            out(".fx-devx-dx");
            expect(targets()).toBe(5);
            form.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

            const pill = form.querySelector(".fx-pr-0 .mono-src");
            pill.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            expect(form.querySelectorAll(".is-hot").length).toBeGreaterThan(0);
            expect(targets()).toBe(0);
            pill.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));
            expect(form.querySelectorAll("button").length).toBe(3);
            spy.mockRestore();
        });

        it("draws every arrow with the same thin style", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const rect = { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 };
            const spy = vi.spyOn(window.Element.prototype, "getBoundingClientRect").mockReturnValue(rect);
            const esc = () => form.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
            const thin = () => {
                const paths = Array.from(form.querySelectorAll(".mono-link-layer path"));
                expect(paths.length).toBeGreaterThan(0);
                paths.forEach((p) => {
                    expect(p.hasAttribute("marker-end")).toBe(true);
                    expect(p.getAttribute("stroke-width")).toBe("1.1");
                    expect(p.getAttribute("opacity")).toBe("0.5");
                });
            };

            form.querySelector(".mono-src.src-xbar").dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            thin();
            esc();
            form.querySelector(".fx-devx-dx").dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            thin();
            esc();
            form.querySelector(".fx-devx-dx").click();
            thin();
            esc();
            form.querySelector(".mono-src.src-xbar").click();
            thin();
            esc();
            document.getElementById("math39-btn-links").click();
            thin();
            document.getElementById("math39-btn-links").click();
            spy.mockRestore();
        });

        it("renders uniform-residual explanations cleanly in KaTeX without Intinya", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const tbody = document.getElementById("math39-tabulate-body");
            const pairs = [[0, 1], [0, -1], [2, 1], [2, -1]];
            setRows(tbody, pairs);
            expect(form.querySelectorAll(".mono-sidenote").length).toBe(12);
            const metBoxes = Array.from(form.querySelectorAll(".lr-metrics-sec .mono-sidenote")).map(visibleText);
            expect(metBoxes[1]).toContain("tepat sama dengan MAE=1");
            assertAllExplanationsUseKatex(form);
        });

        it("renders Tufte sidenotes and complies with personal style in empty, single-row, and same-x states", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const tbody = document.getElementById("math39-tabulate-body");
            setRows(tbody, [[4, 10], [4, 20]]);
            assertAllExplanationsUseKatex(form);
            const warn = form.querySelector(".lr-subnote-warn");
            expect(warn).not.toBeNull();
            assertStyleText(proseOnlyText(warn));

            clearRow(tbody.children[1]);
            assertAllExplanationsUseKatex(form);

            clearRow(tbody.children[0]);
            const box = form.querySelector("#math39-tabulate-explain .mono-sidenote");
            expect(box).not.toBeNull();
            expect(box.querySelector("ul.mono-sidenote-list")).not.toBeNull();
            expect(box.querySelectorAll("li.mono-sidenote-item").length).toBeGreaterThanOrEqual(2);
            assertStyleText(proseOnlyText(box));
        });
    });

    it("complies with zero-comment, zero-em-dash, line-limit, and TeX font rules", () => {
        const files = [
            "src/math/calculators/math-calc-39-engine.js",
            "src/math/calculators/math-calc-39-visuals.js",
            "src/math/calculators/math-calc-39-explain.js",
            "src/math/calculators/math-calc-39-cards.js",
            "src/math/calculators/math-calc-39-links.js",
            "src/math/calculators/math-calc-39.js",
            "tests/math-linear-reg.test.js"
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
        const css = fs.readFileSync(path.resolve(process.cwd(), "styles/math.css"), "utf-8");
        expect(css.split(/\r?\n/).length).toBeLessThanOrEqual(1000);
        const lrCss = css.slice(css.indexOf(".lr-page"));
        expect(lrCss.includes("KaTeX_Main")).toBe(true);
        expect(lrCss.includes("body.mono-page-active")).toBe(true);
        expect(lrCss.includes("mono-hero-live")).toBe(false);
        expect(/\.lr-cell-input:focus\s*\{[^}]*border-bottom:\s*2px/.test(lrCss)).toBe(false);
        expect(/\.lr-cell-input\s*\{[^}]*text-align:\s*center/.test(lrCss)).toBe(true);
        expect(/\.lr-sheet-table\s*\{[^}]*text-align:\s*center/.test(lrCss)).toBe(true);
        expect(/\.mono-hero-formula\s*\{[^}]*overflow-y:\s*hidden/.test(lrCss)).toBe(true);
        expect(/\.mono-eq-line\s*\{[^}]*overflow-y:\s*hidden/.test(lrCss)).toBe(true);
        expect(css.includes("--mono-bg: #000000")).toBe(true);
        expect(css.includes("--mono-bg: #ffffff")).toBe(true);
        expect(/\.mono-fx-part\s*\{[^}]*pointer-events:\s*none/.test(css)).toBe(true);
        expect(css.includes("255, 122, 61")).toBe(false);
        expect(lrCss.includes("Roboto Mono")).toBe(false);
        expect(lrCss.includes("700")).toBe(false);
    });
});
