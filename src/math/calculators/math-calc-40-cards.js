import { fmtNum } from "./math-calc-39-engine.js";
import {
    m,
    appendMathParts,
    buildLogisticWarnParts,
    srcTok,
    fxCls,
    fxTok,
    fxGroupCls,
    fxGroupTok
} from "./math-calc-39-explain.js?v=74";
import {
    buildLogTabulateExplain,
    buildLogInitExplain,
    buildLogisticExplainCard,
    buildLogFigureCaption
} from "./math-calc-40-explain.js?v=74";
import {
    wrapNeg,
    makeEl,
    renderTex,
    makeFractionFlowCard,
    drawFractionStageArrows,
    drawThreeTierArrows,
    mountDiagramUnit,
    makeMonoTable,
    makeMonoBand,
    makeMonoHeading
} from "./math-calc-39-cards.js?v=74";
import { resetSourceLinks, redrawSourceLinks } from "./math-calc-39-links.js?v=74";

const FORM_ID = "math-calc-form-40";
const SVG_NS = "http://www.w3.org/2000/svg";

export { makeEl, renderTex };

const lite = (key, tex) => srcTok(key, tex, "lite");
const tok = (key, val) => srcTok(key, fmtNum(val, 3));
const paren = (key, val, style = true) => srcTok(key, wrapNeg(val, 3), style);
const signed = (key, val) => `${val < 0 ? "-" : "+"} ${srcTok(key, fmtNum(Math.abs(val), 3))}`;
const cell = (tex, extra = "") => ({ tex, cls: extra ? `lr-calc-cell ${extra}` : "lr-calc-cell" });
const formulaCell = (tex, name, i, operands) => cell(tex, `an-${name}-${i} ${fxCls(`${name}-${i}`, operands)}`);

export function renderTopFormula40(count = 0) {
    const el = document.getElementById("math-calc-formula-display-40");
    if (el) {
        el.textContent = "";
        const idx = (prefix) => Array.from({ length: count }, (_, i) => `${prefix}${i}`);
        const part = (id, operands, tex) => fxTok(`hero-${id}`, operands, tex, true, "hero");
        const z = part("z", idx("z"), "z");
        renderTex(
            fxGroupTok("hero", `${part("a", idx("al"), "\\alpha(z)")} = \\frac{1}{1 + e^{-${z}}}, \\quad ${z} = ${part("w0", ["w0"], "w_0")} + ${part("w1", ["w1"], "w_1")}\\,${part("x", idx("x"), "x")}`),
            el,
            false
        );
    }
    const headers = { "lr40-th-i": ["i"], "lr40-th-x": ["x", "fitur"], "lr40-th-y": ["y", "target"] };
    Object.entries(headers).forEach(([id, [tex, cap]]) => {
        const th = document.getElementById(id);
        if (!th) return;
        renderTex(tex, th, false);
        if (cap) th.appendChild(makeEl("small", "lr-th-cap", cap));
    });
    const titles = { "lr40-title-tab": ["1.", " tabulate"], "lr40-title-init": ["2.", " initial weights"] };
    Object.entries(titles).forEach(([id, [num, text]]) => {
        const node = document.getElementById(id);
        if (!node) return;
        node.textContent = "";
        appendMathParts(node, [m(num), text]);
    });
    const labels = { "lr40-lbl-w0": "w_0", "lr40-lbl-w1": "w_1", "lr40-lbl-lr": "\\eta", "lr40-lbl-th": "\\theta" };
    Object.entries(labels).forEach(([id, tex]) => {
        const node = document.getElementById(id);
        if (node) renderTex(tex, node, false);
    });
}

export function drawLogRegArrows() {
    const form = document.getElementById(FORM_ID);
    if (!form) return;
    form.querySelectorAll(".lr-frac-stage").forEach((stage, idx) => {
        drawFractionStageArrows(stage, idx, "lr-frac-head-40");
    });
    form.querySelectorAll(".lr-int-stage").forEach((stage, idx) => {
        drawThreeTierArrows(stage, `lr-int-head-40-${idx}`);
    });
    redrawSourceLinks(FORM_ID);
}

function makeWeightUpdateCard({ id, symTex, gradSymTex, key, gradKey, newKey, symVal, lr, gradVal, newVal }) {
    const card = makeEl("div", "lr-step-card lr-table-scroll mono-open-diagram");
    const stage = makeEl("div", "lr-int-stage");
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "lr-stage-svg");
    svg.setAttribute("aria-hidden", "true");
    stage.appendChild(svg);

    const labelNewTex = `${symTex}^{\\text{new}}`;
    const part = (name, operands, tex) => fxTok(`${id}-${name}`, operands, tex, true, id);
    const topNode = makeEl("div", "lr-slope-node");
    renderTex(
        fxGroupTok(id, `${part("new", [newKey], labelNewTex)} = \\htmlClass{lr-in-ybar}{${part("w", [key], symTex)}} - \\htmlClass{lr-in-w1}{${part("lr", ["lr"], "\\eta")}} \\cdot \\htmlClass{lr-in-xbar}{${part("g", [gradKey], gradSymTex)}}`),
        topNode,
        false
    );

    const midRow = makeEl("div", "lr-int-mid");
    const mid = (tex) => {
        const node = makeEl("div", "lr-slope-node");
        renderTex(tex, node, false);
        midRow.appendChild(node);
    };
    mid(`\\htmlClass{lr-in-my}{${symTex}} = \\htmlClass{lr-in-vy}{${tok(key, symVal)}}`);
    mid(`\\htmlClass{lr-in-mw1}{\\eta} = \\htmlClass{lr-in-vw1}{${tok("lr", lr)}}`);
    mid(`\\htmlClass{lr-in-mx}{${gradSymTex}} = \\htmlClass{lr-in-vx}{${tok(gradKey, gradVal)}}`);

    const botNode = makeEl("div", "lr-slope-node");
    renderTex(
        `\\htmlClass{lr-in-ry}{${paren(key, symVal)}} \\;-\\; \\htmlClass{lr-in-rw1}{${paren("lr", lr)}} \\;\\cdot\\; \\htmlClass{lr-in-rx}{${paren(gradKey, gradVal)}} = ${tok(newKey, newVal)}`,
        botNode,
        false
    );

    stage.append(topNode, midRow, botNode);
    return mountDiagramUnit(card, stage, `${labelNewTex} = ${tok(newKey, newVal)}`, "currentColor");
}

function svgNode(name, attrs, text) {
    const el = document.createElementNS(SVG_NS, name);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    if (text !== undefined) el.textContent = text;
    return el;
}

function renderLogisticPlot({ rows, initW0, initW1, newW0, newW1, threshold }) {
    const fig = makeEl("figure", "mono-figure");
    const svg = svgNode("svg", { class: "mono-plot-svg", viewBox: "0 0 620 300", role: "img", "aria-label": "Kurva peluang sigmoid sebelum dan sesudah pembaruan bobot" });
    const xs = rows.map((r) => r.x);
    const lo = Math.min(...xs) - 1;
    const hi = Math.max(...xs) + 1;
    const px = (x) => 44 + ((x - lo) / (hi - lo)) * 560;
    const py = (p) => 264 - p * 244;
    [0, 0.5, 1].forEach((p) => {
        svg.appendChild(svgNode("line", { class: "mono-plot-grid", x1: 44, x2: 604, y1: py(p), y2: py(p) }));
        svg.appendChild(svgNode("text", { class: "mono-plot-tick", x: 36, y: py(p) + 4, "text-anchor": "end" }, String(p)));
    });
    svg.appendChild(svgNode("line", { class: "mono-plot-axis", x1: 44, x2: 604, y1: py(0), y2: py(0) }));
    Array.from(new Set(xs)).forEach((x) => {
        svg.appendChild(svgNode("text", { class: "mono-plot-tick", x: px(x), y: 282, "text-anchor": "middle" }, fmtNum(x, 3)));
    });
    const curve = (w0, w1) => Array.from({ length: 61 }, (_, i) => {
        const x = lo + ((hi - lo) * i) / 60;
        return `${i ? "L" : "M"} ${px(x).toFixed(2)} ${py(1 / (1 + Math.exp(-(w0 + w1 * x)))).toFixed(2)}`;
    }).join(" ");
    svg.appendChild(svgNode("path", { class: "mono-plot-mean", d: curve(initW0, initW1), fill: "none", style: "stroke-width: 5; opacity: 0.6" }));
    svg.appendChild(svgNode("line", { class: "mono-plot-res", x1: 44, x2: 604, y1: py(threshold), y2: py(threshold) }));
    svg.appendChild(svgNode("path", { class: "mono-plot-line", d: curve(newW0, newW1), fill: "none" }));
    rows.forEach((r) => {
        svg.appendChild(svgNode("circle", { class: "mono-plot-dot", cx: px(r.x), cy: py(r.y), r: 5 }));
        svg.appendChild(svgNode("text", { class: "mono-plot-dot-lbl", x: px(r.x) + 8, y: py(r.y) - 7 }, String(r.index)));
    });
    svg.appendChild(svgNode("text", { class: "mono-plot-axis-lbl", x: 604, y: 298, "text-anchor": "end" }, "x"));
    fig.appendChild(svg);
    return fig;
}

function fraction({ id, symTex, numTex, numKey, resKey, numVal, n, resVal, family }) {
    return makeFractionFlowCard({
        symTex,
        numTex,
        denTex: "\\text{jumlah data}",
        numValTex: fmtNum(numVal, 3),
        denValTex: String(n),
        resValTex: fmtNum(resVal, 3),
        numCls: `mono-src src-${numKey} sf-${family}`,
        denCls: "mono-src src-n sf-n",
        resCls: `mono-src src-${resKey} sf-${family}`,
        extraCls: "mono-open-diagram",
        leftCls: fxGroupCls(id),
        symFx: fxCls(`${id}-sym`, [resKey], true, id),
        numFx: fxCls(`${id}-num`, [numKey], true, id),
        denFx: fxCls(`${id}-den`, ["n"], true, id),
        strokeColor: "currentColor"
    });
}

function iterationTable(trace) {
    const cols = [
        { name: "w0", tex: "w_0", val: (t) => t.w0, key: (k) => ["w0", "nw0"][k] || `iw0k${k}` },
        { name: "w1", tex: "w_1", val: (t) => t.w1, key: (k) => ["w1", "nw1"][k] || `iw1k${k}` },
        { name: "j", tex: "\\text{avg log loss}", val: (t) => t.avgLoss, key: (k) => ["J", "jn"][k] || `ijk${k}` },
        { name: "g0", tex: "g_{w_0}", val: (t) => t.avgGw0, key: (k) => (k ? `ig0k${k}` : "ag0") },
        { name: "g1", tex: "g_{w_1}", val: (t) => t.avgGw1, key: (k) => (k ? `ig1k${k}` : "ag1") }
    ];
    const last = trace.length - 1;
    const headers = [{ tex: "\\text{iter}" }].concat(
        cols.map((c) => ({ tex: fxTok(`it-${c.name}`, trace.map((_, k) => `an-it-${c.name}-${k}`), c.tex) }))
    );
    const body = trace.map((t, k) => [{ tex: String(t.iter) }].concat(cols.map((c) => {
        const weight = c.name === "w0" || c.name === "w1";
        const used = weight || (c.name === "j" ? k < 2 : k < last);
        const args = weight && k > 0
            ? [`an-it-${c.name}-${k - 1}`, "src-lr", `an-it-${c.name === "w0" ? "g0" : "g1"}-${k - 1}`]
            : [];
        const pill = srcTok(c.key(k), fmtNum(c.val(t), 3), used, [], null, args);
        return cell(`\\htmlClass{an-it-${c.name}-${k}}{${pill}}`);
    })));
    return makeMonoTable(headers, body);
}

export function renderLogRegSteps(res, rawParams = {}) {
    renderTopFormula40(res && res.valid ? res.n : 0);
    const nTag = document.getElementById("math40-n-tag");
    const tabExplain = document.getElementById("math40-tabulate-explain");
    const initExplain = document.getElementById("math40-init-explain");
    const container = document.getElementById("math40-steps-container");
    if (!container) return;
    container.textContent = "";

    if (tabExplain) {
        tabExplain.textContent = "";
        const tbBox = buildLogTabulateExplain(res);
        if (tbBox) tabExplain.appendChild(tbBox);
    }
    if (initExplain) {
        initExplain.textContent = "";
        const initBox = buildLogInitExplain(res, rawParams);
        if (initBox) initExplain.appendChild(initBox);
    }
    if (nTag) {
        nTag.textContent = "";
        const validCount = res ? res.n : 0;
        nTag.classList.toggle("hidden", validCount <= 0);
        if (validCount > 0) {
            appendMathParts(nTag, ["Jumlah data ", m("n =")]);
            const nVal = makeEl("span", "lr-n-val mono-src src-n sf-n");
            nVal.id = "math40-n-val";
            renderTex(String(validCount), nVal, false);
            nTag.appendChild(nVal);
        }
    }

    if (!res || !res.valid) {
        const err = makeEl("div", "lr-card-subnote lr-subnote-warn");
        appendMathParts(err, buildLogisticWarnParts(res));
        container.appendChild(makeMonoBand([err], null, "mono-warn-band"));
        resetSourceLinks(FORM_ID);
        drawLogRegArrows();
        return;
    }

    const { n, lr, threshold, initW0, initW1, rows, totalLoss, avgLoss, totalGw0, avgGw0, totalGw1, avgGw1, newW0, newW1, afterRows, afterLoss, afterCorrect, initCorrect, trace } = res;
    const keys = (prefix) => rows.map((_, i) => `${prefix}${i}`);
    const frag = document.createDocumentFragment();
    const band = (heading, children, step, extra = "") => {
        frag.appendChild(makeMonoBand([makeMonoHeading(heading), ...children], buildLogisticExplainCard(step, res), extra));
    };
    const acc = (count) => `${count}/${n}\\;(${fmtNum((count / n) * 100, 1)}\\%)`;
    const decisionHeader = (id, prefix) => ({
        tex: `\\hat{y}\\;(${fxTok(`${id}-al`, keys(prefix), "\\alpha", true, id)} \\ge ${fxTok(`${id}-th`, ["th"], "\\theta", true, id)})`,
        group: id
    });

    band([m("3."), " linear score (", m("z"), ") and sigmoid probability"], [makeMonoTable(
        [
            { tex: "i" },
            { tex: "x" },
            { tex: "y" },
            { tex: fxTok("zf-h", ["w0", "w1", ...keys("x")], "z\\text{ formula}") },
            { tex: fxTok("zf-r", keys("an-zf-"), "z") },
            { tex: fxTok("af-h", keys("z"), "\\alpha(z)\\text{ formula}") },
            { tex: fxTok("af-r", keys("an-af-"), "\\alpha(z)") },
            decisionHeader("yh-h", "al")
        ],
        rows.map((r, i) => [
            { tex: String(r.index) },
            { tex: lite(`x${i}`, fmtNum(r.x, 3)) },
            { tex: lite(`y${i}`, fmtNum(r.y, 3)) },
            formulaCell(`${tok("w0", initW0)} ${signed("w1", initW1)} \\cdot ${lite(`x${i}`, wrapNeg(r.x, 3))}`, "zf", i, ["w0", "w1", `x${i}`]),
            cell(tok(`z${i}`, r.z)),
            formulaCell(`\\frac{1}{1 + e^{-${paren(`z${i}`, r.z)}}}`, "af", i, [`z${i}`]),
            cell(tok(`al${i}`, r.alpha)),
            cell(srcTok(`yh${i}`, String(r.predClass), true, [], null, [`src-al${i}`, "src-th"]))
        ]),
        [{ rawText: "accuracy" }, ...Array.from({ length: 6 }, () => ({ rawText: "" })), cell(acc(initCorrect))]
    )], "sigmoid");

    band([m("4."), " log loss and average log loss"], [
        makeMonoTable(
            [
                { tex: "i" },
                { tex: "y" },
                { tex: "\\alpha(z)" },
                { tex: fxTok("lf-h", keys("al"), "\\text{log loss formula}") },
                { tex: fxTok("lf-r", keys("an-lf-"), "\\text{log loss}") }
            ],
            rows.map((r, i) => {
                const alpha = tok(`al${i}`, r.alpha);
                return [
                    { tex: String(r.index) },
                    { tex: lite(`y${i}`, fmtNum(r.y, 3)) },
                    cell(alpha),
                    formulaCell(Math.round(r.y) === 1 ? `-\\ln(${alpha})` : `-\\ln(1 - ${alpha})`, "lf", i, [`al${i}`]),
                    cell(tok(`ll${i}`, r.loss))
                ];
            }),
            [{ rawText: "total" }, { rawText: "" }, { rawText: "" }, { rawText: "" }, cell(srcTok("tl", fmtNum(totalLoss, 3), true, keys("ll")))]
        ),
        fraction({ id: "avl", symTex: "\\text{avg log loss}", numTex: "\\text{total log loss}", numKey: "tl", resKey: "J", numVal: totalLoss, n, resVal: avgLoss, family: "err" })
    ], "loss");

    band([m("5."), " gradients"], [makeMonoTable(
        [
            { tex: "i" },
            { tex: "x" },
            { tex: "y" },
            { tex: "\\alpha(z)" },
            { tex: fxTok("gf-h", [...keys("al"), ...keys("y")], "g_{w_0}\\text{ formula}") },
            { tex: fxTok("gf-r", keys("an-gf-"), "g_{w_0}") },
            { tex: fxTok("hf-h", [...keys("gz"), ...keys("x")], "g_{w_1}\\text{ formula}") },
            { tex: fxTok("hf-r", keys("an-hf-"), "g_{w_1}") }
        ],
        rows.map((r, i) => [
            { tex: String(r.index) },
            { tex: lite(`x${i}`, fmtNum(r.x, 3)) },
            { tex: lite(`y${i}`, fmtNum(r.y, 3)) },
            cell(tok(`al${i}`, r.alpha)),
            formulaCell(`${tok(`al${i}`, r.alpha)} - ${lite(`y${i}`, wrapNeg(r.y, 3))}`, "gf", i, [`al${i}`, `y${i}`]),
            cell(tok(`gz${i}`, r.gw0)),
            formulaCell(`${paren(`gz${i}`, r.gw0)} \\cdot ${lite(`x${i}`, wrapNeg(r.x, 3))}`, "hf", i, [`gz${i}`, `x${i}`]),
            cell(tok(`gx${i}`, r.gw1))
        ]),
        [
            { rawText: "total" },
            ...Array.from({ length: 4 }, () => ({ rawText: "" })),
            cell(srcTok("tg0", fmtNum(totalGw0, 3), true, keys("gz"))),
            { rawText: "" },
            cell(srcTok("tg1", fmtNum(totalGw1, 3), true, keys("gx")))
        ]
    )], "gradients");

    band([m("6."), " average gradients"], [
        fraction({ id: "ag0f", symTex: "g_{w_0}", numTex: "\\text{total } (\\alpha(z) - y)", numKey: "tg0", resKey: "ag0", numVal: totalGw0, n, resVal: avgGw0, family: "q" }),
        fraction({ id: "ag1f", symTex: "g_{w_1}", numTex: "\\text{total } (\\alpha(z) - y)x", numKey: "tg1", resKey: "ag1", numVal: totalGw1, n, resVal: avgGw1, family: "n" })
    ], "avgGradients");

    const updGrid = makeEl("div", "lr40-upd-grid");
    updGrid.append(
        makeWeightUpdateCard({ id: "up0", symTex: "w_0", gradSymTex: "g_{w_0}", key: "w0", gradKey: "ag0", newKey: "nw0", symVal: initW0, lr, gradVal: avgGw0, newVal: newW0 }),
        makeWeightUpdateCard({ id: "up1", symTex: "w_1", gradSymTex: "g_{w_1}", key: "w1", gradKey: "ag1", newKey: "nw1", symVal: initW1, lr, gradVal: avgGw1, newVal: newW1 })
    );
    const modelCard = makeEl("div", "mono-eq-line mono-eq-model");
    const modelZ = fxTok("zeq-z", keys("zn"), "z^{\\text{new}}", true, "zeq");
    const modelX = fxTok("zeq-x", keys("x"), "x", true, "zeq");
    renderTex(
        `${fxGroupTok("zeq", `${modelZ} = ${tok("nw0", newW0)} ${signed("nw1", newW1)}\\,${modelX}`)}, \\quad \\theta = ${srcTok("th", fmtNum(threshold, 3))}`,
        modelCard,
        true
    );
    band([m("7."), " weight update (gradient descent)"], [updGrid, modelCard], "update");

    frag.appendChild(makeMonoBand(
        [makeMonoHeading("visualisasi kurva sigmoid"), renderLogisticPlot(res)],
        buildLogFigureCaption(res),
        "mono-band-figure"
    ));

    band([m("8."), " updated probability and decision"], [makeMonoTable(
        [
            { tex: "i" },
            { tex: "x" },
            { tex: "y" },
            { tex: fxTok("nf-h", ["nw0", "nw1", ...keys("x")], "z^{\\text{new}}\\text{ formula}") },
            { tex: fxTok("nf-r", keys("an-nf-"), "z^{\\text{new}}") },
            { tex: fxTok("an-r", keys("zn"), "\\alpha(z^{\\text{new}})") },
            { tex: fxTok("ln-r", [...keys("an"), ...keys("y")], "\\text{log loss}") },
            decisionHeader("yn-h", "an")
        ],
        afterRows.map((r, i) => [
            { tex: String(r.index) },
            { tex: lite(`x${i}`, fmtNum(r.x, 3)) },
            { tex: lite(`y${i}`, fmtNum(r.y, 3)) },
            formulaCell(`${tok("nw0", newW0)} ${signed("nw1", newW1)} \\cdot ${lite(`x${i}`, wrapNeg(r.x, 3))}`, "nf", i, ["nw0", "nw1", `x${i}`]),
            cell(tok(`zn${i}`, r.z)),
            cell(srcTok(`an${i}`, fmtNum(r.alpha, 3), true, [], null, [`src-zn${i}`])),
            cell(srcTok(`ln${i}`, fmtNum(r.loss, 3), true, [], null, [`src-an${i}`, `src-y${i}`])),
            cell(srcTok(`yn${i}`, String(r.predClass), true, [], null, [`src-an${i}`, "src-th"]))
        ]),
        [
            { rawText: "average / acc" },
            ...Array.from({ length: 5 }, () => ({ rawText: "" })),
            cell(srcTok("jn", fmtNum(afterLoss, 3), true, keys("ln"))),
            cell(acc(afterCorrect))
        ]
    )], "eval");

    band([m("9."), " gradient descent iterations (", m("0\\text{..}4"), ")"], [iterationTable(trace)], "iterations", "mono-band-iter");

    container.appendChild(frag);
    resetSourceLinks(FORM_ID);
    if (typeof requestAnimationFrame !== "undefined") {
        requestAnimationFrame(drawLogRegArrows);
    } else {
        drawLogRegArrows();
    }
}
