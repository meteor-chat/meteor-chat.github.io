import { describe, it, expect, vi, beforeEach } from "vitest";
import { handleChatRequest, resetWorkerState, sanitizePayload, workerPool } from "../worker/chat-proxy.js";
import { PROVIDER_MODELS, aliasForProviderModel, resolvePreferredAlias } from "../worker/provider-alias.js";
import { createMemoryWorkspace } from "../src/agent/workspace-idb.js";
import { runAgentTurn } from "../src/agent/agent-loop.js";

const { Request, Response, ReadableStream, TextEncoder } = globalThis;
const encoder = new TextEncoder();
const ORIGIN = "https://meteor-chat.example.workers.dev";

function sse(events) {
    return new Response(new ReadableStream({
        start(c) {
            for (const ev of events) c.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
            c.enqueue(encoder.encode("data: [DONE]\n\n"));
            c.close();
        }
    }), { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function agentRequest(extra = {}) {
    return new Request(`${ORIGIN}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: ORIGIN },
        body: JSON.stringify({ route: "agent", messages: [{ role: "user", content: "hai" }], stream: true, ...extra })
    });
}

async function routesOf(res) {
    const text = await res.text();
    return text.split("\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)).route).filter(Boolean);
}

beforeEach(() => {
    resetWorkerState();
});

describe("provider aliases", () => {
    it("gives every provider model a stable alias that resolves back", () => {
        const prefixes = { groq: "g", gemini: "m", zai: "z", cf: "c" };
        for (const [provider, { prefix, models }] of Object.entries(PROVIDER_MODELS)) {
            expect(prefix).toBe(prefixes[provider]);
            expect(models.length).toBeGreaterThan(0);
            models.forEach((model, i) => {
                const alias = aliasForProviderModel(provider, model);
                expect(alias).toBe(`${prefix}${i + 1}`);
                expect(resolvePreferredAlias(alias)).toEqual({ provider, model });
            });
        }
        expect(aliasForProviderModel("groq", "openai/gpt-oss-120b")).toBe("g1");
        expect(resolvePreferredAlias("m2")).toEqual({ provider: "gemini", model: "gemini-2.5-flash" });
        expect(resolvePreferredAlias("g99")).toBeNull();
        expect(resolvePreferredAlias("r4")).toBeNull();
        expect(resolvePreferredAlias("x1")).toBeNull();
    });

    it("accepts only well-formed prefer aliases", () => {
        const base = { route: "agent", messages: [{ role: "user", content: "x" }] };
        expect(sanitizePayload({ ...base, prefer: "g1" }).prefer).toBe("g1");
        expect(sanitizePayload({ ...base, prefer: "r12" }).prefer).toBe("r12");
        expect(sanitizePayload({ ...base, prefer: "openai/gpt-oss-120b" }).prefer).toBeNull();
        expect(sanitizePayload({ ...base, prefer: 5 }).prefer).toBeNull();
        expect(sanitizePayload(base).prefer).toBeNull();
    });
});

describe("serving model alias in the stream", () => {
    it("labels a Groq answer with its alias", async () => {
        const fetchMock = vi.fn(async () => sse([{ model: "openai/gpt-oss-120b", choices: [{ delta: { content: "hai" }, finish_reason: "stop" }] }]));
        const res = await handleChatRequest(agentRequest(), { GROQ_API_KEYS: "gsk-1" }, fetchMock);
        expect(res.status).toBe(200);
        expect(await routesOf(res)).toContain("g1");
    });
});

describe("prefer keeps one model per turn", () => {
    it("tries the preferred Gemini model first and falls back with a new alias", async () => {
        const calls = [];
        const fetchMock = vi.fn(async (url) => {
            calls.push(String(url));
            if (String(url).includes("generativelanguage")) return new Response("{}", { status: 500 });
            return sse([{ model: "glm-4.7-flash", choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }]);
        });
        const res = await handleChatRequest(agentRequest({ prefer: "m2" }), { GEMINI_API_KEYS: "gem-1", ZAI_API_KEYS: "zai-1" }, fetchMock);
        expect(calls[0]).toContain("/gemini-2.5-flash:streamGenerateContent");
        expect(res.status).toBe(200);
        expect(await routesOf(res)).toContain("z1");
    });

    it("asks OpenRouter for only the preferred model", async () => {
        const model = workerPool.modelForAlias("r4");
        const bodies = [];
        const fetchMock = vi.fn(async (_url, init) => {
            bodies.push(JSON.parse(init.body));
            return sse([{ model, choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }]);
        });
        const res = await handleChatRequest(agentRequest({ prefer: "r4" }), { OPENROUTER_API_KEYS: "sk-1" }, fetchMock);
        expect(bodies[0].models).toEqual([model]);
        expect(await routesOf(res)).toContain("r4");
    });

    it("ignores an unknown prefer alias", async () => {
        const fetchMock = vi.fn(async () => sse([{ model: "openai/gpt-oss-120b", choices: [{ delta: { content: "hai" }, finish_reason: "stop" }] }]));
        const res = await handleChatRequest(agentRequest({ prefer: "g99" }), { GROQ_API_KEYS: "gsk-1" }, fetchMock);
        expect(await routesOf(res)).toContain("g1");
    });
});

describe("agent loop sends prefer", () => {
    it("sends no prefer on the first step and the previous alias afterwards", async () => {
        const ws = createMemoryWorkspace({ "a.txt": "a" });
        const bodies = [];
        const steps = [
            () => sse([{ route: "g2", choices: [{ delta: { tool_calls: [{ index: 0, id: "r1", type: "function", function: { name: "read_file", arguments: "{\"path\":\"a.txt\"}" } }] }, finish_reason: "tool_calls" }] }]),
            () => sse([{ route: "g2", choices: [{ delta: { content: "isi a" }, finish_reason: "stop" }] }])
        ];
        const fetchImpl = vi.fn(async (_url, init) => {
            bodies.push(JSON.parse(init.body));
            return steps.shift()();
        });
        await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "baca a.txt" }], fetchImpl });
        expect(bodies[0].prefer).toBeUndefined();
        expect(bodies[1].prefer).toBe("g2");
    });
});
