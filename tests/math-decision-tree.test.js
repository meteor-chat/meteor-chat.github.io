import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { loadKatex } from "../scripts/lib/load-katex.mjs";
import {
    DT_PRESETS,
    WEEK11_VAL_8,
    CBP2_SELF_CHECK_QUESTIONS,
    generateBeginnerDtDataset,
    fmtFixed,
    computeEntropy,
    computeGini,
    evaluateAllFeatures,
    buildDecisionTree,
    predictTreeRow,
    computeRepScenarios,
    computeCcpCandidates,
    evaluateRegressionSplits,
    predictRegressionSplit,
    parseNumericAnswer,
    evaluateDtPracticeAnswer
} from "../src/math/calculators/math-calc-43-engine.js";
import { initMath43 } from "../src/math/calculators/math-calc-43.js";
import { FORMULAS } from "../src/math/math-formulas.js";
import { FORMULA_NAMES } from "../src/math/math-formula-names.js";
import { FORM_COUNT } from "../src/math/math-refs.js";
import { getFormulaUrl, parseFormulaUrl, FORMULA_CATEGORIES } from "../src/math/math-routes.js";
import { hasForm } from "../src/math/math-modules.js";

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

function assertAllDtExplanationsUseKatex(form) {
    const boxes = form.querySelectorAll(".mono-sidenote");
    expect(boxes.length).toBeGreaterThan(0);
    const hasDigit = /\d/;
    const hasOp = new RegExp("[=+*\\/<>^]|\\B-|\\s-\\s");
    const hasMathVar = /\b(x|y|t|p|n|H|G|SI|GR|SSE|R|alpha|ln|log)\b/;
    boxes.forEach((box) => {
        expect(box.querySelectorAll(".katex").length).toBeGreaterThan(0);
        const list = box.querySelector("ul.mono-sidenote-list");
        expect(list).not.toBeNull();
        const items = list.querySelectorAll(":scope > li.mono-sidenote-item");
        expect(items.length).toBeGreaterThanOrEqual(2);
        items.forEach((item) => {
            expect(proseOnlyText(item).length).toBeGreaterThan(0);
        });
        const prose = proseOnlyText(box.querySelector(".mono-sidenote-list"));
        expect(hasDigit.test(prose), `Digit in prose: ${prose}`).toBe(false);
        expect(hasOp.test(prose), `Op in prose: ${prose}`).toBe(false);
        expect(hasMathVar.test(prose), `Var in prose: ${prose}`).toBe(false);
        assertStyleText(prose);
    });
}

describe("Formula 43: Decision Tree (Kecerdasan Artifisial)", () => {
    it("matches Week 10 (14 rows), self-learn 4-row presets, and XOR at 4-decimal precision", () => {
        const p4 = evaluateAllFeatures(DT_PRESETS.perfect4.rows, DT_PRESETS.perfect4.featureDefs, "entropy", false);
        expect(p4.rootEntropy).toBeCloseTo(1, 4);
        expect(p4.winner.weightedEntropy).toBeCloseTo(0, 4);
        expect(p4.winner.gainEntropy).toBeCloseTo(1, 4);

        const imp4 = evaluateAllFeatures(DT_PRESETS.imperfect4.rows, DT_PRESETS.imperfect4.featureDefs, "entropy", false);
        expect(imp4.rootEntropy).toBeCloseTo(1, 4);
        expect(fmtFixed(imp4.winner.branches[0].entropy, 4)).toBe("0.9183");
        expect(fmtFixed(imp4.winner.branches[1].entropy, 4)).toBe("0.0000");
        expect(fmtFixed(imp4.winner.weightedEntropy, 4)).toBe("0.6887");
        expect(fmtFixed(imp4.winner.gainEntropy, 4)).toBe("0.3113");

        const w10 = evaluateAllFeatures(DT_PRESETS.week10.rows, DT_PRESETS.week10.featureDefs, "entropy", true);
        expect(w10.n).toBe(14);
        expect(w10.pass).toBe(8);
        expect(w10.fail).toBe(6);
        expect(w10.rootEntropy).toBeCloseTo(0.9852, 3);
        expect(w10.rootGiniVal).toBeCloseTo(0.4898, 4);

        const gpa = w10.features.find((f) => f.featureKey === "priorGpa");
        const att = w10.features.find((f) => f.featureKey === "attendance");
        const asg = w10.features.find((f) => f.featureKey === "assignment");
        const sid = w10.features.find((f) => f.featureKey === "__studentId");
        expect(gpa.weightedEntropy).toBeCloseTo(0.7274, 3);
        expect(gpa.gainEntropy).toBeCloseTo(0.2578, 3);
        expect(gpa.splitInfo).toBeCloseTo(1.0, 4);
        expect(gpa.gainRatio).toBeCloseTo(0.2578, 3);

        expect(att.weightedEntropy).toBeCloseTo(0.8364, 3);
        expect(att.gainEntropy).toBeCloseTo(0.1488, 3);
        expect(att.splitInfo).toBeCloseTo(1.5774, 4);
        expect(att.gainRatio).toBeCloseTo(0.0944, 3);

        expect(asg.weightedEntropy).toBeCloseTo(0.8571, 3);
        expect(asg.gainEntropy).toBeCloseTo(0.1281, 3);
        expect(asg.splitInfo).toBeCloseTo(0.9852, 3);
        expect(asg.gainRatio).toBeCloseTo(0.13, 3);

        expect(sid.splitInfo).toBeCloseTo(3.8074, 4);
        expect(sid.gainRatio).toBeCloseTo(0.2588, 3);
        expect(w10.c45RealWinner.featureKey).toBe("priorGpa");

        const tree = buildDecisionTree(DT_PRESETS.week10.rows, DT_PRESETS.week10.featureDefs, { criterion: "entropy" });
        expect(tree.valid).toBe(true);
        expect(tree.nodeCount).toBe(13);
        expect(tree.internalCount).toBe(5);
        expect(tree.nonZeroEntropyCount).toBe(5);
        expect(tree.leafCount).toBe(8);
        expect(tree.maxDepthReached).toBe(3);
        expect(tree.trainAccuracy).toBeCloseTo(100, 4);
        expect(predictTreeRow(tree.root, { attendance: "low", priorGpa: "high", assignment: "high" }).prediction).toBe("pass");

        const xor = evaluateAllFeatures(DT_PRESETS.xor4.rows, DT_PRESETS.xor4.featureDefs, "entropy", false);
        expect(xor.isXorTie).toBe(true);
        expect(xor.winner.gainEntropy).toBeCloseTo(0, 6);
        expect(computeGini(2, 2).gini).toBeCloseTo(0.5, 4);
        expect(computeEntropy(0, 5).H).toBe(0);
    });

    it("matches Week 11 REP validation, CCP alpha, and Regression SSE calculations", () => {
        const rep = computeRepScenarios(DT_PRESETS.week10.rows, DT_PRESETS.week10.featureDefs, WEEK11_VAL_8);
        expect(rep.map((s) => s.leafCount)).toEqual([8, 7, 7, 6]);
        expect(rep.map((s) => Number(s.trainAcc.toFixed(1)))).toEqual([100.0, 92.9, 92.9, 85.7]);
        expect(rep.map((s) => Number(s.valAcc.toFixed(1)))).toEqual([50.0, 75.0, 75.0, 100.0]);
        expect(rep[3].effectiveRules).toBe(4);

        const fullTree = buildDecisionTree(DT_PRESETS.week10.rows, DT_PRESETS.week10.featureDefs);
        const ccp = computeCcpCandidates(fullTree, 14);
        const leaf2 = ccp.filter((c) => c.leavesCount === 2);
        expect(leaf2.length).toBe(2);
        leaf2.forEach((c) => {
            expect(c.alpha).toBeCloseTo(1 / 14, 4);
            expect(fmtFixed(c.alpha, 4)).toBe("0.0714");
        });

        const reg = evaluateRegressionSplits(DT_PRESETS.reg8.rows);
        expect(reg.valid).toBe(true);
        expect(reg.parent.mean).toBeCloseTo(72.5, 4);
        expect(reg.parent.sse).toBeCloseTo(1560.0, 4);
        expect(reg.candidates.length).toBe(7);
        expect(reg.winners.map((w) => w.t)).toEqual([66.0, 81.5]);
        expect(reg.bestSplit.left.mean).toBeCloseTo(57.0, 4);
        expect(reg.bestSplit.left.sse).toBeCloseTo(42.0, 4);
        expect(reg.bestSplit.right.mean).toBeCloseTo(81.8, 4);
        expect(reg.bestSplit.right.sse).toBeCloseTo(364.8, 4);
        expect(reg.bestSplit.sseAfter).toBeCloseTo(406.8, 4);
        expect(reg.bestSplit.reduction).toBeCloseTo(1153.2, 4);

        expect(reg.level2Left.bestSplit.t).toBe(51.5);
        expect(reg.level2Left.bestSplit.reduction).toBeCloseTo(37.5, 4);

        const extrap = predictRegressionSplit(reg.bestSplit, 120, reg.minX, reg.maxX);
        expect(extrap.isExtrapolating).toBe(true);
        expect(extrap.prediction).toBeCloseTo(81.8, 4);
    });

    it("diagnoses student rounding, cross-row, missing weights, SI labels, and weighted SSE errors", () => {
        expect(parseNumericAnswer("2/3")).toBeCloseTo(2 / 3, 6);
        expect(parseNumericAnswer("0,6667")).toBeCloseTo(0.6667, 4);
        expect(evaluateDtPracticeAnswer("prob", "0.6", 2 / 3, { num: 2, den: 3 }).code).toBe("short_rounding");
        expect(evaluateDtPracticeAnswer("term", String(-(2 / 3) * Math.log2(1 / 3)), 0.39, { pSelf: 2 / 3, logOther: Math.log2(1 / 3) }).code).toBe("cross_row");
        expect(evaluateDtPracticeAnswer("log2", "0.585", -0.585).code).toBe("missing_minus");
        expect(evaluateDtPracticeAnswer("weightedH", "0.9183", 0.6887, { branchEntropies: [0.9183, 0] }).code).toBe("missing_weight");
        expect(evaluateDtPracticeAnswer("splitInfo", "0.9852", 1.5774, { parentEntropy: 0.9852 }).code).toBe("si_class_labels");
        expect(evaluateDtPracticeAnswer("sseAfter", "243.75", 406.8, { weightedSse: 243.75 }).code).toBe("weighted_sse");

        const trueIds = CBP2_SELF_CHECK_QUESTIONS.filter((q) => q.answer).map((q) => q.id);
        expect(trueIds).toEqual(["w10-5", "w11-5"]);

        const randDs = generateBeginnerDtDataset(() => 0.25);
        expect(randDs.rows.length).toBe(4);
    });

    it("registers Formula 43 routes and builds static /math/ai/13", () => {
        expect(FORM_COUNT).toBe(44);
        expect(FORMULA_NAMES[43]).toBe("Decision Tree");
        expect(FORMULAS[43]).toContain("Gain");
        expect(FORMULA_CATEGORIES[43]).toBe("Kecerdasan Artifisial");
        expect(hasForm(43)).toBe(true);
        expect(getFormulaUrl(43)).toBe("/math/ai/13");
        expect(parseFormulaUrl("/math/ai/13")).toEqual({ id: 43, category: "Kecerdasan Artifisial" });
        expect(parseFormulaUrl("/math/ai/43")).toEqual({ id: 43, category: "Kecerdasan Artifisial" });
        expect(parseFormulaUrl("/math/43")).toEqual({ id: 43, category: "Kecerdasan Artifisial" });
        expect(fs.existsSync(path.resolve(process.cwd(), "math/ai/13/index.html"))).toBe(true);
    });

    describe("Single-back-button ID3 flow, SVG tree diagram, and always-on bullet KaTeX explanations", () => {
        const katexLib = loadKatex(pathToFileURL(path.resolve(process.cwd(), "vendor/katex/katex.min.js")));
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), "math.html"), "utf-8");
        const start43 = rawHtml.indexOf("<div id=\"math-calc-form-43\"");
        const end43 = rawHtml.indexOf("<div id=\"math-calc-form-44\"", start43);
        const form43Html = rawHtml.slice(start43, end43);
        const texCache = new Map();

        beforeEach(() => {
            document.body.innerHTML = form43Html;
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

        it("renders default Week 10 ID3 flow with only 1 back button and always-on bullet KaTeX explanations", () => {
            initMath43();
            const form = document.getElementById("math-calc-form-43");
            const tbody = document.getElementById("math43-tabulate-body");
            const steps = document.getElementById("math43-steps-container");

            expect(form.querySelectorAll("button").length).toBe(3);
            expect(document.getElementById("math43-btn-preset-week10")).toBeNull();
            expect(document.getElementById("math43-btn-explain-toggle")).toBeNull();
            expect(document.getElementById("math43-btn-basics-toggle")).toBeNull();
            expect(document.getElementById("math43-btn-practice-toggle")).toBeNull();
            expect(document.getElementById("math43-tab-gainRatio")).toBeNull();
            expect(document.getElementById("math43-crit-entropy")).toBeNull();
            expect(document.getElementById("math43-crit-gini")).toBeNull();
            expect(document.getElementById("math43-basics-panel")).toBeNull();
            expect(document.getElementById("math43-practice-panel")).toBeNull();
            expect(form.classList.contains("lr-explain-open")).toBe(true);
            expect(form.querySelectorAll(".mono-sidenote").length).toBe(8);
            expect(form.querySelectorAll(".lr-explain-tag").length).toBe(0);
            expect(visibleText(form)).not.toContain("Intinya:");

            expect(tbody.children.length).toBe(15);
            expect(document.getElementById("math43-n-val").querySelector(".katex-html").textContent).toBe("14");
            expect(steps.querySelectorAll(".dt-tree-node").length).toBe(13);
            const firstFeatureHeaders = Array.from(steps.querySelectorAll(".dt-feature-eval-card thead th")).map((th) => visibleText(th));
            expect(firstFeatureHeaders).toContain("pass");
            expect(firstFeatureHeaders).toContain("fail");
            expect(steps.querySelector(".dt-predictor-bar")).toBeNull();
            expect(steps.querySelector(".dt-chart-svg")).toBeNull();
            expect(steps.querySelectorAll(".dt-tree-svg")).toHaveLength(1);
            expect(steps.textContent).not.toContain("Prediktor Live");
            expect(steps.textContent).not.toContain("Gini(root)");
            expect(document.getElementById("math43-node-inspector")).toBeNull();
            expect(steps.querySelector(".dt-rules-box")).toBeNull();
            expect(steps.lastElementChild.querySelector(".mono-main").lastElementChild.classList.contains("dt-svg-wrap")).toBe(true);
            expect(steps.lastElementChild.querySelector("table")).toBeNull();
            assertAllDtExplanationsUseKatex(form);

            const firstOutcome = tbody.firstElementChild.querySelector(".dt-target-select");
            firstOutcome.value = "fail";
            firstOutcome.dispatchEvent(new window.Event("change"));
            expect(visibleText(form.querySelectorAll(".mono-sidenote")[1])).not.toContain("814");
            assertAllDtExplanationsUseKatex(form);

            while (tbody.children.length > 2) {
                const row = tbody.firstElementChild;
                row.querySelectorAll("select").forEach((sel) => {
                    sel.value = "";
                    sel.dispatchEvent(new window.Event("change"));
                });
            }
            const warn = steps.querySelector(".lr-subnote-warn");
            expect(warn).not.toBeNull();
            assertStyleText(proseOnlyText(warn));
            assertAllDtExplanationsUseKatex(form);
        }, 180000);

        it("draws arrows from counted numbers to their inputs and keeps them after edits", () => {
            initMath43();
            const form = document.getElementById("math-calc-form-43");
            const rect = { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 };
            const spy = vi.spyOn(window.Element.prototype, "getBoundingClientRect").mockReturnValue(rect);
            const styleSpy = vi.spyOn(window, "getComputedStyle").mockReturnValue({ getPropertyValue: () => "" });
            const over = (key) => form.querySelector(`.mono-src.src-${key}`).dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
            const esc = () => form.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
            const fed = () => Array.from(form.querySelectorAll("#math43-tabulate-body .is-feed")).map((td) => td.parentNode.querySelector("input").value);
            const lit = (key) => form.querySelector(`.src-${key}`).classList.contains("is-feed");

            over("dtbp0b0");
            expect(fed()).toEqual(["S01", "S02", "S03", "S14"]);
            esc();
            over("dtP");
            expect(fed().length).toBe(8);
            esc();
            over("dtH");
            expect(lit("dttp") && lit("dttf")).toBe(true);
            expect(form.querySelector("tspan.src-dtH").textContent).toBe("0.985");
            expect(form.querySelector("tspan.src-dtH").classList.contains("is-hot")).toBe(true);
            esc();
            over("dtG1");
            expect(form.querySelector(".src-dtG1").textContent).toContain("0.258");
            expect(lit("dtH") && lit("dtW1")).toBe(true);
            esc();

            const outcome = document.querySelector("#math43-tabulate-body .dt-target-select");
            outcome.value = "fail";
            outcome.dispatchEvent(new window.Event("change"));
            over("dtP");
            expect(fed().length).toBe(7);
            esc();
            expect(form.querySelectorAll(".mono-link-layer path[marker-end]").length).toBe(0);
            styleSpy.mockRestore();
            spy.mockRestore();
        }, 200000);
    });

    it("complies with zero-comment, zero-em-dash, line-limit, and TeX CSS rules", () => {
        const files = [
            "src/math/calculators/math-calc-43-data.js",
            "src/math/calculators/math-calc-43-engine.js",
            "src/math/calculators/math-calc-43-visuals.js",
            "src/math/calculators/math-calc-43-explain.js",
            "src/math/calculators/math-calc-43-cards.js",
            "src/math/calculators/math-calc-43.js",
            "tests/math-decision-tree.test.js"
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
        expect(fs.existsSync(path.resolve(process.cwd(), "src/math/calculators/math-calc-43-basics.js"))).toBe(false);
        expect(fs.existsSync(path.resolve(process.cwd(), "src/math/calculators/math-calc-43-practice.js"))).toBe(false);
        expect(fs.existsSync(path.resolve(process.cwd(), "src/math/calculators/math-calc-43-advanced.js"))).toBe(false);
        const css = fs.readFileSync(path.resolve(process.cwd(), "styles/math.css"), "utf-8");
        const lrCss = css.slice(css.indexOf(".lr-page"));
        expect(lrCss.includes("KaTeX_Main")).toBe(true);
        expect(lrCss.includes("Roboto Mono")).toBe(false);
        expect(lrCss.includes("700")).toBe(false);
    });
});
