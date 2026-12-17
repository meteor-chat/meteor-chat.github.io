import { state } from "../core/app-state.js";
import { setupMath } from "../math/math-plugin.js";
import { escapeHTML } from "../core/text-utils.js";
export function setupMarkdown() {
    setupMath();
    marked.use({
        breaks: true,
        gfm: true,
    });
    const renderer = new marked.Renderer();
    renderer.code = function(obj) {
        const code = obj.text ?? "";
        const lang = obj.lang || "";
        let highlighted;
        if (state.isStreamingChunk || typeof hljs === "undefined") {
            highlighted = escapeHTML(code);
        } else {
            if (lang && hljs.getLanguage(lang)) {
                try { highlighted = hljs.highlight(code, { language: lang }).value; }
                catch { highlighted = escapeHTML(code); }
            } else {
                try { highlighted = hljs.highlightAuto(code).value; }
                catch { highlighted = escapeHTML(code); }
            }
        }
        const div = document.createElement("div");
        div.innerHTML = state.templates["tpl-code-block"];
        const tpl = div.firstElementChild;
        tpl.querySelector(".code-lang").textContent = lang || "code";
        const codeEl = tpl.querySelector("code");
        codeEl.className = lang ? `hljs language-${lang}` : "hljs";
        codeEl.innerHTML = highlighted;
        return tpl.outerHTML;
    };
    renderer.image = function(obj) {
        const src = obj.href || obj.src || "";
        const alt = obj.text || obj.title || "image";
        const img = document.createElement("img");
        img.src = src;
        img.alt = alt;
        return img.outerHTML;
    };
    renderer.link = function(obj) {
        const href = obj.href || "";
        const text = this.parser.parseInline(obj.tokens || []);
        const a = document.createElement("a");
        a.href = href;
        a.innerHTML = text || href;
        if (obj.title) a.title = obj.title;
        return a.outerHTML;
    };
    marked.use({ renderer });
}