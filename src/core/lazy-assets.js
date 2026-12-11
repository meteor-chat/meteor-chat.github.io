const MARKED_SRC = new URL("../../vendor/marked/marked.min.js", import.meta.url).href;
const PURIFY_SRC = new URL("../../vendor/dompurify/purify.min.js", import.meta.url).href;

const LIBRARIES = [
    "https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/highlight.min.js",
    MARKED_SRC,
    PURIFY_SRC,
    new URL("../../vendor/katex/katex.min.js", import.meta.url).href
];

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
            reject(new Error(`Library CDN gagal dimuat: ${src}`));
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
        await Promise.all(LIBRARIES.map(loadScript));
        await styles;
    });
}
