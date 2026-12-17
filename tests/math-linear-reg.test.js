import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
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
import { initMath39 } from "../src/math/calculators/math-calc-39.js";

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
    const boxes = form.querySelectorAll(".lr-explain-box");
    expect(boxes.length).toBeGreaterThan(0);
    const hasDigit = /\d/;
    const hasOp = new RegExp("[=+*\\/<>^]|\\B-|\\s-\\s");
    const hasMathVar = /\b(x|y|dx|dy|w0|w1|SSE|MSE|RMSE|MAE)\b/;
    boxes.forEach((box) => {
        expect(box.querySelectorAll(".katex").length).toBeGreaterThan(0);
        const list = box.querySelector("ul.lr-explain-list");
        expect(list).not.toBeNull();
        const items = list.querySelectorAll(":scope > li.lr-explain-item");
        expect(items.length).toBeGreaterThanOrEqual(2);
        items.forEach((item) => {
            expect(proseOnlyText(item).length).toBeGreaterThan(0);
        });
        const prose = proseOnlyText(box.querySelector(".lr-explain-text"));
        expect(hasDigit.test(prose)).toBe(false);
        expect(hasOp.test(prose)).toBe(false);
        expect(hasMathVar.test(prose)).toBe(false);
        assertStyleText(prose);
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
        expect(FORM_COUNT).toBe(43);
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

        beforeEach(() => {
            document.body.innerHTML = form39Html;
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

        it("auto-adds blank row, renders always-on KaTeX explanations without Intinya, and updates live on edits", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const tbody = document.getElementById("math39-tabulate-body");
            const steps = document.getElementById("math39-steps-container");
            const meanWrap = document.getElementById("math39-mean-wrap");

            expect(document.getElementById("math39-btn-explain-toggle")).toBeNull();
            expect(form.querySelectorAll("button").length).toBe(1);
            expect(form.classList.contains("lr-explain-open")).toBe(true);
            expect(tbody.children.length).toBe(6);
            expect(document.getElementById("math39-n-val").querySelector(".katex-html").textContent).toBe("5");
            expect(document.getElementById("lr39-title-tab").querySelector(".katex-html").textContent).toBe("1.");
            expect(form.querySelectorAll(".lr-tab-label .katex").length).toBe(6);
            expect(visibleText(meanWrap)).toContain("2. mean");
            expect(visibleText(meanWrap)).toContain("jungkat-jungkit");
            expect(visibleText(steps)).toContain("3. deviations");
            expect(form.querySelectorAll(".lr-explain-box").length).toBe(11);
            expect(form.querySelectorAll(".lr-explain-tag").length).toBe(0);
            expect(visibleText(form)).not.toContain("Intinya:");
            assertAllExplanationsUseKatex(form);
            expect(visibleText(steps)).toContain("3.8");

            const metSec = steps.querySelector(".lr-metrics-sec");
            expect(metSec).not.toBeNull();
            const metChildren = Array.from(metSec.children).filter((el) => !el.classList.contains("lr-sec-title"));
            expect(metChildren.length).toBe(7);
            expect(metChildren[0].classList.contains("lr-step-card")).toBe(true);
            expect(metChildren[1].classList.contains("lr-explain-box")).toBe(true);
            expect(metChildren[2].classList.contains("lr-step-arrow")).toBe(true);
            expect(metChildren[3].classList.contains("lr-step-card")).toBe(true);
            expect(metChildren[4].classList.contains("lr-explain-box")).toBe(true);
            expect(metChildren[5].classList.contains("lr-mae-card")).toBe(true);
            expect(metChildren[6].classList.contains("lr-explain-box")).toBe(true);

            const mseExplainInit = visibleText(metChildren[1]);
            const rmseExplainInit = visibleText(metChildren[4]);
            const maeExplainInit = visibleText(metChildren[6]);
            expect(mseExplainInit).toContain("MSE=");
            expect(mseExplainInit).toContain("58.2%");
            expect(mseExplainInit).not.toContain("RMSE");
            expect(mseExplainInit).not.toContain("MAE");
            expect(rmseExplainInit).toContain("RMSE=");
            expect(rmseExplainInit).toContain("0.9381");
            expect(rmseExplainInit).toContain("MAE=0.8");
            expect(maeExplainInit).toContain("MAE=");
            expect(maeExplainInit).toContain("40%");
            expect(maeExplainInit).toContain("58.2%");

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

            const slopeExplain = visibleText(form.querySelectorAll(".lr-explain-box")[4]);
            expect(slopeExplain).toContain("naik");
            expect(slopeExplain).toContain("3.8");
            const y0In = tbody.firstElementChild.querySelectorAll("input")[1];
            y0In.value = "120";
            y0In.dispatchEvent(new window.Event("input"));
            const slopeUpdated = visibleText(form.querySelectorAll(".lr-explain-box")[4]);
            expect(slopeUpdated).not.toContain("3.8 poin");
            const mseUpdated = visibleText(steps.querySelectorAll(".lr-metrics-sec .lr-explain-box")[0]);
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

        it("wraps a negative slope in parentheses inside the intercept grid", () => {
            initMath39();
            const tbody = document.getElementById("math39-tabulate-body");
            while (tbody.children.length > 4) {
                const inputs = tbody.firstElementChild.querySelectorAll("input");
                inputs[0].value = "";
                inputs[0].dispatchEvent(new window.Event("input"));
                inputs[1].value = "";
                inputs[1].dispatchEvent(new window.Event("input"));
            }
            [[1, 90], [3, 70], [5, 50]].forEach(([x, y], i) => {
                const inputs = tbody.children[i].querySelectorAll("input");
                inputs[0].value = String(x);
                inputs[0].dispatchEvent(new window.Event("input"));
                inputs[1].value = String(y);
                inputs[1].dispatchEvent(new window.Event("input"));
            });
            const grid = document.querySelector(".lr-int-grid");
            expect(visibleText(grid.querySelector(".lr-ig-sw"))).toMatch(/^\(.+10\)$/);
            expect(visibleText(grid.querySelector(".lr-ig-st"))).toContain("100");
        });

        it("updates dynamic KaTeX explanations for negative slope and exact fit", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const tbody = document.getElementById("math39-tabulate-body");
            while (tbody.children.length > 4) {
                const inputs = tbody.firstElementChild.querySelectorAll("input");
                inputs[0].value = "";
                inputs[0].dispatchEvent(new window.Event("input"));
                inputs[1].value = "";
                inputs[1].dispatchEvent(new window.Event("input"));
            }
            const pairs = [[1, 90], [3, 70], [5, 50]];
            pairs.forEach(([x, y], i) => {
                const inputs = tbody.children[i].querySelectorAll("input");
                inputs[0].value = String(x);
                inputs[0].dispatchEvent(new window.Event("input"));
                inputs[1].value = String(y);
                inputs[1].dispatchEvent(new window.Event("input"));
            });
            const txt = visibleText(form);
            expect(txt).toContain("pola turun berlawanan");
            expect(txt).toContain("turun 10 poin");
            expect(txt).toContain("SSE=0");
            const metBoxes = Array.from(form.querySelectorAll(".lr-metrics-sec .lr-explain-box")).map(visibleText);
            expect(metBoxes.length).toBe(3);
            expect(metBoxes[0]).toContain("MSE=0");
            expect(metBoxes[1]).toMatch(/RMSE=0\u200b?=0/);
            expect(metBoxes[2]).toContain("MAE=");
            expect(metBoxes[2]).toContain("jarak absolut 0");
            assertAllExplanationsUseKatex(form);
        });

        it("renders uniform-residual explanations cleanly in KaTeX without Intinya", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const tbody = document.getElementById("math39-tabulate-body");
            while (tbody.children.length > 5) {
                const inputs = tbody.firstElementChild.querySelectorAll("input");
                inputs[0].value = "";
                inputs[0].dispatchEvent(new window.Event("input"));
                inputs[1].value = "";
                inputs[1].dispatchEvent(new window.Event("input"));
            }
            const pairs = [[0, 1], [0, -1], [2, 1], [2, -1]];
            pairs.forEach(([x, y], i) => {
                const inputs = tbody.children[i].querySelectorAll("input");
                inputs[0].value = String(x);
                inputs[0].dispatchEvent(new window.Event("input"));
                inputs[1].value = String(y);
                inputs[1].dispatchEvent(new window.Event("input"));
            });
            expect(form.querySelectorAll(".lr-explain-box").length).toBe(11);
            const metBoxes = Array.from(form.querySelectorAll(".lr-metrics-sec .lr-explain-box")).map(visibleText);
            expect(metBoxes[1]).toContain("tepat sama dengan MAE=1");
            assertAllExplanationsUseKatex(form);
        });

        it("renders bullet points and complies with personal style in empty, single-row, and same-x states", () => {
            initMath39();
            const form = document.getElementById("math-calc-form-39");
            const tbody = document.getElementById("math39-tabulate-body");
            while (tbody.children.length > 3) {
                const inputs = tbody.firstElementChild.querySelectorAll("input");
                inputs[0].value = "";
                inputs[0].dispatchEvent(new window.Event("input"));
                inputs[1].value = "";
                inputs[1].dispatchEvent(new window.Event("input"));
            }
            [[4, 10], [4, 20]].forEach(([x, y], i) => {
                const inputs = tbody.children[i].querySelectorAll("input");
                inputs[0].value = String(x);
                inputs[0].dispatchEvent(new window.Event("input"));
                inputs[1].value = String(y);
                inputs[1].dispatchEvent(new window.Event("input"));
            });
            assertAllExplanationsUseKatex(form);
            const warn = form.querySelector(".lr-subnote-warn");
            expect(warn).not.toBeNull();
            assertStyleText(proseOnlyText(warn));

            const secondInputs = tbody.children[1].querySelectorAll("input");
            secondInputs[0].value = "";
            secondInputs[0].dispatchEvent(new window.Event("input"));
            secondInputs[1].value = "";
            secondInputs[1].dispatchEvent(new window.Event("input"));
            assertAllExplanationsUseKatex(form);

            const firstInputs = tbody.children[0].querySelectorAll("input");
            firstInputs[0].value = "";
            firstInputs[0].dispatchEvent(new window.Event("input"));
            firstInputs[1].value = "";
            firstInputs[1].dispatchEvent(new window.Event("input"));
            const box = form.querySelector("#math39-tabulate-explain .lr-explain-box");
            expect(box.querySelectorAll("ul.lr-explain-list > li.lr-explain-item").length).toBeGreaterThanOrEqual(2);
            assertStyleText(proseOnlyText(box));
        });
    });

    it("complies with zero-comment, zero-em-dash, line-limit, and TeX font rules", () => {
        const files = [
            "src/math/calculators/math-calc-39-engine.js",
            "src/math/calculators/math-calc-39-explain.js",
            "src/math/calculators/math-calc-39-cards.js",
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
        const lrCss = css.slice(css.indexOf(".lr-page"));
        expect(lrCss.includes("KaTeX_Main")).toBe(true);
        expect(lrCss.includes("Roboto Mono")).toBe(false);
        expect(lrCss.includes("700")).toBe(false);
    });
});
