export const PREVIEW_SOURCE = "meteor-preview";
export const PREVIEW_CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none';";

export function previewRuntime(win, config) {
    const doc = win.document;
    try {
        doc.currentScript?.remove();
    } catch {}
    const parentPost = win.parent && typeof win.parent.postMessage === "function"
        ? win.parent.postMessage.bind(win.parent)
        : null;
    const errors = [];
    const failed = [];
    const blocked = [];
    const MAX = 20;
    let timer = null;

    const post = (type, extra) => {
        if (!parentPost) return null;
        try {
            parentPost({ source: config.source, token: config.token, type, ...extra }, "*");
        } catch (err) {
            return err;
        }
        return null;
    };

    const memoryStorage = () => {
        const data = new Map();
        return {
            get length() {
                return data.size;
            },
            key: (i) => [...data.keys()][i] ?? null,
            getItem: (k) => (data.has(String(k)) ? data.get(String(k)) : null),
            setItem: (k, v) => {
                data.set(String(k), String(v));
            },
            removeItem: (k) => {
                data.delete(String(k));
            },
            clear: () => {
                data.clear();
            }
        };
    };

    for (const name of ["localStorage", "sessionStorage"]) {
        let works = false;
        try {
            const s = win[name];
            works = Boolean(s) && typeof s.getItem === "function";
        } catch {
            works = false;
        }
        if (!works) {
            try {
                Object.defineProperty(win, name, { configurable: true, value: memoryStorage() });
            } catch {
                works = false;
            }
        }
    }

    const onError = (e) => {
        const target = e.target;
        if (target && target !== win && typeof target.getAttribute === "function") {
            const ref = target.getAttribute("src") || target.getAttribute("href") || target.tagName;
            if (failed.length < MAX) failed.push(String(ref).slice(0, 300));
            return;
        }
        if (errors.length < MAX) {
            errors.push({ message: String(e.message || "Script error").slice(0, 300), source: String(e.filename || "").slice(0, 200), line: Number.isInteger(e.lineno) ? e.lineno : null });
        }
    };

    const onRejection = (e) => {
        const reason = e.reason;
        if (errors.length < MAX) {
            errors.push({ message: String((reason && reason.message) || reason || "Unhandled rejection").slice(0, 300), source: "", line: null });
        }
    };

    const jump = (hash) => {
        let id = String(hash || "").replace(/^#/, "");
        try {
            id = decodeURIComponent(id);
        } catch {
            return;
        }
        if (!id) return;
        const target = doc.getElementById(id) || doc.getElementsByName(id)[0];
        if (target && typeof target.scrollIntoView === "function") target.scrollIntoView();
    };

    const onClick = (e) => {
        if (e.defaultPrevented || e.button > 0) return;
        const a = e.target && typeof e.target.closest === "function" ? e.target.closest("a[href],area[href]") : null;
        if (!a) return;
        const href = String(a.getAttribute("href") || "").trim();
        if (/^javascript:/i.test(href)) return;
        e.preventDefault();
        if (!href || href === "#") return;
        if (href.startsWith("#")) {
            jump(href);
            return;
        }
        if (/^(?:https?:|mailto:|tel:)/i.test(href) || href.startsWith("//")) {
            post("external", { href });
            return;
        }
        if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return;
        post("navigate", { href });
    };

    const onSubmit = (e) => {
        if (e.defaultPrevented) return;
        e.preventDefault();
        const form = e.target;
        const action = String((form && typeof form.getAttribute === "function" ? form.getAttribute("action") : "") || "").slice(0, 200);
        if (blocked.length < MAX) blocked.push(action || "(form)");
        post("form", { action });
    };

    const visibleCache = new Map();
    const isVisible = (el) => {
        if (!el || el.nodeType !== 1) return true;
        if (visibleCache.has(el)) return visibleCache.get(el);
        let cs = null;
        try {
            cs = win.getComputedStyle(el);
        } catch {
            cs = null;
        }
        const hidden = Boolean(cs) && (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0");
        const result = !hidden && isVisible(el.parentElement);
        visibleCache.set(el, result);
        return result;
    };

    const report = () => {
        visibleCache.clear();
        const skip = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);
        let textChars = 0;
        let visibleTextChars = 0;
        const root = doc.body || doc.documentElement;
        if (root) {
            const walker = doc.createTreeWalker(root, 4);
            let node = walker.nextNode();
            while (node) {
                const parent = node.parentElement;
                const len = String(node.nodeValue || "").trim().length;
                if (parent && len > 0 && !skip.has(parent.tagName)) {
                    textChars += len;
                    if (isVisible(parent)) visibleTextChars += len;
                }
                node = walker.nextNode();
            }
        }
        const media = root ? [...root.querySelectorAll("img,svg,canvas,video,iframe,picture,object,embed")] : [];
        const visibleMedia = media.filter((el) => isVisible(el)).length;
        const blank = visibleTextChars === 0 && visibleMedia === 0;
        post("report", {
            report: {
                ok: !blank && errors.length === 0 && failed.length === 0,
                blank,
                title: String(doc.title || ""),
                textChars,
                visibleTextChars,
                visibleMedia,
                errors: errors.slice(0, 10),
                failedResources: failed.slice(0, 10),
                blockedNavigations: blocked.slice(0, 10),
                timedOut: false
            }
        });
    };

    const onLoad = () => {
        if (config.initialHash) jump(config.initialHash);
        timer = win.setTimeout(report, Math.max(0, Number(config.reportDelayMs) || 0));
    };

    win.addEventListener("error", onError, true);
    win.addEventListener("unhandledrejection", onRejection);
    win.addEventListener("click", onClick);
    win.addEventListener("submit", onSubmit);
    if (doc.readyState === "complete") onLoad();
    else win.addEventListener("load", onLoad, { once: true });

    return function dispose() {
        win.clearTimeout(timer);
        win.removeEventListener("error", onError, true);
        win.removeEventListener("unhandledrejection", onRejection);
        win.removeEventListener("click", onClick);
        win.removeEventListener("submit", onSubmit);
        win.removeEventListener("load", onLoad);
    };
}

function findInjectionAnchor(text) {
    let i = 0;
    const lower = text.toLowerCase();
    let doctypeMatch = null;
    while (i < text.length) {
        const lt = text.indexOf("<", i);
        if (lt < 0) break;
        if (lower.startsWith("<!--", lt)) {
            const endComment = text.indexOf("-->", lt + 4);
            if (endComment < 0) break;
            i = endComment + 3;
            continue;
        }
        const slice = text.slice(lt);
        if (!doctypeMatch) {
            const dt = /^<!doctype[^>]*>/i.exec(slice);
            if (dt) {
                doctypeMatch = { at: lt + dt[0].length };
                i = lt + dt[0].length;
                continue;
            }
        }
        const head = /^<head\b[^>]*>/i.exec(slice);
        if (head) return lt + head[0].length;
        i = lt + 1;
    }
    return doctypeMatch ? doctypeMatch.at : 0;
}

export function injectPreviewRuntime(html, config = {}) {
    const json = JSON.stringify({ source: PREVIEW_SOURCE, token: "", initialHash: "", reportDelayMs: 1000, ...config }).replace(/</g, "\\u003c");
    const tag = `<script>(${previewRuntime.toString()})(window, ${json});</script>`;
    const cspMeta = `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">`;
    const inject = `${tag}${cspMeta}`;
    const text = String(html || "");
    const at = findInjectionAnchor(text);
    return at === 0 ? `${inject}${text}` : `${text.slice(0, at)}${inject}${text.slice(at)}`;
}
