import { describe, it, expect, beforeEach, vi } from "vitest";
import { handleChatRequest, resetWorkerState, sanitizePayload } from "../worker/chat-proxy.js";
import { MAX_AGENT_BODY_BYTES, MAX_BODY_BYTES, stripProviderSignatures } from "../worker/proxy-payload.js";
import { createSseScrubber } from "../worker/sse-scrub.js";
import { GROQ_MAX_CHARS } from "../worker/proxy-groq.js";
import { METEOR_AGENT_PROMPT } from "../worker/meteor-prompt.js";

const { Request, Response, ReadableStream, TextEncoder, TextDecoder } = globalThis;
const encoder = new TextEncoder();

function makeRequest(body, origin = "https://meteor-chat.example.workers.dev") {
    return new Request("https://meteor-chat.example.workers.dev/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify(body)
    });
}

const SAMPLE_TOOLS = [
    {
        type: "function",
        function: {
            name: "read_file",
            description: "Read numbered lines from a file.",
            parameters: {
                type: "object",
                properties: { path: { type: "string" } },
                required: ["path"]
            }
        }
    }
];

describe("worker agent tool-calling pipeline", () => {
    beforeEach(() => {
        resetWorkerState();
    });

    it("accepts agent tool schemas, assistant tool_calls, and tool role results while keeping normal 100KB guard", async () => {
        const sanitized = sanitizePayload({
            route: "agent",
            tools: SAMPLE_TOOLS,
            tool_choice: "auto",
            messages: [
                { role: "user", content: "baca app.js" },
                {
                    role: "assistant",
                    content: null,
                    tool_calls: [
                        { id: "call_1", type: "function", function: { name: "read_file", arguments: '{"path":"app.js"}', sig: "sig_opaque" } }
                    ]
                },
                { role: "tool", tool_call_id: "call_1", name: "read_file", content: "1: const x = 1;" }
            ]
        });
        expect(sanitized.error).toBeUndefined();
        expect(sanitized.route).toBe("agent");
        expect(sanitized.payload.tools).toHaveLength(1);
        expect(sanitized.payload.messages[1].tool_calls[0].function.sig).toBe("sig_opaque");

        const stripped = stripProviderSignatures(sanitized.payload);
        expect(stripped.messages[1].tool_calls[0].function.sig).toBeUndefined();

        const bigNormal = "x".repeat(MAX_BODY_BYTES + 2000);
        const normalRes = await handleChatRequest(
            makeRequest({ route: "standard", messages: [{ role: "user", content: bigNormal }] }),
            { GROQ_API_KEYS: "gsk-1" }
        );
        expect(normalRes.status).toBe(413);

        const bigAgent = "x".repeat(MAX_BODY_BYTES + 2000);
        expect(bigAgent.length).toBeLessThan(MAX_AGENT_BODY_BYTES);
        const fetchMock = vi.fn(async () => new Response(
            new ReadableStream({
                start(c) {
                    c.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"OK besar"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'));
                    c.close();
                }
            }),
            { status: 200 }
        ));
        const agentRes = await handleChatRequest(
            makeRequest({ route: "agent", tools: SAMPLE_TOOLS, messages: [{ role: "user", content: bigAgent }] }),
            { OPENROUTER_API_KEYS: "sk-1" },
            fetchMock
        );
        expect(agentRes.status).toBe(200);
    });

    it("preserves streamed delta.tool_calls and finish_reason tool_calls through sse-scrub without vendor leaks", async () => {
        const source = new ReadableStream({
            start(controller) {
                const c1 = {
                    provider: "Groq",
                    model: "openai/gpt-oss-120b",
                    choices: [{ delta: { tool_calls: [{ index: 0, id: "tc_1", type: "function", function: { name: "read_file", arguments: '{"pa' } }] }, finish_reason: null }]
                };
                const c2 = {
                    provider: "Groq",
                    choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'th":"a.js"}', sig: "sig_9" } }] }, finish_reason: "tool_calls" }]
                };
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(c1)}\n\ndata: ${JSON.stringify(c2)}\n\ndata: [DONE]\n\n`));
                controller.close();
            }
        });
        const reader = source.pipeThrough(createSseScrubber()).getReader();
        const decoder = new TextDecoder();
        let raw = "";
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            raw += decoder.decode(value, { stream: true });
        }
        expect(raw).not.toMatch(/groq|gpt-oss/i);
        const events = raw.split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
        expect(events[0].choices[0].delta.tool_calls[0].id).toBe("tc_1");
        expect(events[1].choices[0].delta.tool_calls[0].function.sig).toBe("sig_9");
        expect(events[1].choices[0].finish_reason).toBe("tool_calls");
    });

    it("routes agent prompts through Groq with METEOR_AGENT_PROMPT and skips Groq when tools + messages exceed TPM cap", async () => {
        const calls = [];
        const fetchMock = vi.fn(async (url, init) => {
            calls.push({ url, body: JSON.parse(init.body) });
            return new Response(
                new ReadableStream({
                    start(c) {
                        c.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Siap"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'));
                        c.close();
                    }
                }),
                { status: 200 }
            );
        });

        const res1 = await handleChatRequest(
            makeRequest({ route: "agent", tools: SAMPLE_TOOLS, tool_choice: "auto", messages: [{ role: "user", content: "cek" }] }),
            { GROQ_API_KEYS: "gsk-1", ZAI_API_KEYS: "zai-1" },
            fetchMock
        );
        expect(res1.status).toBe(200);
        expect(calls[0].url).toBe("https://api.groq.com/openai/v1/chat/completions");
        expect(calls[0].body.tools).toHaveLength(1);
        expect(calls[0].body.messages[0].content).toContain(METEOR_AGENT_PROMPT);

        const oversizedMsg = "x".repeat(GROQ_MAX_CHARS - 100);
        const res2 = await handleChatRequest(
            makeRequest({ route: "agent", tools: SAMPLE_TOOLS, messages: [{ role: "user", content: oversizedMsg }] }),
            { GROQ_API_KEYS: "gsk-1", ZAI_API_KEYS: "zai-1" },
            fetchMock
        );
        expect(res2.status).toBe(200);
        expect(calls[1].url).toBe("https://api.z.ai/api/paas/v4/chat/completions");
    });

    it("translates tools, functionCall with thoughtSignature, and functionResponse cleanly for Google AI Studio and Workers AI", async () => {
        const captured = [];
        const fetchMock = vi.fn(async (url, init) => {
            captured.push({ url, body: JSON.parse(init.body) });
            const gemSse = new ReadableStream({
                start(c) {
                    const part = { functionCall: { name: "read_file", args: { path: "app.js" } }, thoughtSignature: "tsig_abc" };
                    c.enqueue(encoder.encode(`data: ${JSON.stringify({ candidates: [{ content: { parts: [part] }, finishReason: "STOP" }] })}\n\n`));
                    c.close();
                }
            });
            return new Response(gemSse, { status: 200 });
        });

        const res = await handleChatRequest(
            makeRequest({
                route: "agent",
                tools: SAMPLE_TOOLS,
                messages: [
                    { role: "user", content: "baca app.js" },
                    { role: "assistant", content: null, tool_calls: [{ id: "call_0", type: "function", function: { name: "read_file", arguments: '{"path":"index.js"}', sig: "prev_sig" } }] },
                    { role: "tool", tool_call_id: "call_0", name: "read_file", content: "1: ok" }
                ]
            }),
            { GEMINI_API_KEYS: "gem-1" },
            fetchMock
        );
        expect(res.status).toBe(200);
        const sent = captured[0].body;
        expect(sent.tools[0].functionDeclarations[0].name).toBe("read_file");
        expect(sent.tools[0].functionDeclarations[0].parameters.type).toBe("OBJECT");
        expect(sent.tools[0].functionDeclarations[0].parameters.properties.path.type).toBe("STRING");
        expect(sent.generationConfig.thinkingConfig).toBeUndefined();
        expect(sent.contents[1]).toEqual({
            role: "model",
            parts: [{ functionCall: { name: "read_file", args: { path: "index.js" } }, thoughtSignature: "prev_sig" }]
        });
        expect(sent.contents[2]).toEqual({
            role: "function",
            parts: [{ functionResponse: { name: "read_file", response: { output: "1: ok" } } }]
        });
        const sseOut = await res.text();
        expect(sseOut).toContain('"finish_reason":"tool_calls"');
        expect(sseOut).toContain('"sig":"tsig_abc"');

        const aiBinding = {
            run: vi.fn(async () => ({
                tool_calls: [{ id: "cf_1", name: "read_file", arguments: { path: "cf.js" } }]
            }))
        };
        const cfRes = await handleChatRequest(
            makeRequest({ route: "agent", tools: SAMPLE_TOOLS, messages: [{ role: "user", content: "baca cf.js" }] }),
            { AI: aiBinding }
        );
        expect(cfRes.status).toBe(200);
        const cfText = await cfRes.text();
        expect(cfText).toContain('"name":"read_file"');
        expect(cfText).toContain('"finish_reason":"tool_calls"');
    });
});
