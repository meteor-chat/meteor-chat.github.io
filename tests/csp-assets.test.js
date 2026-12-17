import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { state } from "../src/core/app-state.js";
import { setupMarkdown } from "../src/chat/markdown-setup.js";

describe("CSP & vendored asset integrity", () => {
    it("vendors highlight.js and mathjs locally without external CDN URLs", () => {
        expect(existsSync("vendor/highlightjs/highlight.min.js")).toBe(true);
        expect(statSync("vendor/highlightjs/highlight.min.js").size).toBeGreaterThan(50000);
        expect(existsSync("vendor/mathjs/math.min.js")).toBe(true);
        expect(statSync("vendor/mathjs/math.min.js").size).toBeGreaterThan(100000);

        const lazyAssets = readFileSync("src/core/lazy-assets.js", "utf8");
        expect(lazyAssets).toContain("vendor/highlightjs/highlight.min.js");
        expect(lazyAssets).not.toMatch(/https?:\/\//i);

        const mathModules = readFileSync("src/math/math-modules.js", "utf8");
        expect(mathModules).toContain("vendor/mathjs/math.min.js");
        expect(mathModules).not.toMatch(/https?:\/\//i);
    });

    it("avoids double CSP overrides on / and /index.html in _headers", () => {
        const headers = readFileSync("_headers", "utf8");
        expect(headers).not.toMatch(/^\/\s*$/m);
        expect(headers).not.toMatch(/^\/index\.html\s*$/m);
        expect(headers).not.toContain("cdn.jsdelivr.net/gh/highlightjs");
        expect(headers).not.toContain("cdnjs.cloudflare.com/ajax/libs/mathjs");
    });

    it("keeps root HTML files free of non-importmap inline scripts", () => {
        const htmlFiles = readdirSync(".").filter((f) => f.endsWith(".html"));
        const badInline = [];
        const inlineRe = /<script(?![^>]*\bsrc=)(?![^>]*type=["'](?:application\/ld\+json|importmap)["'])[^>]*>/i;
        for (const file of htmlFiles) {
            const text = readFileSync(file, "utf8");
            if (inlineRe.test(text)) badInline.push(file);
        }
        expect(badInline).toEqual([]);
    });

    describe("setupMarkdown graceful fallback without hljs", () => {
        let origMarked;
        let origHljs;
        let origTpl;

        beforeEach(() => {
            origMarked = globalThis.marked;
            origHljs = globalThis.hljs;
            origTpl = state.templates["tpl-code-block"];
        });

        afterEach(() => {
            globalThis.marked = origMarked;
            globalThis.hljs = origHljs;
            state.templates["tpl-code-block"] = origTpl;
        });

        it("renders escaped code block safely even when global hljs is undefined", () => {
            let capturedRenderer = null;
            globalThis.marked = {
                Renderer: function MockRenderer() {},
                use(cfg) {
                    if (cfg && cfg.renderer) capturedRenderer = cfg.renderer;
                }
            };
            globalThis.katex = undefined;
            globalThis.hljs = undefined;
            state.templates["tpl-code-block"] = '<div class="code-block-wrapper"><div class="code-header"><span class="code-lang"></span></div><pre><code></code></pre></div>';

            setupMarkdown();
            expect(capturedRenderer).not.toBeNull();
            const html = capturedRenderer.code({ text: "const x = '<tag>';", lang: "js" });
            expect(html).toContain("&lt;tag&gt;");
            expect(html).toContain("language-js");
        });
    });
});
