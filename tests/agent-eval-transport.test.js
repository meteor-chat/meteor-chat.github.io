import { describe, it, expect, vi } from "vitest";
import { classifyAttemptError, createEvalTransport } from "../evals/lib/eval-transport.js";

const { ReadableStream, Response, TextEncoder } = globalThis;
const encoder = new TextEncoder();
const GROQ_KEY = "gsk_fake_transport_key_000000000000";
const OR_KEY = "sk-or-v1-fake-transport-key-111111111";

function sse(events) {
    const body = new ReadableStream({
        start(controller) {
            for (const ev of events) controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
        }
    });
    return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function agentBody(text = "halo") {
    return JSON.stringify({ route: "agent", messages: [{ role: "user", content: text }], stream: true, max_tokens: 64 });
}

async function readAll(res) {
    return new globalThis.Response(res.body).text();
}

describe("createEvalTransport", () => {
    it("calls the in-process worker and records the serving provider and model", async () => {
        const upstream = vi.fn(async () => sse([{ model: "openai/gpt-oss-120b", choices: [{ delta: { content: "siap" }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 1, total_tokens: 6 } }]));
        const t = createEvalTransport({ env: { GROQ_API_KEYS: GROQ_KEY }, upstreamFetch: upstream, minIntervalMs: 0 });
        const res = await t.fetchImpl("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: agentBody() });
        expect(res.status).toBe(200);
        const text = await readAll(res);
        expect(text).toContain("siap");
        await new Promise((r) => setTimeout(r, 10));
        expect(t.stats.requests).toBe(1);
        expect(t.stats.upstream).toHaveLength(1);
        expect(t.stats.upstream[0]).toMatchObject({ provider: "groq", host: "api.groq.com", status: 200, requestedModel: "openai/gpt-oss-120b", servedModel: "openai/gpt-oss-120b" });
        expect(typeof t.stats.upstream[0].latencyMs).toBe("number");
    });

    it("records every upstream attempt when the worker falls back to another provider", async () => {
        const upstream = vi.fn(async (url) => {
            if (String(url).includes("groq")) return new Response(JSON.stringify({ error: { message: "rate limit" } }), { status: 429 });
            return sse([{ model: "google/gemma-4-31b-it:free", choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }]);
        });
        const t = createEvalTransport({ env: { GROQ_API_KEYS: GROQ_KEY, OPENROUTER_API_KEYS: OR_KEY }, upstreamFetch: upstream, minIntervalMs: 0 });
        const res = await t.fetchImpl("/api/chat", { method: "POST", headers: {}, body: agentBody() });
        await readAll(res);
        await new Promise((r) => setTimeout(r, 10));
        const providers = t.stats.upstream.map((u) => [u.provider, u.status]);
        expect(providers[0]).toEqual(["groq", 429]);
        expect(providers.at(-1)).toEqual(["openrouter", 200]);
        expect(t.stats.upstream.at(-1).servedModel).toBe("google/gemma-4-31b-it:free");
        expect(t.stats.upstream.at(-1).requestedModel).toMatch(/:free/);
    });

    it("spaces requests with the injected sleep and enforces the request budget", async () => {
        let clock = 1000;
        const sleeps = [];
        const upstream = vi.fn(async () => sse([{ choices: [{ delta: { content: "x" }, finish_reason: "stop" }] }]));
        const t = createEvalTransport({
            env: { GROQ_API_KEYS: GROQ_KEY },
            upstreamFetch: upstream,
            minIntervalMs: 2500,
            maxRequests: 2,
            now: () => clock,
            sleep: async (ms) => {
                sleeps.push(ms);
                clock += ms;
            }
        });
        await readAll(await t.fetchImpl("/api/chat", { method: "POST", headers: {}, body: agentBody() }));
        clock += 1000;
        await readAll(await t.fetchImpl("/api/chat", { method: "POST", headers: {}, body: agentBody() }));
        expect(sleeps).toEqual([1500]);
        const err = await t.fetchImpl("/api/chat", { method: "POST", headers: {}, body: agentBody() }).catch((e) => e);
        expect(err.code).toBe("budget");
        expect(t.stats.requests).toBe(2);
        expect(t.stats.budgetExhausted).toBe(true);
    });

    it("never stores keys or authorization headers in stats", async () => {
        const upstream = vi.fn(async () => sse([{ model: "m", choices: [{ delta: { content: "x" }, finish_reason: "stop" }] }]));
        const t = createEvalTransport({ env: { GROQ_API_KEYS: GROQ_KEY }, upstreamFetch: upstream, minIntervalMs: 0 });
        await readAll(await t.fetchImpl("/api/chat", { method: "POST", headers: {}, body: agentBody() }));
        await new Promise((r) => setTimeout(r, 10));
        const dump = JSON.stringify(t.stats);
        expect(dump).not.toContain(GROQ_KEY);
        expect(dump).not.toMatch(/authorization|bearer/i);
        expect(upstream.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${GROQ_KEY}`);
    });
});

describe("classifyAttemptError", () => {
    it("separates infrastructure errors from agent errors and marks the ones that stop a run", () => {
        expect(classifyAttemptError(Object.assign(new Error("x"), { code: "rate_limited" }))).toEqual({ kind: "infra", code: "rate_limited", stop: false });
        expect(classifyAttemptError(Object.assign(new Error("x"), { code: "daily_limit" }))).toEqual({ kind: "infra", code: "daily_limit", stop: true });
        expect(classifyAttemptError(Object.assign(new Error("x"), { code: "budget" }))).toEqual({ kind: "infra", code: "budget", stop: true });
        expect(classifyAttemptError(Object.assign(new Error("x"), { code: "busy" }))).toEqual({ kind: "infra", code: "busy", stop: false });
        expect(classifyAttemptError(Object.assign(new Error("x"), { code: "not_configured" }))).toEqual({ kind: "infra", code: "not_configured", stop: true });
        expect(classifyAttemptError(Object.assign(new Error("x"), { name: "AbortError" }))).toEqual({ kind: "aborted", code: "aborted", stop: true });
        expect(classifyAttemptError(Object.assign(new Error("x"), { code: "bad_request" }))).toEqual({ kind: "agent", code: "bad_request", stop: false });
        expect(classifyAttemptError(new Error("boom"))).toEqual({ kind: "agent", code: null, stop: false });
    });
});
