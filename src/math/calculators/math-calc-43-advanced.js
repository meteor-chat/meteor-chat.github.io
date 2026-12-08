import {
    WEEK11_VAL_8,
    DT_PRESETS,
    fmtFixed,
    fmtTrim,
    evaluateAllFeatures,
    buildDecisionTree,
    computeRepScenarios,
    computeCcpCandidates,
    evaluateRegressionSplits,
    predictRegressionSplit
} from "./math-calc-43-engine.js";
import {
    renderDecisionTreeSvg,
    renderPruningChartSvg,
    renderRegressionSplitSvg
} from "./math-calc-43-visuals.js";
import { buildDtExplainCard } from "./math-calc-43-explain.js";
import {
    makeEl,
    makeArrow,
    makeSection,
    makeTexTable,
    makeFractionFlowCard
} from "./math-calc-39-cards.js";
import { m, cTok, appendMathParts } from "./math-calc-39-explain.js";

function attachDtExplain(sec, stepKey, ctx) {
    const box = buildDtExplainCard(stepKey, ctx);
    if (box) sec.appendChild(box);
}

export function renderGainRatioSteps(frag, state, callbacks) {
    const { catRows, catFeatureDefs, includeStudentId } = state;
    const evalRes = evaluateAllFeatures(catRows, catFeatureDefs, "entropy", includeStudentId);
    if (!evalRes.valid) {
        const warn = makeEl("div", "lr-card-subnote lr-subnote-warn");
        warn.textContent = evalRes.reason;
        frag.appendChild(warn);
        return;
    }

    const ctrlRow = makeEl("div", "dt-inline-controls");
    const trapBtn = makeEl("button", includeStudentId ? "lr40-tool-btn is-active" : "lr40-tool-btn");
    trapBtn.type = "button";
    trapBtn.id = "math43-btn-studentid-trap";
    trapBtn.setAttribute("aria-pressed", String(Boolean(includeStudentId)));
    trapBtn.textContent = includeStudentId ? "Sembunyikan Jebakan student ID" : "Sertakan Jebakan student ID";
    trapBtn.addEventListener("click", () => callbacks.onToggleStudentId());
    ctrlRow.appendChild(trapBtn);
    frag.appendChild(ctrlRow);

    frag.appendChild(makeArrow());
    const siSec = makeSection([m("2."), " split information (", m("\\text{hanya ukuran cabang } n_v / n"), ")"]);
    siSec.appendChild(
        makeTexTable(
            [
                { label: "fitur" },
                { tex: "\\text{ukuran cabang }(n_v)" },
                { tex: "\\text{suku } -\\frac{n_v}{n}\\log_2\\frac{n_v}{n}" },
                { tex: "\\text{SI}(A)" },
                { tex: "\\text{batas } \\log_2(k)" }
            ],
            evalRes.features.map((ev) => [
                { rawText: ev.featureLabel },
                { rawText: ev.branchSizesLabel },
                {
                    tex: ev.isSyntheticId
                        ? `${ev.n} \\times \\left(-\\frac{1}{${ev.n}}\\log_2\\frac{1}{${ev.n}}\\right)`
                        : ev.branches.map((b) => fmtFixed(b.siTerm, 4)).join(" + "),
                    cls: "lr-calc-cell"
                },
                { tex: `\\htmlClass{dt-tok-si}{${fmtFixed(ev.splitInfo, 4)}}`, cls: "lr-calc-cell" },
                { tex: fmtFixed(ev.maxSplitInfo, 4), cls: "lr-calc-cell" }
            ])
        )
    );
    attachDtExplain(siSec, "splitInfo", { evalRes });
    frag.appendChild(siSec);

    frag.appendChild(makeArrow());
    const grSec = makeSection([m("3."), " gain ratio (", m("\\text{Gain} \\div \\text{SI}"), ")"]);
    evalRes.features.forEach((ev) => {
        grSec.appendChild(
            makeFractionFlowCard({
                symTex: `\\text{GR}(\\text{${ev.shortLabel}})`,
                numTex: "\\text{Gain}",
                denTex: "\\text{SI}",
                numValTex: fmtFixed(ev.gainEntropy, 4),
                denValTex: fmtFixed(ev.splitInfo, 4),
                resValTex: fmtFixed(ev.gainRatio, 4),
                numCls: "dt-tok-gain",
                denCls: "dt-tok-si",
                resCls: "dt-tok-gr"
            })
        );
    });
    attachDtExplain(grSec, "gainRatio", { evalRes, includeStudentId });
    frag.appendChild(grSec);

    frag.appendChild(makeArrow());
    const cmpSec = makeSection([m("4."), " peringkat ID3 vs C4.5 & penjaga dua tahap"]);
    cmpSec.appendChild(
        makeTexTable(
            [
                { label: "fitur" },
                { tex: "n_v" },
                { tex: "\\text{Gain (ID3)}" },
                { tex: "\\text{SI}" },
                { tex: "\\text{Gain Ratio (C4.5)}" },
                { label: "status" }
            ],
            evalRes.features.map((ev) => {
                const isRaw = evalRes.c45RawWinner && ev.featureKey === evalRes.c45RawWinner.featureKey;
                const isReal = evalRes.c45RealWinner && ev.featureKey === evalRes.c45RealWinner.featureKey;
                let tag = "-";
                if (ev.isSyntheticId && isRaw) tag = "Jebakan (0.2588 > 0.2578!)";
                else if (isReal) tag = "Pemenang fitur nyata";
                return [
                    { rawText: ev.featureLabel },
                    { rawText: ev.branchSizesLabel },
                    { tex: `\\htmlClass{dt-tok-gain}{${fmtFixed(ev.gainEntropy, 4)}}`, cls: "lr-calc-cell" },
                    { tex: `\\htmlClass{dt-tok-si}{${fmtFixed(ev.splitInfo, 4)}}`, cls: "lr-calc-cell" },
                    { tex: `\\htmlClass{dt-tok-gr}{${fmtFixed(ev.gainRatio, 4)}}`, cls: "lr-calc-cell" },
                    { rawText: tag }
                ];
            })
        )
    );
    const guardNote = makeEl("div", "lr-card-subnote");
    appendMathParts(guardNote, [
        "Rata rata Gain kandidat = ",
        m(fmtFixed(evalRes.avgGain, 4)),
        ". Filter C4.5 hanya meloloskan fitur dengan Gain ",
        m("\\ge"),
        " rata rata sebelum membandingkan Gain Ratio, dan kolom ID unik wajib dibuang sebelum pelatihan."
    ]);
    cmpSec.appendChild(guardNote);
    frag.appendChild(cmpSec);
}

export function renderPruningSteps(frag, state, callbacks) {
    const { catRows, catFeatureDefs, prePrune, selectedRepId } = state;

    frag.appendChild(makeArrow());
    const preSec = makeSection([m("2."), " simulasi pre-pruning (hentikan pertumbuhan dini)"]);
    const preTree = buildDecisionTree(catRows, catFeatureDefs, {
        criterion: "entropy",
        maxDepth: prePrune.maxDepth,
        minSamplesSplit: prePrune.minSamplesSplit,
        minSamplesLeaf: prePrune.minSamplesLeaf
    });

    const controls = makeEl("div", "dt-prune-sliders");
    [
        { key: "maxDepth", label: "max_depth", min: 1, max: 5, val: prePrune.maxDepth },
        { key: "minSamplesSplit", label: "min_samples_split", min: 2, max: 10, val: prePrune.minSamplesSplit },
        { key: "minSamplesLeaf", label: "min_samples_leaf", min: 1, max: 5, val: prePrune.minSamplesLeaf }
    ].forEach((ctrl) => {
        const box = makeEl("label", "dt-slider-item");
        const top = makeEl("span", "dt-slider-lbl");
        top.textContent = `${ctrl.label}: ${ctrl.val}`;
        const input = makeEl("input", "dt-range");
        input.type = "range";
        input.id = `math43-prune-${ctrl.key}`;
        input.min = String(ctrl.min);
        input.max = String(ctrl.max);
        input.step = "1";
        input.value = String(ctrl.val);
        input.addEventListener("input", () => callbacks.onPrePruneChange(ctrl.key, Number(input.value)));
        box.append(top, input);
        controls.appendChild(box);
    });
    preSec.appendChild(controls);

    if (preTree.valid) {
        const stats = makeEl("div", "dt-check-strip");
        stats.appendChild(makeEl("span", "dt-check-pill is-ok", `Daun: ${preTree.leafCount}`));
        stats.appendChild(makeEl("span", "dt-check-pill is-ok", `Kedalaman: ${preTree.maxDepthReached}`));
        stats.appendChild(makeEl("span", "dt-check-pill", `Akurasi latih: ${fmtTrim(preTree.trainAccuracy, 1)}%`));
        preSec.appendChild(stats);
        preSec.appendChild(renderDecisionTreeSvg(preTree, { selectedNodeId: preTree.root.id }));
    }
    attachDtExplain(preSec, "prePrune", { tree: preTree });
    frag.appendChild(preSec);

    frag.appendChild(makeArrow());
    const repSec = makeSection([m("3."), " reduced-error pruning (REP) dengan set validasi ", m("V_1..V_8")]);
    const scenarios = computeRepScenarios(DT_PRESETS.week10.rows, DT_PRESETS.week10.featureDefs, WEEK11_VAL_8);
    const activeSc = scenarios.find((s) => s.id === selectedRepId) || scenarios[0];

    const scBtns = makeEl("div", "dt-inline-controls");
    scenarios.forEach((sc) => {
        const b = makeEl("button", sc.id === activeSc.id ? "lr40-tool-btn is-active" : "lr40-tool-btn");
        b.type = "button";
        b.id = `math43-rep-btn-${sc.id}`;
        b.textContent = `${sc.label} (${sc.leafCount} daun)`;
        b.addEventListener("click", () => callbacks.onSelectRep(sc.id));
        scBtns.appendChild(b);
    });
    repSec.appendChild(scBtns);
    repSec.appendChild(renderPruningChartSvg(scenarios, activeSc.id, callbacks.onSelectRep));
    repSec.appendChild(
        makeTexTable(
            [
                { label: "tahap" },
                { tex: "\\text{daun}" },
                { tex: "\\text{aturan aktif}" },
                { tex: "\\text{akurasi latih}" },
                { tex: "\\text{akurasi validasi}" },
                { label: "catatan" }
            ],
            scenarios.map((sc) => [
                { rawText: sc.label },
                { tex: String(sc.leafCount) },
                { tex: String(sc.effectiveRules) },
                { tex: `${fmtTrim(sc.trainAcc, 1)}\\%`, cls: "lr-calc-cell" },
                { tex: `\\htmlClass{dt-tok-pass}{${fmtTrim(sc.valAcc, 1)}\\%}`, cls: "lr-calc-cell" },
                { rawText: sc.note }
            ])
        )
    );
    repSec.appendChild(
        makeTexTable(
            [
                { label: "validasi" },
                { label: "att / GPA / asg" },
                { label: "asli" },
                { label: `prediksi (${activeSc.label})` },
                { label: "hasil" }
            ],
            activeSc.valDetails.map((d) => [
                { rawText: d.id },
                { rawText: `${d.row.attendance} / ${d.row.priorGpa} / ${d.row.assignment}` },
                { tex: d.actual === "pass" ? "\\htmlClass{dt-tok-pass}{\\text{pass}}" : "\\htmlClass{dt-tok-fail}{\\text{fail}}" },
                { tex: d.predicted === "pass" ? "\\htmlClass{dt-tok-pass}{\\text{pass}}" : "\\htmlClass{dt-tok-fail}{\\text{fail}}" },
                { rawText: d.ok ? "Benar" : "Salah" }
            ])
        )
    );
    attachDtExplain(repSec, "rep", { activeScenario: activeSc });
    frag.appendChild(repSec);

    frag.appendChild(makeArrow());
    const ccpSec = makeSection([m("4."), " cost-complexity pruning (CCP: ", m("\\alpha(t)"), ")"]);
    const fullWeek10Tree = buildDecisionTree(DT_PRESETS.week10.rows, DT_PRESETS.week10.featureDefs, { criterion: "entropy" });
    const ccpList = computeCcpCandidates(fullWeek10Tree, DT_PRESETS.week10.rows.length);
    const leaf2Cands = ccpList.filter((c) => c.leavesCount === 2);
    const displayCands = leaf2Cands.length > 0 ? leaf2Cands : ccpList.slice(0, 2);

    displayCands.forEach((cand) => {
        ccpSec.appendChild(
            makeFractionFlowCard({
                symTex: `\\alpha(\\text{${cand.pathLabel}})`,
                numTex: "R(t) - R(T_t)",
                denTex: "|T_t| - 1",
                numValTex: `\\frac{${cand.misAsLeaf}}{${cand.totalTrainN}} - \\frac{${cand.misAsSubtree}}{${cand.totalTrainN}}`,
                denValTex: `${cand.leavesCount} - 1`,
                resValTex: fmtFixed(cand.alpha, 4),
                numCls: "dt-tok-fail",
                denCls: "dt-tok-si",
                resCls: "dt-tok-gain"
            })
        );
    });
    ccpSec.appendChild(
        makeTexTable(
            [
                { label: "subtree" },
                { label: "baris" },
                { tex: "R(T_t)" },
                { tex: "R(t)" },
                { tex: "|T_t|" },
                { tex: "\\alpha" }
            ],
            ccpList.map((c) => [
                { rawText: c.pathLabel },
                { rawText: c.rowIds.join(", ") },
                { tex: `${c.misAsSubtree}/${c.totalTrainN}`, cls: "lr-calc-cell" },
                { tex: `${c.misAsLeaf}/${c.totalTrainN}`, cls: "lr-calc-cell" },
                { tex: String(c.leavesCount) },
                { tex: `\\htmlClass{dt-tok-gain}{${fmtFixed(c.alpha, 4)}}`, cls: "lr-calc-cell" }
            ])
        )
    );
    attachDtExplain(ccpSec, "ccp", { firstCand: displayCands[0] });
    frag.appendChild(ccpSec);
}

export function renderRegressionSteps(frag, state, callbacks) {
    const regRes = evaluateRegressionSplits(state.regRows);
    if (!regRes.valid) {
        const warn = makeEl("div", "lr-card-subnote lr-subnote-warn");
        warn.textContent = regRes.reason;
        frag.appendChild(warn);
        return;
    }

    const { parent, candidates, bestSplit, level2Left, minX, maxX } = regRes;
    const activeSplit = candidates.find((c) => Math.abs(c.t - state.selectedRegThreshold) < 1e-7) || bestSplit;

    frag.appendChild(makeArrow());
    const pSec = makeSection([m("2."), " mean node induk & ", m("\\text{SSE}(\\text{parent})")]);
    pSec.appendChild(
        makeFractionFlowCard({
            symTex: "\\bar{y}",
            numTex: "\\sum y_i",
            denTex: "n",
            numValTex: fmtTrim(parent.sum, 2),
            denValTex: String(parent.n),
            resValTex: fmtFixed(parent.mean, 4),
            numCls: "dt-tok-pass",
            denCls: "dt-tok-si",
            resCls: "dt-tok-pass"
        })
    );
    pSec.appendChild(
        makeTexTable(
            [
                { label: "data" },
                { tex: "x" },
                { tex: "y" },
                { tex: "(y_i - \\bar{y})\\text{ formula}" },
                { tex: "(y_i - \\bar{y})^2" }
            ],
            parent.items.map((it) => [
                { rawText: it.id },
                { tex: fmtTrim(it.x, 2) },
                { tex: fmtTrim(it.y, 2) },
                { tex: `${fmtTrim(it.y, 2)} - ${fmtTrim(parent.mean, 2)}`, cls: "lr-calc-cell" },
                { tex: fmtFixed(it.sq, 2), cls: "lr-calc-cell" }
            ]),
            [
                { rawText: "total" },
                { rawText: "" },
                { rawText: "" },
                { rawText: "" },
                { tex: `\\htmlClass{dt-tok-sse}{${fmtFixed(parent.sse, 4)}}`, cls: "lr-calc-cell" }
            ]
        )
    );
    attachDtExplain(pSec, "regParent", { parent });
    frag.appendChild(pSec);

    frag.appendChild(makeArrow());
    const candSec = makeSection([m("3."), " semua kandidat midpoint ", m("t"), " (", m("\\text{SSE}_L + \\text{SSE}_R"), " tanpa bobot)"]);
    const candTbl = makeTexTable(
        [
            { tex: "t" },
            { tex: "n_L / n_R" },
            { tex: "\\bar{y}_L" },
            { tex: "\\bar{y}_R" },
            { tex: "\\text{SSE}_L" },
            { tex: "\\text{SSE}_R" },
            { tex: "\\text{SSE}_L + \\text{SSE}_R" },
            { tex: "\\text{Reduction}" }
        ],
        candidates.map((c) => [
            { tex: fmtTrim(c.t, 2) },
            { rawText: `${c.left.n} / ${c.right.n}` },
            { tex: fmtFixed(c.left.mean, 2), cls: "lr-calc-cell" },
            { tex: fmtFixed(c.right.mean, 2), cls: "lr-calc-cell" },
            { tex: fmtFixed(c.left.sse, 2), cls: "lr-calc-cell" },
            { tex: fmtFixed(c.right.sse, 2), cls: "lr-calc-cell" },
            { tex: `\\htmlClass{dt-tok-w}{${fmtFixed(c.sseAfter, 2)}}`, cls: "lr-calc-cell" },
            {
                tex: c.isWinner
                    ? `\\htmlClass{dt-tok-gain}{${fmtFixed(c.reduction, 2)}}\\;\\star`
                    : fmtFixed(c.reduction, 2),
                cls: "lr-calc-cell"
            }
        ])
    );
    const bodyTrs = candTbl.querySelectorAll("tbody tr");
    candidates.forEach((c, idx) => {
        const tr = bodyTrs[idx];
        if (!tr) return;
        tr.classList.add("dt-clickable-row");
        if (Math.abs(c.t - activeSplit.t) < 1e-7) tr.classList.add("is-selected");
        tr.addEventListener("click", () => callbacks.onSelectRegThreshold(c.t));
    });
    candSec.appendChild(candTbl);
    if (regRes.winners.length > 1) {
        const tieNote = makeEl("div", "lr-card-subnote");
        appendMathParts(tieNote, [
            "Terdapat pemenang seri (",
            m(regRes.winners.map((w) => `t = ${fmtTrim(w.t, 2)}`).join("\\text{ dan }")),
            ") dengan reduksi identik ",
            m(cTok("dt-tok-gain", fmtFixed(bestSplit.reduction, 4))),
            ". Aturan baku memilih kandidat pertama (",
            m(`t = ${fmtTrim(bestSplit.t, 2)}`),
            ")."
        ]);
        candSec.appendChild(tieNote);
    }
    attachDtExplain(candSec, "regSplits", { regRes });
    frag.appendChild(candSec);

    frag.appendChild(makeArrow());
    const vizSec = makeSection([m("4."), " visualisasi garis datar & rekursi level ", m("2")]);
    vizSec.appendChild(renderRegressionSplitSvg(regRes, activeSplit, state.queryRegX));
    if (level2Left && level2Left.valid) {
        vizSec.appendChild(
            makeTexTable(
                [
                    { label: `sub-kiri (x <= ${fmtTrim(bestSplit.t, 2)}) t` },
                    { tex: "\\text{kiri } n / \\text{mean} / \\text{SSE}" },
                    { tex: "\\text{kanan } n / \\text{mean} / \\text{SSE}" },
                    { tex: "\\text{SSE}_L + \\text{SSE}_R" },
                    { tex: "\\text{Reduction}" }
                ],
                level2Left.candidates.map((c) => [
                    { tex: fmtTrim(c.t, 2) },
                    { rawText: `${c.left.n} / ${fmtFixed(c.left.mean, 2)} / ${fmtFixed(c.left.sse, 2)}` },
                    { rawText: `${c.right.n} / ${fmtFixed(c.right.mean, 2)} / ${fmtFixed(c.right.sse, 2)}` },
                    { tex: fmtFixed(c.sseAfter, 2), cls: "lr-calc-cell" },
                    { tex: c.isWinner ? `\\htmlClass{dt-tok-gain}{${fmtFixed(c.reduction, 4)}}` : fmtFixed(c.reduction, 4), cls: "lr-calc-cell" }
                ])
            )
        );
    }
    attachDtExplain(vizSec, "regLevel2", { level2Left });
    frag.appendChild(vizSec);

    frag.appendChild(makeArrow());
    const extSec = makeSection([m("5."), " uji prediksi & batas ekstrapolasi daun regresi"]);
    const qWrap = makeEl("div", "dt-predictor-bar");
    const qLbl = makeEl("label", "dt-pred-lbl");
    qLbl.setAttribute("for", "math43-reg-query-x");
    qLbl.textContent = "Uji x baru (misal 120):";
    const qIn = makeEl("input", "lr-cell-input dt-reg-q-input");
    qIn.type = "number";
    qIn.id = "math43-reg-query-x";
    qIn.step = "any";
    qIn.value = String(state.queryRegX);
    const pred = predictRegressionSplit(activeSplit, state.queryRegX, minX, maxX);
    const qBadge = makeEl("span", pred.isExtrapolating ? "dt-check-pill is-warn" : "dt-check-pill is-ok");
    qBadge.id = "math43-reg-pred-out";
    qBadge.textContent = pred.isExtrapolating
        ? `Prediksi datar: ${fmtFixed(pred.prediction, 2)} (ekstrapolasi di luar [${fmtTrim(minX, 2)}, ${fmtTrim(maxX, 2)}])`
        : `Prediksi: ${fmtFixed(pred.prediction, 2)} (cabang ${pred.side === "left" ? "<=" : ">"} ${fmtTrim(activeSplit.t, 2)})`;
    qIn.addEventListener("input", () => {
        const val = parseFloat(qIn.value);
        callbacks.onChangeQueryRegX(Number.isFinite(val) ? val : 120);
    });
    qWrap.append(qLbl, qIn, qBadge);
    extSec.appendChild(qWrap);
    attachDtExplain(extSec, "regExtrap", { queryX: state.queryRegX, pred, minX, maxX });
    frag.appendChild(extSec);
}
