import { fmtNum } from "./math-calc-44-engine.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs = {}, textContent = null) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => {
        if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    });
    if (textContent !== null) el.textContent = String(textContent);
    return el;
}

function niceStep(span) {
    if (!(span > 0)) return 10;
    const rough = span / 5;
    const pow = Math.pow(10, Math.floor(Math.log10(rough)));
    const norm = rough / pow;
    if (norm <= 1.5) return 1 * pow;
    if (norm <= 3) return 2 * pow;
    if (norm <= 7) return 5 * pow;
    return 10 * pow;
}

function diamondPoints(cx, cy, r) {
    return `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`;
}

function starPoints(cx, cy, outerR, innerR) {
    const pts = [];
    for (let i = 0; i < 8; i++) {
        const angle = (-Math.PI / 2) + (i * Math.PI) / 4;
        const radius = i % 2 === 0 ? outerR : innerR;
        pts.push(`${(cx + Math.cos(angle) * radius).toFixed(2)},${(cy + Math.sin(angle) * radius).toFixed(2)}`);
    }
    return pts.join(" ");
}

export function renderKnnPlotSvg(res) {
    const wrap = document.createElement("figure");
    wrap.className = "mono-figure knn-plot-wrap";
    if (!res || !res.valid) return wrap;

    const strip = document.createElement("div");
    strip.className = "dt-check-strip knn-plot-readout";
    const statusCls = res.prediction === "pass" ? "is-ok" : "is-fail";
    const predPill = document.createElement("span");
    predPill.className = `dt-check-pill ${statusCls}`;
    predPill.id = "math44-plot-pred-pill";
    predPill.textContent = `Prediksi (k = ${res.kEff}): ${res.prediction.toUpperCase()} (${res.passCount} pass / ${res.failCount} fail)`;
    strip.appendChild(predPill);

    const ringPill = document.createElement("span");
    ringPill.className = "dt-check-pill";
    ringPill.textContent = `Radius d(${res.kEff}) = ${fmtNum(res.activeBoundary.d, 3)}`;
    strip.appendChild(ringPill);

    if (res.boundaryTie) {
        const tiePill = document.createElement("span");
        tiePill.className = "dt-check-pill is-warn";
        tiePill.textContent = `Seri batas di d^2 = ${fmtNum(res.activeBoundary.d2, 3)}`;
        strip.appendChild(tiePill);
    }
    wrap.appendChild(strip);

    const W = 640;
    const H = 396;
    const padL = 56;
    const padR = 26;
    const padT = 36;
    const padB = 54;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const xs = [...res.rows.map((r) => r.att), res.attQ];
    const ys = [...res.rows.map((r) => r.asg), res.asgQ];
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanMax = Math.max(20, maxX - minX, maxY - minY);
    const margin = Math.max(8, spanMax * 0.16);
    const rawSpanX = Math.max(10, (maxX - minX) + 2 * margin);
    const rawSpanY = Math.max(10, (maxY - minY) + 2 * margin);
    const pxPerUnit = Math.min(plotW / rawSpanX, plotH / rawSpanY);
    const viewSpanX = plotW / pxPerUnit;
    const viewSpanY = plotH / pxPerUnit;
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;
    const x0 = midX - viewSpanX * 0.5;
    const x1 = midX + viewSpanX * 0.5;
    const y0 = midY - viewSpanY * 0.5;
    const y1 = midY + viewSpanY * 0.5;

    const sx = (v) => padL + (v - x0) * pxPerUnit;
    const sy = (v) => padT + (y1 - v) * pxPerUnit;

    const svg = svgEl("svg", {
        class: "mono-plot-svg knn-chart-svg",
        viewBox: `0 0 ${W} ${H}`,
        role: "img",
        "aria-label": "Plot sebar 2D K-Nearest Neighbours dengan cincin jarak konsentris"
    });

    const defs = svgEl("defs");
    const clip = svgEl("clipPath", { id: "knn44-plot-clip" });
    clip.appendChild(svgEl("rect", { x: padL, y: padT, width: plotW, height: plotH }));
    defs.appendChild(clip);
    svg.appendChild(defs);

    const stepX = niceStep(viewSpanX);
    const startX = Math.ceil(x0 / stepX) * stepX;
    for (let tx = startX; tx <= x1 + 1e-9; tx += stepX) {
        const px = sx(tx);
        svg.appendChild(svgEl("line", { x1: px, y1: padT, x2: px, y2: padT + plotH, class: "dt-grid-line" }));
        svg.appendChild(svgEl("text", { x: px, y: padT + plotH + 16, "text-anchor": "middle", class: "dt-axis-text" }, fmtNum(tx, 3)));
    }

    const stepY = niceStep(viewSpanY);
    const startY = Math.ceil(y0 / stepY) * stepY;
    for (let ty = startY; ty <= y1 + 1e-9; ty += stepY) {
        const py = sy(ty);
        svg.appendChild(svgEl("line", { x1: padL, y1: py, x2: padL + plotW, y2: py, class: "dt-grid-line" }));
        svg.appendChild(svgEl("text", { x: padL - 8, y: py + 4, "text-anchor": "end", class: "dt-axis-text" }, fmtNum(ty, 3)));
    }

    svg.appendChild(svgEl("rect", { x: padL, y: padT, width: plotW, height: plotH, fill: "none", class: "dt-axis-line" }));
    svg.appendChild(svgEl("text", { x: padL + plotW * 0.5, y: H - 10, "text-anchor": "middle", class: "dt-axis-title" }, "attendance"));
    svg.appendChild(svgEl("text", {
        x: 16,
        y: padT + plotH * 0.5,
        transform: `rotate(-90 16 ${padT + plotH * 0.5})`,
        "text-anchor": "middle",
        class: "dt-axis-title"
    }, "assignment"));

    const clipGroup = svgEl("g", { "clip-path": "url(#knn44-plot-clip)" });
    const qpx = sx(res.attQ);
    const qpy = sy(res.asgQ);

    const ringMilestones = Array.from(new Set([1, 3, 5].filter((kv) => kv <= res.n && kv !== res.kEff)));
    ringMilestones.forEach((kv) => {
        const neighbor = res.sorted[kv - 1];
        const rPx = neighbor.d * pxPerUnit;
        if (rPx > 1) {
            clipGroup.appendChild(svgEl("circle", {
                cx: qpx,
                cy: qpy,
                r: rPx,
                class: "knn-ring-ref",
                "data-ring-k": String(kv)
            }));
            clipGroup.appendChild(svgEl("text", {
                x: Math.min(padL + plotW - 18, qpx + rPx * 0.72 + 4),
                y: Math.min(padT + plotH - 6, qpy + rPx * 0.72 + 4),
                "text-anchor": "start",
                class: "knn-ring-lbl"
            }, `k=${kv}`));
        }
    });

    const activeRPx = res.activeBoundary.d * pxPerUnit;
    if (activeRPx > 1) {
        clipGroup.appendChild(svgEl("circle", {
            cx: qpx,
            cy: qpy,
            r: activeRPx,
            class: "knn-ring-active",
            "data-ring-k": String(res.kEff)
        }));
        clipGroup.appendChild(svgEl("text", {
            x: qpx,
            y: Math.min(padT + plotH - 8, qpy + activeRPx + 15),
            "text-anchor": "middle",
            class: "knn-ring-lbl-active"
        }, `k=${res.kEff} (d=${fmtNum(res.activeBoundary.d, 3)})`));
    }

    res.selected.forEach((r) => {
        clipGroup.appendChild(svgEl("line", {
            x1: qpx,
            y1: qpy,
            x2: sx(r.att),
            y2: sy(r.asg),
            class: r.isTie ? "knn-ray knn-ray-tie" : "knn-ray"
        }));
    });

    res.sorted.forEach((r) => {
        const px = sx(r.att);
        const py = sy(r.asg);
        const g = svgEl("g", {
            class: `knn-pt ${r.outcome === "pass" ? "is-pass" : "is-fail"}${r.isSelected ? " is-selected" : ""}`,
            "data-point-id": r.id
        });
        if (r.isSelected) {
            g.appendChild(svgEl("circle", { cx: px, cy: py, r: 10.5, class: "knn-pt-halo" }));
        }
        if (r.isTie && res.boundaryTie) {
            g.appendChild(svgEl("circle", { cx: px, cy: py, r: 13.5, class: "knn-pt-tie-ring" }));
        }
        if (r.outcome === "pass") {
            g.appendChild(svgEl("circle", { cx: px, cy: py, r: 6, class: "knn-shape-pass" }));
        } else {
            g.appendChild(svgEl("polygon", { points: diamondPoints(px, py, 6.8), class: "knn-shape-fail" }));
        }
        const dyLbl = r.asg >= res.asgQ ? -15 : 19;
        g.appendChild(svgEl("text", { x: px, y: py + dyLbl, "text-anchor": "middle", class: "knn-pt-label" }, r.id));
        clipGroup.appendChild(g);
    });

    const qGroup = svgEl("g", { class: "knn-query-pt" });
    qGroup.appendChild(svgEl("polygon", { points: starPoints(qpx, qpy, 9, 4), class: "knn-shape-query" }));
    qGroup.appendChild(svgEl("text", {
        x: qpx,
        y: qpy - 14,
        "text-anchor": "middle",
        class: "knn-query-label"
    }, `Query (${fmtNum(res.attQ, 3)}, ${fmtNum(res.asgQ, 3)})`));
    clipGroup.appendChild(qGroup);

    svg.appendChild(clipGroup);

    const legendY = 18;
    svg.appendChild(svgEl("circle", { cx: padL + 8, cy: legendY - 4, r: 5, class: "knn-shape-pass" }));
    svg.appendChild(svgEl("text", { x: padL + 18, y: legendY, class: "knn-leg-pass" }, "pass"));

    svg.appendChild(svgEl("polygon", { points: diamondPoints(padL + 72, legendY - 4, 5.5), class: "knn-shape-fail" }));
    svg.appendChild(svgEl("text", { x: padL + 82, y: legendY, class: "knn-leg-fail" }, "fail"));

    svg.appendChild(svgEl("polygon", { points: starPoints(padL + 126, legendY - 4, 6.5, 2.8), class: "knn-shape-query" }));
    svg.appendChild(svgEl("text", { x: padL + 138, y: legendY, class: "knn-leg-query" }, "query"));

    svg.appendChild(svgEl("line", { x1: padL + 196, y1: legendY - 4, x2: padL + 216, y2: legendY - 4, class: "knn-ring-active" }));
    svg.appendChild(svgEl("text", { x: padL + 222, y: legendY, class: "knn-leg-ring" }, `cincin k=${res.kEff}`));

    svg.appendChild(svgEl("line", { x1: padL + 306, y1: legendY - 4, x2: padL + 326, y2: legendY - 4, class: "knn-ring-ref" }));
    svg.appendChild(svgEl("text", { x: padL + 332, y: legendY, class: "knn-leg-ref" }, "cincin k=1,3,5"));

    wrap.appendChild(svg);
    return wrap;
}
