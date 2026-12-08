import {
    fmtFixed,
    fmtTrim,
    evaluateAllFeatures,
    buildDecisionTree,
    predictTreeRow
} from "./math-calc-43-engine.js";
import {
    renderDecisionTreeSvg,
    renderImpurityCurveSvg
} from "./math-calc-43-visuals.js";
import { buildDtExplainCard } from "./math-calc-43-explain.js";
import {
    renderGainRatioSteps,
    renderPruningSteps,
    renderRegressionSteps
} from "./math-calc-43-advanced.js";
import {
    makeEl,
    renderTex,
    makeArrow,
    makeSection,
    makeTexTable,
    makeFractionFlowCard,
    drawFractionStageArrows
} from "./math-calc-39-cards.js";
import { m, appendMathParts } from "./math-calc-39-explain.js";

const DT_TOKEN_KEYS = ["h", "w", "gain", "si", "gr", "sse", "pass", "fail"];

export function renderTopFormula43(mode, criterion = "entropy") {
    const el = document.getElementById("math-calc-formula-display-43");
    if (!el) return;
    el.textContent = "";
    let tex = "\\htmlClass{dt-tok-gain}{\\text{Gain}(S,A)} = \\htmlClass{dt-tok-h}{H(S)} - \\sum_v \\frac{n_v}{n}\\,\\htmlClass{dt-tok-w}{H(S_v)}";
    if (mode === "classification" && criterion === "gini") {
        tex = "\\htmlClass{dt-tok-gain}{\\Delta\\text{Gini}(S,A)} = \\htmlClass{dt-tok-h}{\\text{Gini}(S)} - \\sum_v \\frac{n_v}{n}\\,\\htmlClass{dt-tok-w}{\\text{Gini}(S_v)}";
    } else if (mode === "gainRatio") {
        tex = "\\htmlClass{dt-tok-gr}{\\text{GR}(S,A)} = \\frac{\\htmlClass{dt-tok-gain}{\\text{Gain}(S,A)}}{\\htmlClass{dt-tok-si}{\\text{SI}(S,A)}}, \\quad \\htmlClass{dt-tok-si}{\\text{SI}} = -\\sum_v \\frac{n_v}{n}\\log_2\\frac{n_v}{n}";
    } else if (mode === "pruning") {
        tex = "\\htmlClass{dt-tok-gain}{\\alpha(t)} = \\frac{R(t) - R(T_t)}{|T_t| - 1}, \\quad R(t) = \\frac{\\text{error}(t)}{N}";
    } else if (mode === "regression") {
        tex = "\\htmlClass{dt-tok-gain}{\\Delta\\text{SSE}} = \\htmlClass{dt-tok-sse}{\\text{SSE}(S)} - (\\htmlClass{dt-tok-w}{\\text{SSE}_L + \\text{SSE}_R}), \\quad \\text{SSE} = \\sum (y_i - \\bar{y})^2";
    }
    renderTex(tex, el, false);
}

export function bindDtTokenHover(root) {
    if (!root) return;
    DT_TOKEN_KEYS.forEach((key) => {
        const cls = `dt-tok-${key}`;
        const glow = `dt-glow-${key}`;
        root.querySelectorAll(`.${cls}`).forEach((node) => {
            if (node.dataset.dtHoverBound === "1") return;
            node.dataset.dtHoverBound = "1";
            node.addEventListener("mouseenter", () => {
                root.querySelectorAll(`.${cls}`).forEach((t) => t.classList.add(glow));
            });
            node.addEventListener("mouseleave", () => {
                root.querySelectorAll(`.${cls}`).forEach((t) => t.classList.remove(glow));
            });
        });
    });
}

export function syncDtRightBrace() {
    const tabRow = document.querySelector("#math43-stage-top .lr-tab-brace-row");
    const tbody = document.getElementById("math43-tabulate-body");
    const braceSide = document.getElementById("math43-brace-side");
    const vbraceSvg = document.getElementById("math43-vbrace-svg");
    const vbracePath = document.getElementById("math43-vbrace-path");
    if (!tabRow || !tbody || !braceSide || !vbraceSvg) return;

    const filledRows = Array.from(tbody.children).filter((tr) => tr.dataset.filled === "1");
    if (filledRows.length === 0) return;

    const tabRect = tabRow.getBoundingClientRect();
    const firstRect = filledRows[0].getBoundingClientRect();
    const lastRect = filledRows[filledRows.length - 1].getBoundingClientRect();
    if (firstRect.height <= 0 || lastRect.height <= 0) return;

    const topOffset = Math.max(0, firstRect.top - tabRect.top + 3);
    const braceH = Math.max(38, lastRect.bottom - firstRect.top - 6);
    const mid = braceH / 2;

    braceSide.style.paddingTop = `${topOffset}px`;
    vbraceSvg.setAttribute("viewBox", `0 0 22 ${braceH}`);
    vbraceSvg.style.width = "22px";
    vbraceSvg.style.height = `${braceH}px`;
    if (vbracePath) {
        const r = Math.min(12, Math.max(4, braceH * 0.14));
        const d = `M 2 2 Q 12 2 12 ${2 + r} L 12 ${mid - r} Q 12 ${mid} 20 ${mid} Q 12 ${mid} 12 ${mid + r} L 12 ${braceH - 2 - r} Q 12 ${braceH - 2} 2 ${braceH - 2}`;
        vbracePath.setAttribute("d", d);
    }
}

export function drawDtArrows() {
    syncDtRightBrace();
    const form43 = document.getElementById("math-calc-form-43");
    if (!form43) return;
    form43.querySelectorAll(".lr-frac-stage").forEach((stage, idx) => {
        drawFractionStageArrows(stage, idx, "lr-frac-head-43");
    });
}

function attachExplain(sec, stepKey, ctx) {
    const box = buildDtExplainCard(stepKey, ctx);
    if (box) sec.appendChild(box);
}

function renderClassificationSteps(frag, state, callbacks) {
    const { catRows, catFeatureDefs, criterion, selectedNodeId, queryFeatures } = state;
    const evalRes = evaluateAllFeatures(catRows, catFeatureDefs, criterion, false);
    if (!evalRes.valid) {
        const warn = makeEl("div", "lr-card-subnote lr-subnote-warn");
        warn.textContent = evalRes.reason;
        frag.appendChild(warn);
        return;
    }

    const critBar = makeEl("div", "dt-inline-controls");
    [
        { id: "entropy", label: "Kriteria: Entropy & Gain (ID3 / CBP 2)" },
        { id: "gini", label: "Kriteria: Gini Index (CART)" }
    ].forEach((opt) => {
        const b = makeEl("button", criterion === opt.id ? "lr40-tool-btn is-active" : "lr40-tool-btn");
        b.type = "button";
        b.id = `math43-crit-${opt.id}`;
        b.textContent = opt.label;
        b.addEventListener("click", () => callbacks.onCriterionChange(opt.id));
        critBar.appendChild(b);
    });
    frag.appendChild(critBar);

    const { rootEnt, rootGini } = evalRes;

    frag.appendChild(makeArrow());
    const probSec = makeSection([m("2."), " hitung node induk (", m(`${rootEnt.pass}\\text{ pass},\\; ${rootEnt.fail}\\text{ fail}`), ")"]);
    const probGrid = makeEl("div", "dt-pair-cards");
    probGrid.appendChild(
        makeFractionFlowCard({
            symTex: "p(\\text{pass})",
            numTex: "\\text{pass}",
            denTex: "n",
            numValTex: String(rootEnt.pass),
            denValTex: String(rootEnt.n),
            resValTex: fmtFixed(rootEnt.pPass, 4),
            numCls: "dt-tok-pass",
            denCls: "dt-tok-si",
            resCls: "dt-tok-pass"
        })
    );
    probGrid.appendChild(
        makeFractionFlowCard({
            symTex: "p(\\text{fail})",
            numTex: "\\text{fail}",
            denTex: "n",
            numValTex: String(rootEnt.fail),
            denValTex: String(rootEnt.n),
            resValTex: fmtFixed(rootEnt.pFail, 4),
            numCls: "dt-tok-fail",
            denCls: "dt-tok-si",
            resCls: "dt-tok-fail"
        })
    );
    probSec.appendChild(probGrid);
    const checkProb = makeEl("div", "dt-check-strip");
    checkProb.appendChild(
        makeEl("span", "dt-check-pill is-ok", `Cek gratis peluang: ${fmtFixed(rootEnt.pPass, 4)} + ${fmtFixed(rootEnt.pFail, 4)} = ${fmtFixed(rootEnt.sumP, 4)}`)
    );
    probSec.appendChild(checkProb);
    attachExplain(probSec, "rootProb", { ent: rootEnt });
    frag.appendChild(probSec);

    frag.appendChild(makeArrow());
    const impSec = makeSection([
        m("3."),
        criterion === "gini" ? " hitung " : " hitung ",
        m(criterion === "gini" ? "\\text{Gini}(\\text{root})" : "H(\\text{root})"),
        criterion === "gini" ? " & kurva " : " (4 desimal) & kurva ",
        m("H \\text{ vs } \\text{Gini}")
    ]);
    if (criterion === "gini") {
        impSec.appendChild(
            makeTexTable(
                [
                    { label: "kelas" },
                    { tex: "p_i" },
                    { tex: "p_i^2\\text{ formula}" },
                    { tex: "p_i^2" }
                ],
                [
                    [
                        { tex: "\\htmlClass{dt-tok-pass}{\\text{pass}}" },
                        { tex: fmtFixed(rootGini.pPass, 4) },
                        { tex: `(${fmtFixed(rootGini.pPass, 4)})^2`, cls: "lr-calc-cell" },
                        { tex: fmtFixed(rootGini.pPassSq, 4), cls: "lr-calc-cell" }
                    ],
                    [
                        { tex: "\\htmlClass{dt-tok-fail}{\\text{fail}}" },
                        { tex: fmtFixed(rootGini.pFail, 4) },
                        { tex: `(${fmtFixed(rootGini.pFail, 4)})^2`, cls: "lr-calc-cell" },
                        { tex: fmtFixed(rootGini.pFailSq, 4), cls: "lr-calc-cell" }
                    ]
                ],
                [
                    { rawText: "Gini = 1 - total" },
                    { tex: fmtFixed(rootEnt.sumP, 4) },
                    { tex: `1 - ${fmtFixed(rootGini.pPassSq + rootGini.pFailSq, 4)}`, cls: "lr-calc-cell" },
                    { tex: `\\htmlClass{dt-tok-h}{${fmtFixed(rootGini.gini, 4)}}`, cls: "lr-calc-cell" }
                ]
            )
        );
    } else {
        impSec.appendChild(
            makeTexTable(
                [
                    { label: "kelas (sebaris)" },
                    { tex: "p_i" },
                    { tex: "\\log_2 p_i = \\frac{\\ln p_i}{0.6931}" },
                    { tex: "-p_i \\cdot \\log_2 p_i\\text{ formula}" },
                    { tex: "\\text{suku}" }
                ],
                [
                    [
                        { tex: "\\htmlClass{dt-tok-pass}{\\text{pass}}" },
                        { tex: fmtFixed(rootEnt.pPass, 4) },
                        { tex: rootEnt.pPass > 0 ? fmtFixed(rootEnt.log2Pass, 4) : "0", cls: "lr-calc-cell" },
                        { tex: rootEnt.pPass > 0 ? `-${fmtFixed(rootEnt.pPass, 4)} \\cdot (${fmtFixed(rootEnt.log2Pass, 4)})` : "0", cls: "lr-calc-cell" },
                        { tex: fmtFixed(rootEnt.termPass, 4), cls: "lr-calc-cell" }
                    ],
                    [
                        { tex: "\\htmlClass{dt-tok-fail}{\\text{fail}}" },
                        { tex: fmtFixed(rootEnt.pFail, 4) },
                        { tex: rootEnt.pFail > 0 ? fmtFixed(rootEnt.log2Fail, 4) : "0", cls: "lr-calc-cell" },
                        { tex: rootEnt.pFail > 0 ? `-${fmtFixed(rootEnt.pFail, 4)} \\cdot (${fmtFixed(rootEnt.log2Fail, 4)})` : "0", cls: "lr-calc-cell" },
                        { tex: fmtFixed(rootEnt.termFail, 4), cls: "lr-calc-cell" }
                    ]
                ],
                [
                    { rawText: "H(root)" },
                    { tex: fmtFixed(rootEnt.sumP, 4) },
                    { rawText: "" },
                    { tex: `${fmtFixed(rootEnt.termPass, 4)} + ${fmtFixed(rootEnt.termFail, 4)}`, cls: "lr-calc-cell" },
                    { tex: `\\htmlClass{dt-tok-h}{${fmtFixed(rootEnt.H, 4)}}`, cls: "lr-calc-cell" }
                ]
            )
        );
    }
    impSec.appendChild(renderImpurityCurveSvg(rootEnt.pPass, rootEnt.H, rootGini.gini));
    attachExplain(impSec, "rootImpurity", { ent: rootEnt, gini: rootGini, criterion });
    frag.appendChild(impSec);

    frag.appendChild(makeArrow());
    const splitSec = makeSection([m("4."), " evaluasi split setiap fitur & 3 cek gratis"]);
    const metricSym = criterion === "gini" ? "\\text{Gini}" : "H";
    evalRes.features.forEach((ev) => {
        const card = makeEl("div", "dt-feature-eval-card");
        const hdr = makeEl("div", "dt-feature-eval-hdr");
        hdr.textContent = `Fitur: ${ev.featureLabel}`;
        card.appendChild(hdr);
        card.appendChild(
            makeTexTable(
                [
                    { label: "cabang" },
                    { label: "data" },
                    { tex: "\\text{pass}" },
                    { tex: "\\text{fail}" },
                    { tex: "n_v" },
                    { tex: `${metricSym}(v)` },
                    { tex: `\\frac{n_v}{n}\\cdot ${metricSym}(v)` }
                ],
                ev.branches.map((b) => {
                    const impVal = criterion === "gini" ? b.giniImpurity : b.entropy;
                    const wTerm = criterion === "gini" ? b.weightedGiniTerm : b.weightedEntropyTerm;
                    const pureTag = b.ent.isPure ? "\\;(\\text{murni})" : "";
                    return [
                        { rawText: b.value },
                        { rawText: b.ids.join(", ") },
                        { tex: String(b.pass) },
                        { tex: String(b.fail) },
                        { tex: String(b.n) },
                        { tex: `${fmtFixed(impVal, 4)}${pureTag}`, cls: "lr-calc-cell" },
                        { tex: `\\frac{${b.n}}{${ev.n}}\\cdot ${fmtFixed(impVal, 4)} = ${fmtFixed(wTerm, 4)}`, cls: "lr-calc-cell" }
                    ];
                }),
                [
                    { rawText: "total" },
                    { rawText: "" },
                    { tex: String(ev.pass) },
                    { tex: String(ev.fail) },
                    { tex: String(ev.checks.sumN) },
                    { rawText: `Weighted ${criterion === "gini" ? "Gini" : "H"}` },
                    { tex: `\\htmlClass{dt-tok-w}{${fmtFixed(ev.weightedImpurity, 4)}}`, cls: "lr-calc-cell" }
                ]
            )
        );
        const strip = makeEl("div", "dt-check-strip");
        strip.appendChild(makeEl("span", "dt-check-pill is-ok", `Cek baris: ${ev.checks.sumN}/${ev.n}`));
        strip.appendChild(makeEl("span", "dt-check-pill is-ok", `Cek bobot: ${fmtFixed(ev.checks.weightSum, 4)}`));
        strip.appendChild(makeEl("span", "dt-check-pill is-ok", `Gain = ${fmtFixed(ev.gain, 4)} >= 0`));
        card.appendChild(strip);
        attachExplain(card, "featureSplit", { ev, criterion });
        splitSec.appendChild(card);
    });
    frag.appendChild(splitSec);

    frag.appendChild(makeArrow());
    const rankSec = makeSection([m("5."), " bandingkan gain & pilih pemenang"]);
    rankSec.appendChild(
        makeTexTable(
            [
                { label: "fitur" },
                { tex: "\\text{Weighted } H" },
                { tex: "\\text{Gain (Entropy)}" },
                { tex: "\\text{Weighted Gini}" },
                { tex: "\\Delta\\text{Gini}" },
                { label: "keputusan" }
            ],
            evalRes.features.map((ev) => {
                const isWin = evalRes.winner && ev.featureKey === evalRes.winner.featureKey && !evalRes.isXorTie;
                return [
                    { rawText: ev.featureLabel },
                    { tex: `\\htmlClass{dt-tok-w}{${fmtFixed(ev.weightedEntropy, 4)}}`, cls: "lr-calc-cell" },
                    { tex: `\\htmlClass{dt-tok-gain}{${fmtFixed(ev.gainEntropy, 4)}}`, cls: "lr-calc-cell" },
                    { tex: fmtFixed(ev.weightedGini, 4), cls: "lr-calc-cell" },
                    { tex: fmtFixed(ev.gainGini, 4), cls: "lr-calc-cell" },
                    { rawText: evalRes.isXorTie ? "Seri 0 (XOR)" : isWin ? "Pemenang Split" : "-" }
                ];
            })
        )
    );
    if (evalRes.isXorTie) {
        const xorNote = makeEl("div", "lr-card-subnote lr-subnote-warn");
        xorNote.textContent = "Semua fitur menghasilkan Gain = 0.0000 (kasus XOR Week 10 Slide 35). Algoritma greedy gagal membedakan fitur pada langkah pertama.";
        rankSec.appendChild(xorNote);
    }
    attachExplain(rankSec, "ranking", { evalRes });
    frag.appendChild(rankSec);

    frag.appendChild(makeArrow());
    const tree = buildDecisionTree(catRows, catFeatureDefs, { criterion });
    const treeSec = makeSection([m("6."), " rekursi penuh, klik node SVG, aturan IF-THEN & prediktor live"]);
    if (tree.valid) {
        const stats = makeEl("div", "dt-check-strip");
        stats.appendChild(makeEl("span", "dt-check-pill is-ok", `Total node: ${tree.nodeCount}`));
        stats.appendChild(makeEl("span", "dt-check-pill is-ok", `H > 0: ${tree.nonZeroEntropyCount} node`));
        stats.appendChild(makeEl("span", "dt-check-pill is-ok", `Daun: ${tree.leafCount} (depth ${tree.maxDepthReached})`));
        stats.appendChild(makeEl("span", "dt-check-pill is-ok", `Akurasi latih: ${fmtTrim(tree.trainAccuracy, 1)}%`));
        treeSec.appendChild(stats);

        const predRes = predictTreeRow(tree.root, queryFeatures);
        treeSec.appendChild(
            renderDecisionTreeSvg(tree, {
                selectedNodeId,
                highlightPathIds: predRes.pathNodeIds,
                onSelectNode: callbacks.onSelectNode
            })
        );

        const activeNode = tree.nodes.find((nd) => nd.id === selectedNodeId) || tree.root;
        const inspector = makeEl("div", "dt-node-inspector");
        inspector.id = "math43-node-inspector";
        const iTitle = makeEl("div", "dt-inspector-title");
        iTitle.textContent = `Inspeksi ${activeNode.id} (${activeNode.pathLabel}) · ${activeNode.n} baris [${activeNode.rowIds.join(", ")}] · ${activeNode.pass} pass / ${activeNode.fail} fail · H = ${fmtFixed(activeNode.entropy, 4)}`;
        inspector.appendChild(iTitle);
        if (!activeNode.isLeaf && activeNode.evaluations.length > 0) {
            inspector.appendChild(
                makeTexTable(
                    [
                        { label: "kandidat fitur" },
                        { tex: "\\text{Weighted}" },
                        { tex: "\\text{Gain}" },
                        { label: "status" }
                    ],
                    activeNode.evaluations.map((ev) => [
                        { rawText: ev.featureLabel },
                        { tex: `\\htmlClass{dt-tok-w}{${fmtFixed(ev.weightedImpurity, 4)}}`, cls: "lr-calc-cell" },
                        { tex: `\\htmlClass{dt-tok-gain}{${fmtFixed(ev.gain, 4)}}`, cls: "lr-calc-cell" },
                        { rawText: ev.featureKey === activeNode.splitFeature ? "Dipilih" : "-" }
                    ])
                )
            );
        } else {
            const stopText = makeEl("div", "lr-card-subnote");
            stopText.textContent = `Daun keputusan: ${activeNode.prediction.toUpperCase()} (${activeNode.stopReason === "pure" ? "cabang murni H = 0" : activeNode.stopReason}).`;
            inspector.appendChild(stopText);
        }
        treeSec.appendChild(inspector);

        const predBar = makeEl("div", "dt-predictor-bar");
        const pLbl = makeEl("span", "dt-pred-lbl");
        pLbl.textContent = "Prediktor Live:";
        predBar.appendChild(pLbl);
        catFeatureDefs.forEach((f) => {
            const vals = Array.from(new Set(catRows.map((r) => String(r[f.key])))).filter(Boolean);
            const sel = makeEl("select", "dt-inline-select");
            sel.id = `math43-pred-${f.key}`;
            sel.setAttribute("aria-label", `Uji ${f.label}`);
            vals.forEach((v) => {
                const o = makeEl("option");
                o.value = v;
                o.textContent = `${f.shortLabel}=${v}`;
                if (String(queryFeatures[f.key]) === v) o.selected = true;
                sel.appendChild(o);
            });
            sel.addEventListener("change", () => callbacks.onQueryFeatureChange(f.key, sel.value));
            predBar.appendChild(sel);
        });
        const outBadge = makeEl("span", predRes.prediction === "pass" ? "dt-check-pill is-ok" : "dt-check-pill is-fail");
        outBadge.id = "math43-live-pred-badge";
        outBadge.textContent = `Hasil: ${predRes.prediction.toUpperCase()} (jalur ${predRes.pathNodeIds.join(" -> ")})`;
        predBar.appendChild(outBadge);
        treeSec.appendChild(predBar);

        treeSec.appendChild(
            makeTexTable(
                [
                    { label: "node" },
                    { tex: "n" },
                    { tex: "\\text{P/F}" },
                    { tex: "H" },
                    { label: "keputusan / split" },
                    { tex: "\\text{Gain}" }
                ],
                tree.nodes.map((nd) => [
                    { rawText: `${nd.id} (${nd.pathLabel})` },
                    { tex: String(nd.n) },
                    { rawText: `${nd.pass}/${nd.fail}` },
                    { tex: fmtFixed(nd.entropy, 4), cls: "lr-calc-cell" },
                    { rawText: nd.isLeaf ? `leaf: ${nd.prediction.toUpperCase()}` : nd.splitFeatureLabel },
                    { tex: nd.isLeaf ? "-" : `\\htmlClass{dt-tok-gain}{${fmtFixed(nd.splitGain, 4)}}`, cls: "lr-calc-cell" }
                ])
            )
        );

        const rulesBox = makeEl("div", "dt-rules-box");
        tree.rules.forEach((rule, idx) => {
            const line = makeEl("div", "dt-rule-line");
            const condTxt = rule.conditions.length > 0
                ? rule.conditions.map((c) => `${c.shortLabel}=${c.value}`).join(" AND ")
                : "SEMUA DATA";
            line.textContent = `${idx + 1}. IF ${condTxt} THEN ${rule.prediction.toUpperCase()} (${rule.support} baris)`;
            rulesBox.appendChild(line);
        });
        treeSec.appendChild(rulesBox);
    }
    attachExplain(treeSec, "treeRecursion", { tree });
    frag.appendChild(treeSec);
}

export function renderDtSteps(state, callbacks) {
    const tabExplain = document.getElementById("math43-tabulate-explain");
    const braceSide = document.getElementById("math43-brace-side");
    const nTag = document.getElementById("math43-n-tag");
    const container = document.getElementById("math43-steps-container");
    if (!container) return;

    const validCount = state.mode === "regression" ? state.regRows.length : state.catRows.length;
    if (tabExplain) {
        tabExplain.textContent = "";
        const tbBox = buildDtExplainCard("tabulate", { mode: state.mode, n: validCount });
        if (tbBox) tabExplain.appendChild(tbBox);
    }

    if (braceSide && nTag) {
        if (validCount > 0) {
            braceSide.classList.remove("hidden");
            nTag.textContent = "";
            appendMathParts(nTag, ["jumlah data ", m("=")]);
            const nValSpan = makeEl("span", "lr-n-val dt-tok-pass");
            nValSpan.id = "math43-n-val";
            renderTex(String(validCount), nValSpan, false);
            nTag.appendChild(nValSpan);
        } else {
            braceSide.classList.add("hidden");
        }
    }

    container.textContent = "";
    const frag = document.createDocumentFragment();
    if (state.mode === "classification") renderClassificationSteps(frag, state, callbacks);
    else if (state.mode === "gainRatio") renderGainRatioSteps(frag, state, callbacks);
    else if (state.mode === "pruning") renderPruningSteps(frag, state, callbacks);
    else if (state.mode === "regression") renderRegressionSteps(frag, state, callbacks);
    container.appendChild(frag);

    const form43 = document.getElementById("math-calc-form-43");
    bindDtTokenHover(form43);
    drawDtArrows();
    if (typeof requestAnimationFrame !== "undefined") {
        requestAnimationFrame(drawDtArrows);
    }
}
