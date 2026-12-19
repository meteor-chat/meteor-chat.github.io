import { CATALOG, HUBS } from "./catalog.js";

const RECENT_KEY = "meteor_recent_routes";
const MAX_RECENT = 3;

const SUB_ACTIONS = [
    { id: "doc-pdf", title: "PDF Studio: Merge & Split", href: "/doc?tab=pdf", badge: "Meteor Doc", keywords: ["merge", "split", "gabung", "pisah", "pdf"] },
    { id: "doc-compress", title: "Compress PDF / Photo to Target KB", href: "/doc?tab=compress", badge: "Meteor Doc", keywords: ["compress", "kompres", "kb", "200kb", "500kb", "cpns"] },
    { id: "doc-ktp", title: "Watermark KTP Anti-Pinjol", href: "/doc?tab=ktp", badge: "Meteor Doc", keywords: ["ktp", "watermark", "pinjol", "verifikasi", "nik"] },
    { id: "doc-sign", title: "e-Sign PDF Locally", href: "/doc?tab=sign", badge: "Meteor Doc", keywords: ["sign", "ttd", "tanda tangan", "signature", "esign"] },
    { id: "doc-pasfoto", title: "Pas Foto 3x4 / 4x6 & Print Sheet", href: "/doc?tab=pasfoto", badge: "Meteor Doc", keywords: ["pas foto", "pasfoto", "3x4", "4x6", "2x3", "4r", "a4"] },
    { id: "scan-stitch", title: "Stitch & Redact Screenshots", href: "/scan?tab=stitch", badge: "Meteor Scan", keywords: ["stitch", "jahit", "sensor", "redact", "bukti chat", "blur"] },
    { id: "dsa-search", title: "Pathfinding Arena (BFS, DFS, Dijkstra)", href: "/search", badge: "DSA", keywords: ["search", "pathfinding", "bfs", "dfs", "dijkstra", "maze"] },
    { id: "dsa-sort", title: "Sorting Visualizer (6 Algorithms)", href: "/sort", badge: "DSA", keywords: ["sort", "sorting", "quicksort", "mergesort", "bubble"] },
    { id: "think-daily", title: "Think Hub & Daily Cognitive Workout", href: "/think", badge: "Think", keywords: ["think hub", "latihan kognitif", "latihan harian"] },
    { id: "think-literacy", title: "Think Literacy: PISA Level 5", href: "/literacy", badge: "Think", keywords: ["pisa level 5", "fakta vs opini", "literasi kritis"] },
    { id: "think-radar", title: "Slop & Consensus Radar", href: "/radar", badge: "Think", keywords: ["radar konsensus", "ilusi konsensus", "ai slop"] },
    { id: "think-exo", title: "AI Exoskeleton: Think-First Audit", href: "/exoskeleton", badge: "Think", keywords: ["exoskeleton", "metakognisi", "audit jawaban"] }
];

const NAV_ACTIONS = [
    { id: "nav-home", title: "Home (Ask Meteor)", href: "/", badge: "Navigation", keywords: ["home", "beranda", "chat", "ai"] },
    ...Object.values(HUBS).map((h) => ({
        id: `nav-${h.id}`,
        title: `${h.title} Hub`,
        href: h.href,
        badge: "Hub",
        keywords: [h.id, h.title.toLowerCase(), h.tagline.toLowerCase()]
    })),
    { id: "nav-all", title: "All Features (21)", href: "/lab", badge: "Directory", keywords: ["all", "lab", "semua", "catalog"] }
];

export function getAllCommands() {
    const features = CATALOG.map((f) => ({
        id: f.id,
        title: f.title,
        href: f.href,
        badge: f.badge,
        summary: f.summary,
        keywords: [f.title, f.summary, ...f.keywords]
    }));
    return [...features, ...SUB_ACTIONS, ...NAV_ACTIONS];
}

export function matchCommands(query, limit = 8) {
    const commands = getAllCommands();
    const q = String(query || "").trim().toLowerCase();
    if (!q) return commands.slice(0, limit);
    const terms = q.split(/\s+/).filter(Boolean);
    const scored = [];
    for (const cmd of commands) {
        const titleLow = cmd.title.toLowerCase();
        const hay = `${titleLow} ${cmd.badge.toLowerCase()} ${cmd.keywords.join(" ").toLowerCase()}`;
        if (!terms.every((t) => hay.includes(t))) continue;
        let score = 1;
        if (titleLow.startsWith(q)) score += 10;
        else if (titleLow.includes(q)) score += 6;
        if (cmd.id === q) score += 8;
        scored.push({ cmd, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((s) => s.cmd);
}

function readRecent() {
    try {
        const raw = localStorage.getItem(RECENT_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
}

export function recordRecentRoute(href) {
    if (!href || typeof localStorage === "undefined") return;
    try {
        const clean = String(href);
        const prev = readRecent().filter((r) => r !== clean);
        localStorage.setItem(RECENT_KEY, JSON.stringify([clean, ...prev].slice(0, MAX_RECENT)));
    } catch {}
}

function injectStyles(doc) {
    if (doc.getElementById("meteor-cmdk-style")) return;
    const style = doc.createElement("style");
    style.id = "meteor-cmdk-style";
    style.textContent = [
        ".meteor-cmdk-backdrop{position:fixed;inset:0;background:rgba(0,0,0,0.82);z-index:9999;display:flex;align-items:flex-start;justify-content:center;padding:12vh 16px 24px;}",
        ".meteor-cmdk-backdrop.hidden{display:none!important;}",
        ".meteor-cmdk-box{width:100%;max-width:560px;background:#0b0b0b;border:1px solid #262626;border-radius:16px;box-shadow:0 24px 64px rgba(0,0,0,0.75);overflow:hidden;font-family:'Google Sans',system-ui,sans-serif;color:#f1f5f9;}",
        ".meteor-cmdk-head{display:flex;align-items:center;border-bottom:1px solid #222222;padding:6px 12px;gap:8px;}",
        ".meteor-cmdk-input{flex:1;min-height:44px;background:transparent;border:none;color:#f8fafc;font-family:inherit;font-size:15px;outline:none;}",
        ".meteor-cmdk-input::placeholder{color:#64748b;}",
        ".meteor-cmdk-esc{font-family:'Roboto Mono',monospace;font-size:11px;color:#94a3b8;background:#161616;border:1px solid #2a2a2a;padding:4px 8px;border-radius:6px;cursor:pointer;}",
        ".meteor-cmdk-list{max-height:360px;overflow-y:auto;padding:8px;display:flex;flex-direction:column;gap:4px;}",
        ".meteor-cmdk-item{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:44px;padding:10px 12px;border-radius:10px;border:1px solid transparent;background:transparent;color:#e2e8f0;text-align:left;font-family:inherit;font-size:13.5px;cursor:pointer;text-decoration:none;}",
        ".meteor-cmdk-item:hover,.meteor-cmdk-item.active{background:rgba(56,189,248,0.14);border-color:rgba(56,189,248,0.38);color:#fff;}",
        ".meteor-cmdk-badge{font-size:11px;font-weight:500;color:#7dd3fc;background:rgba(56,189,248,0.12);padding:3px 8px;border-radius:6px;white-space:nowrap;}",
        ".meteor-cmdk-empty{padding:20px;text-align:center;color:#64748b;font-size:13px;}"
    ].join("");
    doc.head.appendChild(style);
}

export function setupCommandPalette(doc = document) {
    if (!doc?.body || doc.getElementById("meteor-cmdk-backdrop")) return null;
    injectStyles(doc);

    const path = `${window.location?.pathname || "/"}${window.location?.search || ""}`;
    if (path !== "/") recordRecentRoute(path);

    const backdrop = doc.createElement("div");
    backdrop.id = "meteor-cmdk-backdrop";
    backdrop.className = "meteor-cmdk-backdrop hidden";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-label", "Quick command palette");

    const box = doc.createElement("div");
    box.className = "meteor-cmdk-box";

    const head = doc.createElement("div");
    head.className = "meteor-cmdk-head";
    const input = doc.createElement("input");
    input.type = "search";
    input.className = "meteor-cmdk-input";
    input.placeholder = "Jump to any Meteor tool, lab, or action…";
    input.setAttribute("aria-label", "Jump to any Meteor tool");
    const escBtn = doc.createElement("button");
    escBtn.type = "button";
    escBtn.className = "meteor-cmdk-esc";
    escBtn.textContent = "ESC";
    head.append(input, escBtn);

    const list = doc.createElement("div");
    list.className = "meteor-cmdk-list";
    box.append(head, list);
    backdrop.appendChild(box);
    doc.body.appendChild(backdrop);

    let activeIdx = 0;
    let currentItems = [];

    function renderItems() {
        const q = input.value.trim();
        if (!q) {
            const recentHrefs = readRecent();
            const all = getAllCommands();
            const recentCmds = recentHrefs.map((h) => all.find((c) => c.href === h)).filter(Boolean);
            const rest = all.filter((c) => !recentCmds.includes(c));
            currentItems = [...recentCmds, ...rest].slice(0, 8);
        } else {
            currentItems = matchCommands(q, 8);
        }
        activeIdx = Math.min(activeIdx, Math.max(0, currentItems.length - 1));
        list.textContent = "";
        if (currentItems.length === 0) {
            const empty = doc.createElement("div");
            empty.className = "meteor-cmdk-empty";
            empty.textContent = "No matching Meteor tool found.";
            list.appendChild(empty);
            return;
        }
        currentItems.forEach((item, idx) => {
            const row = doc.createElement("a");
            row.href = item.href;
            row.className = `meteor-cmdk-item${idx === activeIdx ? " active" : ""}`;
            const title = doc.createElement("span");
            title.textContent = item.title;
            const badge = doc.createElement("span");
            badge.className = "meteor-cmdk-badge";
            badge.textContent = item.badge;
            row.append(title, badge);
            row.addEventListener("click", () => recordRecentRoute(item.href));
            list.appendChild(row);
        });
    }

    function open() {
        backdrop.classList.remove("hidden");
        activeIdx = 0;
        renderItems();
        input.focus();
        input.select();
    }

    function close() {
        backdrop.classList.add("hidden");
        input.value = "";
    }

    input.addEventListener("input", () => {
        activeIdx = 0;
        renderItems();
    });

    input.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            if (currentItems.length > 0) {
                activeIdx = (activeIdx + 1) % currentItems.length;
                renderItems();
            }
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            if (currentItems.length > 0) {
                activeIdx = (activeIdx - 1 + currentItems.length) % currentItems.length;
                renderItems();
            }
        } else if (e.key === "Enter" && currentItems[activeIdx]) {
            e.preventDefault();
            const target = currentItems[activeIdx].href;
            recordRecentRoute(target);
            window.location.href = target;
        } else if (e.key === "Escape") {
            e.preventDefault();
            close();
        }
    });

    escBtn.addEventListener("click", close);
    backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) close();
    });

    doc.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
            e.preventDefault();
            if (backdrop.classList.contains("hidden")) open();
            else close();
        }
    });

    return { open, close };
}
