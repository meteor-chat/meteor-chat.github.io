import { describe, it, expect, beforeEach, vi } from "vitest";
import {
    handleChatRequest,
    parseGroqKeys,
    parseZaiKeys,
    resetWorkerState
} from "../worker/chat-proxy.js";
import { CF_AI_MODELS } from "../worker/proxy-cf-ai.js";
import { MODEL_TIERS } from "../worker/model-pool.js";
import { signSessionToken } from "../worker/billing-crypto.js";
import { PRO_COOKIE_NAME } from "../worker/billing-route.js";

const { Request, Response, ReadableStream, TextEncoder, AbortController } = globalThis;
const encoder = new TextEncoder();

function makeRequest(body, { origin = "https://meteor-chat.example.workers.dev", extraHeaders = {}, signal } = {}) {
    return new Request("https://meteor-chat.example.workers.dev/api/chat", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Origin: origin,
            ...extraHeaders
        },
        body: JSON.stringify(body),
        signal
    });
}

function openAiSse(text = "OK", extra = {}) {
    const body = new ReadableStream({
        start(controller) {
            const chunk = {
                ...extra,
                choices: [{ delta: { content: text }, finish_reason: "stop" }]
            };
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`));
            controller.close();
        }
    });
    return new Response(body, {
        status: 200,
        headers: { "Content-Type": "text/event-stream; charset=utf-8" }
    });
}

function makeProDb() {
    return {
        prepare(sql) {
            const stmt = {
                bind() {
                    return stmt;
                },
                async first() {
                    if (sql.includes("FROM licenses")) {
                        return {
                            id: "lic-pro-1",
                            code_hint: "MTR-****-****-PRO1",
                            plan: "pro",
                            pro_until: Date.now() + 86400000
                        };
                    }
                    return { req_count: 0 };
                },
                async run() {
                    return { success: true };
                }
            };
            return stmt;
        }
    };
}

describe("multi-provider free tier failover", () => {
    beforeEach(() => {
        resetWorkerState();
    });

    it("parses Groq and Z.ai key formats with deduplication", () => {
        expect(parseGroqKeys({ GROQ_API_KEYS: "gsk-1, gsk-2\ngsk-1" })).toEqual(["gsk-1", "gsk-2"]);
        expect(parseGroqKeys({ GROQ_API_KEYS: '["gsk-a","gsk-b"]' })).toEqual(["gsk-a", "gsk-b"]);
        expect(parseGroqKeys({ GROQ_API_KEY: "gsk-single" })).toEqual(["gsk-single"]);
        expect(parseZaiKeys({ ZAI_API_KEYS: "zai-1; zai-2", ZAI_API_KEY: "zai-1" })).toEqual(["zai-1", "zai-2"]);
        expect(parseGroqKeys({})).toEqual([]);
        expect(parseZaiKeys({})).toEqual([]);
    });

    it("prioritizes Groq before OpenRouter on Free Tier and translates model reasoning parameters safely", async () => {
        const calls = [];
        const fetchMock = vi.fn(async (url, init) => {
            calls.push({ url, auth: init.headers.Authorization, body: JSON.parse(init.body) });
            return openAiSse("Halo dari Groq");
        });

        const resHeavy = await handleChatRequest(
            makeRequest({ route: "heavy", reasoning: "deep", max_tokens: 4096, messages: [{ role: "user", content: "analisis" }] }),
            { GROQ_API_KEYS: "gsk-1", OPENROUTER_API_KEYS: "sk-or-1" },
            fetchMock
        );
        expect(resHeavy.status).toBe(200);
        expect(calls[0].url).toBe("https://api.groq.com/openai/v1/chat/completions");
        expect(calls[0].auth).toBe("Bearer gsk-1");
        expect(calls[0].body.model).toBe("openai/gpt-oss-120b");
        expect(calls[0].body.max_completion_tokens).toBe(4096);
        expect(calls[0].body.max_tokens).toBeUndefined();
        expect(calls[0].body.include_reasoning).toBe(true);
        expect(calls[0].body.reasoning_effort).toBe("high");
        expect(calls[0].body.reasoning_format).toBeUndefined();
        expect(await resHeavy.text()).toContain("Halo dari Groq");

        const resStd = await handleChatRequest(
            makeRequest({ route: "standard", reasoning: "low", messages: [{ role: "user", content: "ringkas" }] }),
            { GROQ_API_KEYS: "gsk-1", OPENROUTER_API_KEYS: "sk-or-1" },
            fetchMock
        );
        expect(resStd.status).toBe(200);
        expect(calls[1].body.model).toBe("qwen/qwen3.8-27b");
        expect(calls[1].body.reasoning_format).toBe("parsed");
        expect(calls[1].body.reasoning_effort).toBe("low");

        const resAgent = await handleChatRequest(
            makeRequest({ route: "agent", messages: [{ role: "user", content: "edit index.html" }] }),
            { GROQ_API_KEYS: "gsk-1", OPENROUTER_API_KEYS: "sk-or-1" },
            fetchMock
        );
        expect(resAgent.status).toBe(200);
        expect(calls[2].body.model).toBe("openai/gpt-oss-120b");
        expect(calls[2].body.reasoning_effort).toBe("medium");
    });

    it("skips Groq automatically when prompt length exceeds the 18K char TPM guard", async () => {
        const urls = [];
        const fetchMock = vi.fn(async (url) => {
            urls.push(url);
            return openAiSse("OpenRouter panjang OK");
        });

        const longText = "a".repeat(18500);
        const res = await handleChatRequest(
            makeRequest({ route: "standard", messages: [{ role: "user", content: longText }] }),
            { GROQ_API_KEYS: "gsk-1", OPENROUTER_API_KEYS: "sk-or-1" },
            fetchMock
        );
        expect(res.status).toBe(200);
        expect(urls).toEqual(["https://openrouter.ai/api/v1/chat/completions"]);
        expect(await res.text()).toContain("OpenRouter panjang OK");
    });

    it("keeps Pro license requests routed to OpenRouter pro tier first even when Groq is configured", async () => {
        const calls = [];
        const fetchMock = vi.fn(async (url, init) => {
            calls.push({ url, body: JSON.parse(init.body) });
            return openAiSse("Pro OK");
        });

        const secret = "test-billing-secret";
        const token = await signSessionToken({ lid: "lic-pro-1" }, secret);
        const env = {
            GROQ_API_KEYS: "gsk-1",
            OPENROUTER_API_KEYS: "sk-or-1",
            PRO_SESSION_SECRET: secret,
            DB: makeProDb()
        };

        const res = await handleChatRequest(
            makeRequest(
                { route: "standard", messages: [{ role: "user", content: "halo pro" }] },
                { extraHeaders: { Cookie: `${PRO_COOKIE_NAME}=${encodeURIComponent(token)}` } }
            ),
            env,
            fetchMock
        );
        expect(res.status).toBe(200);
        expect(calls[0].url).toBe("https://openrouter.ai/api/v1/chat/completions");
        for (const m of calls[0].body.models) {
            expect(MODEL_TIERS.pro).toContain(m);
        }
        expect(await res.text()).toContain("Pro OK");
    });

    it("rotates across Gemma 4 and Gemini 2.5 on the same Google key on 429, while aborting remaining models on 401", async () => {
        const calls = [];
        const fetchMock = vi.fn(async (url) => {
            calls.push(url);
            if (calls.length === 1) {
                return new Response(JSON.stringify({ error: { message: "Quota exceeded" } }), { status: 429 });
            }
            const gemSse = new ReadableStream({
                start(controller) {
                    const thought = { candidates: [{ content: { parts: [{ thought: true, text: "thinking secret" }] } }] };
                    const answer = { candidates: [{ content: { parts: [{ text: "Jawaban Gemma 4" }] }, finishReason: "STOP" }] };
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify(thought)}\n\ndata: ${JSON.stringify(answer)}\n\n`));
                    controller.close();
                }
            });
            return new Response(gemSse, { status: 200 });
        });

        const res = await handleChatRequest(
            makeRequest({ route: "heavy", messages: [{ role: "user", content: "cek" }] }),
            { GEMINI_API_KEYS: "gem-k1" },
            fetchMock
        );
        expect(res.status).toBe(200);
        expect(calls[0]).toContain("/models/gemma-4-31b-it:streamGenerateContent");
        expect(calls[1]).toContain("/models/gemini-2.5-flash:streamGenerateContent");
        const sseText = await res.text();
        expect(sseText).toContain("Jawaban Gemma 4");
        expect(sseText).toContain('"thinking"');
        expect(sseText).not.toContain("thinking secret");

        resetWorkerState();
        const authCalls = [];
        const authMock = vi.fn(async (url, init) => {
            authCalls.push({ url, key: init.headers["x-goog-api-key"] });
            if (init.headers["x-goog-api-key"] === "gem-bad") {
                return new Response("Invalid key", { status: 401 });
            }
            return new Response(
                new ReadableStream({
                    start(c) {
                        c.enqueue(encoder.encode('data: {"candidates":[{"content":{"parts":[{"text":"OK k2"}]},"finishReason":"STOP"}]}\n\n'));
                        c.close();
                    }
                }),
                { status: 200 }
            );
        });

        const resAuth = await handleChatRequest(
            makeRequest({ route: "standard", messages: [{ role: "user", content: "cek auth" }] }),
            { GEMINI_API_KEYS: "gem-bad, gem-good" },
            authMock
        );
        expect(resAuth.status).toBe(200);
        expect(authCalls).toHaveLength(2);
        expect(authCalls[0].key).toBe("gem-bad");
        expect(authCalls[1].key).toBe("gem-good");
    });

    it("sanitizes Z.ai payloads to avoid error 1210 and rotates on concurrency error 1302", async () => {
        const sent = [];
        const fetchMock = vi.fn(async (url, init) => {
            sent.push({ url, body: JSON.parse(init.body) });
            if (sent.length === 1) {
                return new Response(JSON.stringify({ error: { code: "1302", message: "High concurrency" } }), { status: 429 });
            }
            return openAiSse("Balasan GLM Flash");
        });

        const res = await handleChatRequest(
            makeRequest({ route: "heavy", reasoning: "deep", temperature: 1.5, top_p: 0.9, stream_options: { include_usage: true }, messages: [{ role: "user", content: "kode" }] }),
            { ZAI_API_KEYS: "zai-key-1" },
            fetchMock
        );
        expect(res.status).toBe(200);
        expect(sent[0].url).toBe("https://api.z.ai/api/paas/v4/chat/completions");
        expect(sent[0].body.model).toBe("glm-4.7-flash");
        expect(sent[1].body.model).toBe("glm-4.5-flash");
        expect(sent[0].body.temperature).toBe(1);
        expect(sent[0].body.top_p).toBeUndefined();
        expect(sent[0].body.stream_options).toBeUndefined();
        expect(sent[0].body.reasoning).toBeUndefined();
        expect(sent[0].body.thinking).toEqual({ type: "enabled" });
        expect(await res.text()).toContain("Balasan GLM Flash");
    });

    it("runs Cloudflare Workers AI with native response SSE and OpenAI SSE without external API keys", async () => {
        const runCalls = [];
        const aiBinding = {
            run: vi.fn(async (model, input) => {
                runCalls.push({ model, input });
                if (model === CF_AI_MODELS.fast[0]) {
                    return new ReadableStream({
                        start(controller) {
                            controller.enqueue(encoder.encode('data: {"response":"Halo "}\n\n'));
                            controller.enqueue(encoder.encode('data: {"response":"Edge"}\n\n'));
                            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
                            controller.close();
                        }
                    });
                }
                return new ReadableStream({
                    start(controller) {
                        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Heavy Edge"},"finish_reason":"stop"}]}\n\n'));
                        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
                        controller.close();
                    }
                });
            })
        };

        const resFast = await handleChatRequest(
            makeRequest({ route: "standard", messages: [{ role: "user", content: "hai" }] }),
            { AI: aiBinding }
        );
        expect(resFast.status).toBe(200);
        expect(runCalls[0].model).toBe("@cf/google/gemma-4-26b-a4b-it");
        const fastText = await resFast.text();
        expect(fastText).toContain("Halo ");
        expect(fastText).toContain("Edge");
        expect(fastText).toContain("data: [DONE]");

        const resHeavy = await handleChatRequest(
            makeRequest({ route: "heavy", messages: [{ role: "user", content: "berat" }] }),
            { AI: aiBinding }
        );
        expect(resHeavy.status).toBe(200);
        expect(runCalls[1].model).toBe("@cf/openai/gpt-oss-120b");
        expect(await resHeavy.text()).toContain("Heavy Edge");
    });

    it("fails over cleanly across all 5 providers until Cloudflare Workers AI succeeds", async () => {
        const trace = [];
        const fetchMock = vi.fn(async (url) => {
            trace.push(url);
            return new Response(JSON.stringify({ error: { message: `Upstream error from ${url}` } }), { status: 429 });
        });
        const aiBinding = {
            run: vi.fn(async (model) => {
                trace.push(`cf:${model}`);
                return new ReadableStream({
                    start(controller) {
                        controller.enqueue(encoder.encode('data: {"response":"Penyelamat CF"}\n\n'));
                        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
                        controller.close();
                    }
                });
            })
        };

        const env = {
            GROQ_API_KEYS: "gsk-1",
            OPENROUTER_API_KEYS: "sk-or-1",
            GEMINI_API_KEYS: "gem-1",
            ZAI_API_KEYS: "zai-1",
            AI: aiBinding
        };

        const res = await handleChatRequest(
            makeRequest({ route: "standard", messages: [{ role: "user", content: "tolong" }] }),
            env,
            fetchMock
        );
        expect(res.status).toBe(200);
        expect(trace[0]).toContain("api.groq.com");
        expect(trace.some((t) => t.includes("openrouter.ai"))).toBe(true);
        expect(trace.some((t) => t.includes("generativelanguage.googleapis.com"))).toBe(true);
        expect(trace.some((t) => t.includes("api.z.ai"))).toBe(true);
        expect(trace[trace.length - 1]).toBe("cf:@cf/google/gemma-4-26b-a4b-it");
        expect(await res.text()).toContain("Penyelamat CF");
    });

    it("stops cascade immediately when client signal aborts", async () => {
        const controller = new AbortController();
        const fetchMock = vi.fn(async () => {
            controller.abort();
            throw new Error("Client aborted");
        });
        const aiBinding = { run: vi.fn() };

        const res = await handleChatRequest(
            makeRequest({ route: "standard", messages: [{ role: "user", content: "batal" }] }, { signal: controller.signal }),
            { GROQ_API_KEYS: "gsk-1", OPENROUTER_API_KEYS: "sk-or-1", AI: aiBinding },
            fetchMock
        );
        expect(res.status).toBe(502);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(aiBinding.run).not.toHaveBeenCalled();
    });

    it("never leaks any vendor name when all 5 providers fail", async () => {
        const leak = /openrouter|gemini|gemma|cloudflare|workers\.ai|groq|z\.ai|zhipu|glm|provider|secret|api key|nvidia|google/i;
        const fetchMock = vi.fn(async () =>
            new Response(JSON.stringify({ error: { message: "groq openrouter gemini zhipu google limit" } }), { status: 429 })
        );
        const aiBinding = {
            run: vi.fn(async () => {
                throw new Error("Cloudflare Workers AI daily neuron quota exceeded");
            })
        };

        const res = await handleChatRequest(
            makeRequest({ route: "standard", messages: [{ role: "user", content: "test" }] }),
            {
                GROQ_API_KEYS: "gsk-1",
                OPENROUTER_API_KEYS: "sk-or-1",
                GEMINI_API_KEYS: "gem-1",
                ZAI_API_KEYS: "zai-1",
                AI: aiBinding
            },
            fetchMock
        );
        expect(res.status).toBe(429);
        const body = await res.text();
        expect(body).not.toMatch(leak);
    });
});
