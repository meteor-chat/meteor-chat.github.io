const ROOT_ID = "math-calc-form-39";
const SVG_NS = "http://www.w3.org/2000/svg";
const KEYS = ["n", "xbar", "ybar", "sxy", "sxx", "w1"];

let activeKey = null;
let pinned = false;

function getRoot() {
    return typeof document === "undefined" ? null : document.getElementById(ROOT_ID);
}

function keyOf(el) {
    for (const k of KEYS) {
        if (el.classList.contains(`src-${k}`)) return k;
    }
    return null;
}

function pillsOf(root, key) {
    return Array.from(root.querySelectorAll(`.mono-src.src-${key}`));
}

function pillFrom(target) {
    return target && target.closest ? target.closest(".mono-src") : null;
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

function drawLinks(root, key) {
    const layer = layerOf(root);
    layer.textContent = "";
    const pills = pillsOf(root, key);
    if (pills.length < 2) return;
    const rootRect = root.getBoundingClientRect();
    if (!rootRect || rootRect.width <= 0) return;
    layer.setAttribute("viewBox", `0 0 ${rootRect.width} ${rootRect.height}`);

    const origin = pills[0];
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

    const box = (el) => {
        const b = el.getBoundingClientRect();
        return {
            cx: b.left - rootRect.left + b.width * 0.5,
            t: b.top - rootRect.top,
            b: b.bottom - rootRect.top
        };
    };

    const a = box(origin);
    const seen = new Set([origin.closest(".mono-band")]);
    pills.slice(1).forEach((p) => {
        const band = p.closest(".mono-band");
        if (!band || seen.has(band)) return;
        seen.add(band);
        const d = box(p);
        const y1 = a.b + 3;
        const y2 = d.t - 4;
        const mid = (y1 + y2) * 0.5;
        const path = `M ${a.cx} ${y1} C ${a.cx} ${mid}, ${d.cx} ${mid}, ${d.cx} ${y2}`;
        layer.appendChild(makeSvg("path", { d: path, fill: "none", stroke: "var(--mono-bg)", "stroke-width": "5" }));
        layer.appendChild(
            makeSvg("path", {
                d: path,
                fill: "none",
                stroke: color,
                "stroke-width": "1.6",
                "marker-end": `url(#${markerId})`
            })
        );
    });
}

function clearActive(root) {
    activeKey = null;
    pinned = false;
    root.classList.remove("mono-linking");
    root.querySelectorAll(".mono-src.is-hot").forEach((el) => el.classList.remove("is-hot"));
    root.querySelectorAll(".mono-src[aria-pressed]").forEach((el) => el.setAttribute("aria-pressed", "false"));
    const layer = root.querySelector(".mono-link-layer");
    if (layer) layer.textContent = "";
}

function setActive(root, key, isPinned) {
    clearActive(root);
    activeKey = key;
    pinned = isPinned;
    root.classList.add("mono-linking");
    const pills = pillsOf(root, key);
    pills.forEach((el) => el.classList.add("is-hot"));
    if (pills[0] && pills[0].hasAttribute("aria-pressed")) {
        pills[0].setAttribute("aria-pressed", isPinned ? "true" : "false");
    }
    drawLinks(root, key);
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
        if (key) {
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
        const key = el ? keyOf(el) : null;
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
    KEYS.forEach((key) => {
        const origin = pillsOf(root, key)[0];
        if (!origin) return;
        origin.setAttribute("tabindex", "0");
        origin.setAttribute("role", "button");
        origin.setAttribute("aria-pressed", "false");
        origin.setAttribute("aria-label", `Tampilkan asal dan pemakaian angka ${origin.textContent.trim()}`);
    });
}

export function redrawSourceLinks() {
    const root = getRoot();
    if (root && activeKey) drawLinks(root, activeKey);
}
