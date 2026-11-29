import { renderTex, makeEl } from "./math-calc-39-cards.js";
import { m, appendMathParts } from "./math-calc-39-explain.js";
import { buildFibWarnParts } from "./math-calc-42-explain.js";

function drawFlowLine(svg, x1, y1, x2, y2) {
    if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return;
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", String(x1));
    line.setAttribute("y1", String(y1));
    line.setAttribute("x2", String(x2));
    line.setAttribute("y2", String(y2));
    line.setAttribute("stroke", "rgba(255,255,255,0.88)");
    line.setAttribute("stroke-width", "1.3");
    line.setAttribute("stroke-linecap", "round");
    svg.appendChild(line);
}

export function drawFibFlowLines() {
    const stage = document.getElementById("math42-flow-stage");
    if (!stage) return;
    const svg = stage.querySelector(".lr-stage-svg");
    if (!svg) return;
    svg.textContent = "";

    const stR = stage.getBoundingClientRect();
    if (!stR || stR.width <= 0 || stR.height <= 0) return;

    svg.setAttribute("viewBox", `0 0 ${stR.width} ${stR.height}`);

    const rel = (el) => {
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

    const hTemp = stage.querySelector(".fib-hdr-temp");
    const opTmpEls = Array.from(stage.querySelectorAll(".fib-op-tmp"));
    const valRowEls = Array.from(stage.querySelectorAll(".fib-flow-val-row"));
    if (!hTemp || opTmpEls.length === 0 || opTmpEls.length !== valRowEls.length) return;

    const headB = rel(hTemp);
    const trunkX = headB.cx;

    valRowEls.forEach((rowEl, i) => {
        const opEl = opTmpEls[i];
        const opBox = rel(opEl);
        const prevEl = i === 0 ? hTemp : valRowEls[i - 1].querySelector(".fib-c-tmp");
        const topTrunkStart = rel(prevEl).b + 4;
        if (opBox.t - 3 > topTrunkStart) {
            drawFlowLine(svg, trunkX, topTrunkStart, trunkX, opBox.t - 3);
        }

        const j0 = rowEl.querySelector(".fib-c-j0");
        const bj = rowEl.querySelector(".fib-b-j");
        const j1 = rowEl.querySelector(".fib-c-j1");
        const s10 = rowEl.querySelector(".fib-c-s10");
        const s11 = rowEl.querySelector(".fib-c-s11");
        const bs1 = rowEl.querySelector(".fib-b-s1");
        const s20 = rowEl.querySelector(".fib-c-s20");
        const tmp = rowEl.querySelector(".fib-c-tmp");
        const bs2 = rowEl.querySelector(".fib-b-s2");
        const s21 = rowEl.querySelector(".fib-c-s21");
        if (!j0 || !bj || !j1 || !s10 || !s11 || !bs1 || !s20 || !tmp || !bs2 || !s21) return;

        const bj0 = rel(j0);
        const bbj = rel(bj);
        const bj1 = rel(j1);
        const bs10 = rel(s10);
        const bs11 = rel(s11);
        const bbs1 = rel(bs1);
        const bs20 = rel(s20);
        const btmp = rel(tmp);
        const bbs2 = rel(bs2);
        const bs21 = rel(s21);

        const stemJoinY = opBox.b + 8;
        if (btmp.t - 3 > opBox.b + 2) {
            drawFlowLine(svg, trunkX, opBox.b + 2, trunkX, btmp.t - 3);
        }

        drawFlowLine(svg, bs10.cx, bs10.t - 3, trunkX, stemJoinY);
        drawFlowLine(svg, bs20.cx, bs20.t - 3, trunkX, stemJoinY);

        if (bbj.l - 4 > bj0.r + 5) drawFlowLine(svg, bj0.r + 5, bbj.cy, bbj.l - 4, bbj.cy);
        if (bj1.l - 5 > bbj.r + 4) drawFlowLine(svg, bbj.r + 4, bbj.cy, bj1.l - 5, bbj.cy);

        if (bbs1.l - 4 > bs11.r + 5) drawFlowLine(svg, bs11.r + 5, bbs1.cy, bbs1.l - 4, bbs1.cy);
        if (bs20.l - 5 > bbs1.r + 4) drawFlowLine(svg, bbs1.r + 4, bbs1.cy, bs20.l - 5, bbs1.cy);

        if (bbs2.l - 4 > btmp.r + 5) drawFlowLine(svg, btmp.r + 5, bbs2.cy, bbs2.l - 4, bbs2.cy);
        if (bs21.l - 5 > bbs2.r + 4) drawFlowLine(svg, bbs2.r + 4, bbs2.cy, bs21.l - 5, bbs2.cy);
    });
}

export function renderFibSteps(res) {
    const lblN = document.getElementById("fib42-lbl-n");
    if (lblN) {
        lblN.textContent = "";
        appendMathParts(lblN, [m("N =")]);
    }

    const container = document.getElementById("math42-steps-container");
    if (!container) return;
    container.textContent = "";

    if (!res || !res.valid) {
        const msg = makeEl("div", "lr-card-subnote lr-subnote-warn");
        appendMathParts(msg, buildFibWarnParts(res));
        container.appendChild(msg);
        return;
    }

    const stage = makeEl("div", "fib-flow-stage");
    stage.id = "math42-flow-stage";

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "lr-stage-svg");
    svg.setAttribute("aria-hidden", "true");
    stage.appendChild(svg);

    const grid = makeEl("div", "fib-flow-grid");

    const hdrs = [
        { col: 1, tex: "\\text{iterasi}", cls: "" },
        { col: 2, tex: "j\\text{ awal}", cls: "" },
        { col: 4, tex: "j\\text{ baru}", cls: "" },
        { col: 5, tex: "\\text{s1 awal}", cls: "" },
        { col: 6, tex: "\\text{s1 baru}", cls: "" },
        { col: 8, tex: "\\text{s2 awal}", cls: "" },
        { col: 9, tex: "\\text{temp}", cls: "fib-hdr-temp" },
        { col: 11, tex: "\\text{s2 baru}", cls: "" }
    ];
    hdrs.forEach((h) => {
        const cell = makeEl("div", h.cls ? `fib-flow-hdr ${h.cls}` : "fib-flow-hdr");
        cell.style.gridColumn = String(h.col);
        renderTex(h.tex, cell, false);
        grid.appendChild(cell);
    });

    res.rows.forEach((r) => {
        const opCell = makeEl("div", "fib-op-tmp");
        opCell.style.gridColumn = "9";
        renderTex("\\text{s1} + \\text{s2}", opCell, false);
        grid.appendChild(opCell);

        const vRow = makeEl("div", "fib-flow-val-row");
        const cols = [
            { col: 1, cls: "fib-c-iter", tex: String(r.termPos) },
            { col: 2, cls: "fib-c-j0", tex: String(r.j) },
            { col: 3, cls: "fib-bridge fib-b-j", tex: "j = j + 1" },
            { col: 4, cls: "fib-c-j1", tex: String(r.nextJ) },
            { col: 5, cls: "fib-c-s10", tex: String(r.s1Before) },
            { col: 6, cls: "fib-c-s11", tex: String(r.nextS1) },
            { col: 7, cls: "fib-bridge fib-b-s1", tex: "\\text{s1} = \\text{s2}" },
            { col: 8, cls: "fib-c-s20", tex: String(r.s2Before) },
            { col: 9, cls: "fib-c-tmp", tex: `${r.s1Before} + ${r.s2Before} = ${r.temp}` },
            { col: 10, cls: "fib-bridge fib-b-s2", tex: "\\text{s2} = \\text{temp}" },
            { col: 11, cls: "fib-c-s21", tex: String(r.nextS2) }
        ];
        cols.forEach((c) => {
            const cell = makeEl("div", `fib-flow-cell ${c.cls}`);
            cell.style.gridColumn = String(c.col);
            renderTex(c.tex, cell, false);
            vRow.appendChild(cell);
        });
        grid.appendChild(vRow);
    });

    stage.appendChild(grid);
    container.appendChild(stage);

    if (typeof requestAnimationFrame !== "undefined") {
        requestAnimationFrame(drawFibFlowLines);
    } else {
        drawFibFlowLines();
    }
}
