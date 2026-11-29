import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { loadKatex } from "../scripts/lib/load-katex.mjs";
import {
    DEFAULT_FIB_INPUTS,
    MAX_FIB_N,
    computeFibonacciTrace,
    parseFibN
} from "../src/math/calculators/math-calc-42-engine.js";
import { initMath42 } from "../src/math/calculators/math-calc-42.js";
import { FORMULAS } from "../src/math/math-formulas.js";
import { FORMULA_NAMES } from "../src/math/math-formula-names.js";
import { FORM_COUNT } from "../src/math/math-refs.js";
import { getFormulaUrl, parseFormulaUrl, FORMULA_CATEGORIES } from "../src/math/math-routes.js";
import { hasForm } from "../src/math/math-modules.js";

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

function assertAllFibExplanationsUseKatex(form) {
    const boxes = form.querySelectorAll(".lr-explain-box");
    expect(boxes.length).toBe(6);
    const hasDigit = /\d/;
    const hasOp = new RegExp("[=+*\\/<>^]|\\B-|\\s-\\s");
    const hasMathVar = /\b(N|s1|s2|j|temp|F|phi)\b/;
    boxes.forEach((box) => {
        expect(box.querySelectorAll(".katex").length).toBeGreaterThan(0);
        const prose = proseOnlyText(box.querySelector(".lr-explain-text"));
        expect(hasDigit.test(prose)).toBe(false);
        expect(hasOp.test(prose)).toBe(false);
        expect(hasMathVar.test(prose)).toBe(false);
    });
}

describe("Formula 42: Deret Fibonacci (Matematika Dasar)", () => {
    it("matches all three Go module reference test cases and exposes variables", () => {
        expect(DEFAULT_FIB_INPUTS).toEqual([5]);

        const r5 = computeFibonacciTrace(5);
        expect(r5.valid).toBe(true);
        expect(r5.sequenceStr).toBe("0 1 1 2 3");
        expect(r5.rows.length).toBe(5);
        expect(r5.rows[0]).toMatchObject({
            j: 0,
            s1Before: 0n,
            s2Before: 1n,
            printed: 0n,
            temp: 1n,
            nextS1: 1n,
            nextS2: 1n,
            nextJ: 1
        });
        expect(r5.rows[3]).toMatchObject({
            j: 3,
            s1Before: 2n,
            s2Before: 3n,
            printed: 2n,
            temp: 5n,
            nextS1: 3n,
            nextS2: 5n,
            nextJ: 4
        });
        expect(r5.exitCheck).toMatchObject({ j: 5, condPassed: false, s1Final: 5n, s2Final: 8n });
        expect(r5.sumTotal).toBe(7n);
        expect(r5.conditionChecks).toBe(6);

        const r2 = computeFibonacciTrace(2);
        expect(r2.valid).toBe(true);
        expect(r2.sequenceStr).toBe("0 1");
        expect(r2.lastRatio).toBeNull();

        const r10 = computeFibonacciTrace(10);
        expect(r10.valid).toBe(true);
        expect(r10.sequenceStr).toBe("0 1 1 2 3 5 8 13 21 34");
        expect(r10.sumTotal).toBe(88n);
        expect(r10.lastRatio).toBeCloseTo(34 / 21, 5);
    });

    it("preserves exact BigInt precision above 2^53 and validates N constraints", () => {
        const r80 = computeFibonacciTrace(80);
        expect(r80.valid).toBe(true);
        expect(r80.lastTerm).toBe(14472334024676221n);
        expect(r80.exitCheck.s1Final).toBe(23416728348467685n);
        expect(r80.lastRatio).toBeCloseTo(1.618034, 5);

        expect(parseFibN("")).toMatchObject({ ok: false, code: "empty" });
        expect(parseFibN("3.5")).toMatchObject({ ok: false, code: "not-int" });
        expect(parseFibN("1")).toMatchObject({ ok: false, code: "min", n: 1 });
        expect(parseFibN("-4")).toMatchObject({ ok: false, code: "min", n: -4 });
        expect(parseFibN(String(MAX_FIB_N + 1))).toMatchObject({ ok: false, code: "max" });
        expect(computeFibonacciTrace(1).valid).toBe(false);
    });

    it("registers Matematika Dasar Formula 42 routes, aliases, and static HTML", () => {
        expect(FORM_COUNT).toBe(42);
        expect(FORMULA_NAMES[42]).toBe("Deret Fibonacci");
        expect(FORMULAS[42]).toContain("F_0 = 0");
        expect(FORMULA_CATEGORIES[42]).toBe("Matematika Dasar");
        expect(hasForm(42)).toBe(true);
        expect(getFormulaUrl(42)).toBe("/math/4");
        expect(parseFormulaUrl("/math/4")).toEqual({ id: 42, category: "Matematika Dasar" });
        expect(parseFormulaUrl("/math/bm/4")).toEqual({ id: 42, category: "Matematika Dasar" });
        expect(parseFormulaUrl("/math/bm/42")).toEqual({ id: 42, category: "Matematika Dasar" });
        expect(parseFormulaUrl("/math/42")).toEqual({ id: 42, category: "Matematika Dasar" });
        expect(fs.existsSync(path.resolve(process.cwd(), "math/4/index.html"))).toBe(true);
        expect(fs.existsSync(path.resolve(process.cwd(), "math/bm/index.html"))).toBe(true);
    });

    describe("Interactive auto-row tabulate, SVG variable trace, iteration switch, and KaTeX rules", () => {
        const katexLib = loadKatex(pathToFileURL(path.resolve(process.cwd(), "vendor/katex/katex.min.js")));
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), "math.html"), "utf-8");
        const start42 = rawHtml.indexOf("<div id=\"math-calc-form-42\"");
        const end42 = rawHtml.indexOf("</template>", start42);
        const form42Html = rawHtml.slice(start42, end42);
        const texCache = new Map();

        beforeEach(() => {
            document.body.innerHTML = form42Html;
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

        it("defaults to N=5 showing 0 1 1 2 3, handles auto-row add/delete, iter focus, and KaTeX", () => {
            initMath42();
            const form = document.getElementById("math-calc-form-42");
            const tbody = document.getElementById("math42-tabulate-body");
            const steps = document.getElementById("math42-steps-container");
            const initWrap = document.getElementById("math42-init-wrap");
            const toggleBtn = document.getElementById("math42-btn-explain-toggle");

            expect(toggleBtn.getAttribute("aria-expanded")).toBe("false");
            expect(form.classList.contains("lr-explain-open")).toBe(false);
            expect(tbody.children.length).toBe(2);
            expect(tbody.children[0].classList.contains("fib-row-active")).toBe(true);
            expect(visibleText(tbody.children[0].querySelector(".fib-out-cell"))).toBe("0,1,1,2,3");
            expect(document.getElementById("math42-n-val").querySelector(".katex-html").textContent).toBe("5");
            expect(visibleText(initWrap)).toContain("2. inisialisasi variabel");
            expect(visibleText(steps)).toContain("0 1 1 2 3");
            assertAllFibExplanationsUseKatex(form);

            const iter2Btn = form.querySelector(".fib-iter-btn[data-iter='2']");
            iter2Btn.click();
            expect(iter2Btn.classList.contains("is-active")).toBe(true);
            expect(visibleText(document.getElementById("math42-shift-stage"))).toContain("temp=1+2=3");
            assertAllFibExplanationsUseKatex(form);

            toggleBtn.click();
            expect(form.classList.contains("lr-explain-open")).toBe(true);
            expect(toggleBtn.getAttribute("aria-expanded")).toBe("true");
            expect(toggleBtn.textContent).toBe("Sembunyikan Penjelasan");

            const inRow2 = tbody.children[1].querySelector("input");
            inRow2.value = "10";
            inRow2.dispatchEvent(new window.Event("input"));
            expect(tbody.children.length).toBe(3);
            expect(visibleText(tbody.children[1].querySelector(".fib-out-cell"))).toBe("0,1,1,2,3,5,8,13,21,34");
            expect(document.getElementById("math42-n-val").querySelector(".katex-html").textContent).toBe("10");
            expect(form.querySelectorAll(".fib-iter-btn").length).toBe(10);
            assertAllFibExplanationsUseKatex(form);

            tbody.children[0].click();
            expect(document.getElementById("math42-n-val").querySelector(".katex-html").textContent).toBe("5");

            inRow2.value = "";
            inRow2.dispatchEvent(new window.Event("input"));
            expect(tbody.children.length).toBe(2);
            expect(tbody.children[0].querySelector("input").value).toBe("5");
            assertAllFibExplanationsUseKatex(form);
        }, 20000);

        it("shows inline KaTeX warning when input is below N=2", () => {
            initMath42();
            const form = document.getElementById("math-calc-form-42");
            const tbody = document.getElementById("math42-tabulate-body");
            const inRow1 = tbody.children[0].querySelector("input");
            inRow1.value = "1";
            inRow1.dispatchEvent(new window.Event("input"));

            const warn = form.querySelector(".lr-subnote-warn");
            expect(warn).not.toBeNull();
            expect(warn.querySelectorAll(".katex").length).toBeGreaterThan(0);
            expect(visibleText(warn)).toContain("N≥2");
        });
    });

    it("complies with zero-comment, zero-em-dash, line-limit, and TeX CSS rules", () => {
        const files = [
            "src/math/calculators/math-calc-42-engine.js",
            "src/math/calculators/math-calc-42-explain.js",
            "src/math/calculators/math-calc-42-cards.js",
            "src/math/calculators/math-calc-42.js",
            "tests/math-fibonacci.test.js"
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
