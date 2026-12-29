const ROOT_ID = "math-calc-form-39";
const SVG_NS = "http://www.w3.org/2000/svg";
const TRACK = ".mono-src, .mono-src-cell";
const ROW_KEY = /^(x|y|dx|dy|p|q|yh|r|s|a)\d+$/;

const rowKeys = new WeakMap();

let activeKey = null;
let pinned = false;
let fxSel = new Set();
let hoverFormula = null;

function getRoot(id = ROOT_ID) {
    return typeof document === "undefined" ? null : document.getElementById(id);
}

function showsAll(root) {
    return root.dataset.linksAll === "1";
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

function arcPath(a, d, lift, up) {
    const sy = up ? a.t - 2 : a.b + 2;
    const ey = up ? d.t - 4 : d.b + 4;
    const cy = up ? Math.min(sy, ey) - lift : Math.max(sy, ey) + lift;
    return `M ${a.cx} ${sy} C ${a.cx} ${cy}, ${d.cx} ${cy}, ${d.cx} ${ey}`;
}

function routePath(a, d, side, curve = null) {
    if (curve && side === 0 && Math.abs(a.cy - d.cy) < 14) return arcPath(a, d, curve.lift, curve.up);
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

function sidePath(a, d) {
    const dir = d.cx >= a.cx ? 1 : -1;
    const ex = dir > 0 ? d.l - 4 : d.r + 4;
    return `M ${a.cx} ${a.b + 2} C ${a.cx + dir * 24} ${a.b + 18}, ${ex - dir * 40} ${d.cy}, ${ex} ${d.cy}`;
}

function addMarker(layer, name, color) {
    const markerId = `${layer.parentNode.id}-${name}`;
    const defs = makeSvg("defs", {});
    const marker = makeSvg("marker", {
        id: markerId,
        markerUnits: "userSpaceOnUse",
        markerWidth: "9",
        markerHeight: "9",
        refX: "7",
        refY: "4.5",
        orient: "auto"
    });
    marker.appendChild(makeSvg("polygon", { points: "0 0.5, 8 4.5, 0 8.5", fill: color }));
    defs.appendChild(marker);
    layer.appendChild(defs);
    return markerId;
}

function appendArrow(layer, d, color, markerId) {
    layer.appendChild(
        makeSvg("path", {
            d,
            fill: "none",
            stroke: color,
            "stroke-width": "1.1",
            opacity: "0.5",
            "marker-end": `url(#${markerId})`
        })
    );
}

function fxIdOf(el) {
    for (const c of el.classList) {
        if (c.startsWith("fx-") && c.length > 3) return c.slice(3);
    }
    return null;
}

function fxNodes(root, id) {
    return Array.from(root.querySelectorAll(`.fx-${id}`)).filter((el) => el.matches(".mono-fx"));
}

function fxTargets(root, id) {
    const elements = fxNodes(root, id);
    const keys = new Set();
    elements.forEach((el) => {
        el.classList.forEach((c) => {
            if (c.startsWith("to-") && c.length > 3) keys.add(c.slice(3));
        });
    });
    const out = [];
    keys.forEach((key) => {
        const target = key.startsWith("an-") ? root.querySelector(`.${key}`) : nodesOf(root, key)[0];
        if (!target || out.includes(target)) return;
        if (elements.some((el) => el === target || el.contains(target) || target.contains(el))) return;
        out.push(target);
    });
    return out;
}

function drawFx(layer, root, rootRect, id) {
    const elements = fxNodes(root, id);
    const targets = fxTargets(root, id);
    if (!elements.length || !targets.length) return;
    const color = window.getComputedStyle(root).getPropertyValue("--mono-accent").trim() || "currentColor";
    const markerId = addMarker(layer, `mono-link-head-fx-${id}`, color);
    const a = rectOf(elements[0], rootRect);
    const head = elements[0].closest("thead");
    const headTable = head ? head.closest("table") : null;
    let arcs = 0;
    targets.forEach((target) => {
        const d = rectOf(target, rootRect);
        let path;
        if (headTable && target.closest("table") === headTable && Math.abs(a.cy - d.cy) >= 14) {
            path = sidePath(a, d);
        } else {
            const curve = elements[0].closest("table") && target.closest("table") ? { lift: Math.min(26, 14 + 6 * arcs), up: true } : null;
            if (curve) arcs += 1;
            path = routePath(a, d, 0, curve);
        }
        appendArrow(layer, path, color, markerId);
    });
}

function viaOf(root, el) {
    if (!el) return null;
    for (const c of el.classList) {
        if (c.startsWith("via-") && c.length > 4) return root.querySelector(`.${c.slice(4)}`);
    }
    return null;
}

function argPairs(root) {
    const out = [];
    root.querySelectorAll(".mono-arg").forEach((result) => {
        result.classList.forEach((c) => {
            if (!c.startsWith("arg-")) return;
            const source = root.querySelector(`.${c.slice(4)}`);
            const pill = source && (source.matches(TRACK) ? source : source.querySelector(TRACK));
            if (pill) out.push({ source, result, from: keyOf(pill), to: keyOf(result) });
        });
    });
    return out;
}

function drawKey(layer, root, rootRect, key, all) {
    const nodes = nodesOf(root, key);
    const via = viaOf(root, nodes[0]);
    const pairs = all.filter((p) => p.from === key || (p.to === key && key === activeKey));
    if (!nodes.length || (nodes.length < 2 && !via && !pairs.length)) return;
    const origin = nodes[0];
    const color = window.getComputedStyle(origin).getPropertyValue("--c").trim() || "currentColor";
    const markerId = addMarker(layer, `mono-link-head-${key}`, color);

    const a = rectOf(origin, rootRect);
    let side = 0;
    if (origin.classList.contains("mono-src-cell")) side = key.charAt(0) === "x" || /^kna\d+$/.test(key) ? -1 : 1;
    const inTable = (el) => Boolean(el.closest("table"));
    let arcs = 0;
    const routes = nodes.slice(1).map((node) => {
        const curve = inTable(origin) && inTable(node) ? { lift: Math.min(26, 14 + 6 * arcs), up: true } : null;
        if (curve) arcs += 1;
        return routePath(a, rectOf(node, rootRect), side, curve);
    });
    if (via) {
        const curve = inTable(origin) && inTable(via) ? { lift: 14, up: false } : null;
        routes.push(routePath(rectOf(via, rootRect), a, 0, curve));
    }
    pairs.forEach(({ source, result, to }) => {
        const own = to === key;
        routes.push(routePath(rectOf(own ? result : source, rootRect), rectOf(own ? source : result, rootRect), 0));
    });
    routes.forEach((path) => appendArrow(layer, path, color, markerId));
}

function paint(root) {
    const layer = layerOf(root);
    layer.textContent = "";
    const showAll = showsAll(root);
    if (!showAll && !activeKey && !fxSel.size) return;
    const rootRect = root.getBoundingClientRect();
    if (!rootRect || rootRect.width <= 0) return;
    layer.setAttribute("viewBox", `0 0 ${rootRect.width} ${rootRect.height}`);
    const pairs = argPairs(root);
    if (showAll) {
        allKeys(root)
            .filter((k) => k !== activeKey)
            .forEach((k) => drawKey(layer, root, rootRect, k, pairs));
    }
    if (activeKey) drawKey(layer, root, rootRect, activeKey, pairs);
    fxSel.forEach((id) => drawFx(layer, root, rootRect, id));
}

function feedNodes(root, key) {
    const out = new Set();
    nodesOf(root, key).forEach((el) => {
        el.classList.forEach((c) => {
            if (!c.startsWith("from-")) return;
            const source = nodesOf(root, c.slice(5))[0];
            if (source) out.add(source);
        });
    });
    root.querySelectorAll(`.from-${key}`).forEach((el) => out.add(el));
    return out;
}

function viaNodes(root, key) {
    const out = new Set();
    nodesOf(root, key).forEach((el) => {
        const via = viaOf(root, el);
        if (via) out.add(via);
    });
    return out;
}

function clearActive(root) {
    activeKey = null;
    fxSel = new Set();
    pinned = false;
    hoverFormula = null;
    root.classList.remove("mono-linking");
    root.querySelectorAll(".is-hot, .is-feed, .is-fxt, .is-via").forEach((el) => el.classList.remove("is-hot", "is-feed", "is-fxt", "is-via"));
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
    viaNodes(root, key).forEach((el) => el.classList.add("is-via"));
    argPairs(root).filter((p) => p.from === key || p.to === key).forEach(({ source, result }) => {
        [source, result].forEach((el) => {
            const pill = el.matches(TRACK) ? el : el.querySelector(TRACK);
            if (pill && !pill.classList.contains("is-hot")) pill.classList.add("is-feed");
        });
    });
    if (nodes[0] && nodes[0].hasAttribute("aria-pressed")) {
        nodes[0].setAttribute("aria-pressed", isPinned ? "true" : "false");
    }
    paint(root);
}

function formulaOf(root, id) {
    const el = fxNodes(root, id)[0];
    if (!el) return id;
    for (const c of el.classList) {
        if (c.startsWith("in-") && c.length > 3) return c.slice(3);
    }
    return id;
}

function isGroup(root, id) {
    return fxNodes(root, id).some((el) => el.classList.contains("fx-group"));
}

function membersOf(root, groupId) {
    const ids = new Set();
    root.querySelectorAll(`.in-${groupId}`).forEach((el) => {
        const id = fxIdOf(el);
        if (id) ids.add(id);
    });
    return Array.from(ids);
}

function hoverIdOf(root, target) {
    const fx = target && target.closest ? target.closest(".mono-fx") : null;
    return fx ? fxIdOf(fx) : null;
}

function previewFx(root, formula) {
    const sel = new Set([formula]);
    if (isGroup(root, formula)) membersOf(root, formula).forEach((m) => sel.add(m));
    applyFx(root, sel, false);
    hoverFormula = formula;
}

function applyFx(root, selection, keep = true) {
    clearActive(root);
    if (!selection.size) return;
    fxSel = selection;
    pinned = keep;
    root.classList.add("mono-linking");
    selection.forEach((id) => {
        fxNodes(root, id).forEach((el) => el.classList.add("is-hot"));
        fxTargets(root, id).forEach((el) => el.classList.add("is-fxt"));
    });
    paint(root);
}

function toggleFx(root, id) {
    const formula = formulaOf(root, id);
    const next = new Set(pinned ? fxSel : []);
    if (Array.from(next).some((sid) => formulaOf(root, sid) !== formula)) next.clear();
    if (isGroup(root, id)) {
        const members = membersOf(root, id);
        const all = members.length > 0 && members.every((m) => next.has(m));
        members.forEach((m) => (all ? next.delete(m) : next.add(m)));
    } else if (next.has(id)) {
        next.delete(id);
    } else {
        next.add(id);
    }
    if (isGroup(root, formula)) {
        const members = membersOf(root, formula);
        if (members.length > 0 && members.every((m) => next.has(m))) next.add(formula);
        else next.delete(formula);
    }
    applyFx(root, next);
}

function toggle(root, key) {
    if (pinned && activeKey === key) {
        clearActive(root);
        return;
    }
    setActive(root, key, true);
}

export function bindSourceLinks(root, rowKey = ROW_KEY) {
    if (!root || root.dataset.linksBound === "1") return;
    root.dataset.linksBound = "1";
    rowKeys.set(root, rowKey);

    root.addEventListener("mouseover", (e) => {
        if (pinned) return;
        const el = pillFrom(e.target);
        if (el) {
            const key = keyOf(el);
            if (key && key !== activeKey) setActive(root, key, false);
            return;
        }
        const formula = hoverIdOf(root, e.target);
        if (formula && formula !== hoverFormula) previewFx(root, formula);
    });

    root.addEventListener("mouseout", (e) => {
        if (pinned) return;
        const el = pillFrom(e.target);
        if (el) {
            const to = pillFrom(e.relatedTarget);
            if (to && keyOf(to) === activeKey) return;
            clearActive(root);
            return;
        }
        if (hoverFormula && hoverIdOf(root, e.relatedTarget) !== hoverFormula) clearActive(root);
    });

    root.addEventListener("click", (e) => {
        const el = pillFrom(e.target);
        const key = el ? keyOf(el) : null;
        if (key && el.classList.contains("mono-src")) {
            toggle(root, key);
            return;
        }
        const fx = e.target && e.target.closest ? e.target.closest(".mono-fx") : null;
        const id = fx ? fxIdOf(fx) : null;
        if (id) {
            toggleFx(root, id);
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
        if (key) {
            e.preventDefault();
            toggle(root, key);
            return;
        }
        const fx = e.target && e.target.closest ? e.target.closest(".mono-fx") : null;
        const id = fx ? fxIdOf(fx) : null;
        if (!id) return;
        e.preventDefault();
        toggleFx(root, id);
    });
}

export function resetSourceLinks(id) {
    const root = getRoot(id);
    if (!root) return;
    clearActive(root);
    root.querySelectorAll(".mono-src[tabindex]").forEach((el) => {
        el.removeAttribute("tabindex");
        el.removeAttribute("role");
        el.removeAttribute("aria-pressed");
        el.removeAttribute("aria-label");
    });
    root.querySelectorAll(".mono-fx[tabindex]").forEach((el) => {
        el.removeAttribute("tabindex");
        el.removeAttribute("role");
        el.removeAttribute("aria-label");
    });
    const fxSeen = new Set();
    root.querySelectorAll(".mono-fx").forEach((el) => {
        const id = fxIdOf(el);
        if (!id || fxSeen.has(id)) return;
        fxSeen.add(id);
        if (el.closest("table")) return;
        el.setAttribute("tabindex", "0");
        el.setAttribute("role", "button");
        el.setAttribute("aria-label", "Tampilkan angka yang masuk ke rumus ini");
    });
    allKeys(root).forEach((key) => {
        if ((rowKeys.get(root) || ROW_KEY).test(key)) return;
        const origin = nodesOf(root, key).find((el) => el.classList.contains("mono-src"));
        if (!origin) return;
        origin.setAttribute("tabindex", "0");
        origin.setAttribute("role", "button");
        origin.setAttribute("aria-pressed", "false");
        origin.setAttribute("aria-label", `Tampilkan asal dan pemakaian angka ${origin.textContent.trim()}`);
    });
}

export function redrawSourceLinks(id) {
    const root = getRoot(id);
    if (root) paint(root);
}

export function setShowAllLinks(on, id) {
    const root = getRoot(id);
    if (!root) return;
    root.dataset.linksAll = on ? "1" : "0";
    paint(root);
}

export function isShowAllLinks(id) {
    const root = getRoot(id);
    return Boolean(root) && showsAll(root);
}
