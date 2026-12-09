import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync, existsSync } from "fs";
import { handleChatRequest, resetWorkerState } from "../worker/chat-proxy.js";
import { CHAT_ENDPOINT } from "../src/core/config.js";

const { Request, Response } = globalThis;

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

describe("worker chat errors", () => {
    beforeEach(() => {
        resetWorkerState();
    });

    it("answers every failure with a generic coded error that names no vendor", async () => {
        const leak = /openrouter|gemini|gemma|cloudflare|workers\.ai|groq|z\.ai|zhipu|glm|provider|secret|api key|nvidia|google/i;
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
});

describe("cloudflare hosting security and config hygiene", () => {
    it("removes all exposed OpenRouter API keys from client config and targets /api/chat", () => {
        expect(CHAT_ENDPOINT).toBe("/api/chat");
        const configSource = readFileSync("src/core/config.js", "utf8");
        expect(configSource).not.toMatch(/sk-or-v1-|:free|openrouter/i);
    });

    it("includes Cloudflare Workers assets config, ignore rules, headers, and redirects", () => {
        expect(existsSync("wrangler.jsonc")).toBe(true);
        expect(existsSync(".assetsignore")).toBe(true);
        expect(existsSync("_headers")).toBe(true);
        expect(existsSync("_redirects")).toBe(true);

        const wrangler = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
        expect(wrangler.main).toBe("worker/index.js");
        expect(wrangler.ai?.binding).toBe("AI");
        expect(wrangler.assets.run_worker_first).toEqual(["/api/*"]);
        expect(wrangler.assets.not_found_handling).toBe("404-page");

        const ignore = readFileSync(".assetsignore", "utf8");
        expect(ignore).toContain(".dev.vars");
        expect(ignore).toContain("worker");
        expect(ignore).toContain("tests");
        expect(ignore).toContain("package.json");
        expect(ignore.split(/\r?\n/).map((line) => line.trim())).toContain(".kiro");
        expect(ignore.split(/\r?\n/).map((line) => line.trim())).toContain("evals");
    });
});
