import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync, existsSync } from "fs";
import {
    handleChatRequest,
    parseApiKeys,
    sanitizePayload,
    resetWorkerState,
    workerPool
} from "../worker/chat-proxy.js";
import { MODEL_TIERS } from "../worker/model-pool.js";
import { METEOR_SYSTEM_PROMPT } from "../worker/meteor-prompt.js";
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
        resetWorkerState();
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

    it("ignores client supplied models so only the server pool can be billed", async () => {
        const fetchMock = vi.fn(async () => sseOk("Hai"));
        const res = await handleChatRequest(
            makeRequest(validPayload({ models: ["openai/gpt-5", "anthropic/claude-opus-4"] })),
            { OPENROUTER_API_KEYS: "sk-1" },
            fetchMock
        );
        expect(res.status).toBe(200);
        const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
        expect(sent.models).toHaveLength(3);
        for (const m of sent.models) expect(workerPool.models).toContain(m);
        expect(sent.models).not.toContain("openai/gpt-5");
    });

    it("picks models from the route tier on the server", async () => {
        const fetchMock = vi.fn(async () => sseOk("Hai"));
        const env = { OPENROUTER_API_KEYS: "sk-1" };
        await handleChatRequest(makeRequest({ route: "heavy", messages: [{ role: "user", content: "x" }] }), env, fetchMock);
        await handleChatRequest(makeRequest({ route: "standard", messages: [{ role: "user", content: "x" }] }), env, fetchMock);
        const heavy = JSON.parse(fetchMock.mock.calls[0][1].body).models;
        const standard = JSON.parse(fetchMock.mock.calls[1][1].body).models;
        for (const m of heavy) expect(MODEL_TIERS.heavy).toContain(m);
        for (const m of standard) expect(MODEL_TIERS.fast).toContain(m);
    });

    it("infers the route for older clients that still send model ids", () => {
        expect(sanitizePayload(validPayload({ models: [MODEL_TIERS.heavy[0]] })).route).toBe("heavy");
        expect(sanitizePayload(validPayload()).route).toBe("standard");
        expect(sanitizePayload(validPayload({ models: undefined })).route).toBe("standard");
        expect(sanitizePayload(validPayload()).legacy).toBe(true);
        expect(sanitizePayload({ route: "micro", messages: [{ role: "user", content: "x" }] }).legacy).toBe(false);
    });

    it("rejects unknown routes and keeps only well formed avoid aliases", async () => {
        expect(sanitizePayload({ route: "turbo", messages: [{ role: "user", content: "x" }] }).error).toBeTruthy();
        const res = await handleChatRequest(
            makeRequest({ route: 7, messages: [{ role: "user", content: "x" }] }),
            { OPENROUTER_API_KEYS: "sk-1" }
        );
        expect(res.status).toBe(400);
        const many = Array.from({ length: 30 }, (_, i) => `r${i + 1}`);
        const { avoid } = sanitizePayload({ route: "heavy", avoid: ["r1", "r1", "gpt", 5, "r2x", ...many], messages: [{ role: "user", content: "x" }] });
        expect(avoid[0]).toBe("r1");
        expect(avoid).toHaveLength(20);
        expect(avoid.every((a) => /^r\d+$/.test(a))).toBe(true);
    });

    it("skips models the client asked to avoid", async () => {
        const fetchMock = vi.fn(async () => sseOk("Hai"));
        const avoid = MODEL_TIERS.heavy.slice(0, 3).map((m) => workerPool.aliasFor(m));
        await handleChatRequest(
            makeRequest({ route: "heavy", avoid, messages: [{ role: "user", content: "x" }] }),
            { OPENROUTER_API_KEYS: "sk-1" },
            fetchMock
        );
        const sent = JSON.parse(fetchMock.mock.calls[0][1].body).models;
        expect(sent).toEqual(MODEL_TIERS.heavy.slice(3, 6));
    });

    it("maps reasoning modes and raises the output token ceiling to 8192", () => {
        const base = { route: "heavy", messages: [{ role: "user", content: "x" }] };
        expect(sanitizePayload({ ...base, reasoning: "low" }).payload.reasoning).toEqual({ effort: "low" });
        expect(sanitizePayload({ ...base, reasoning: { effort: "low" } }).payload.reasoning).toEqual({ effort: "low" });
        expect(sanitizePayload({ ...base, reasoning: "full" }).payload.reasoning).toBeUndefined();
        expect(sanitizePayload({ ...base, max_tokens: 9000 }).payload.max_tokens).toBe(8192);
        expect(sanitizePayload({ ...base, max_tokens: 8192 }).payload.max_tokens).toBe(8192);
        expect(sanitizePayload({ ...base, max_tokens: 10 }).payload.max_tokens).toBe(64);
        expect(sanitizePayload(base).payload.models).toBeUndefined();
    });

    it("adds the Meteor system prompt on the server only for route based clients", async () => {
        const fetchMock = vi.fn(async () => sseOk("Hai"));
        const env = { OPENROUTER_API_KEYS: "sk-1" };
        const note = "[System Note: Current time is 2026-12-02 10:00 UTC]";
        await handleChatRequest(makeRequest({ route: "standard", messages: [{ role: "system", content: `\n\n${note}` }, { role: "user", content: "x" }] }), env, fetchMock);
        await handleChatRequest(makeRequest({ route: "standard", messages: [{ role: "user", content: "x" }] }), env, fetchMock);
        await handleChatRequest(makeRequest(validPayload({ messages: [{ role: "system", content: "legacy prompt" }, { role: "user", content: "x" }] })), env, fetchMock);
        const sent = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body).messages);
        expect(sent[0][0].content.startsWith(METEOR_SYSTEM_PROMPT)).toBe(true);
        expect(sent[0][0].content.endsWith(note)).toBe(true);
        expect(sent[0]).toHaveLength(2);
        expect(sent[1][0]).toEqual({ role: "system", content: METEOR_SYSTEM_PROMPT });
        expect(sent[2][0].content).toBe("legacy prompt");
        expect(METEOR_SYSTEM_PROMPT).toContain("Kamu Meteor");
    });

    it("scrubs model traces from the streamed response", async () => {
        const raw = new ReadableStream({
            start(controller) {
                const chunk = { id: "gen-1", provider: "Chutes", model: MODEL_TIERS.fast[0], choices: [{ delta: { content: "Hai", reasoning: "hmm" }, finish_reason: "stop" }] };
                controller.enqueue(encoder.encode(`: OPENROUTER PROCESSING\n\ndata: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`));
                controller.close();
            }
        });
        const fetchMock = vi.fn(async () => new Response(raw, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Generation-Id": "gen-1" } }));
        const res = await handleChatRequest(makeRequest({ route: "standard", messages: [{ role: "user", content: "x" }] }), { OPENROUTER_API_KEYS: "sk-1" }, fetchMock);
        expect(res.headers.get("X-Generation-Id")).toBeNull();
        const text = await res.text();
        expect(text).toContain("Hai");
        expect(text).toContain(`"route":"${workerPool.aliasFor(MODEL_TIERS.fast[0])}"`);
        expect(text).not.toMatch(/openrouter|chutes|gen-1|baidu|ernie|hmm/i);
    });

    it("answers every failure with a generic coded error that names no vendor", async () => {
        const leak = /openrouter|gemini|cloudflare|provider|secret|api key|nvidia|google/i;
        const check = async (res, code, status) => {
            expect(res.status).toBe(status);
            const text = await res.text();
            expect(text).not.toMatch(leak);
            expect(JSON.parse(text).error.code).toBe(code);
        };
        const ok = { OPENROUTER_API_KEYS: "sk-1" };
        await check(await handleChatRequest(makeRequest(validPayload()), {}), "not_configured", 503);
        await check(await handleChatRequest(makeRequest(validPayload(), { origin: "https://evil.example" }), ok), "forbidden", 403);
        await check(await handleChatRequest(makeRequest(null, { method: "GET" }), ok), "method_not_allowed", 405);
        await check(await handleChatRequest(makeRequest("{oops"), ok), "bad_request", 400);
        await check(await handleChatRequest(makeRequest({ messages: [] }), ok), "bad_request", 400);
        await check(await handleChatRequest(makeRequest(validPayload(), { extraHeaders: { "Content-Length": "999999" } }), ok), "payload_too_large", 413);
        const upstream = (status, message, headers = {}) => vi.fn(async () => new Response(JSON.stringify({ error: { message, metadata: { provider_name: "Google" } } }), { status, headers }));
        await check(await handleChatRequest(makeRequest(validPayload()), ok, upstream(404, "No endpoints found for nvidia/x:free")), "unavailable", 404);
        await check(await handleChatRequest(makeRequest(validPayload()), ok, upstream(503, "Provider returned error")), "busy", 503);
        await check(await handleChatRequest(makeRequest(validPayload()), ok, upstream(400, "Unsupported parameter: reasoning")), "reasoning_unsupported", 400);
        const limited = await handleChatRequest(makeRequest(validPayload()), ok, upstream(429, "google is rate limited", { "Retry-After": "7" }));
        expect(limited.headers.get("Retry-After")).toBe("7");
        await check(limited, "rate_limited", 429);
        resetWorkerState();
        await check(await handleChatRequest(makeRequest(validPayload()), ok, upstream(401, "User not found")), "unavailable", 503);
        resetWorkerState();
        await check(await handleChatRequest(makeRequest(validPayload()), ok, upstream(429, "Rate limit exceeded: free-models-per-day")), "daily_limit", 429);
        resetWorkerState();
        await check(await handleChatRequest(makeRequest(validPayload()), ok, vi.fn(async () => { throw new Error("socket openrouter"); })), "busy", 502);
        await check(await handleChatRequest(makeRequest(validPayload()), { GEMINI_API_KEYS: "g-1" }, upstream(403, "API key not valid")), "busy", 502);
    });

    it("cools down the chosen models on the server after a model level failure", async () => {
        const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { message: "busy" } }), { status: 429 }));
        await handleChatRequest(
            makeRequest({ route: "heavy", messages: [{ role: "user", content: "x" }] }),
            { OPENROUTER_API_KEYS: "sk-1" },
            fetchMock
        );
        const first = JSON.parse(fetchMock.mock.calls[0][1].body).models;
        expect(workerPool.excluded().sort()).toEqual([...first].sort());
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
