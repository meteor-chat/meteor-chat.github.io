import { hasControlChar, isMissingFileError, normalizeSafeRelPath } from "./agent-tools.js";

const LINK_TAG = /<link\b[^>]*>/gi;
const SCRIPT_SRC = /<script\b([^>]*?)\s+src\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi;
const IMG_TAG = /<img\b[^>]*>/gi;
const LOAD_ATTR = /\s+(?:defer|async)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi;
const HTML_FILE = /\.html?$/i;
const PHP_FILE = /\.php$/i;
const ASSET_FILE = /\.(?:css|js|mjs|svg)$/i;
const PHP_BLOCK = /<\?(?:php\b|=|\s)[\s\S]*?(?:\?>|$)/gi;
const HAS_TAG = /<[a-z!][^>]*>/i;
const MAX_IMAGE_TOTAL = 8 * 1024 * 1024;
const MAX_IMAGE_FILE = 2 * 1024 * 1024;
const MAX_PREVIEW_TEXT_TOTAL = 2 * 1024 * 1024;
const MAX_INLINED_ASSETS = 40;

export function isPreviewable(path) {
    return HTML_FILE.test(String(path || "")) || PHP_FILE.test(String(path || ""));
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c]);
}

function phpServerPage(path) {
    const name = escapeHtml(path);
    const style = "body{font-family:system-ui,sans-serif;color:#222;padding:20px;line-height:1.55;max-width:640px}code{background:#f1f1f1;padding:1px 5px;border-radius:4px}h1{font-size:18px;font-weight:600}";
    return [
        `<!doctype html><html><head><meta charset="utf-8"><title>${name} perlu server PHP</title><style>${style}</style></head><body>`,
        `<h1>${name} perlu server PHP</h1>`,
        "<p>Preview di browser hanya menjalankan HTML, CSS, dan JS. File ini berisi kode PHP tanpa HTML, jadi hasilnya baru terlihat saat dijalankan server PHP.</p>",
        "<ol>",
        "<li>Salin folder proyek ke <code>C:\\xampp\\htdocs\\nama-proyek</code>.</li>",
        "<li>Nyalakan Apache dan MySQL di XAMPP Control Panel.</li>",
        `<li>Buka <code>http://localhost/nama-proyek/${name}</code> di browser.</li>`,
        "</ol></body></html>"
    ].join("");
}

function isExternal(ref) {
    return /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref);
}

export function resolveRef(baseDir, ref) {
    const clean = String(ref || "").split(/[?#]/)[0].replace(/\\/g, "/");
    if (!clean || hasControlChar(clean) || /^[a-zA-Z]:/.test(clean)) return null;
    const parts = clean.startsWith("/") ? [] : String(baseDir || "").replace(/\\/g, "/").split("/").filter(Boolean);
    for (const seg of clean.split("/")) {
        if (!seg || seg === ".") continue;
        if (seg === "..") {
            if (parts.length === 0) return null;
            parts.pop();
        } else {
            parts.push(seg);
        }
    }
    return parts.join("/") || null;
}

async function readRaw(workspace, path) {
    const res = await workspace.readFile({ path, startLine: 1, endLine: 100000 });
    if (typeof res?.raw === "string") return res.raw;
    return String(res?.content || "").split("\n").map((line) => line.replace(/^\d+: /, "")).join("\n");
}

async function replaceAsync(text, re, fn) {
    const parts = [];
    let last = 0;
    for (const m of text.matchAll(re)) {
        parts.push(text.slice(last, m.index), await fn(m));
        last = m.index + m[0].length;
    }
    parts.push(text.slice(last));
    return parts.join("");
}

function insertBeforeBodyEnd(html, extra) {
    if (!extra) return html;
    const idx = html.toLowerCase().lastIndexOf("</body>");
    return idx < 0 ? `${html}${extra}` : `${html.slice(0, idx)}${extra}${html.slice(idx)}`;
}

export async function buildPreviewDocument(workspace, rawPath = "index.html") {
    const { relPath: htmlPath } = normalizeSafeRelPath(rawPath || "index.html", { allowRoot: false });
    if (!isPreviewable(htmlPath)) throw new Error(`preview_html hanya untuk file .html atau .php: ${htmlPath}`);
    const php = PHP_FILE.test(htmlPath);
    const source = await readRaw(workspace, htmlPath);
    const html = php ? source.replace(PHP_BLOCK, "") : source;
    if (php && !HAS_TAG.test(html)) {
        return { path: htmlPath, html: phpServerPage(htmlPath), title: `${htmlPath} perlu server PHP`, inlined: [], missing: [], unsupported: [], php: true, serverOnly: true, sources: { [htmlPath]: source } };
    }
    const baseDir = htmlPath.includes("/") ? htmlPath.slice(0, htmlPath.lastIndexOf("/")) : "";
    const inlined = [];
    const missing = [];
    const unsupported = [];
    const sources = { [htmlPath]: source };
    const textCache = new Map();
    const imageCache = new Map();
    let textBytes = html.length;
    let imageBytes = 0;

    const pushUnique = (list, item) => {
        if (!list.includes(item)) list.push(item);
    };

    const load = async (ref) => {
        if (isExternal(ref)) return null;
        const rel = resolveRef(baseDir, ref);
        if (!rel) {
            pushUnique(missing, ref);
            return null;
        }
        if (textCache.has(rel)) {
            const cached = textCache.get(rel);
            if (textBytes + cached.length > MAX_PREVIEW_TEXT_TOTAL) {
                pushUnique(unsupported, rel);
                return null;
            }
            textBytes += cached.length;
            return cached;
        }
        if (inlined.length >= MAX_INLINED_ASSETS || textBytes >= MAX_PREVIEW_TEXT_TOTAL) {
            pushUnique(unsupported, rel);
            return null;
        }
        try {
            if (typeof workspace.statFile === "function") {
                const st = await workspace.statFile(rel);
                if (st.size > 512 * 1024 || textBytes + st.size > MAX_PREVIEW_TEXT_TOTAL) {
                    pushUnique(unsupported, rel);
                    return null;
                }
            }
            const text = await readRaw(workspace, rel);
            if (textBytes + text.length > MAX_PREVIEW_TEXT_TOTAL) {
                pushUnique(unsupported, rel);
                return null;
            }
            textCache.set(rel, text);
            textBytes += text.length;
            pushUnique(inlined, rel);
            sources[rel] = text;
            return text;
        } catch (err) {
            if (isMissingFileError(err)) pushUnique(missing, rel);
            else pushUnique(unsupported, rel);
            return null;
        }
    };

    let out = await replaceAsync(html, LINK_TAG, async (m) => {
        const tag = m[0];
        if (!/\brel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
        const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
        if (!href) return tag;
        const css = await load(href);
        return css === null ? tag : `<style>${css.replace(/<\/style/gi, "<\\/style")}</style>`;
    });

    const deferred = [];
    out = await replaceAsync(out, SCRIPT_SRC, async (m) => {
        const attrs = `${m[1]}${m[3]}`;
        const isModule = /\btype\s*=\s*["']?module/i.test(attrs);
        const delayed = !isModule && /\s(?:defer|async)\b/i.test(attrs);
        const js = await load(m[2]);
        if (js === null) return m[0];
        const tag = `<script${attrs.replace(LOAD_ATTR, "")}>${js.replace(/<\/script/gi, "<\\/script")}</script>`;
        if (!delayed) return tag;
        deferred.push(tag);
        return "";
    });
    out = insertBeforeBodyEnd(out, deferred.join(""));

    out = await replaceAsync(out, IMG_TAG, async (m) => {
        const tag = m[0];
        const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
        if (!src || isExternal(src)) return tag;
        const rel = resolveRef(baseDir, src);
        if (rel && /\.svg$/i.test(rel)) {
            const svg = await load(src);
            if (svg === null) return tag;
            const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
            return tag.replace(/\bsrc\s*=\s*["'][^"']+["']/i, () => `src="${svgUrl}"`);
        }
        if (!rel || typeof workspace.readDataUrl !== "function") {
            pushUnique(unsupported, rel || src);
            return tag;
        }
        if (imageCache.has(rel)) {
            const cached = imageCache.get(rel);
            if (imageBytes + cached.length > MAX_IMAGE_TOTAL) {
                pushUnique(unsupported, rel);
                return tag;
            }
            imageBytes += cached.length;
            return tag.replace(/\bsrc\s*=\s*["'][^"']+["']/i, () => `src="${cached}"`);
        }
        if (inlined.length >= MAX_INLINED_ASSETS || imageBytes >= MAX_IMAGE_TOTAL) {
            pushUnique(unsupported, rel);
            return tag;
        }
        if (typeof workspace.statFile === "function") {
            let st;
            try {
                st = await workspace.statFile(rel);
            } catch (err) {
                if (isMissingFileError(err)) pushUnique(missing, rel);
                else pushUnique(unsupported, rel);
                return tag;
            }
            const estLen = Math.ceil(st.size / 3) * 4 + 64;
            if (st.size > MAX_IMAGE_FILE || imageBytes + estLen > MAX_IMAGE_TOTAL) {
                pushUnique(unsupported, rel);
                return tag;
            }
        }
        let dataUrl;
        try {
            const remainingBytes = Math.floor(((MAX_IMAGE_TOTAL - imageBytes) * 3) / 4);
            dataUrl = await workspace.readDataUrl(rel, { maxBytes: Math.min(MAX_IMAGE_FILE, remainingBytes) });
        } catch (err) {
            if (isMissingFileError(err)) pushUnique(missing, rel);
            else pushUnique(unsupported, rel);
            return tag;
        }
        if (imageBytes + dataUrl.length > MAX_IMAGE_TOTAL) {
            pushUnique(unsupported, rel);
            return tag;
        }
        imageCache.set(rel, dataUrl);
        imageBytes += dataUrl.length;
        pushUnique(inlined, rel);
        sources[rel] = dataUrl;
        return tag.replace(/\bsrc\s*=\s*["'][^"']+["']/i, () => `src="${dataUrl}"`);
    });

    const title = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]?.trim() || "";
    return { path: htmlPath, html: out, title, inlined, missing, unsupported, php, serverOnly: false, sources };
}

export function previewTargetFor(editedPath, { lastPreviewPath = null, files = [] } = {}) {
    const path = String(editedPath || "");
    if (HTML_FILE.test(path)) return path;
    if (!ASSET_FILE.test(path)) return null;
    if (lastPreviewPath && files.includes(lastPreviewPath)) return lastPreviewPath;
    const index = files.find((f) => /^index\.html?$/i.test(f));
    if (index) return index;
    return files.filter((f) => HTML_FILE.test(f)).sort()[0] || null;
}
