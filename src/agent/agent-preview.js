const LINK_TAG = /<link\b[^>]*>/gi;
const SCRIPT_SRC = /<script\b([^>]*?)\s+src\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi;

function isExternal(ref) {
    return /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref);
}

function resolveRef(baseDir, ref) {
    const clean = ref.split(/[?#]/)[0];
    const parts = clean.startsWith("/") ? [] : baseDir.split("/").filter(Boolean);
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

export async function buildPreviewDocument(workspace, rawPath = "index.html") {
    const htmlPath = String(rawPath || "index.html").replace(/\\/g, "/").replace(/^\.?\/+/, "");
    if (!/\.html?$/i.test(htmlPath)) throw new Error(`preview_html hanya untuk file .html: ${htmlPath}`);
    const html = await readRaw(workspace, htmlPath);
    const baseDir = htmlPath.includes("/") ? htmlPath.slice(0, htmlPath.lastIndexOf("/")) : "";
    const inlined = [];
    const missing = [];

    const load = async (ref) => {
        if (isExternal(ref)) return null;
        const rel = resolveRef(baseDir, ref);
        if (!rel) {
            missing.push(ref);
            return null;
        }
        try {
            const text = await readRaw(workspace, rel);
            inlined.push(rel);
            return text;
        } catch {
            missing.push(rel);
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
    out = await replaceAsync(out, SCRIPT_SRC, async (m) => {
        const js = await load(m[2]);
        return js === null ? m[0] : `<script${m[1]}${m[3]}>${js.replace(/<\/script/gi, "<\\/script")}</script>`;
    });

    const title = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]?.trim() || "";
    return { path: htmlPath, html: out, title, inlined, missing };
}
