import {
    renderTex,
    makeEl,
    makeArrow,
    makeSection,
    makeTexTable,
    addArrowMarker,
    addBezierArrow,
    mountDiagramUnit
} from "./math-calc-39-cards.js";
import { m, appendMathParts } from "./math-calc-39-explain.js";
import { fmtRatio, GOLDEN_RATIO, parseFibN } from "./math-calc-42-engine.js";
import { buildFibWarnParts, buildFibTabulateExplain, buildFibExplainCard } from "./math-calc-42-explain.js";

function s1Wrap(val) {
    return `\\htmlClass{lr-tok-w0}{${val}}`;
}

function s2Wrap(val) {
    return `\\htmlClass{lr-tok-w1}{${val}}`;
}

function tmpWrap(val) {
    return `\\htmlClass{lr-tok-err}{${val}}`;
}

function yWrap(val) {
    return `\\htmlClass{lr-tok-y}{${val}}`;
}

export function renderTopFormula42() {
    const el = document.getElementById("math-calc-formula-display-42");
    if (el) {
        el.textContent = "";
        const tex = "F_0 = 0,\\; F_1 = 1,\\; F_j = F_{j-1} + F_{j-2} \\quad\\big|\\quad \\htmlClass{lr-tok-err}{\\text{temp}} = \\htmlClass{lr-tok-w0}{\\text{s1}} + \\htmlClass{lr-tok-w1}{\\text{s2}},\\; \\htmlClass{lr-tok-w0}{\\text{s1}} \\leftarrow \\htmlClass{lr-tok-w1}{\\text{s2}},\\; \\htmlClass{lr-tok-w1}{\\text{s2}} \\leftarrow \\htmlClass{lr-tok-err}{\\text{temp}}";
        renderTex(tex, el, false);
    }

    const tabTitle = document.getElementById("fib42-title-tab");
    if (tabTitle) {
        tabTitle.textContent = "";
        appendMathParts(tabTitle, [m("1."), " tabulate"]);
    }

    const thNo = document.getElementById("fib42-th-no");
    const thIn = document.getElementById("fib42-th-in");
    const thOut = document.getElementById("fib42-th-out");
    if (thNo) renderTex("\\text{No}", thNo, false);
    if (thIn) renderTex("\\text{Masukan }(N)", thIn, false);
    if (thOut) renderTex("\\text{Keluaran}", thOut, false);
}

export function syncFibRightBrace() {
    const tabRow = document.querySelector("#math-calc-form-42 .fib-tab-brace-row");
    const tbody = document.getElementById("math42-tabulate-body");
    const braceSide = document.getElementById("math42-brace-side");
    const vbraceSvg = document.getElementById("math42-vbrace-svg");
    const vbracePath = document.getElementById("math42-vbrace-path");
    if (!tabRow || !tbody || !braceSide || !vbraceSvg) return;

    const validRows = Array.from(tbody.children).filter((tr) => {
        const input = tr.querySelector(".lr-cell-input");
        return input && parseFibN(input.value).ok;
    });
    if (validRows.length === 0) return;

    const tabRect = tabRow.getBoundingClientRect();
    const firstRect = validRows[0].getBoundingClientRect();
    const lastRect = validRows[validRows.length - 1].getBoundingClientRect();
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

export function drawFibShiftArrows() {
    const stage = document.getElementById("math42-shift-stage");
    if (!stage) return;
    const svg = stage.querySelector(".lr-stage-svg");
    if (!svg) return;
    svg.textContent = "";

    const stR = stage.getBoundingClientRect();
    if (!stR || stR.width <= 0 || stR.height <= 0) return;

    const q = (cls) => stage.querySelector(`.${cls}`);
    const ndS1 = q("fib-nd-s1");
    const ndS2 = q("fib-nd-s2");
    const ndTemp = q("fib-nd-temp");
    const ndTS1 = q("fib-t-s1");
    const ndTS2 = q("fib-t-s2");
    const ndNS1 = q("fib-nd-ns1");
    const ndNS2 = q("fib-nd-ns2");
    if (!ndS1 || !ndS2 || !ndTemp || !ndNS1 || !ndNS2) return;

    const box = (el) => {
        const b = el.getBoundingClientRect();
        return {
            l: b.left - stR.left,
            r: b.right - stR.left,
            t: b.top - stR.top,
            b: b.bottom - stR.top,
            cx: b.left - stR.left + b.width * 0.5,
            cy: b.top - stR.top + b.height * 0.5
        };
    };

    const bs1 = box(ndS1);
    const bs2 = box(ndS2);
    const btmp = box(ndTemp);
    const bt1 = ndTS1 ? box(ndTS1) : btmp;
    const bt2 = ndTS2 ? box(ndTS2) : btmp;
    const bns1 = box(ndNS1);
    const bns2 = box(ndNS2);

    svg.setAttribute("viewBox", `0 0 ${stR.width} ${stR.height}`);
    addArrowMarker(svg, "fib-shift-head");

    const midY1 = (bs1.b + 4 + bt1.t - 5) * 0.5;
    addBezierArrow(svg, bs1.cx, bs1.b + 4, bs1.cx, midY1, bt1.cx, midY1, bt1.cx, bt1.t - 5, "fib-shift-head");

    const midY2 = (bs2.b + 4 + bt2.t - 5) * 0.5;
    addBezierArrow(svg, bs2.cx + 10, bs2.b + 4, bs2.cx + 10, midY2, bt2.cx, midY2, bt2.cx, bt2.t - 5, "fib-shift-head");

    const laneX = Math.max(8, Math.min(btmp.l - 18, (bns1.cx + bs2.l) * 0.5));
    addBezierArrow(
        svg,
        bs2.l - 2,
        bs2.b - 2,
        laneX,
        bs2.b + 26,
        laneX,
        bns1.t - 34,
        bns1.cx + 6,
        bns1.t - 5,
        "fib-shift-head"
    );

    const midY3 = (btmp.b + 4 + bns2.t - 5) * 0.5;
    addBezierArrow(svg, btmp.cx, btmp.b + 4, btmp.cx, midY3, bns2.cx + 10, midY3, bns2.cx + 10, bns2.t - 5, "fib-shift-head");
}

export function drawFibArrows() {
    syncFibRightBrace();

    const stage = document.getElementById("math42-stage-top");
    const svg = document.getElementById("math42-arrows-svg");
    const srcEl = document.getElementById("math42-n-val");
    const condTarget = document.getElementById("math42-cond-n");
    if (stage && svg) {
        svg.textContent = "";
        if (srcEl && condTarget) {
            const sRect = stage.getBoundingClientRect();
            const nRect = srcEl.getBoundingClientRect();
            const cRect = condTarget.getBoundingClientRect();
            if (sRect.width > 0 && sRect.height > 0 && nRect.width > 0 && cRect.width > 0) {
                svg.setAttribute("viewBox", `0 0 ${sRect.width} ${sRect.height}`);
                addArrowMarker(svg, "fib-top-head");

                const startX = nRect.left - sRect.left + nRect.width * 0.5;
                const startY = nRect.bottom - sRect.top + 5;
                const targetX = cRect.left - sRect.left + cRect.width * 0.72;
                const targetY = cRect.top - sRect.top - 5;

                const initTbl = stage.querySelector("#math42-init-table");
                const tblRect = initTbl ? initTbl.getBoundingClientRect() : null;
                const tblRight = tblRect ? tblRect.right - sRect.left : 0;
                const safeOut = Math.min(sRect.width - 4, Math.max(startX + 12, tblRight + 22, cRect.right - sRect.left + 26));
                const midY = (startY + targetY) * 0.5;

                addBezierArrow(
                    svg,
                    startX,
                    startY,
                    safeOut,
                    startY + 26,
                    safeOut,
                    Math.max(midY, targetY - 26),
                    targetX,
                    targetY,
                    "fib-top-head"
                );
            }
        }
    }

    drawFibShiftArrows();
}

export function formatFibPreviewTex(res, rawStr) {
    const raw = String(rawStr ?? "").trim();
    if (raw === "") return "\\dots";
    if (!res || !res.valid) return "\\text{syarat } N \\ge 2";
    const terms = res.sequence.map((v) => v.toString());
    const preview = terms.length > 14 ? `${terms.slice(0, 10).join(",\\; ")},\\; \\dots,\\; ${terms[terms.length - 1]}` : terms.join(",\\; ");
    return yWrap(preview);
}

function attachFibExplain(sec, stepKey, res, focusIter = 0) {
    const box = buildFibExplainCard(stepKey, res, focusIter);
    if (box) sec.appendChild(box);
}

function syncIterChips(activeJ) {
    const form = document.getElementById("math-calc-form-42");
    if (!form) return;
    form.querySelectorAll(".fib-iter-btn, .fib-seq-chip").forEach((btn) => {
        const active = Number(btn.dataset.iter) === activeJ;
        btn.classList.toggle("is-active", active);
        if (btn.classList.contains("fib-iter-btn")) {
            btn.setAttribute("aria-pressed", String(active));
        }
    });
}

function renderShiftContent(shiftWrap, explainSlot, res, focusIter, onSelectIter) {
    const row = res.rows[focusIter];
    syncIterChips(focusIter);

    const oldUnit = shiftWrap.querySelector(".lr-step-card");
    if (oldUnit) oldUnit.remove();

    const card = makeEl("div", "lr-step-card lr-table-scroll fib-shift-card");
    const stage = makeEl("div", "fib-shift-stage");
    stage.id = "math42-shift-stage";

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "lr-stage-svg");
    svg.setAttribute("aria-hidden", "true");
    stage.appendChild(svg);

    const t1 = makeEl("div", "fib-shift-tier fib-shift-t1");
    const ndPrint = makeEl("div", "lr-slope-node fib-box-node fib-nd-print");
    renderTex(`\\text{fmt.Print}(\\htmlClass{lr-tok-w0}{\\text{s1}}) \\implies ${yWrap(row.printed)}`, ndPrint, false);
    const ndS1 = makeEl("div", "lr-slope-node fib-box-node fib-nd-s1");
    renderTex(`${s1Wrap("\\text{s1}")} = ${s1Wrap(row.s1Before)}`, ndS1, false);
    const ndS2 = makeEl("div", "lr-slope-node fib-box-node fib-nd-s2");
    renderTex(`${s2Wrap("\\text{s2}")} = ${s2Wrap(row.s2Before)}`, ndS2, false);
    t1.append(ndPrint, ndS1, ndS2);

    const t2 = makeEl("div", "fib-shift-tier fib-shift-t2");
    const ndTemp = makeEl("div", "lr-slope-node fib-box-node fib-nd-temp");
    renderTex(
        `${tmpWrap("\\text{temp}")} = \\htmlClass{lr-tok-w0 fib-t-s1}{${row.s1Before}} + \\htmlClass{lr-tok-w1 fib-t-s2}{${row.s2Before}} = ${tmpWrap(row.temp)}`,
        ndTemp,
        false
    );
    t2.appendChild(ndTemp);

    const t3 = makeEl("div", "fib-shift-tier fib-shift-t3");
    const ndNS1 = makeEl("div", "lr-slope-node fib-box-node fib-nd-ns1");
    renderTex(`${s1Wrap("\\text{s1}_{\\text{baru}}")} \\leftarrow ${s2Wrap(row.nextS1)}`, ndNS1, false);
    const ndNS2 = makeEl("div", "lr-slope-node fib-box-node fib-nd-ns2");
    renderTex(`${s2Wrap("\\text{s2}_{\\text{baru}}")} \\leftarrow ${tmpWrap(row.nextS2)}`, ndNS2, false);
    const ndNJ = makeEl("div", "lr-slope-node fib-box-node fib-nd-nj");
    renderTex(`j_{\\text{baru}} = ${row.j} + 1 = ${row.nextJ}`, ndNJ, false);
    t3.append(ndNS1, ndNS2, ndNJ);

    stage.append(t1, t2, t3);

    const summaryTex = `(${s1Wrap("\\text{s1}")},\\,${s2Wrap("\\text{s2}")})_{j=${row.j}} = (${s1Wrap(row.s1Before)},\\,${s2Wrap(row.s2Before)}) \\;\\longrightarrow\\; (${s1Wrap("\\text{s1}")},\\,${s2Wrap("\\text{s2}")})_{j=${row.nextJ}} = (${s1Wrap(row.nextS1)},\\,${s2Wrap(row.nextS2)})`;
    mountDiagramUnit(card, stage, summaryTex);

    shiftWrap.insertBefore(card, explainSlot);

    explainSlot.textContent = "";
    const ex = buildFibExplainCard("shift", res, focusIter);
    if (ex) explainSlot.appendChild(ex);

    if (onSelectIter) {
        if (typeof requestAnimationFrame !== "undefined") {
            requestAnimationFrame(drawFibShiftArrows);
        } else {
            drawFibShiftArrows();
        }
    }
}

export function renderFibSteps({ cases, activeIdx, activeRes, focusIter, onSelectIter }) {
    const braceSide = document.getElementById("math42-brace-side");
    const nTag = document.getElementById("math42-n-tag");
    const tabExplain = document.getElementById("math42-tabulate-explain");
    const initWrap = document.getElementById("math42-init-wrap");
    const container = document.getElementById("math42-steps-container");
    if (!container) return;

    container.textContent = "";
    if (initWrap) initWrap.textContent = "";
    if (tabExplain) {
        tabExplain.textContent = "";
        const tbBox = buildFibTabulateExplain(cases, activeRes, activeIdx);
        if (tbBox) tabExplain.appendChild(tbBox);
    }

    const validCases = cases.filter((c) => c.res && c.res.valid);
    if (braceSide && nTag) {
        if (validCases.length > 0 && activeRes && activeRes.valid) {
            braceSide.classList.remove("hidden");
            nTag.textContent = "";
            appendMathParts(nTag, ["aktif ", m("N =")]);
            const nValSpan = makeEl("span", "lr-n-val lr-tok-y");
            nValSpan.id = "math42-n-val";
            renderTex(String(activeRes.n), nValSpan, false);
            nTag.appendChild(nValSpan);
        } else {
            braceSide.classList.add("hidden");
        }
    }

    if (!activeRes || !activeRes.valid) {
        const msg = makeEl("div", "lr-card-subnote lr-subnote-warn");
        appendMathParts(msg, buildFibWarnParts(activeRes));
        container.appendChild(msg);
        drawFibArrows();
        return;
    }

    const { n, rows, exitCheck, sequence, lastTerm, sumTotal, conditionChecks } = activeRes;
    const safeIter = Math.min(Math.max(0, focusIter), rows.length - 1);

    if (initWrap) {
        const initSec = makeSection([m("2."), " inisialisasi variabel (", m("\\text{Go}"), ") dan cek ", m("j < N")]);
        const initTblWrap = makeTexTable(
            [
                { tex: "\\text{variabel}" },
                { tex: "\\text{nilai awal}" },
                { tex: "\\text{tipe}" },
                { tex: "\\text{peran dalam loop}" }
            ],
            [
                [
                    { tex: yWrap("N") },
                    { tex: yWrap(n) },
                    { tex: "\\text{int}" },
                    { tex: "\\text{batas jumlah suku dicetak}" }
                ],
                [
                    { tex: s1Wrap("\\text{s1}") },
                    { tex: s1Wrap("0") },
                    { tex: "\\text{int}" },
                    { tex: "\\text{suku aktif dicetak } (F_j)" }
                ],
                [
                    { tex: s2Wrap("\\text{s2}") },
                    { tex: s2Wrap("1") },
                    { tex: "\\text{int}" },
                    { tex: "\\text{suku berikutnya } (F_{j+1})" }
                ],
                [
                    { tex: "j" },
                    { tex: "0" },
                    { tex: "\\text{int}" },
                    { tex: "\\text{penghitung iterasi } (0 \\dots N-1)" }
                ],
                [
                    { tex: tmpWrap("\\text{temp}") },
                    { tex: tmpWrap("\\text{belum terisi}") },
                    { tex: "\\text{int}" },
                    { tex: "\\text{penampung } \\text{s1} + \\text{s2}" }
                ]
            ]
        );
        const initTbl = initTblWrap.querySelector("table");
        if (initTbl) initTbl.id = "math42-init-table";

        const condCard = makeEl("div", "lr-step-card fib-cond-card");
        const condLine = makeEl("div", "fib-cond-line");
        const leftCond = makeEl("span", "fib-cond-part");
        renderTex("j = 0, \\quad N =", leftCond, false);
        const condN = makeEl("span", "fib-cond-n lr-tok-y");
        condN.id = "math42-cond-n";
        renderTex(String(n), condN, false);
        const rightCond = makeEl("span", "fib-cond-part");
        renderTex(`\\implies (0 < ${yWrap(n)}) = \\htmlClass{lr-tok-w1}{\\text{true}} \\implies \\text{mulai loop}`, rightCond, false);
        condLine.append(leftCond, condN, rightCond);
        condCard.appendChild(condLine);

        initSec.append(initTblWrap, condCard);
        attachFibExplain(initSec, "init", activeRes, safeIter);
        initWrap.appendChild(initSec);
    }

    const frag = document.createDocumentFragment();

    frag.appendChild(makeArrow());
    const traceSec = makeSection([m("3."), " trace eksekusi per variabel (", m("j = 0 \\dots "), m(String(n)), ")"]);
    const traceRows = rows.map((r) => [
        { tex: String(r.j) },
        { tex: `${r.j} < ${yWrap(n)} \\;(\\htmlClass{lr-tok-w1}{\\text{true}})` },
        { tex: s1Wrap(r.s1Before), cls: "lr-calc-cell" },
        { tex: s2Wrap(r.s2Before), cls: "lr-calc-cell" },
        { tex: `\\text{Print}(${s1Wrap(r.s1Before)}) \\rightarrow ${yWrap(r.printed)}`, cls: "lr-calc-cell" },
        { tex: `${s1Wrap(r.s1Before)} + ${s2Wrap(r.s2Before)}`, cls: "lr-calc-cell" },
        { tex: tmpWrap(r.temp), cls: "lr-calc-cell" },
        { tex: `${s1Wrap("\\text{s1}")} \\leftarrow ${s2Wrap(r.nextS1)}`, cls: "lr-calc-cell" },
        { tex: `${s2Wrap("\\text{s2}")} \\leftarrow ${tmpWrap(r.nextS2)}`, cls: "lr-calc-cell" },
        { tex: `${r.j} + 1`, cls: "lr-calc-cell" },
        { tex: String(r.nextJ), cls: "lr-calc-cell" }
    ]);
    const stopFooter = [
        { tex: String(exitCheck.j) },
        { tex: `${exitCheck.j} < ${yWrap(n)} \\;(\\htmlClass{lr-tok-w0}{\\text{false}})` },
        { tex: s1Wrap(exitCheck.s1Final) },
        { tex: s2Wrap(exitCheck.s2Final) },
        { tex: "\\text{henti}" },
        { tex: "\\text{--}" },
        { tex: "\\text{--}" },
        { tex: "\\text{--}" },
        { tex: "\\text{--}" },
        { tex: "\\text{--}" },
        { tex: "\\text{keluar loop}" }
    ];
    traceSec.appendChild(
        makeTexTable(
            [
                { tex: "j" },
                { tex: "j < N" },
                { tex: "\\text{s1 (awal)}" },
                { tex: "\\text{s2 (awal)}" },
                { tex: "\\text{cetak}" },
                { tex: "\\text{temp formula}" },
                { tex: "\\text{temp}" },
                { tex: "\\text{s1} = \\text{s2}" },
                { tex: "\\text{s2} = \\text{temp}" },
                { tex: "j + 1\\text{ formula}" },
                { tex: "j\\text{ baru}" }
            ],
            traceRows,
            stopFooter
        )
    );
    attachFibExplain(traceSec, "trace", activeRes, safeIter);
    frag.appendChild(traceSec);

    frag.appendChild(makeArrow());
    const shiftSec = makeSection([
        m("4."),
        " bedah pergeseran state (",
        m(`${s1Wrap("\\text{s1}")},\\,${s2Wrap("\\text{s2}")} \\rightarrow ${tmpWrap("\\text{temp}")}`),
        ")"
    ]);
    shiftSec.id = "math42-shift-sec";

    const iterBar = makeEl("div", "fib-iter-bar");
    iterBar.id = "math42-iter-bar";
    rows.forEach((r) => {
        const btn = makeEl("button", "pt-sub-btn fib-iter-btn");
        btn.type = "button";
        btn.dataset.iter = String(r.j);
        renderTex(`j = ${r.j}`, btn, false);
        btn.addEventListener("click", () => {
            if (onSelectIter) onSelectIter(r.j);
            renderShiftContent(shiftSec, shiftExplainSlot, activeRes, r.j, onSelectIter);
        });
        iterBar.appendChild(btn);
    });
    const shiftExplainSlot = makeEl("div", "fib-shift-explain-host");
    shiftSec.append(iterBar, shiftExplainSlot);
    renderShiftContent(shiftSec, shiftExplainSlot, activeRes, safeIter, null);
    frag.appendChild(shiftSec);

    frag.appendChild(makeArrow());
    const recSec = makeSection([m("5."), " rekurensi matematis ", m("F_j"), " & konvergensi ke ", m("\\varphi")]);
    recSec.appendChild(
        makeTexTable(
            [
                { tex: "j" },
                { tex: "\\text{suku ke-}" },
                { tex: "F_j" },
                { tex: "\\text{formula rekurensi}" },
                { tex: "\\sum F_k" },
                { tex: "F_j / F_{j-1}" }
            ],
            rows.map((r) => {
                let recFormula = "F_0 = 0\\;(\\text{basis})";
                if (r.j === 1) recFormula = "F_1 = 1\\;(\\text{basis})";
                else if (r.j >= 2) recFormula = `F_{${r.j - 1}} + F_{${r.j - 2}} = ${r.prevOne} + ${r.prevTwo}`;
                const ratioTex = r.ratio === null
                    ? "\\text{--}"
                    : `${r.printed} / ${r.prevOne} \\approx ${fmtRatio(r.ratio, 4)}`;
                return [
                    { tex: String(r.j) },
                    { tex: String(r.termPos) },
                    { tex: yWrap(r.printed), cls: "lr-calc-cell" },
                    { tex: recFormula, cls: "lr-calc-cell" },
                    { tex: String(r.cumSum), cls: "lr-calc-cell" },
                    { tex: ratioTex, cls: "lr-calc-cell" }
                ];
            }),
            [
                { tex: "\\text{target}" },
                { tex: String(n) },
                { tex: yWrap(lastTerm) },
                { tex: `F_j = F_{j-1} + F_{j-2}` },
                { tex: yWrap(sumTotal) },
                { tex: `\\varphi \\approx ${fmtRatio(GOLDEN_RATIO, 4)}` }
            ]
        )
    );
    attachFibExplain(recSec, "recurrence", activeRes, safeIter);
    frag.appendChild(recSec);

    frag.appendChild(makeArrow());
    const outSec = makeSection([m("6."), " keluaran akhir & ringkasan eksekusi"]);
    const outCard = makeEl("div", "lr-step-card fib-output-card");
    const outHead = makeEl("div", "fib-output-head");
    renderTex(`\\text{fmt.Print}(\\htmlClass{lr-tok-w0}{\\text{s1}},\\, \\text{" "}) \\quad\\text{untuk}\\quad N = ${yWrap(n)}:`, outHead, false);
    const seqGrid = makeEl("div", "fib-seq-grid");
    sequence.forEach((val, j) => {
        const chip = makeEl("button", `fib-seq-chip${j === safeIter ? " is-active" : ""}`);
        chip.type = "button";
        chip.dataset.iter = String(j);
        chip.setAttribute("aria-label", `Suku indeks ${j} bernilai ${val}`);
        renderTex(`\\htmlClass{lr-tok-y}{${val}}`, chip, false);
        chip.addEventListener("click", () => {
            if (onSelectIter) onSelectIter(j);
            renderShiftContent(shiftSec, shiftExplainSlot, activeRes, j, onSelectIter);
        });
        seqGrid.appendChild(chip);
    });
    const stdoutLine = makeEl("div", "fib-stdout-line");
    renderTex(`\\text{stdout: } \\htmlClass{lr-tok-y}{${sequence.map((v) => v.toString()).join("\\text{ }")}}`, stdoutLine, false);
    outCard.append(outHead, seqGrid, stdoutLine);

    const metricsTbl = makeTexTable(
        [
            { tex: "\\text{jumlah suku }(N)" },
            { tex: "\\text{cek kondisi }(j < N)" },
            { tex: `F_{${n - 1}}\\text{ (cetak akhir)}` },
            { tex: "\\sum F_j\\text{ (total)}" },
            { tex: `\\text{s1 akhir }(F_{${n}})` }
        ],
        [
            [
                { tex: yWrap(n), cls: "lr-calc-cell" },
                { tex: `${conditionChecks}\\;(${n}\\text{ true} + 1\\text{ false})`, cls: "lr-calc-cell" },
                { tex: yWrap(lastTerm), cls: "lr-calc-cell" },
                { tex: yWrap(sumTotal), cls: "lr-calc-cell" },
                { tex: s1Wrap(exitCheck.s1Final), cls: "lr-calc-cell" }
            ]
        ]
    );
    outSec.append(outCard, metricsTbl);
    attachFibExplain(outSec, "output", activeRes, safeIter);
    frag.appendChild(outSec);

    container.appendChild(frag);
    if (typeof requestAnimationFrame !== "undefined") {
        requestAnimationFrame(drawFibArrows);
    } else {
        drawFibArrows();
    }
}
