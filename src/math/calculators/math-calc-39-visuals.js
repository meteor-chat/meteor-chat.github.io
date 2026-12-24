import { fmtNum } from "./math-calc-39-engine.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs = {}, textContent = null) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => {
        if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    });
    if (textContent !== null) el.textContent = String(textContent);
    return el;
}

function niceStep(span, targetTicks = 5) {
    if (!(span > 0)) return 1;
    const rough = span / targetTicks;
    const pow = Math.pow(10, Math.floor(Math.log10(rough)));
    const norm = rough / pow;
    if (norm <= 1.5) return 1 * pow;
    if (norm <= 3) return 2 * pow;
    if (norm <= 7) return 5 * pow;
    return 10 * pow;
}

function computeAxisRange(values, targetTicks = 5) {
    let minV = Math.min(...values);
    let maxV = Math.max(...values);
    if (Math.abs(maxV - minV) < 1e-9) {
        const pad = Math.max(1, Math.abs(minV) * 0.2);
        minV -= pad;
        maxV += pad;
    } else {
        const pad = (maxV - minV) * 0.14;
        minV -= pad;
        maxV += pad;
    }
    const step = niceStep(maxV - minV, targetTicks);
    const start = Math.floor(minV / step) * step;
    const end = Math.ceil(maxV / step) * step;
    return { min: start, max: end, step };
}

export function renderLinearMonographPlotSvg(res) {
    const figure = document.createElement("figure");
    figure.className = "mono-figure";
    if (!res || !res.valid || !Array.isArray(res.predRows) || res.predRows.length === 0) {
        return figure;
    }

    const W = 600;
    const H = 310;
    const padL = 56;
    const padR = 26;
    const padT = 22;
    const padB = 46;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const xs = res.predRows.map((r) => r.x);
    const ysAll = [];
    res.predRows.forEach((r) => {
        ysAll.push(r.actual, r.predict);
    });

    const xAxis = computeAxisRange(xs, 5);
    const lineY0 = res.w0 + res.w1 * xAxis.min;
    const lineY1 = res.w0 + res.w1 * xAxis.max;
    ysAll.push(lineY0, lineY1);
    const yAxis = computeAxisRange(ysAll, 4);

    const sx = (v) => padL + ((v - xAxis.min) / (xAxis.max - xAxis.min)) * plotW;
    const sy = (v) => padT + (1 - (v - yAxis.min) / (yAxis.max - yAxis.min)) * plotH;

    const svg = svgEl("svg", {
        class: "mono-plot-svg",
        viewBox: `0 0 ${W} ${H}`,
        role: "img",
        "aria-label": `Plot sebar regresi linear untuk ${res.n} titik data dengan persamaan y_hat = ${fmtNum(res.w0, 3)} + ${fmtNum(res.w1, 3)}x dan MSE = ${fmtNum(res.mse, 3)}`
    });

    const defs = svgEl("defs");
    const clip = svgEl("clipPath", { id: "mono39-plot-clip" });
    clip.appendChild(svgEl("rect", { x: padL, y: padT, width: plotW, height: plotH }));
    defs.appendChild(clip);
    svg.appendChild(defs);

    const tickTolY = yAxis.step * 1e-6;
    for (let ty = yAxis.min; ty <= yAxis.max + tickTolY; ty += yAxis.step) {
        const py = sy(ty);
        if (py >= padT - 1 && py <= padT + plotH + 1) {
            svg.appendChild(svgEl("line", { x1: padL, y1: py, x2: padL + plotW, y2: py, class: "mono-plot-grid" }));
            svg.appendChild(svgEl("line", { x1: padL - 4, y1: py, x2: padL, y2: py, class: "mono-plot-axis" }));
            svg.appendChild(svgEl("text", { x: padL - 9, y: py + 3.5, "text-anchor": "end", class: "mono-plot-tick" }, fmtNum(ty, 2)));
        }
    }

    const tickTolX = xAxis.step * 1e-6;
    for (let tx = xAxis.min; tx <= xAxis.max + tickTolX; tx += xAxis.step) {
        const px = sx(tx);
        if (px >= padL - 1 && px <= padL + plotW + 1) {
            svg.appendChild(svgEl("line", { x1: px, y1: padT + plotH, x2: px, y2: padT + plotH + 4, class: "mono-plot-axis" }));
            svg.appendChild(svgEl("text", { x: px, y: padT + plotH + 18, "text-anchor": "middle", class: "mono-plot-tick" }, fmtNum(tx, 2)));
        }
    }

    svg.appendChild(svgEl("line", { x1: padL, y1: padT, x2: padL, y2: padT + plotH, class: "mono-plot-axis" }));
    svg.appendChild(svgEl("line", { x1: padL, y1: padT + plotH, x2: padL + plotW, y2: padT + plotH, class: "mono-plot-axis" }));

    svg.appendChild(svgEl("text", { x: padL + plotW * 0.5, y: H - 6, "text-anchor": "middle", class: "mono-plot-axis-lbl" }, "x"));
    svg.appendChild(svgEl("text", {
        x: 16,
        y: padT + plotH * 0.5,
        transform: `rotate(-90 16 ${padT + plotH * 0.5})`,
        "text-anchor": "middle",
        class: "mono-plot-axis-lbl"
    }, "y"));

    const layer = svgEl("g", { "clip-path": "url(#mono39-plot-clip)" });

    res.predRows.forEach((r) => {
        const px = sx(r.x);
        const pyActual = sy(r.actual);
        const pyPred = sy(r.predict);
        layer.appendChild(svgEl("line", {
            x1: px,
            y1: pyActual,
            x2: px,
            y2: pyPred,
            class: "mono-plot-res",
            "data-point-label": r.label
        }));
    });

    layer.appendChild(svgEl("line", {
        x1: sx(xAxis.min),
        y1: sy(lineY0),
        x2: sx(xAxis.max),
        y2: sy(lineY1),
        class: "mono-plot-line"
    }));

    const mxPx = sx(res.meanX);
    const myPx = sy(res.meanY);
    layer.appendChild(svgEl("line", { x1: mxPx - 5, y1: myPx, x2: mxPx + 5, y2: myPx, class: "mono-plot-mean" }));
    layer.appendChild(svgEl("line", { x1: mxPx, y1: myPx - 5, x2: mxPx, y2: myPx + 5, class: "mono-plot-mean" }));

    res.predRows.forEach((r) => {
        const px = sx(r.x);
        const py = sy(r.actual);
        const aboveLine = r.actual >= r.predict;
        const lblY = aboveLine
            ? Math.max(padT + 12, py - 10)
            : Math.min(padT + plotH - 6, py + 16);

        layer.appendChild(svgEl("circle", {
            cx: px,
            cy: py,
            r: 4.2,
            class: "mono-plot-dot",
            "data-point-label": r.label
        }));
        layer.appendChild(svgEl("text", {
            x: px,
            y: lblY,
            "text-anchor": "middle",
            class: "mono-plot-dot-lbl"
        }, r.label));
    });

    svg.appendChild(layer);
    figure.appendChild(svg);
    return figure;
}
