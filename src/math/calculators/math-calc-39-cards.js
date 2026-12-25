import { fmtNum } from "./math-calc-39-engine.js";
import { renderLinearMonographPlotSvg } from "./math-calc-39-visuals.js?v=68";
import {
    renderTex,
    m,
    appendMathParts,
    buildTabulateExplain,
    buildLinearExplainCard,
    buildLinearFigureCaption,
    buildLinearWarnParts,
    srcTok,
    hueTok,
    fxCls,
    fxTok,
    fxGroupCls,
    fxGroupTok
} from "./math-calc-39-explain.js?v=68";
import { resetSourceLinks, redrawSourceLinks } from "./math-calc-39-links.js?v=68";

export { renderTex };

export function wrapNeg(val, digits = 3) {
    const s = fmtNum(val, digits);
    return s.startsWith("-") ? `(${s})` : s;
}

export function makeEl(tag, className, textContent) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (textContent !== undefined) el.textContent = textContent;
    return el;
}

export function makeArrow() {
    const el = makeEl("div", "lr-step-arrow");
    renderTex("\\downarrow", el, false);
    return el;
}

export function makeSection(titleSpec) {
    const sec = makeEl("section", "lr-sec");
    const titleEl = makeEl("div", "lr-sec-title");
    if (Array.isArray(titleSpec)) {
        appendMathParts(titleEl, titleSpec);
    } else if (titleSpec !== undefined) {
        titleEl.textContent = String(titleSpec);
    }
    sec.appendChild(titleEl);
    return sec;
}

function makeTexCell(tex, cls = "") {
    const td = makeEl("td", cls);
    const span = makeEl("span", "lr-tex-cell");
    renderTex(tex, span, false);
    td.appendChild(span);
    return td;
}

function makeTexHeader(tex) {
    const th = makeEl("th");
    renderTex(tex, th, false);
    return th;
}

export function makeTexTable(headers, bodyRows, footerRows = null) {
    const wrap = makeEl("div", "lr-table-scroll");
    const table = makeEl("table", "lr-sheet-table");

    const thead = makeEl("thead");
    const hr = makeEl("tr");
    headers.forEach((h) => {
        if (h.tex) hr.appendChild(makeTexHeader(h.tex));
        else hr.appendChild(makeEl("th", "", h.label));
    });
    thead.appendChild(hr);
    table.appendChild(thead);

    const tbody = makeEl("tbody");
    bodyRows.forEach((cells) => {
        const tr = makeEl("tr");
        cells.forEach((c) => {
            tr.appendChild(c.rawText !== undefined ? makeEl("td", c.cls || "", c.rawText) : makeTexCell(c.tex, c.cls || ""));
        });
        tbody.appendChild(tr);
    });
    table.appendChild(tbody);

    if (footerRows) {
        const rowsList = Array.isArray(footerRows[0]) ? footerRows : [footerRows];
        const tfoot = makeEl("tfoot");
        rowsList.forEach((row) => {
            const fr = makeEl("tr");
            row.forEach((c) => {
                fr.appendChild(c.rawText !== undefined ? makeEl("td", c.cls || "", c.rawText) : makeTexCell(c.tex, c.cls || ""));
            });
            tfoot.appendChild(fr);
        });
        table.appendChild(tfoot);
    }

    wrap.appendChild(table);
    return wrap;
}

export function renderTopFormula39(count = 0) {
    const el = document.getElementById("math-calc-formula-display-39");
    if (el) {
        el.textContent = "";
        const idx = (prefix) => Array.from({ length: count }, (_, i) => `${prefix}${i}`);
        const yhat = fxTok("hero-yh", idx("yh"), hueTok("y", "\\hat{y}"), true, "hero");
        const w0 = fxTok("hero-w0", ["w0"], "\\htmlClass{lr-tok-w0}{w_0}", true, "hero");
        const w1 = fxTok("hero-w1", ["w1"], "\\htmlClass{lr-tok-w1}{w_1}", true, "hero");
        const xs = fxTok("hero-x", idx("x"), hueTok("x", "x"), true, "hero");
        renderTex(fxGroupTok("hero", `${yhat} = ${w0} + ${w1}\\,${xs}`), el, false);
    }

    const thX = document.getElementById("lr-th-x");
    const thY = document.getElementById("lr-th-y");
    if (thX) {
        renderTex("x", thX, false);
        thX.appendChild(makeEl("small", "lr-th-cap", "fitur"));
    }
    if (thY) {
        renderTex("y", thY, false);
        thY.appendChild(makeEl("small", "lr-th-cap", "target"));
    }

    const tabTitle = document.getElementById("lr39-title-tab");
    if (tabTitle) {
        tabTitle.textContent = "";
        appendMathParts(tabTitle, [m("1."), " tabulate"]);
    }
}

export function syncRightBrace(
    rowSelector = ".lr-tab-brace-row",
    tbodyId = "math39-tabulate-body",
    braceSideId = "math39-brace-side",
    vbraceSvgId = "math39-vbrace-svg",
    vbracePathId = "math39-vbrace-path"
) {
    const tabRow = document.querySelector(rowSelector);
    const tbody = document.getElementById(tbodyId);
    const braceSide = document.getElementById(braceSideId);
    const vbraceSvg = document.getElementById(vbraceSvgId);
    const vbracePath = document.getElementById(vbracePathId);
    if (!tabRow || !tbody || !braceSide || !vbraceSvg) return;

    const filledRows = Array.from(tbody.children).filter((tr) => {
        const inputs = tr.querySelectorAll(".lr-cell-input");
        if (inputs.length < 2) return false;
        return Number.isFinite(parseFloat(inputs[0].value)) && Number.isFinite(parseFloat(inputs[1].value));
    });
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

export function drawAfterArrows() {
    drawSlopeArrows();
    redrawSourceLinks();
}

export function addArrowMarker(svg, id, color = "#ffffff") {
    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
    marker.setAttribute("id", id);
    marker.setAttribute("markerWidth", "7");
    marker.setAttribute("markerHeight", "7");
    marker.setAttribute("refX", "5.5");
    marker.setAttribute("refY", "3.5");
    marker.setAttribute("orient", "auto");
    const poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
    poly.setAttribute("points", "0 0, 7 3.5, 0 7");
    poly.setAttribute("fill", color);
    marker.appendChild(poly);
    defs.appendChild(marker);
    svg.appendChild(defs);
}

export function addBezierArrow(svg, x1, y1, cx1, cy1, cx2, cy2, x2, y2, markerId, strokeColor = "rgba(255,255,255,0.88)") {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", strokeColor);
    path.setAttribute("stroke-width", "1.4");
    path.setAttribute("marker-end", `url(#${markerId})`);
    svg.appendChild(path);
}

export function drawFractionStageArrows(stage, idx, markerPrefix = "lr-frac-head") {
    const svg = stage.querySelector(".lr-stage-svg");
    if (!svg) return;
    svg.textContent = "";

    const stR = stage.getBoundingClientRect();
    if (!stR || stR.width <= 0 || stR.height <= 0) return;

    const num = stage.querySelector(".lr-sl-num");
    const den = stage.querySelector(".lr-sl-den");
    const mtop = stage.querySelector(".lr-sl-mtop");
    const mbot = stage.querySelector(".lr-sl-mbot");
    const vtop = stage.querySelector(".lr-sl-vtop");
    const vbot = stage.querySelector(".lr-sl-vbot");
    const rnum = stage.querySelector(".lr-sl-rnum");
    const rden = stage.querySelector(".lr-sl-rden");
    if (!num || !den || !mtop || !mbot || !vtop || !vbot || !rnum || !rden) return;

    const isMonograph = Boolean(stage.closest && stage.closest(".mono-page"));
    const arrowColor = isMonograph ? "currentColor" : "#ffffff";
    const arrowStroke = isMonograph ? "currentColor" : "rgba(255,255,255,0.88)";
    const markerId = `${markerPrefix}-${idx}`;
    svg.setAttribute("viewBox", `0 0 ${stR.width} ${stR.height}`);
    addArrowMarker(svg, markerId, arrowColor);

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

    const bn = box(num);
    const bm = box(mtop);
    const stacked = bn.b < bm.t - 6;

    if (stacked) {
        const bl = box(num.closest(".lr-slope-node"));
        const bd = box(den);
        const bmb = box(mbot);
        const bv1 = box(vtop);
        const bv2 = box(vbot);
        const br1 = box(rnum);
        const br2 = box(rden);

        const railLeftX = Math.max(6, bl.l - 42);
        addBezierArrow(svg, bn.cx, bn.t - 4, railLeftX, bn.t - 28, railLeftX, bm.t - 24, bm.cx, bm.t - 5, markerId, arrowStroke);
        const midDenY = (bd.b + 4 + bmb.t - 5) * 0.5;
        addBezierArrow(svg, bd.cx, bd.b + 4, bd.cx, midDenY, bmb.cx, midDenY, bmb.cx, bmb.t - 5, markerId, arrowStroke);
        addBezierArrow(svg, bv1.cx, bv1.b + 4, bv1.cx - 18, br1.cy - 12, br1.l - 30, br1.cy, br1.l - 6, br1.cy, markerId, arrowStroke);
        addBezierArrow(svg, bv2.cx, bv2.b + 4, bv2.cx, br2.b + 24, br2.cx + 12, br2.b + 24, br2.cx, br2.b + 5, markerId, arrowStroke);
    } else {
        const conn = (aEl, bEl, waveY1 = 0, waveY2 = 0) => {
            const a = aEl.getBoundingClientRect();
            const b = bEl.getBoundingClientRect();
            if (a.width <= 0 || b.width <= 0) return;
            const x1 = a.right - stR.left + 6;
            const y1 = a.top + a.height * 0.5 - stR.top;
            const x2 = b.left - stR.left - 6;
            const y2 = b.top + b.height * 0.5 - stR.top;
            const mx = (x1 + x2) * 0.5;
            addBezierArrow(svg, x1, y1, mx, y1 + waveY1, mx, y2 + waveY2, x2, y2, markerId, arrowStroke);
        };

        conn(num, mtop, 0, 0);
        conn(den, mbot, 0, 0);
        conn(vtop, rnum, -8, -4);
        conn(vbot, rden, 8, 4);
    }
}

export function drawThreeTierArrows(stage, markerId = "lr-int-head") {
    const svg = stage ? stage.querySelector(".lr-stage-svg") : null;
    if (!stage || !svg) return;
    svg.textContent = "";

    const stR = stage.getBoundingClientRect();
    if (!stR || stR.width <= 0 || stR.height <= 0) return;

    const q = (cls) => stage.querySelector(`.${cls}`);
    const pairs = [
        [q("lr-in-ybar"), q("lr-in-my")],
        [q("lr-in-w1"), q("lr-in-mw1")],
        [q("lr-in-xbar"), q("lr-in-mx")],
        [q("lr-in-vy"), q("lr-in-ry")],
        [q("lr-in-vw1"), q("lr-in-rw1")],
        [q("lr-in-vx"), q("lr-in-rx")]
    ];
    if (pairs.some(([a, b]) => !a || !b)) return;

    const box = (el) => {
        const b = el.getBoundingClientRect();
        return {
            cx: b.left - stR.left + b.width * 0.5,
            t: b.top - stR.top,
            b: b.bottom - stR.top
        };
    };

    svg.setAttribute("viewBox", `0 0 ${stR.width} ${stR.height}`);
    addArrowMarker(svg, markerId);

    pairs.forEach(([fromEl, toEl]) => {
        const a = box(fromEl);
        const b = box(toEl);
        const y1 = a.b + 4;
        const y2 = b.t - 5;
        const midY = (y1 + y2) * 0.5;
        addBezierArrow(svg, a.cx, y1, a.cx, midY, b.cx, midY, b.cx, y2, markerId);
    });
}

export function makeHBraceSummary(tex, strokeColor = "#ffffff") {
    const wrap = makeEl("div", "lr-slope-summary");
    const hBrace = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    hBrace.setAttribute("class", "lr-hbrace-svg");
    hBrace.setAttribute("viewBox", "0 0 540 22");
    hBrace.setAttribute("preserveAspectRatio", "none");
    hBrace.setAttribute("aria-hidden", "true");
    const hPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
    hPath.setAttribute("d", "M 4 2 Q 4 12 22 12 L 254 12 Q 270 12 270 20 Q 270 12 286 12 L 518 12 Q 536 12 536 2");
    hPath.setAttribute("fill", "none");
    hPath.setAttribute("stroke", strokeColor);
    hPath.setAttribute("stroke-width", "1.4");
    hPath.setAttribute("vector-effect", "non-scaling-stroke");
    hBrace.appendChild(hPath);
    const node = makeEl("div", "lr-slope-node");
    renderTex(tex, node, false);
    wrap.append(hBrace, node);
    return wrap;
}

export function mountDiagramUnit(card, stage, summaryTex, strokeColor = "#ffffff") {
    const unit = makeEl("div", "lr-diagram-unit");
    unit.append(stage, makeHBraceSummary(summaryTex, strokeColor));
    card.appendChild(unit);
    return card;
}

export function makeFitBrace(tex, strokeColor = "#ffffff") {
    const wrap = makeEl("div", "lr-fit-brace");
    const bar = makeEl("div", "lr-fit-brace-bar");
    const tip = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    tip.setAttribute("class", "lr-fit-brace-tip");
    tip.setAttribute("viewBox", "0 0 20 12");
    tip.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M 0 1 Q 10 1 10 11 Q 10 1 20 1");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", strokeColor);
    path.setAttribute("stroke-width", "1.4");
    tip.appendChild(path);
    bar.append(makeEl("span", "lr-fit-brace-l"), tip, makeEl("span", "lr-fit-brace-r"));
    const node = makeEl("div", "lr-slope-node");
    renderTex(tex, node, false);
    wrap.append(bar, node);
    return wrap;
}

export function mountFitDiagramUnit(card, stage, summaryTex, strokeColor = "#ffffff") {
    const unit = makeEl("div", "lr-diagram-unit");
    unit.append(stage, makeFitBrace(summaryTex, strokeColor));
    card.appendChild(unit);
    return card;
}

const lite = (key, tex) => srcTok(key, tex, "lite");

function makeIntCell(area, tex, flowsIn = false, extra = "") {
    const base = flowsIn ? `lr-int-cell lr-int-in lr-ig-${area}` : `lr-int-cell lr-ig-${area}`;
    const el = makeEl("div", extra ? `${base} ${extra}` : base);
    renderTex(tex, el, false);
    return el;
}

function makeIntDown(area) {
    const el = makeEl("div", `lr-int-n lr-ig-${area}`);
    renderTex("\\downarrow", el, false);
    return el;
}

export function makeInterceptGrid({ meanY, w1, meanX, w0 }) {
    const grid = makeEl("div", "lr-int-grid");
    const handle = fxGroupCls("icpt");
    grid.append(
        makeIntCell("l", "w_0 =", false, fxCls("icpt-w0", ["w0"], true, "icpt")),
        makeIntCell("fy", "\\bar{y}", false, fxCls("icpt-yb", ["ybar"], true, "icpt")),
        makeIntCell("fm", "-", false, handle),
        makeIntCell("fw", "w_1", false, fxCls("icpt-w1", ["w1"], true, "icpt")),
        makeIntCell("fd", "\\cdot", false, handle),
        makeIntCell("fx", "\\bar{x}", false, fxCls("icpt-xb", ["xbar"], true, "icpt")),
        makeIntDown("n1"),
        makeIntCell("dy", `\\bar{y} = ${srcTok("ybar", fmtNum(meanY, 3))}`, true),
        makeIntCell("dw", `w_1 = ${srcTok("w1", fmtNum(w1, 3))}`, true),
        makeIntCell("dx", `\\bar{x} = ${srcTok("xbar", fmtNum(meanX, 3))}`, true),
        makeIntDown("n2"),
        makeIntCell("sy", srcTok("ybar", wrapNeg(meanY, 3)), true),
        makeIntCell("sm", "-"),
        makeIntCell("sw", srcTok("w1", wrapNeg(w1, 3)), true),
        makeIntCell("sd", "\\cdot"),
        makeIntCell("sx", srcTok("xbar", wrapNeg(meanX, 3)), true),
        makeIntCell("st", `= ${srcTok("w0", fmtNum(w0, 3))}`)
    );
    return grid;
}

const joinCls = (tokCls, baseCls) => (tokCls ? `${tokCls} ${baseCls}` : baseCls);

export function makeFractionFlowCard({ symTex, numTex, denTex, numValTex, denValTex, resValTex, numCls = "", denCls = "", resCls = "", extraCls = "", leftCls = "", symFx = "", numFx = "", denFx = "", strokeColor = "#ffffff" }) {
    const wrapFx = (cls, tex) => (cls ? `\\htmlClass{${cls}}{${tex}}` : tex);
    const wrap = makeEl("div", extraCls ? `lr-step-card lr-table-scroll ${extraCls}` : "lr-step-card lr-table-scroll");
    const stage = makeEl("div", "lr-slope-stage lr-frac-stage");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "lr-stage-svg");
    svg.setAttribute("aria-hidden", "true");
    stage.appendChild(svg);

    const leftNode = makeEl("div", leftCls ? `lr-slope-node ${leftCls}` : "lr-slope-node");
    renderTex(
        `${wrapFx(symFx, symTex)} = \\frac{\\htmlClass{lr-sl-num}{${wrapFx(numFx, numTex)}}}{\\htmlClass{lr-sl-den}{${wrapFx(denFx, denTex)}}}`,
        leftNode,
        true
    );

    const midCol = makeEl("div", "lr-slope-mid");
    const midTop = makeEl("div", "lr-slope-node lr-sl-mtop");
    renderTex(`${numTex} = \\htmlClass{${joinCls(numCls, "lr-sl-vtop")}}{${numValTex}}`, midTop, false);
    const midBot = makeEl("div", "lr-slope-node lr-sl-mbot");
    renderTex(`${denTex} = \\htmlClass{${joinCls(denCls, "lr-sl-vbot")}}{${denValTex}}`, midBot, false);
    midCol.append(midTop, midBot);

    const rightNode = makeEl("div", "lr-slope-node");
    const resWrapped = resCls ? `\\htmlClass{${resCls}}{${resValTex}}` : resValTex;
    renderTex(
        `\\frac{\\htmlClass{${joinCls(numCls, "lr-sl-rnum")}}{${numValTex}}}{\\htmlClass{${joinCls(denCls, "lr-sl-rden")}}{${denValTex}}} = ${resWrapped}`,
        rightNode,
        true
    );

    stage.append(leftNode, midCol, rightNode);
    return mountDiagramUnit(wrap, stage, `${symTex} = ${resWrapped}`, strokeColor);
}

function drawSlopeArrows() {
    const form39 = document.getElementById("math-calc-form-39");
    if (!form39) return;
    form39.querySelectorAll(".lr-frac-stage").forEach((stage, idx) => {
        drawFractionStageArrows(stage, idx, "lr-frac-head-39");
    });
}

function makeMonoTable(headers, bodyRows, footerRows = null) {
    const wrap = makeTexTable(headers, bodyRows, footerRows);
    const tbl = wrap.querySelector("table");
    if (tbl) tbl.classList.add("mono-table");
    return wrap;
}

function makeMonoBand(mainChildren, sideNode = null, extraCls = "") {
    const band = makeEl("section", extraCls ? `mono-band lr-sec ${extraCls}` : "mono-band lr-sec");
    const main = makeEl("div", "mono-main");
    if (Array.isArray(mainChildren)) {
        mainChildren.forEach((ch) => {
            if (ch) main.appendChild(ch);
        });
    } else if (mainChildren) {
        main.appendChild(mainChildren);
    }
    const side = makeEl("div", "mono-side");
    if (sideNode) side.appendChild(sideNode);
    band.append(main, side);
    return band;
}

function makeMonoHeading(titleSpec, sub = false) {
    const el = makeEl(sub ? "h3" : "h2", sub ? "mono-sub-heading" : "lr-sec-title mono-step-heading");
    if (Array.isArray(titleSpec)) {
        appendMathParts(el, titleSpec);
    } else {
        el.textContent = String(titleSpec);
    }
    return el;
}

export function renderLRSteps(res) {
    renderTopFormula39(res ? res.n : 0);
    const nTag = document.getElementById("math39-n-tag");
    const tabExplain = document.getElementById("math39-tabulate-explain");
    const meanWrap = document.getElementById("math39-mean-wrap");
    const container = document.getElementById("math39-steps-container");
    if (!container) return;

    container.textContent = "";
    if (meanWrap) meanWrap.textContent = "";
    if (tabExplain) {
        tabExplain.textContent = "";
        const tbBox = buildTabulateExplain(res);
        if (tbBox) tabExplain.appendChild(tbBox);
    }

    const validCount = res ? res.n : 0;
    if (nTag) {
        nTag.textContent = "";
        appendMathParts(nTag, ["Jumlah data ", m("n =")]);
        const nValSpan = makeEl("span", "lr-n-val mono-src src-n sf-n");
        nValSpan.id = "math39-n-val";
        renderTex(String(validCount), nValSpan, false);
        nTag.appendChild(nValSpan);
    }

    if (!res || !res.valid) {
        const msg = makeEl("div", "lr-card-subnote lr-subnote-warn");
        appendMathParts(msg, buildLinearWarnParts(res));
        container.appendChild(makeMonoBand([msg], null, "mono-warn-band"));
        resetSourceLinks();
        drawAfterArrows();
        return;
    }

    const { n, sumX, sumY, meanX, meanY, rows, sxy, sxx, w1, w0, predRows, sumResidual, sse, sumAbsRes, mse, rmse, mae } = res;
    const keys = (prefix) => rows.map((_, i) => `${prefix}${i}`);

    if (meanWrap) {
        const xTerms = rows.map((r, i) => srcTok(`x${i}`, wrapNeg(r.x, 3), "lite")).join(" + ");
        const yTerms = rows.map((r, i) => srcTok(`y${i}`, wrapNeg(r.y, 3), "lite")).join(" + ");
        const nTok = srcTok("n", String(n));

        const eqX = makeEl("div", "lr-mean-line mono-eq-line");
        renderTex(
            `${fxTok("meanx", [...keys("x"), "n"], "\\bar{x}")} = \\frac{${xTerms}}{${nTok}} = \\frac{${hueTok("x", fmtNum(sumX, 3))}}{${nTok}} = ${srcTok("xbar", fmtNum(meanX, 3))}`,
            eqX,
            true
        );
        const eqY = makeEl("div", "lr-mean-line mono-eq-line");
        renderTex(
            `${fxTok("meany", [...keys("y"), "n"], "\\bar{y}")} = \\frac{${yTerms}}{${nTok}} = \\frac{${hueTok("y", fmtNum(sumY, 3))}}{${nTok}} = ${srcTok("ybar", fmtNum(meanY, 3))}`,
            eqY,
            true
        );

        meanWrap.appendChild(
            makeMonoBand(
                [makeMonoHeading([m("2."), " mean"]), eqX, eqY],
                buildLinearExplainCard("mean", res),
                "mono-band-mean"
            )
        );
    }

    const frag = document.createDocumentFragment();

    const mxTex = meanX < 0 ? `(${fmtNum(meanX, 3)})` : fmtNum(meanX, 3);
    const myTex = meanY < 0 ? `(${fmtNum(meanY, 3)})` : fmtNum(meanY, 3);
    frag.appendChild(
        makeMonoBand(
            [
                makeMonoHeading([m("3."), " deviations"]),
                makeMonoTable(
                    [
                        { label: "data" },
                        { tex: "x" },
                        { tex: "y" },
                        { tex: fxGroupTok("devx", `${fxTok("devx-dx", keys("dx"), "dx", true, "devx")} = ${fxTok("devx-x", keys("x"), hueTok("x", "x"), true, "devx")} - ${fxTok("devx-xb", ["xbar"], srcTok("xbar", "\\bar{x}", false), true, "devx")}`) },
                        { tex: "dx" },
                        { tex: fxGroupTok("devy", `${fxTok("devy-dy", keys("dy"), "dy", true, "devy")} = ${fxTok("devy-y", keys("y"), hueTok("y", "y"), true, "devy")} - ${fxTok("devy-yb", ["ybar"], srcTok("ybar", "\\bar{y}", false), true, "devy")}`) },
                        { tex: "dy" }
                    ],
                    rows.map((r, i) => [
                        { tex: r.label },
                        { tex: lite(`x${i}`, fmtNum(r.x, 3)) },
                        { tex: lite(`y${i}`, fmtNum(r.y, 3)) },
                        { tex: `${lite(`x${i}`, fmtNum(r.x, 3))} - ${srcTok("xbar", mxTex)}`, cls: `lr-calc-cell ${fxCls(`devx-${i}`, [`x${i}`, "xbar"])}` },
                        { tex: srcTok(`dx${i}`, fmtNum(r.dx, 3)), cls: "lr-calc-cell" },
                        { tex: `${lite(`y${i}`, fmtNum(r.y, 3))} - ${srcTok("ybar", myTex)}`, cls: `lr-calc-cell ${fxCls(`devy-${i}`, [`y${i}`, "ybar"])}` },
                        { tex: srcTok(`dy${i}`, fmtNum(r.dy, 3)), cls: "lr-calc-cell" }
                    ])
                )
            ],
            buildLinearExplainCard("deviations", res)
        )
    );

    frag.appendChild(
        makeMonoBand(
            [
                makeMonoHeading([m("4."), " two sums"]),
                makeMonoTable(
                    [
                        { label: "data" },
                        { tex: fxGroupTok("sp-f", `${fxTok("sp-f-dx", keys("dx"), "dx", true, "sp-f")} \\cdot ${fxTok("sp-f-dy", keys("dy"), "dy", true, "sp-f")}\\text{ formula}`) },
                        { tex: fxTok("sp-r", keys("an-sp-"), "dx \\cdot dy") },
                        { tex: fxTok("sq-r", keys("dx"), "dx^2") }
                    ],
                    rows.map((r, i) => [
                        { tex: r.label },
                        { tex: `${srcTok(`dx${i}`, wrapNeg(r.dx, 3))} \\cdot ${srcTok(`dy${i}`, wrapNeg(r.dy, 3))}`, cls: `lr-calc-cell an-sp-${i} ${fxCls(`sp-${i}`, [`dx${i}`, `dy${i}`])}` },
                        { tex: srcTok(`p${i}`, fmtNum(r.dxdy, 3)), cls: "lr-calc-cell" },
                        { tex: srcTok(`q${i}`, fmtNum(r.dx2, 3), true, [], `src-dx${i}`), cls: "lr-calc-cell" }
                    ]),
                    [
                        { rawText: "total" },
                        { rawText: "" },
                        { tex: srcTok("sxy", fmtNum(sxy, 3), true, rows.map((_, i) => `p${i}`)), cls: "lr-calc-cell" },
                        { tex: srcTok("sxx", fmtNum(sxx, 3), true, rows.map((_, i) => `q${i}`)), cls: "lr-calc-cell" }
                    ]
                )
            ],
            buildLinearExplainCard("twoSums", res)
        )
    );

    frag.appendChild(
        makeMonoBand(
            [
                makeMonoHeading([m("5."), " slope"]),
                makeFractionFlowCard({
                    symTex: "w_1",
                    numTex: "\\text{total } (dx \\cdot dy)",
                    denTex: "\\text{total } dx^2",
                    numValTex: fmtNum(sxy, 3),
                    denValTex: fmtNum(sxx, 3),
                    resValTex: fmtNum(w1, 3),
                    numCls: "mono-src src-sxy sf-p",
                    denCls: "mono-src src-sxx sf-q",
                    resCls: "mono-src src-w1 sf-w1",
                    extraCls: "mono-open-diagram",
                    leftCls: fxGroupCls("slope"),
                    symFx: fxCls("slope-w1", ["w1"], true, "slope"),
                    numFx: fxCls("slope-num", ["sxy"], true, "slope"),
                    denFx: fxCls("slope-den", ["sxx"], true, "slope"),
                    strokeColor: "currentColor"
                })
            ],
            buildLinearExplainCard("slope", res)
        )
    );

    const intWrap = makeEl("div", "lr-step-card lr-table-scroll mono-open-diagram");
    mountFitDiagramUnit(
        intWrap,
        makeInterceptGrid({ meanY, w1, meanX, w0 }),
        `w_0 = ${srcTok("w0", fmtNum(w0, 3))}`,
        "currentColor"
    );

    const signW1Tok = w1 < 0
        ? `- ${srcTok("w1", fmtNum(Math.abs(w1), 3))}`
        : `+ ${srcTok("w1", fmtNum(w1, 3))}`;
    const eqMath = makeEl("div", "mono-eq-line mono-eq-model");
    const modelYh = fxTok("model-yh", ["w0", "w1", ...keys("yh")], "\\hat{y}", true, "model");
    const modelX = fxTok("model-x", keys("x"), "x", true, "model");
    renderTex(
        fxGroupTok("model", `${modelYh} = ${srcTok("w0", fmtNum(w0, 3))} ${signW1Tok}\\,${modelX}`),
        eqMath,
        true
    );
    frag.appendChild(
        makeMonoBand(
            [makeMonoHeading([m("6."), " intercept"]), intWrap, eqMath],
            buildLinearExplainCard("intercept", res)
        )
    );

    frag.appendChild(
        makeMonoBand(
            [
                makeMonoHeading("visualisasi garis regresi & residual"),
                renderLinearMonographPlotSvg(res)
            ],
            buildLinearFigureCaption(res),
            "mono-band-figure"
        )
    );

    frag.appendChild(
        makeMonoBand(
            [
                makeMonoHeading([m("7."), " prediction"]),
                makeMonoTable(
                    [
                        { label: "data" },
                        { tex: "x" },
                        { tex: "y" },
                        { tex: fxTok("pr-f", ["w0", "w1", ...keys("x")], "\\hat{y}\\text{ formula}") },
                        { tex: fxTok("pr-r", keys("an-pr-"), "\\hat{y}") }
                    ],
                    predRows.map((r, i) => [
                        { tex: r.label },
                        { tex: lite(`x${i}`, fmtNum(r.x, 3)) },
                        { tex: lite(`y${i}`, fmtNum(r.actual, 3)) },
                        { tex: `${srcTok("w0", fmtNum(w0, 3))} ${w1 < 0 ? "-" : "+"} ${srcTok("w1", fmtNum(Math.abs(w1), 3))} \\cdot ${lite(`x${i}`, wrapNeg(r.x, 3))}`, cls: `lr-calc-cell an-pr-${i} ${fxCls(`pr-${i}`, ["w0", "w1", `x${i}`])}` },
                        { tex: srcTok(`yh${i}`, fmtNum(r.predict, 3)), cls: "lr-calc-cell" }
                    ])
                )
            ],
            buildLinearExplainCard("prediction", res)
        )
    );

    frag.appendChild(
        makeMonoBand(
            [
                makeMonoHeading([m("8."), " residuals and ", m("\\text{SSE}")]),
                makeMonoTable(
                    [
                        { label: "data" },
                        { tex: fxGroupTok("rs-f", `(${fxTok("rs-f-y", keys("y"), "y", true, "rs-f")} - ${fxTok("rs-f-yh", keys("yh"), "\\hat{y}", true, "rs-f")})\\text{ formula}`) },
                        { tex: fxTok("rs-r", keys("an-rs-"), "y - \\hat{y}") },
                        { tex: fxTok("sq2-r", keys("r"), "(y - \\hat{y})^2") },
                        { tex: fxTok("ab-r", keys("r"), "|y - \\hat{y}|") }
                    ],
                    predRows.map((r, i) => [
                        { tex: r.label },
                        { tex: `${lite(`y${i}`, fmtNum(r.actual, 3))} - ${srcTok(`yh${i}`, wrapNeg(r.predict, 3))}`, cls: `lr-calc-cell an-rs-${i} ${fxCls(`rs-${i}`, [`y${i}`, `yh${i}`])}` },
                        { tex: srcTok(`r${i}`, fmtNum(r.residual, 3)), cls: "lr-calc-cell" },
                        { tex: srcTok(`s${i}`, fmtNum(r.sse, 3), true, [], `src-r${i}`), cls: "lr-calc-cell" },
                        { tex: srcTok(`a${i}`, fmtNum(r.absRes, 3), true, [`r${i}`]), cls: "lr-calc-cell" }
                    ]),
                    [
                        { rawText: "total" },
                        { rawText: "" },
                        { tex: srcTok("sres", fmtNum(sumResidual, 3), false, predRows.map((_, i) => `r${i}`)), cls: "lr-calc-cell" },
                        { tex: srcTok("sse", fmtNum(sse, 3), true, predRows.map((_, i) => `s${i}`)), cls: "lr-calc-cell" },
                        { tex: srcTok("sabs", fmtNum(sumAbsRes, 3), true, predRows.map((_, i) => `a${i}`)), cls: "lr-calc-cell" }
                    ]
                )
            ],
            buildLinearExplainCard("residuals", res)
        )
    );

    const metSec = makeEl("div", "lr-metrics-sec mono-metrics-group");
    const metHead = makeMonoHeading([m("9."), " ", m("\\text{SSE}"), ": evaluasi galat model"]);
    metSec.appendChild(makeMonoBand([metHead], null, "mono-band-subhead"));

    const mseEq = makeEl("div", "mono-eq-line");
    renderTex(
        fxGroupTok("mse", `\\text{MSE} = \\frac{${fxTok("mse-num", keys("s"), "\\sum (y - \\hat{y})^2", true, "mse")}}{${fxTok("mse-den", ["n"], "n", true, "mse")}} = \\frac{${srcTok("sse", fmtNum(sse, 3))}}{${srcTok("n", String(n))}} = ${srcTok("mse", fmtNum(mse, 3))}`),
        mseEq,
        true
    );
    metSec.appendChild(
        makeMonoBand(
            [makeMonoHeading([m("9.1"), " Mean Squared Error (", m("\\text{MSE}"), ")"], true), mseEq],
            buildLinearExplainCard("mse", res),
            "mono-metric-band"
        )
    );

    const rmseEq = makeEl("div", "mono-eq-line");
    renderTex(
        `\\text{RMSE} = ${fxTok("rmse", ["mse"], "\\sqrt{\\text{MSE}}", true)} = \\sqrt{${srcTok("mse", fmtNum(mse, 3))}} = ${srcTok("rmse", fmtNum(rmse, 3), false)}`,
        rmseEq,
        true
    );
    metSec.appendChild(
        makeMonoBand(
            [makeMonoHeading([m("9.2"), " Root Mean Squared Error (", m("\\text{RMSE}"), ")"], true), rmseEq],
            buildLinearExplainCard("rmse", res),
            "mono-metric-band"
        )
    );

    const maeEq = makeEl("div", "mono-eq-line");
    renderTex(
        fxGroupTok("mae", `\\text{MAE} = \\frac{${fxTok("mae-num", keys("a"), "\\sum |y - \\hat{y}|", true, "mae")}}{${fxTok("mae-den", ["n"], "n", true, "mae")}} = \\frac{${srcTok("sabs", fmtNum(sumAbsRes, 3))}}{${srcTok("n", String(n))}} = ${srcTok("mae", fmtNum(mae, 3), false)}`),
        maeEq,
        true
    );
    metSec.appendChild(
        makeMonoBand(
            [makeMonoHeading([m("9.3"), " Mean Absolute Error (", m("\\text{MAE}"), ")"], true), maeEq],
            buildLinearExplainCard("mae", res),
            "mono-metric-band"
        )
    );

    frag.appendChild(metSec);

    container.appendChild(frag);
    resetSourceLinks();
    if (typeof requestAnimationFrame !== "undefined") {
        requestAnimationFrame(drawAfterArrows);
    } else {
        drawAfterArrows();
    }
}
