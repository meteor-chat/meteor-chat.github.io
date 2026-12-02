import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

const PUBLIC_BENCHMARK_PAGES = ["ai.html", "src/ai", "assets/data", "vendor"];

function ignoredAssets() {
    return readFileSync(".assetsignore", "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

function walk(dir, skip, out = []) {
    for (const name of readdirSync(dir)) {
        const path = dir === "." ? name : join(dir, name).replace(/\\/g, "/");
        if (skip.some((s) => path === s || path.startsWith(`${s}/`))) continue;
        const info = statSync(path);
        if (info.isDirectory()) walk(path, skip, out);
        else if (/\.(js|mjs|html|css|json|txt|svg)$/.test(name)) out.push(path);
    }
    return out;
}

const servedFiles = walk(".", [...ignoredAssets(), ...PUBLIC_BENCHMARK_PAGES, "node_modules", ".git"]);

const MODEL_TRACE = /:free\b|openrouter|nemotron|gemma-|gemini|ernie-|baidu\/|cohere\/|liquid\/|lfm-\d|dots-studio|particle-ai|recursive\/flint|model lain|dari provider|provider ai/i;
const CHAT_SURFACE = ["src/chat", "src/core", "src/meet/meet-ai.js", "templates", "index.html", "styles/chat.css"];
const CHAT_TRACE = /cloudflare|provider|api key|secret|nvidia|google ai|googleapis|generativelanguage|vertex|claude|gpt-|llama|qwen|deepseek|mistral|anthropic|openai/i;

describe("no model information reaches the browser", () => {
    it("scans a meaningful set of served files", () => {
        expect(servedFiles).toContain("index.html");
        expect(servedFiles).toContain("src/chat/api/api-client.js");
        expect(servedFiles.some((f) => f.startsWith("worker/"))).toBe(false);
        expect(servedFiles.some((f) => f.startsWith("tests/"))).toBe(false);
        expect(servedFiles.length).toBeGreaterThan(100);
    });

    it("has no model ids, vendor names, or provider hints in any served file", () => {
        const hits = [];
        for (const file of servedFiles) {
            const text = readFileSync(file, "utf8");
            const match = MODEL_TRACE.exec(text);
            if (match) hits.push(`${file}: ${match[0]}`);
        }
        expect(hits).toEqual([]);
    }, 60000);

    it("keeps the chat surface free of infrastructure and vendor words", () => {
        const hits = [];
        for (const file of servedFiles.filter((f) => CHAT_SURFACE.some((s) => f === s || f.startsWith(`${s}/`)))) {
            const text = readFileSync(file, "utf8");
            const match = CHAT_TRACE.exec(text);
            if (match) hits.push(`${file}: ${match[0]}`);
        }
        expect(hits).toEqual([]);
    }, 60000);
});
