const ROOT_ID = "math-calc-form-39";
const SVG_NS = "http://www.w3.org/2000/svg";
const TRACK = ".mono-src, .mono-src-cell";
const ROW_KEY = /^(x|y|dx|dy|p|q|yh|r|s|a)\d+$/;

let activeKey = null;
let pinned = false;
let showAll = false;

function getRoot() {
    return typeof document === "undefined" ? null : document.getElementById(ROOT_ID);
}

function keyOf(el) {
    for (const c of el.classList) {
        if (c.startsWith("src-") && c.length > 4) return c.slice(4);
    }
    return null;
}

function nodesOf(root, key) {
    return Array.from(root.querySelectorAll(`.src-${key}`)).filter((el) => el.matches(TRACK));
}

function allKeys(root) {
    const keys = new Set();
    root.querySelectorAll(TRACK).forEach((el) => {
        const key = keyOf(el);
        if (key) keys.add(key);
    });
    return Array.from(keys);
}

function pillFrom(target) {
    return target && target.closest ? target.closest(TRACK) : null;
}

function layerOf(root) {
    let layer = root.querySelector(".mono-link-layer");
    if (!layer) {
        layer = document.createElementNS(SVG_NS, "svg");
        layer.setAttribute("class", "mono-link-layer");
        layer.setAttribute("aria-hidden", "true");
        root.appendChild(layer);
    }
    return layer;
}

function makeSvg(name, attrs) {
    const el = document.createElementNS(SVG_NS, name);
    Object.keys(attrs).forEach((k) => el.setAttribute(k, attrs[k]));
    return el;
}

function rectOf(el, rootRect) {
    const b = el.getBoundingClientRect();
    const l = b.left - rootRect.left;
    const t = b.top - rootRect.top;
    return { l, t, r: l + b.width, b: t + b.height, cx: l + b.width * 0.5, cy: t + b.height * 0.5 };
}

function routePath(a, d, side) {
    if (side !== 0) {
        const sx = side < 0 ? a.l - 2 : a.r + 2;
        const ex = d.cx;
        const ey = d.t >= a.cy ? d.t - 4 : d.b + 4;
        const out = sx + side * 56;
        return `M ${sx} ${a.cy} C ${out} ${a.cy}, ${ex} ${(a.cy + ey) * 0.5}, ${ex} ${ey}`;
    }
    if (Math.abs(a.cy - d.cy) < 14) {
        const right = d.cx >= a.cx;
        const sx = right ? a.r + 2 : a.l - 2;
        const ex = right ? d.l - 4 : d.r + 4;
        const mid = (sx + ex) * 0.5;
        return `M ${sx} ${a.cy} C ${mid} ${a.cy}, ${mid} ${d.cy}, ${ex} ${d.cy}`;
    }
    const down = d.cy > a.cy;
    const sy = down ? a.b + 3 : a.t - 3;
    const ey = down ? d.t - 4 : d.b + 4;
    const mid = (sy + ey) * 0.5;
    return `M ${a.cx} ${sy} C ${a.cx} ${mid}, ${d.cx} ${mid}, ${d.cx} ${ey}`;
}

function drawKey(layer, root, rootRect, key, strong) {
    const nodes = nodesOf(root, key);
    if (nodes.length < 2) return;
    const origin = nodes[0];
    const color = window.getComputedStyle(origin).getPropertyValue("--c").trim() || "currentColor";
    const markerId = `mono-link-head-${key}`;
    const defs = makeSvg("defs", {});
    const marker = makeSvg("marker", {
        id: markerId,
        markerWidth: "7",
        markerHeight: "7",
        refX: "5.5",
        refY: "3.5",
        orient: "auto"
    });
    marker.appendChild(makeSvg("polygon", { points: "0 0, 7 3.5, 0 7", fill: color }));
    defs.appendChild(marker);
    layer.appendChild(defs);

    const a = rectOf(origin, rootRect);
    let side = 0;
    if (origin.classList.contains("mono-src-cell")) side = key.charAt(0) === "x" ? -1 : 1;
    nodes.slice(1).forEach((node) => {
        const path = routePath(a, rectOf(node, rootRect), side);
        if (strong) {
            layer.appendChild(makeSvg("path", { d: path, fill: "none", stroke: "var(--mono-bg)", "stroke-width": "5" }));
        }
        layer.appendChild(
            makeSvg("path", {
                d: path,
                fill: "none",
                stroke: color,
                "stroke-width": strong ? "1.8" : "1.1",
                opacity: strong ? "1" : "0.5",
                "marker-end": `url(#${markerId})`
            })
        );
    });
}

function paint(root) {
    const layer = layerOf(root);
    layer.textContent = "";
    if (!showAll && !activeKey) return;
    const rootRect = root.getBoundingClientRect();
    if (!rootRect || rootRect.width <= 0) return;
    layer.setAttribute("viewBox", `0 0 ${rootRect.width} ${rootRect.height}`);
    if (showAll) {
        allKeys(root)
            .filter((k) => k !== activeKey)
            .forEach((k) => drawKey(layer, root, rootRect, k, false));
    }
    if (activeKey) drawKey(layer, root, rootRect, activeKey, true);
}

function feedNodes(root, key) {
    const out = new Set();
    nodesOf(root, key).forEach((el) => {
        el.classList.forEach((c) => {
            if (c.startsWith("from-")) nodesOf(root, c.slice(5)).forEach((n) => out.add(n));
        });
    });
    root.querySelectorAll(`.from-${key}`).forEach((el) => out.add(el));
    return out;
}

function clearActive(root) {
    activeKey = null;
    pinned = false;
    root.classList.remove("mono-linking");
    root.querySelectorAll(".is-hot, .is-feed").forEach((el) => el.classList.remove("is-hot", "is-feed"));
    root.querySelectorAll(".mono-src[aria-pressed]").forEach((el) => el.setAttribute("aria-pressed", "false"));
    paint(root);
}

function setActive(root, key, isPinned) {
    clearActive(root);
    activeKey = key;
    pinned = isPinned;
    root.classList.add("mono-linking");
    const nodes = nodesOf(root, key);
    nodes.forEach((el) => el.classList.add("is-hot"));
    feedNodes(root, key).forEach((el) => el.classList.add("is-feed"));
    if (nodes[0] && nodes[0].hasAttribute("aria-pressed")) {
        nodes[0].setAttribute("aria-pressed", isPinned ? "true" : "false");
    }
    paint(root);
}

function toggle(root, key) {
    if (pinned && activeKey === key) {
        clearActive(root);
        return;
    }
    setActive(root, key, true);
}

export function bindSourceLinks(root) {
    if (!root || root.dataset.linksBound === "1") return;
    root.dataset.linksBound = "1";

    root.addEventListener("mouseover", (e) => {
        const el = pillFrom(e.target);
        if (!el || pinned) return;
        const key = keyOf(el);
        if (key && key !== activeKey) setActive(root, key, false);
    });

    root.addEventListener("mouseout", (e) => {
        const el = pillFrom(e.target);
        if (!el || pinned) return;
        const to = pillFrom(e.relatedTarget);
        if (to && keyOf(to) === activeKey) return;
        clearActive(root);
    });

    root.addEventListener("click", (e) => {
        const el = pillFrom(e.target);
        const key = el ? keyOf(el) : null;
        if (key && el.classList.contains("mono-src")) {
            toggle(root, key);
        } else if (pinned) {
            clearActive(root);
        }
    });

    root.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            clearActive(root);
            return;
        }
        if (e.key !== "Enter" && e.key !== " ") return;
        const el = pillFrom(e.target);
        const key = el && el.classList.contains("mono-src") ? keyOf(el) : null;
        if (!key) return;
        e.preventDefault();
        toggle(root, key);
    });
}

export function resetSourceLinks() {
    const root = getRoot();
    if (!root) return;
    clearActive(root);
    root.querySelectorAll(".mono-src[tabindex]").forEach((el) => {
        el.removeAttribute("tabindex");
        el.removeAttribute("role");
        el.removeAttribute("aria-pressed");
        el.removeAttribute("aria-label");
    });
    allKeys(root).forEach((key) => {
        if (ROW_KEY.test(key)) return;
        const origin = nodesOf(root, key).find((el) => el.classList.contains("mono-src"));
        if (!origin) return;
        origin.setAttribute("tabindex", "0");
        origin.setAttribute("role", "button");
        origin.setAttribute("aria-pressed", "false");
        origin.setAttribute("aria-label", `Tampilkan asal dan pemakaian angka ${origin.textContent.trim()}`);
    });
}

export function redrawSourceLinks() {
    const root = getRoot();
    if (root) paint(root);
}

export function setShowAllLinks(on) {
    showAll = Boolean(on);
    redrawSourceLinks();
}

export function isShowAllLinks() {
    return showAll;
}
