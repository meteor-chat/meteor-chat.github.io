import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { loadKatex } from "../scripts/lib/load-katex.mjs";
import { ELEMENTS } from "../src/math/calculators/math-calc-41-data.js";
import {
    getElement,
    getElectronConfig,
    computeSlaterZeff,
    classifyBond,
    compareElements
} from "../src/math/calculators/math-calc-41-engine.js";
import { initMath41 } from "../src/math/calculators/math-calc-41.js";
import { FORMULAS } from "../src/math/math-formulas.js";
import { FORMULA_NAMES } from "../src/math/math-formula-names.js";
import { FORM_COUNT } from "../src/math/math-refs.js";
import { getFormulaUrl, parseFormulaUrl, getCategoryUrl, parseCategoryUrl } from "../src/math/math-routes.js";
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

function assertAllPeriodicExplanationsUseKatex(form) {
    const boxes = form.querySelectorAll(".lr-explain-box");
    expect(boxes.length).toBe(6);
    const hasDigit = /\d/;
    const hasOp = new RegExp("[=+*\\/<>^]|\\B-|\\s-\\s");
    const hasMathVar = /\b(Z|S|r|n|s|p|d|f|A|B|IE|Cs|Li|Na|Cl|He|Ne|Ar|Fr|Fe|H|F|N|O|K|C)\b/;
    boxes.forEach((box) => {
        expect(box.querySelectorAll(".katex").length).toBeGreaterThan(0);
        const prose = proseOnlyText(box.querySelector(".lr-explain-text"));
        expect(hasDigit.test(prose)).toBe(false);
        expect(hasOp.test(prose)).toBe(false);
        expect(hasMathVar.test(prose)).toBe(false);
    });
}

describe("Formula 41: Tren Periodik Unsur (Kimia)", () => {
    it("contains all 118 IUPAC elements matching PubChem/Ptable reference benchmarks", () => {
        expect(ELEMENTS.length).toBe(118);
        expect(ELEMENTS[0].z).toBe(1);
        expect(ELEMENTS[117].z).toBe(118);
        expect(ELEMENTS[117].sym).toBe("Og");

        const checks = [
            [1, "H", 53, 37, 120, 2.2, 1312.0],
            [2, "He", 31, 32, 140, null, 2372.3],
            [3, "Li", 167, 134, 182, 0.98, 520.2],
            [6, "C", 67, 77, 170, 2.55, 1086.5],
            [7, "N", 56, 75, 155, 3.04, 1402.3],
            [8, "O", 48, 73, 152, 3.44, 1313.9],
            [9, "F", 42, 71, 147, 3.98, 1681.0],
            [10, "Ne", 38, 69, 154, null, 2080.7],
            [11, "Na", 190, 154, 227, 0.93, 495.8],
            [17, "Cl", 79, 99, 175, 3.16, 1251.2],
            [18, "Ar", 71, 97, 188, null, 1520.6],
            [19, "K", 243, 196, 275, 0.82, 418.8],
            [55, "Cs", 298, 225, 343, 0.79, 375.7],
            [87, "Fr", null, null, 348, 0.7, 380.0]
        ];
        checks.forEach(([z, sym, rCalc, rCov, rVdw, en, ie]) => {
            const el = getElement(z);
            expect(el.sym).toBe(sym);
            expect(el.rCalc).toBe(rCalc);
            expect(el.rCov).toBe(rCov);
            expect(el.rVdw).toBe(rVdw);
            expect(el.en).toBe(en);
            expect(el.ie).toBeCloseTo(ie, 1);
        });
    });

    it("computes Slater Z_eff, Aufbau exceptions, bond polarity, and IE anomalies accurately", () => {
        expect(computeSlaterZeff(1).zeff).toBeCloseTo(1.0, 2);
        expect(computeSlaterZeff(2).zeff).toBeCloseTo(1.7, 2);
        expect(computeSlaterZeff(3).zeff).toBeCloseTo(1.3, 2);
        expect(computeSlaterZeff(9).zeff).toBeCloseTo(5.2, 2);
        expect(computeSlaterZeff(11).zeff).toBeCloseTo(2.2, 2);
        expect(computeSlaterZeff(17).zeff).toBeCloseTo(6.1, 2);
        expect(computeSlaterZeff(26).zeff).toBeCloseTo(3.75, 2);
        expect(computeSlaterZeff(55).zeff).toBeCloseTo(2.2, 2);

        const cr = getElectronConfig(24);
        expect(cr.subshellMap["4s"]).toBe(1);
        expect(cr.subshellMap["3d"]).toBe(5);
        const cu = getElectronConfig(29);
        expect(cu.subshellMap["4s"]).toBe(1);
        expect(cu.subshellMap["3d"]).toBe(10);

        expect(classifyBond(getElement(55), getElement(9)).type).toBe("ionic");
        expect(classifyBond(getElement(1), getElement(17)).type).toBe("polar");
        expect(classifyBond(getElement(6), getElement(1)).type).toBe("nonpolar");
        expect(classifyBond(getElement(2), getElement(9)).type).toBe("noble");

        const noCmp = compareElements(7, 8, "calc", "kj");
        expect(noCmp.anomaly).not.toBeNull();
        expect(noCmp.anomaly.kind).toBe("half-p");
    });

    it("registers Kimia category, Formula 41 routes, and static HTML builds", () => {
        expect(FORM_COUNT).toBe(43);
        expect(FORMULA_NAMES[41]).toBe("Tren Periodik Unsur");
        expect(FORMULAS[41]).toContain("Z_{\\text{eff}}");
        expect(hasForm(41)).toBe(true);
        expect(getCategoryUrl("Kimia")).toBe("/math/chem");
        expect(parseCategoryUrl("/math/chem")).toEqual({ category: "Kimia", slug: "chem" });
        expect(getFormulaUrl(41)).toBe("/math/chem/1");
        expect(parseFormulaUrl("/math/chem/1")).toEqual({ id: 41, category: "Kimia" });
        expect(fs.existsSync(path.resolve(process.cwd(), "math/chem/index.html"))).toBe(true);
        expect(fs.existsSync(path.resolve(process.cwd(), "math/chem/1/index.html"))).toBe(true);
    });

    describe("Interactive 118-element periodic DOM, toggles, and KaTeX explanations", () => {
        const katexLib = loadKatex(pathToFileURL(path.resolve(process.cwd(), "vendor/katex/katex.min.js")));
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), "math.html"), "utf-8");
        const start41 = rawHtml.indexOf("<div id=\"math-calc-form-41\"");
        const end41 = rawHtml.indexOf("<div id=\"math-calc-form-42\"", start41);
        const form41Html = rawHtml.slice(start41, end41);
        const texCache = new Map();

        beforeEach(() => {
            document.body.innerHTML = form41Html;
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

        it("renders 118 tiles, default-hidden KaTeX explanations, lens switches, and live A/B comparison", () => {
            initMath41();
            const form = document.getElementById("math-calc-form-41");
            const toggleBtn = document.getElementById("math41-btn-explain-toggle");
            const tiles = form.querySelectorAll(".pt-tile");

            expect(tiles.length).toBe(118);
            expect(toggleBtn.getAttribute("aria-expanded")).toBe("false");
            expect(form.classList.contains("lr-explain-open")).toBe(false);
            expect(form.querySelector(".pt-tile[data-z='55']").classList.contains("pt-sel-a")).toBe(true);
            expect(form.querySelector(".pt-tile[data-z='9']").classList.contains("pt-sel-b")).toBe(true);
            assertAllPeriodicExplanationsUseKatex(form);

            toggleBtn.click();
            expect(form.classList.contains("lr-explain-open")).toBe(true);
            expect(toggleBtn.getAttribute("aria-expanded")).toBe("true");
            expect(toggleBtn.textContent).toBe("Sembunyikan Penjelasan");

            const enBtn = form.querySelector("[data-mode='en']");
            enBtn.click();
            expect(form.querySelector(".pt-tile[data-z='2']").classList.contains("pt-tile-na")).toBe(true);
            assertAllPeriodicExplanationsUseKatex(form);

            const radBtn = form.querySelector("[data-mode='radius']");
            radBtn.click();
            expect(form.querySelectorAll(".pt-radius-orb").length).toBeGreaterThan(80);
            assertAllPeriodicExplanationsUseKatex(form);

            const noPreset = form.querySelector("[data-preset='n-o']");
            noPreset.click();
            const stepsTxt = visibleText(document.getElementById("math41-steps-container"));
            expect(stepsTxt).toContain("anomali periode");
            assertAllPeriodicExplanationsUseKatex(form);

            const hHePreset = form.querySelector("[data-preset='h-he']");
            hHePreset.click();
            expect(visibleText(document.getElementById("math41-steps-container"))).toContain("Gas Mulia");
            assertAllPeriodicExplanationsUseKatex(form);

            const vdwBtn = form.querySelector("[data-radius='vdw']");
            vdwBtn.click();
            expect(visibleText(document.getElementById("math41-steps-container"))).toContain("van der Waals");
            assertAllPeriodicExplanationsUseKatex(form);

            const evBtn = form.querySelector("[data-unit='ev']");
            evBtn.click();
            expect(visibleText(document.getElementById("math41-steps-container"))).toContain("eV");
            assertAllPeriodicExplanationsUseKatex(form);
        }, 20000);
    });

    it("complies with zero-comment, zero-em-dash, line-limit, and TeX CSS rules", () => {
        const files = [
            "src/math/calculators/math-calc-41-data.js",
            "src/math/calculators/math-calc-41-engine.js",
            "src/math/calculators/math-calc-41-explain.js",
            "src/math/calculators/math-calc-41-cards.js",
            "src/math/calculators/math-calc-41.js",
            "tests/math-periodic-trends.test.js"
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
