import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync, existsSync } from "fs";
import {
    handleChatRequest,
    parseApiKeys,
    sanitizePayload,
    resetWorkerKeyHealth
} from "../worker/chat-proxy.js";
import { CONFIG_API_KEYS, PROVIDERS } from "../src/core/config.js";

const { Request, Response, ReadableStream, TextEncoder } = globalThis;
const encoder = new TextEncoder();

function makeRequest(body, { method = "POST", origin = "https://meteor-chat.example.workers.dev", extraHeaders = {} } = {}) {
    const headers = { "Content-Type": "application/json", ...extraHeaders };
    if (origin !== null) headers.Origin = origin;
    return new Request("https://meteor-chat.example.workers.dev/api/chat", {
        method,
        headers,
        body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined
    });
}

function validPayload(overrides = {}) {
    return {
        models: ["nvidia/nemotron-3.5-lightning:free"],
        messages: [{ role: "user", content: "halo" }],
        stream: true,
        max_tokens: 2048,
        ...overrides
    };
}

function sseOk(text = "Halo") {
    const body = new ReadableStream({
        start(controller) {
            const chunk = { choices: [{ delta: { content: text }, finish_reason: "stop" }] };
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`));
            controller.close();
        }
    });
    return new Response(body, {
        status: 200,
        headers: { "Content-Type": "text/event-stream; charset=utf-8" }
    });
}

describe("cloudflare worker chat proxy", () => {
    beforeEach(() => {
        resetWorkerKeyHealth();
    });

    it("parses comma-separated, JSON array, and single API keys", () => {
        expect(parseApiKeys({ OPENROUTER_API_KEYS: "sk-1, sk-2\nsk-1" })).toEqual(["sk-1", "sk-2"]);
        expect(parseApiKeys({ OPENROUTER_API_KEYS: '["sk-a","sk-b"]' })).toEqual(["sk-a", "sk-b"]);
        expect(parseApiKeys({ OPENROUTER_API_KEY: "sk-single" })).toEqual(["sk-single"]);
        expect(parseApiKeys({})).toEqual([]);
    });

    it("blocks unauthorized cross-origin and missing-origin requests", async () => {
        const resCross = await handleChatRequest(
            makeRequest(validPayload(), { origin: "https://evil.example" }),
            { OPENROUTER_API_KEYS: "sk-1" }
        );
        expect(resCross.status).toBe(403);

        const resMissing = await handleChatRequest(
            makeRequest(validPayload(), { origin: null }),
            { OPENROUTER_API_KEYS: "sk-1" }
        );
        expect(resMissing.status).toBe(403);
    });

    it("rejects non-POST methods with 405", async () => {
        const res = await handleChatRequest(
            makeRequest(null, { method: "GET" }),
            { OPENROUTER_API_KEYS: "sk-1" }
        );
        expect(res.status).toBe(405);
    });

    it("enforces strictly :free models to prevent paid billing", async () => {
        const paid = sanitizePayload(validPayload({ models: ["openai/gpt-5"] }));
        expect(paid.error).toMatch(/:free/);

        const res = await handleChatRequest(
            makeRequest(validPayload({ models: ["anthropic/claude-opus-4"] })),
            { OPENROUTER_API_KEYS: "sk-1" }
        );
        expect(res.status).toBe(400);
    });

    it("returns 503 when server secrets are not yet configured", async () => {
        const res = await handleChatRequest(makeRequest(validPayload()), {});
        expect(res.status).toBe(503);
    });

    it("streams SSE and injects secret Authorization header server-side", async () => {
        const fetchMock = vi.fn(async () => sseOk("Hai"));
        const res = await handleChatRequest(
            makeRequest(validPayload()),
            { OPENROUTER_API_KEYS: "sk-secret-alpha" },
            fetchMock
        );
        expect(res.status).toBe(200);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
        expect(init.headers.Authorization).toBe("Bearer sk-secret-alpha");
        expect(init.headers["HTTP-Referer"]).toBe("https://meteor-chat.example.workers.dev/");
        expect(init.headers["X-Title"]).toBe("Meteor");
        const bodyText = await res.text();
        expect(bodyText).toContain("Hai");
        expect(bodyText).not.toContain("sk-secret-alpha");
    });

    it("rotates to the next secret key when a key hits 401 or daily platform limit", async () => {
        const usedAuth = [];
        const fetchMock = vi.fn(async (_url, init) => {
            usedAuth.push(init.headers.Authorization);
            if (usedAuth.length === 1) {
                return new Response(JSON.stringify({ error: { message: "Rate limit exceeded: free-models-per-day" } }), { status: 429 });
            }
            return sseOk("Sukses");
        });

        const res = await handleChatRequest(
            makeRequest(validPayload()),
            { OPENROUTER_API_KEYS: "sk-k1,sk-k2" },
            fetchMock
        );
        expect(res.status).toBe(200);
        expect(usedAuth).toEqual(["Bearer sk-k1", "Bearer sk-k2"]);
    });

    it("passes through model-level 429 and 400 reasoning errors to the client", async () => {
        const fetchMock = vi.fn(async () =>
            new Response(JSON.stringify({ error: { message: "Unsupported parameter: reasoning" } }), { status: 400 })
        );
        const res = await handleChatRequest(
            makeRequest(validPayload({ reasoning: { effort: "low" } })),
            { OPENROUTER_API_KEYS: "sk-k1,sk-k2" },
            fetchMock
        );
        expect(res.status).toBe(400);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("prioritizes OpenRouter first and falls back to GEMINI_API_KEYS when OpenRouter fails", async () => {
        const calls = [];
        const fetchMock = vi.fn(async (url) => {
            calls.push(url);
            if (url.includes("openrouter.ai")) {
                return new Response(JSON.stringify({ error: { message: "Rate limit exceeded: free-models-per-day" } }), { status: 429 });
            }
            const geminiSse = new ReadableStream({
                start(controller) {
                    const chunk = { candidates: [{ content: { parts: [{ text: "Fallback Gemini OK" }] }, finishReason: "STOP" }] };
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
                    controller.close();
                }
            });
            return new Response(geminiSse, { status: 200 });
        });

        const res = await handleChatRequest(
            makeRequest(validPayload()),
            { OPENROUTER_API_KEYS: "sk-or-primary", GEMINI_API_KEYS: "AQ.fake-key-1" },
            fetchMock
        );
        expect(res.status).toBe(200);
        expect(calls[0]).toContain("openrouter.ai");
        expect(calls[1]).toContain("generativelanguage.googleapis.com");
        expect(await res.text()).toContain("Fallback Gemini OK");
    });
});

describe("cloudflare hosting security and config hygiene", () => {
    it("removes all exposed OpenRouter API keys from client config and targets /api/chat", () => {
        expect(CONFIG_API_KEYS).toEqual([]);
        expect(PROVIDERS.openrouter.url).toBe("/api/chat");
        const configSource = readFileSync("src/core/config.js", "utf8");
        expect(configSource).not.toMatch(/sk-or-v1-/);
    });

    it("includes Cloudflare Workers assets config, ignore rules, headers, and redirects", () => {
        expect(existsSync("wrangler.jsonc")).toBe(true);
        expect(existsSync(".assetsignore")).toBe(true);
        expect(existsSync("_headers")).toBe(true);
        expect(existsSync("_redirects")).toBe(true);

        const wrangler = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
        expect(wrangler.main).toBe("worker/index.js");
        expect(wrangler.assets.run_worker_first).toEqual(["/api/*"]);
        expect(wrangler.assets.not_found_handling).toBe("404-page");

        const ignore = readFileSync(".assetsignore", "utf8");
        expect(ignore).toContain(".dev.vars");
        expect(ignore).toContain("worker");
        expect(ignore).toContain("tests");
        expect(ignore).toContain("package.json");
    });
});
