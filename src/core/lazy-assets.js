const MARKED_SRC = new URL("../../vendor/marked/marked.min.js", import.meta.url).href;
const PURIFY_SRC = new URL("../../vendor/dompurify/purify.min.js", import.meta.url).href;
const HLJS_SRC = new URL("../../vendor/highlightjs/highlight.min.js", import.meta.url).href;

const REQUIRED_LIBRARIES = [
    MARKED_SRC,
    PURIFY_SRC,
    new URL("../../vendor/katex/katex.min.js", import.meta.url).href
];

const OPTIONAL_LIBRARIES = [HLJS_SRC];

const STYLESHEETS = [
    new URL("../../styles/chat.css", import.meta.url).href,
    new URL("../../styles/fonts.css", import.meta.url).href,
    new URL("../../vendor/katex/katex.min.css", import.meta.url).href
];

const pending = new Map();

function once(key, create) {
    if (!pending.has(key)) {
        const promise = create().catch((error) => {
            pending.delete(key);
            throw error;
        });
        pending.set(key, promise);
    }
    return pending.get(key);
}

export function loadScript(src) {
    return once(src, () => new Promise((resolve, reject) => {
        const el = document.createElement("script");
        el.src = src;
        el.async = true;
        el.onload = () => resolve();
        el.onerror = () => {
            el.remove();
            reject(new Error(`Library gagal dimuat: ${src}`));
        };
        document.head.appendChild(el);
    }));
}

export function loadStylesheet(href) {
    if (document.getElementById("math-theme-css") || document.querySelector(`link[href="${href}"]`)) {
        return Promise.resolve();
    }
    return once(href, () => new Promise((resolve, reject) => {
        const el = document.createElement("link");
        el.rel = "stylesheet";
        el.href = href;
        el.onload = () => resolve();
        el.onerror = () => {
            el.remove();
            reject(new Error(`Stylesheet gagal dimuat: ${href}`));
        };
        document.head.appendChild(el);
    }));
}

export function ensureMarkdownLibs() {
    return once("markdown-libs", () => Promise.all([MARKED_SRC, PURIFY_SRC].map(loadScript)));
}

export function ensureChatAssets() {
    return once("chat-assets", async () => {
        const styles = Promise.allSettled(STYLESHEETS.map(loadStylesheet));
        const optional = Promise.allSettled(OPTIONAL_LIBRARIES.map(loadScript));
        await Promise.all(REQUIRED_LIBRARIES.map(loadScript));
        await Promise.all([styles, optional]);
    });
}
