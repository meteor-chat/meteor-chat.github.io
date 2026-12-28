import { fmtFixed, fmtTrim, predictRegressionSplit } from "./math-calc-43-engine.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs = {}, textContent = null) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => {
        if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    });
    if (textContent !== null) el.textContent = String(textContent);
    return el;
}

function layoutTreeCoordinates(root) {
    if (!root) return { width: 640, height: 280, positions: new Map() };
    const positions = new Map();
    const leafUnit = 128;
    const levelH = 104;
    let cursorX = 0;

    function measureLeaves(node) {
        if (!node.children || node.children.length === 0) {
            const x = cursorX + leafUnit * 0.5;
            cursorX += leafUnit;
            positions.set(node.id, { x, y: 42 + node.depth * levelH, node });
            return x;
        }
        const childXs = node.children.map((ch) => measureLeaves(ch));
        const midX = (childXs[0] + childXs[childXs.length - 1]) * 0.5;
        positions.set(node.id, { x: midX, y: 42 + node.depth * levelH, node });
        return midX;
    }

    measureLeaves(root);
    let maxDepth = 0;
    positions.forEach((p) => {
        if (p.node.depth > maxDepth) maxDepth = p.node.depth;
    });
    const width = Math.max(480, cursorX + 24);
    const height = Math.max(220, 42 + (maxDepth + 1) * levelH + 14);
    positions.forEach((p) => {
        p.x += 12;
    });
    return { width, height, positions };
}

export function renderDecisionTreeSvg(tree, opts = {}) {
    const wrap = document.createElement("div");
    wrap.className = "dt-svg-wrap lr-table-scroll";
    if (!tree || !tree.valid || !tree.root) return wrap;

    const selectedNodeId = opts.selectedNodeId || tree.root.id;
    const highlightPathIds = new Set(opts.highlightPathIds || []);
    const tokens = typeof opts.tokens === "function" ? opts.tokens : () => null;
    const onSelectNode = typeof opts.onSelectNode === "function" ? opts.onSelectNode : null;

    const { width, height, positions } = layoutTreeCoordinates(tree.root);
    const svg = svgEl("svg", {
        class: "dt-tree-svg",
        viewBox: `0 0 ${width} ${height}`,
        role: "img",
        "aria-label": "Diagram pohon keputusan interaktif"
    });

    function drawEdges(node) {
        const pPos = positions.get(node.id);
        node.children.forEach((ch) => {
            const cPos = positions.get(ch.id);
            const isPath = highlightPathIds.has(node.id) && highlightPathIds.has(ch.id);
            const y1 = pPos.y + 24;
            const y2 = cPos.y - 22;
            const my = (y1 + y2) * 0.5;
            const path = svgEl("path", {
                d: `M ${pPos.x} ${y1} C ${pPos.x} ${my}, ${cPos.x} ${my}, ${cPos.x} ${y2}`,
                class: isPath ? "dt-tree-edge is-path" : "dt-tree-edge"
            });
            svg.appendChild(path);

            const lx = (pPos.x + cPos.x) * 0.5;
            const ly = (y1 + y2) * 0.5;
            const labelText = String(ch.branchLabel || "");
            const pillW = Math.max(38, labelText.length * 7.5 + 14);
            const pill = svgEl("rect", {
                x: lx - pillW * 0.5,
                y: ly - 10,
                width: pillW,
                height: 20,
                rx: 6,
                class: isPath ? "dt-edge-pill is-path" : "dt-edge-pill"
            });
            const lbl = svgEl("text", {
                x: lx,
                y: ly + 4,
                "text-anchor": "middle",
                class: isPath ? "dt-edge-text is-path" : "dt-edge-text"
            }, labelText);
            svg.append(pill, lbl);
            drawEdges(ch);
        });
    }
    drawEdges(tree.root);

    positions.forEach(({ x, y, node }) => {
        const isSel = node.id === selectedNodeId;
        const isPath = highlightPathIds.has(node.id);
        const clsList = ["dt-tree-node"];
        if (node.isLeaf) {
            clsList.push(node.prediction === "pass" ? "is-leaf-pass" : "is-leaf-fail");
        } else {
            clsList.push("is-internal");
        }
        if (isSel) clsList.push("is-selected");
        if (isPath) clsList.push("is-path");

        const g = svgEl("g", {
            class: clsList.join(" "),
            "data-node-id": node.id,
            tabindex: "0",
            role: "button",
            "aria-label": node.isLeaf
                ? `Daun ${node.id} prediksi ${node.prediction}`
                : `Node ${node.id} tanya ${node.splitFeatureLabel}`
        });

        const boxW = node.isLeaf ? 96 : 114;
        const boxH = 44;
        const rect = svgEl("rect", {
            x: x - boxW * 0.5,
            y: y - boxH * 0.5,
            width: boxW,
            height: boxH,
            rx: node.isLeaf ? 12 : 9,
            class: "dt-node-box"
        });
        const title = node.isLeaf
            ? `${node.prediction.toUpperCase()}`
            : `${node.splitFeatureLabel}?`;
        const keys = tokens(node);
        const num = (value, key, family) => (key ? svgEl("tspan", { class: `mono-src src-${key} sf-${family}` }, value) : String(value));
        const sub = [num(node.pass, keys?.pass, "y"), "P / ", num(node.fail, keys?.fail, "q")];
        if (node.isLeaf) sub.push("F (n=", num(node.n, keys?.n, "n"), ")");
        else sub.push("F · H=", num(fmtFixed(node.entropy, 3), keys?.h, "p"));

        const t1 = svgEl("text", {
            x,
            y: y - 3,
            "text-anchor": "middle",
            class: "dt-node-title"
        }, title);
        const t2 = svgEl("text", {
            x,
            y: y + 13,
            "text-anchor": "middle",
            class: "dt-node-sub"
        });
        t2.append(...sub);

        g.append(rect, t1, t2);
        if (onSelectNode) {
            g.addEventListener("click", () => onSelectNode(node.id));
            g.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectNode(node.id);
                }
            });
        }
        svg.appendChild(g);
    });

    wrap.appendChild(svg);
    return wrap;
}

export function renderImpurityCurveSvg(pPass, entropyVal, giniVal) {
    const wrap = document.createElement("div");
    wrap.className = "dt-svg-wrap lr-table-scroll";
    const w = 520;
    const h = 210;
    const padL = 46;
    const padR = 22;
    const padT = 22;
    const padB = 34;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const px = (p) => padL + p * plotW;
    const py = (v) => padT + (1 - v) * plotH;

    const svg = svgEl("svg", {
        class: "dt-chart-svg",
        viewBox: `0 0 ${w} ${h}`,
        role: "img",
        "aria-label": "Kurva perbandingan Entropy dan Gini Index"
    });

    [0, 0.25, 0.5, 0.75, 1.0].forEach((tick) => {
        const y = py(tick);
        svg.appendChild(svgEl("line", { x1: padL, y1: y, x2: padL + plotW, y2: y, class: "dt-grid-line" }));
        svg.appendChild(svgEl("text", { x: padL - 8, y: y + 4, "text-anchor": "end", class: "dt-axis-text" }, tick.toFixed(2)));
    });
    [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1.0].forEach((tick) => {
        const x = px(tick);
        svg.appendChild(svgEl("text", { x, y: h - 10, "text-anchor": "middle", class: "dt-axis-text" }, tick.toFixed(1)));
    });

    svg.appendChild(svgEl("line", { x1: padL, y1: padT, x2: padL, y2: padT + plotH, class: "dt-axis-line" }));
    svg.appendChild(svgEl("line", { x1: padL, y1: padT + plotH, x2: padL + plotW, y2: padT + plotH, class: "dt-axis-line" }));

    const entPts = [];
    const giniPts = [];
    for (let i = 0; i <= 50; i++) {
        const p = i / 50;
        const q = 1 - p;
        const hv = (p > 0 ? -p * Math.log2(p) : 0) + (q > 0 ? -q * Math.log2(q) : 0);
        const gv = 1 - (p * p + q * q);
        entPts.push(`${px(p).toFixed(1)},${py(hv).toFixed(1)}`);
        giniPts.push(`${px(p).toFixed(1)},${py(gv).toFixed(1)}`);
    }

    svg.appendChild(svgEl("polyline", { points: entPts.join(" "), class: "dt-curve-entropy" }));
    svg.appendChild(svgEl("polyline", { points: giniPts.join(" "), class: "dt-curve-gini" }));

    const curX = px(Math.max(0, Math.min(1, pPass)));
    svg.appendChild(svgEl("line", { x1: curX, y1: padT, x2: curX, y2: padT + plotH, class: "dt-marker-dash" }));
    svg.appendChild(svgEl("circle", { cx: curX, cy: py(entropyVal), r: 5.5, class: "dt-dot-entropy" }));
    svg.appendChild(svgEl("circle", { cx: curX, cy: py(giniVal), r: 5.5, class: "dt-dot-gini" }));

    svg.appendChild(svgEl("text", { x: padL + 8, y: padT + 14, class: "dt-legend-ent" }, `H(root) = ${fmtFixed(entropyVal, 4)}`));
    svg.appendChild(svgEl("text", { x: padL + 8, y: padT + 30, class: "dt-legend-gini" }, `Gini(root) = ${fmtFixed(giniVal, 4)}`));
    svg.appendChild(svgEl("text", { x: padL + plotW, y: h - 22, "text-anchor": "end", class: "dt-axis-title" }, "p(pass)"));

    wrap.appendChild(svg);
    return wrap;
}

export function renderPruningChartSvg(scenarios, activeId, onSelectScenario) {
    const wrap = document.createElement("div");
    wrap.className = "dt-svg-wrap lr-table-scroll";
    const w = 540;
    const h = 230;
    const padL = 46;
    const padR = 20;
    const padT = 26;
    const padB = 46;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const py = (pct) => padT + (1 - pct / 100) * plotH;

    const svg = svgEl("svg", {
        class: "dt-chart-svg",
        viewBox: `0 0 ${w} ${h}`,
        role: "img",
        "aria-label": "Grafik akurasi training vs validasi setelah pruning"
    });

    [0, 25, 50, 75, 100].forEach((tick) => {
        const y = py(tick);
        svg.appendChild(svgEl("line", { x1: padL, y1: y, x2: padL + plotW, y2: y, class: "dt-grid-line" }));
        svg.appendChild(svgEl("text", { x: padL - 8, y: y + 4, "text-anchor": "end", class: "dt-axis-text" }, `${tick}%`));
    });

    const groupW = plotW / Math.max(1, scenarios.length);
    const barW = Math.min(34, groupW * 0.28);

    scenarios.forEach((sc, idx) => {
        const cx = padL + (idx + 0.5) * groupW;
        const isActive = sc.id === activeId;
        const g = svgEl("g", {
            class: isActive ? "dt-rep-group is-active" : "dt-rep-group",
            tabindex: "0",
            role: "button",
            "aria-label": `Pilih skenario ${sc.label}`
        });

        const yTrain = py(sc.trainAcc);
        const yVal = py(sc.valAcc);
        g.appendChild(svgEl("rect", {
            x: cx - barW - 3,
            y: yTrain,
            width: barW,
            height: Math.max(2, padT + plotH - yTrain),
            rx: 4,
            class: "dt-bar-train"
        }));
        g.appendChild(svgEl("text", {
            x: cx - barW * 0.5 - 3,
            y: yTrain - 5,
            "text-anchor": "middle",
            class: "dt-bar-lbl-train"
        }, `${sc.trainAcc.toFixed(1)}%`));

        g.appendChild(svgEl("rect", {
            x: cx + 3,
            y: yVal,
            width: barW,
            height: Math.max(2, padT + plotH - yVal),
            rx: 4,
            class: "dt-bar-val"
        }));
        g.appendChild(svgEl("text", {
            x: cx + barW * 0.5 + 3,
            y: yVal - 5,
            "text-anchor": "middle",
            class: "dt-bar-lbl-val"
        }, `${sc.valAcc.toFixed(1)}%`));

        g.appendChild(svgEl("text", { x: cx, y: h - 22, "text-anchor": "middle", class: "dt-axis-text" }, sc.label));
        g.appendChild(svgEl("text", { x: cx, y: h - 8, "text-anchor": "middle", class: "dt-axis-sub" }, `${sc.leafCount} daun`));

        if (onSelectScenario) {
            g.addEventListener("click", () => onSelectScenario(sc.id));
            g.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectScenario(sc.id);
                }
            });
        }
        svg.appendChild(g);
    });

    svg.appendChild(svgEl("text", { x: padL + 8, y: 15, class: "dt-legend-train" }, "Training accuracy"));
    svg.appendChild(svgEl("text", { x: padL + 135, y: 15, class: "dt-legend-val" }, "Validation accuracy"));

    wrap.appendChild(svg);
    return wrap;
}

export function renderRegressionSplitSvg(regRes, activeSplit, queryX) {
    const wrap = document.createElement("div");
    wrap.className = "dt-svg-wrap lr-table-scroll";
    if (!regRes || !regRes.valid || !activeSplit) return wrap;

    const w = 640;
    const h = 240;
    const rows = regRes.rows;
    const xVals = rows.map((r) => r.x);
    if (Number.isFinite(queryX)) xVals.push(queryX);
    const minX = Math.min(...xVals) - 6;
    const maxX = Math.max(...xVals) + 6;
    const yVals = rows.map((r) => r.y);
    const minY = Math.min(...yVals, regRes.parent.mean, activeSplit.left.mean, activeSplit.right.mean) - 6;
    const maxY = Math.max(...yVals, regRes.parent.mean, activeSplit.left.mean, activeSplit.right.mean) + 6;

    const svg = svgEl("svg", {
        class: "dt-chart-svg",
        viewBox: `0 0 ${w} ${h}`,
        role: "img",
        "aria-label": "Scatter plot regresi sebelum dan sesudah split SSE"
    });

    function drawPanel(offsetX, isAfter) {
        const pW = 250;
        const pH = 160;
        const pL = offsetX + 42;
        const pT = 32;
        const sx = (x) => pL + ((x - minX) / Math.max(1e-6, maxX - minX)) * pW;
        const sy = (y) => pT + (1 - (y - minY) / Math.max(1e-6, maxY - minY)) * pH;

        svg.appendChild(svgEl("text", {
            x: pL + pW * 0.5,
            y: 16,
            "text-anchor": "middle",
            class: "dt-panel-title"
        }, isAfter ? `Sesudah Split (t = ${fmtTrim(activeSplit.t, 2)})` : `Sebelum Split (SSE = ${fmtTrim(regRes.parent.sse, 2)})`));

        svg.appendChild(svgEl("line", { x1: pL, y1: pT, x2: pL, y2: pT + pH, class: "dt-axis-line" }));
        svg.appendChild(svgEl("line", { x1: pL, y1: pT + pH, x2: pL + pW, y2: pT + pH, class: "dt-axis-line" }));

        if (!isAfter) {
            const ym = sy(regRes.parent.mean);
            svg.appendChild(svgEl("line", { x1: pL, y1: ym, x2: pL + pW, y2: ym, class: "dt-reg-mean-line" }));
            rows.forEach((r) => {
                svg.appendChild(svgEl("line", { x1: sx(r.x), y1: sy(r.y), x2: sx(r.x), y2: ym, class: "dt-reg-resid" }));
                svg.appendChild(svgEl("circle", { cx: sx(r.x), cy: sy(r.y), r: 4, class: "dt-dot-neutral" }));
            });
        } else {
            const tx = sx(activeSplit.t);
            const yl = sy(activeSplit.left.mean);
            const yr = sy(activeSplit.right.mean);
            svg.appendChild(svgEl("line", { x1: tx, y1: pT, x2: tx, y2: pT + pH, class: "dt-marker-dash" }));
            svg.appendChild(svgEl("line", { x1: pL, y1: yl, x2: tx, y2: yl, class: "dt-reg-left-line" }));
            svg.appendChild(svgEl("line", { x1: tx, y1: yr, x2: pL + pW, y2: yr, class: "dt-reg-right-line" }));

            rows.forEach((r) => {
                const isLeft = r.x <= activeSplit.t;
                const yHat = isLeft ? yl : yr;
                svg.appendChild(svgEl("line", { x1: sx(r.x), y1: sy(r.y), x2: sx(r.x), y2: yHat, class: "dt-reg-resid" }));
                svg.appendChild(svgEl("circle", {
                    cx: sx(r.x),
                    cy: sy(r.y),
                    r: 4,
                    class: isLeft ? "dt-dot-gini" : "dt-dot-entropy"
                }));
            });

            if (Number.isFinite(queryX)) {
                const pred = predictRegressionSplit(activeSplit, queryX, regRes.minX, regRes.maxX);
                const qx = sx(queryX);
                const qy = sy(pred.prediction);
                svg.appendChild(svgEl("circle", { cx: qx, cy: qy, r: 5.5, class: "dt-dot-query" }));
                svg.appendChild(svgEl("text", {
                    x: Math.min(pL + pW - 4, qx),
                    y: Math.max(pT + 12, qy - 9),
                    "text-anchor": "end",
                    class: "dt-legend-gini"
                }, `uji=${fmtTrim(queryX, 2)} -> ${fmtFixed(pred.prediction, 2)}`));
            }
        }
    }

    drawPanel(0, false);
    drawPanel(330, true);
    wrap.appendChild(svg);
    return wrap;
}
