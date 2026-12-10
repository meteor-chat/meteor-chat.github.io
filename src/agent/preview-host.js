import { PREVIEW_SOURCE, injectPreviewRuntime } from "./preview-runtime.js";

const MAX_ITEMS = 10;
const MAX_TEXT = 300;
const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

const text = (value, max = MAX_TEXT) => String(value ?? "").slice(0, max);
const count = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
};
const list = (value, map) => (Array.isArray(value) ? value : []).slice(0, MAX_ITEMS).map(map);

export function sanitizeReport(raw) {
    const r = raw && typeof raw === "object" ? raw : {};
    const errors = list(r.errors, (e) => ({ message: text(e?.message), source: text(e?.source, 200), line: Number.isInteger(e?.line) ? e.line : null }));
    const failedResources = list(r.failedResources, (s) => text(s));
    const blockedNavigations = list(r.blockedNavigations, (s) => text(s));
    const blank = Boolean(r.blank);
    return {
        ok: !blank && errors.length === 0 && failedResources.length === 0,
        blank,
        title: text(r.title, 200),
        textChars: count(r.textChars),
        visibleTextChars: count(r.visibleTextChars),
        visibleMedia: count(r.visibleMedia),
        errors,
        failedResources,
        blockedNavigations,
        timedOut: false
    };
}

function timeoutReport() {
    return { ...sanitizeReport({}), ok: false, timedOut: true };
}

export function openExternalLink(win, href) {
    let url;
    try {
        url = new URL(String(href));
    } catch {
        return false;
    }
    if (!SAFE_PROTOCOLS.has(url.protocol)) return false;
    win.open(url.href, "_blank", "noopener,noreferrer");
    return true;
}

export function previewSummary(report, missing = []) {
    const parts = ["preview"];
    if (!report || report.timedOut) parts.push("belum ada laporan");
    else if (report.blank) parts.push("kosong");
    else {
        const n = (report.errors?.length || 0) + (report.failedResources?.length || 0);
        if (n > 0) parts.push(`${n} error`);
    }
    const names = (Array.isArray(missing) ? missing : []).slice(0, 3).map((m) => text(m, 80));
    if (names.length > 0) parts.push(`${names.join(", ")} tidak ditemukan`);
    if (report?.php) parts.push("PHP tidak dijalankan");
    return parts.join(" · ");
}

function defaultToken() {
    return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function freshFrame(old) {
    if (typeof old?.cloneNode !== "function" || !old.parentNode) return old;
    const next = old.cloneNode(false);
    next.removeAttribute("srcdoc");
    old.replaceWith(next);
    return next;
}

export function formNotice(action) {
    const target = text(action, 80);
    if (!target) return "form tidak dikirim di preview";
    if (/\.php(?:[?#]|$)/i.test(target)) return `form ke ${target} butuh server PHP`;
    return `form ke ${target} tidak dikirim di preview`;
}

export function createPreviewHost({ frame: initialFrame, win = window, timeoutMs = 5000, reportDelayMs = 1000, onNavigate = null, onReport = null, onFormBlocked = null, newToken = defaultToken } = {}) {
    let frame = initialFrame;
    let current = null;

    const finish = (state, report) => {
        if (state.done) return;
        state.done = true;
        clearTimeout(state.timer);
        const full = { ...report, path: state.path, missing: state.missing, php: state.php };
        if (state === current) onReport?.(full);
        for (const resolve of state.resolvers) resolve(full);
    };

    win.addEventListener("message", (event) => {
        if (!current || event.source !== frame.contentWindow) return;
        const data = event.data;
        if (!data || typeof data !== "object" || data.source !== PREVIEW_SOURCE || data.token !== current.token) return;
        if (data.type === "report") finish(current, sanitizeReport(data.report));
        else if (data.type === "navigate" && typeof data.href === "string") onNavigate?.(data.href.slice(0, 500), current.path);
        else if (data.type === "external" && typeof data.href === "string") openExternalLink(win, data.href);
        else if (data.type === "form") onFormBlocked?.(text(data.action, 200), current.path);
    });

    return {
        render(doc, { initialHash = "" } = {}) {
            const prev = current;
            const state = { token: newToken(), path: doc.path, php: Boolean(doc.php), missing: Array.isArray(doc.missing) ? doc.missing.slice(0, MAX_ITEMS) : [], done: false, resolvers: [], timer: null };
            current = state;
            if (prev && !prev.done) {
                if (prev.path === state.path) {
                    prev.done = true;
                    clearTimeout(prev.timer);
                    state.resolvers.push(...prev.resolvers);
                } else {
                    finish(prev, timeoutReport());
                }
            }
            const promise = new Promise((resolve) => state.resolvers.push(resolve));
            state.timer = setTimeout(() => finish(state, timeoutReport()), timeoutMs);
            frame = freshFrame(frame);
            frame.srcdoc = injectPreviewRuntime(doc.html, { token: state.token, initialHash, reportDelayMs });
            return promise;
        },
        currentPath() {
            return current?.path || null;
        },
        element() {
            return frame;
        }
    };
}
