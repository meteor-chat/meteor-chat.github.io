import {
    SCIENTIST_GROUPS,
    SCIENTISTS,
    getScientistFormulaCount,
    getScientistContributions
} from "./math-scientists.js";
import { getLandmarkFormula } from "./math-landmark-formulas.js";
import { LANDMARK_KATEX_HTML } from "./math-landmark-katex.js";

const SVG_NS = "http://www.w3.org/2000/svg";

let activeObserver = null;
let activeStageEl = null;
let activeDrawFn = null;
let resizeBound = false;

function el(tag, className, attrs = {}) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) {
            node.setAttribute(k, String(v));
        }
    }
    return node;
}

function svgEl(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) {
            node.setAttribute(k, String(v));
        }
    }
    return node;
}

export function createMonogramSvg(scientist) {
    const accent = scientist.accent || "#38bdf8";
    const svg = svgEl("svg", {
        class: "sci-monogram-svg",
        viewBox: "0 0 240 300",
        role: "img",
        "aria-label": `Monogram ${scientist.name}`
    });

    svg.appendChild(svgEl("rect", {
        x: "0", y: "0", width: "240", height: "300", fill: "#071024"
    }));
    svg.appendChild(svgEl("circle", {
        cx: "120", cy: "136", r: "82",
        fill: "none", stroke: accent, "stroke-opacity": "0.24", "stroke-width": "1.2",
        "stroke-dasharray": "4 6"
    }));
    svg.appendChild(svgEl("circle", {
        cx: "120", cy: "136", r: "62",
        fill: accent, "fill-opacity": "0.08",
        stroke: accent, "stroke-opacity": "0.45", "stroke-width": "1.4"
    }));
    svg.appendChild(svgEl("path", {
        d: "M18 32 L18 18 L32 18 M222 32 L222 18 L208 18 M18 268 L18 282 L32 282 M222 268 L222 282 L208 282",
        fill: "none", stroke: accent, "stroke-opacity": "0.55", "stroke-width": "1.5"
    }));

    const initText = svgEl("text", {
        x: "120", y: "152",
        "text-anchor": "middle",
        fill: "#f8fafc",
        "font-family": "Georgia, 'Times New Roman', serif",
        "font-size": "52",
        "font-weight": "700",
        "letter-spacing": "2"
    });
    initText.textContent = scientist.initials || "SC";
    svg.appendChild(initText);

    const eraText = svgEl("text", {
        x: "120", y: "246",
        "text-anchor": "middle",
        fill: "#94a3b8",
        "font-family": "'Roboto Mono', monospace",
        "font-size": "13",
        "letter-spacing": "1.2"
    });
    eraText.textContent = scientist.years || "";
    svg.appendChild(eraText);

    return svg;
}

export function createCubeWireframeSvg() {
    const svg = svgEl("svg", {
        class: "cone-card-icon",
        viewBox: "0 0 100 100",
        "aria-hidden": "true",
        focusable: "false"
    });
    svg.appendChild(svgEl("polygon", {
        points: "50,14 82,30 82,68 50,84 18,68 18,30",
        fill: "rgba(56,189,248,0.10)",
        stroke: "#38bdf8",
        "stroke-width": "2.4",
        "stroke-linejoin": "round"
    }));
    svg.appendChild(svgEl("path", {
        d: "M18 30 L50 46 L82 30 M50 46 L50 84",
        fill: "none",
        stroke: "#38bdf8",
        "stroke-width": "2.4",
        "stroke-linecap": "round",
        "stroke-linejoin": "round"
    }));
    svg.appendChild(svgEl("path", {
        d: "M50 14 L50 48 M18 68 L50 52 L82 68",
        fill: "none",
        stroke: "rgba(224,242,254,0.45)",
        "stroke-width": "1.4",
        "stroke-dasharray": "4 4"
    }));
    return svg;
}

export function createPortraitFrame(scientist, extraClass = "") {
    const frame = el("div", `sci-portrait-frame${extraClass ? ` ${extraClass}` : ""}`);
    if (scientist.accent) {
        frame.style.setProperty("--sci-accent", scientist.accent);
    }

    if (scientist.portrait) {
        const img = el("img", "sci-portrait-img", {
            src: scientist.portrait,
            alt: `Potret ${scientist.name}`,
            width: "240",
            height: "300",
            loading: "lazy",
            decoding: "async"
        });
        img.addEventListener("error", () => {
            img.replaceWith(createMonogramSvg(scientist));
        });
        frame.appendChild(img);
    } else {
        frame.appendChild(createMonogramSvg(scientist));
    }

    return frame;
}

export function renderScientistSubFilters(container, activeGroup, onSelectGroup) {
    if (!container) return;
    container.textContent = "";

    const makeBtn = (label, groupVal, count) => {
        const isActive = groupVal ? activeGroup === groupVal : !activeGroup;
        const btn = el("button", `math-sci-filter-btn${isActive ? " active" : ""}`, {
            type: "button",
            "data-sci-group": groupVal || "",
            "aria-pressed": String(isActive)
        });
        const labelSpan = el("span");
        labelSpan.textContent = label;
        const countSpan = el("span", "math-filter-count");
        countSpan.textContent = String(count);
        btn.append(labelSpan, countSpan);
        btn.addEventListener("click", () => {
            const next = activeGroup === groupVal ? null : groupVal;
            onSelectGroup(next);
        });
        return btn;
    };

    container.appendChild(makeBtn("Semua Ilmuwan", "", SCIENTISTS.length));
    for (const group of SCIENTIST_GROUPS) {
        const count = SCIENTISTS.filter((s) => s.group === group).length;
        container.appendChild(makeBtn(group, group, count));
    }
}

export function updateScientistSubFilterState(container, activeGroup) {
    if (!container) return;
    container.querySelectorAll(".math-sci-filter-btn").forEach((btn) => {
        const val = btn.dataset.sciGroup || null;
        const isActive = activeGroup ? val === activeGroup : !val;
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-pressed", String(isActive));
    });
}

export function renderScientistGrid(gridEl, scientists, onSelectScientist) {
    if (!gridEl) return 0;
    gridEl.textContent = "";

    const fragment = document.createDocumentFragment();
    for (const scientist of scientists) {
        const card = el("button", "sci-card", {
            type: "button",
            "data-scientist": scientist.slug,
            "data-group": scientist.group,
            "aria-label": `${scientist.name} (${getScientistFormulaCount(scientist)} rumus)`
        });
        if (scientist.accent) {
            card.style.setProperty("--sci-accent", scientist.accent);
        }

        const header = el("div", "sci-card-header");
        const nameSpan = el("span", "sci-card-name");
        nameSpan.textContent = scientist.shortName || scientist.name;
        const yearsSpan = el("span", "sci-card-years");
        yearsSpan.textContent = scientist.years;
        header.append(nameSpan, yearsSpan);

        const frame = createPortraitFrame(scientist, "sci-card-frame");

        const footer = el("div", "sci-card-footer");
        const fieldSpan = el("span", "sci-card-field");
        fieldSpan.textContent = scientist.field;
        const countPill = el("span", "sci-card-count");
        countPill.textContent = `${getScientistFormulaCount(scientist)} rumus`;
        footer.append(fieldSpan, countPill);

        card.append(header, frame, footer);
        card.addEventListener("click", () => onSelectScientist(scientist.slug));
        fragment.appendChild(card);
    }

    gridEl.appendChild(fragment);
    return scientists.length;
}

function buildFormulaNode(contribution, index, { onOpenFormula, onWarmFormula, onOpenLandmark }) {
    const isLandmark = Boolean(contribution.landmarkKey);
    const landmark = isLandmark ? getLandmarkFormula(contribution.landmarkKey) : null;
    const formulaId = contribution.id;
    const sourceCard = !isLandmark ? document.getElementById(`math-card-${formulaId}`) : null;
    const category = isLandmark ? (landmark?.category || "") : (sourceCard?.dataset.category || "");
    const title = isLandmark
        ? (landmark?.title || contribution.landmarkKey)
        : (sourceCard?.querySelector(".math-card-title")?.textContent || `Rumus #${formulaId}`);

    const btnAttrs = {
        type: "button",
        "data-category": category,
        "data-node-index": String(index)
    };
    if (isLandmark) {
        btnAttrs["data-landmark"] = contribution.landmarkKey;
    } else {
        btnAttrs["data-formula"] = String(formulaId);
    }
    const btn = el("button", `sci-constellation-node math-card${isLandmark ? " sci-landmark-node" : ""}`, btnAttrs);

    const top = el("div", "math-card-top");
    const catBadge = el("span", "math-card-cat-badge");
    catBadge.textContent = category;
    const idxSpan = el("span", isLandmark ? "sci-landmark-badge" : "math-card-idx");
    idxSpan.textContent = isLandmark
        ? "Kalkulator Cepat"
        : (sourceCard?.querySelector(".math-card-idx")?.textContent || `#${String(formulaId).padStart(2, "0")}`);
    top.append(catBadge, idxSpan);

    const body = el("div", "math-card-body sci-node-body");
    if (isLandmark) {
        const rendered = LANDMARK_KATEX_HTML[contribution.landmarkKey];
        if (rendered) {
            body.innerHTML = rendered;
        } else if (landmark?.latex) {
            body.textContent = landmark.latex;
        }
    } else {
        const srcBody = sourceCard?.querySelector(".math-card-body");
        if (srcBody) {
            if (srcBody.querySelector("canvas")) {
                body.appendChild(createCubeWireframeSvg());
            } else {
                Array.from(srcBody.childNodes).forEach((child) => {
                    const clone = child.cloneNode(true);
                    if (clone.nodeType === 1) {
                        clone.removeAttribute("id");
                        clone.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
                    }
                    body.appendChild(clone);
                });
            }
        }
    }

    let provenance = null;
    if (contribution.role || contribution.source) {
        provenance = el("div", "sci-node-provenance");
        if (contribution.role) {
            const roleSpan = el("span", "sci-node-role");
            roleSpan.textContent = contribution.role;
            provenance.appendChild(roleSpan);
        }
        if (contribution.source) {
            const sourceSpan = el("span", "sci-node-source");
            sourceSpan.textContent = contribution.source;
            provenance.appendChild(sourceSpan);
        }
    }

    const bottom = el("div", "math-card-bottom");
    const titleSpan = el("span", "math-card-title");
    titleSpan.textContent = title;
    const arrow = svgEl("svg", {
        class: "math-card-arrow",
        viewBox: "0 0 16 16",
        width: "16",
        height: "16",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "aria-hidden": "true"
    });
    arrow.appendChild(svgEl("path", { d: "M3 8h10M9 4l4 4-4 4" }));
    bottom.append(titleSpan, arrow);

    if (provenance) {
        btn.append(top, body, provenance, bottom);
    } else {
        btn.append(top, body, bottom);
    }

    if (isLandmark) {
        if (onOpenLandmark) {
            btn.addEventListener("click", () => onOpenLandmark(contribution.landmarkKey, btn));
        }
    } else {
        if (onWarmFormula) {
            const warm = () => onWarmFormula(formulaId);
            btn.addEventListener("pointerover", warm, { passive: true });
            btn.addEventListener("focusin", warm);
        }
        if (onOpenFormula) {
            btn.addEventListener("click", () => onOpenFormula(formulaId, btn));
        }
    }

    return btn;
}

function drawConstellationConnectors(stageEl, hubFrameEl, svgElNode, nodes) {
    if (!stageEl || !hubFrameEl || !svgElNode) return;
    svgElNode.textContent = "";

    const stageRect = stageEl.getBoundingClientRect();
    const hubRect = hubFrameEl.getBoundingClientRect();
    if (stageRect.width < 10 || stageRect.height < 10 || hubRect.width < 10) return;

    const hubCx = hubRect.left - stageRect.left + hubRect.width / 2;
    const hubCy = hubRect.top - stageRect.top + hubRect.height / 2;
    const hubLeft = hubRect.left - stageRect.left;
    const hubRight = hubRect.right - stageRect.left;

    svgElNode.setAttribute("viewBox", `0 0 ${stageRect.width} ${stageRect.height}`);

    nodes.forEach((nodeBtn, idx) => {
        const nRect = nodeBtn.getBoundingClientRect();
        if (nRect.width < 10 || nRect.height < 10) return;

        const nodeCx = nRect.left - stageRect.left + nRect.width / 2;
        const nodeCy = nRect.top - stageRect.top + nRect.height / 2;

        // Vertical stack fallback (<860px): skip radial SVG lines so mobile tree handles layout cleanly
        if (Math.abs(nodeCx - hubCx) < 40) return;

        const isLeft = nodeCx < hubCx;
        const verticalBias = Math.max(-0.34, Math.min(0.34, (nodeCy - hubCy) / Math.max(stageRect.height, 1))) * hubRect.height;

        const startX = isLeft ? hubLeft - 2 : hubRight + 2;
        const startY = hubCy + verticalBias;
        const endX = isLeft ? (nRect.right - stageRect.left) + 2 : (nRect.left - stageRect.left) - 2;
        const endY = nodeCy;

        const dx = Math.abs(endX - startX);
        const ctrlOffset = Math.max(36, dx * 0.48);
        const cp1x = isLeft ? startX - ctrlOffset : startX + ctrlOffset;
        const cp1y = startY + (endY - startY) * 0.14;
        const cp2x = isLeft ? endX + ctrlOffset : endX - ctrlOffset;
        const cp2y = endY;

        const d = `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`;
        const path = svgEl("path", {
            class: "sci-link-path",
            d,
            "data-node-index": String(idx)
        });
        const startDot = svgEl("circle", {
            class: "sci-link-dot",
            cx: startX.toFixed(1),
            cy: startY.toFixed(1),
            r: "3.5",
            "data-node-index": String(idx)
        });
        const endDot = svgEl("circle", {
            class: "sci-link-dot",
            cx: endX.toFixed(1),
            cy: endY.toFixed(1),
            r: "3.5",
            "data-node-index": String(idx)
        });

        svgElNode.append(path, startDot, endDot);
    });
}

export function destroyConstellationObserver() {
    if (activeObserver) {
        activeObserver.disconnect();
        activeObserver = null;
    }
    activeStageEl = null;
    activeDrawFn = null;
}

export function redrawActiveConstellation() {
    if (activeDrawFn) {
        activeDrawFn();
    }
}

export function renderScientistDetail(detailEl, scientist, { onBack, onOpenFormula, onWarmFormula, onOpenLandmark }) {
    if (!detailEl || !scientist) return;
    destroyConstellationObserver();
    detailEl.textContent = "";
    if (scientist.accent) {
        detailEl.style.setProperty("--sci-accent", scientist.accent);
    }

    const header = el("div", "sci-detail-header");
    const backBtn = el("button", "sci-back-btn", {
        type: "button",
        id: "sci-detail-back-btn"
    });
    const backIcon = svgEl("svg", {
        viewBox: "0 0 24 24",
        width: "18",
        height: "18",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "aria-hidden": "true"
    });
    backIcon.appendChild(svgEl("path", { d: "M19 12H5M12 19l-7-7 7-7" }));
    const backLabel = el("span");
    backLabel.textContent = "Semua Ilmuwan";
    backBtn.append(backIcon, backLabel);
    backBtn.addEventListener("click", () => {
        if (onBack) onBack();
    });

    const metaWrap = el("div", "sci-detail-meta");
    const titleEl = el("h2", "sci-detail-name");
    titleEl.textContent = scientist.name;

    const badges = el("div", "sci-detail-badges");
    const yearsBadge = el("span", "sci-meta-pill");
    yearsBadge.textContent = scientist.years;
    const fieldBadge = el("span", "sci-meta-pill sci-meta-pill-accent");
    fieldBadge.textContent = scientist.field;
    const countBadge = el("span", "sci-meta-pill sci-meta-pill-count");
    countBadge.textContent = `${getScientistFormulaCount(scientist)} rumus`;
    badges.append(yearsBadge, fieldBadge, countBadge);

    const bioEl = el("p", "sci-detail-bio");
    bioEl.textContent = scientist.bio;

    metaWrap.append(titleEl, badges, bioEl);
    header.append(backBtn, metaWrap);
    detailEl.appendChild(header);

    const contributions = getScientistContributions(scientist);
    const layoutMode = contributions.length === 1 ? "single" : contributions.length === 2 ? "pair" : "radial";

    const stage = el("div", "sci-constellation-stage", {
        "data-layout": layoutMode,
        "data-formula-count": String(contributions.length)
    });

    const svgConnectors = svgEl("svg", {
        class: "sci-constellation-svg",
        "aria-hidden": "true"
    });
    stage.appendChild(svgConnectors);

    const hub = el("div", "sci-constellation-hub");
    const hubFrame = createPortraitFrame(scientist, "sci-hub-frame");
    const hubCaption = el("div", "sci-hub-caption");
    const hubName = el("span", "sci-hub-name");
    hubName.textContent = scientist.shortName || scientist.name;
    const hubYears = el("span", "sci-hub-years");
    hubYears.textContent = scientist.years;
    hubCaption.append(hubName, hubYears);
    hub.append(hubFrame, hubCaption);

    const nodeButtons = [];
    const createAndTrackNode = (contribution, index) => {
        const btn = buildFormulaNode(contribution, index, { onOpenFormula, onWarmFormula, onOpenLandmark });
        const toggleActive = (active) => {
            svgConnectors.querySelectorAll(`[data-node-index="${index}"]`).forEach((node) => {
                node.classList.toggle("is-active", active);
            });
        };
        btn.addEventListener("pointerenter", () => toggleActive(true));
        btn.addEventListener("pointerleave", () => toggleActive(false));
        btn.addEventListener("focus", () => toggleActive(true));
        btn.addEventListener("blur", () => toggleActive(false));
        nodeButtons.push(btn);
        return btn;
    };

    if (layoutMode === "single") {
        const rightWing = el("div", "sci-wing sci-wing-right");
        rightWing.appendChild(createAndTrackNode(contributions[0], 0));
        stage.append(hub, rightWing);
    } else if (layoutMode === "pair") {
        const leftWing = el("div", "sci-wing sci-wing-left");
        const rightWing = el("div", "sci-wing sci-wing-right");
        leftWing.appendChild(createAndTrackNode(contributions[0], 0));
        rightWing.appendChild(createAndTrackNode(contributions[1], 1));
        stage.append(leftWing, hub, rightWing);
    } else {
        const splitIdx = Math.ceil(contributions.length / 2);
        const leftWing = el("div", "sci-wing sci-wing-left");
        const rightWing = el("div", "sci-wing sci-wing-right");
        contributions.slice(0, splitIdx).forEach((c, i) => {
            leftWing.appendChild(createAndTrackNode(c, i));
        });
        contributions.slice(splitIdx).forEach((c, i) => {
            rightWing.appendChild(createAndTrackNode(c, splitIdx + i));
        });
        stage.append(leftWing, hub, rightWing);
    }

    detailEl.appendChild(stage);

    const draw = () => drawConstellationConnectors(stage, hubFrame, svgConnectors, nodeButtons);
    activeStageEl = stage;
    activeDrawFn = draw;

    const RO = typeof window !== "undefined" ? window.ResizeObserver : null;
    if (RO) {
        activeObserver = new RO(() => {
            if (activeStageEl === stage) draw();
        });
        activeObserver.observe(stage);
        activeObserver.observe(hubFrame);
    }

    if (!resizeBound && typeof window !== "undefined") {
        resizeBound = true;
        window.addEventListener("resize", () => {
            if (activeDrawFn) activeDrawFn();
        });
    }

    if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(draw);
    } else {
        draw();
    }
}
