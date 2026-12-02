import { describe, it, expect } from "vitest";
import { createSseScrubber } from "../worker/sse-scrub.js";
import { createThinkFilter } from "../worker/think-filter.js";
import { createStageTracker, STAGES } from "../worker/thinking-stage.js";
import { classifyUpstream, ERROR_TEXT, publicStatus } from "../worker/error-map.js";
import { createModelPool } from "../worker/model-pool.js";

const { ReadableStream, TextEncoder, TextDecoder } = globalThis;
const encoder = new TextEncoder();
const pool = createModelPool();
const LEAK_PATTERN = /openrouter|provider|gemini|google|nvidia|nemotron|gemma|baidu|ernie|cohere|liquid|cloudflare|gen-\d|cost/i;

async function scrub(pieces) {
    const source = new ReadableStream({
        start(controller) {
            for (const p of pieces) controller.enqueue(encoder.encode(p));
            controller.close();
        }
    });
    const reader = source.pipeThrough(createSseScrubber({ aliasFor: pool.aliasFor })).getReader();
    const decoder = new TextDecoder();
    let text = "";
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        text += decoder.decode(value, { stream: true });
    }
    const events = text.split("\n\n").filter(Boolean);
    const json = events.filter((e) => e.startsWith("data: {")).map((e) => JSON.parse(e.slice(6)));
    return { text, events, json };
}

const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
const upstreamChunk = (delta, extra = {}) => sse({
    id: "gen-1764000000-abc",
    provider: "Google AI Studio",
    model: "nvidia/nemotron-3.5-lightning-20260807",
    object: "chat.completion.chunk",
    created: 1764000000,
    system_fingerprint: "fp_123",
    choices: [{ index: 0, delta: { role: "assistant", ...delta }, finish_reason: null, native_finish_reason: null, logprobs: null }],
    ...extra
});

describe("worker SSE scrubber", () => {
    it("removes every model, vendor, and provider trace from a realistic stream", async () => {
        const reasoning = "Okay, let me think about the puzzle. Suppose A is TRUE. ".repeat(40);
        const { text, json } = await scrub([
            ": OPENROUTER PROCESSING\n\n",
            upstreamChunk({ content: "", reasoning, reasoning_details: [{ type: "reasoning.text", text: reasoning, format: "google-gemini-v1" }] }),
            upstreamChunk({ content: "Halo, aku " }),
            upstreamChunk({ content: "Meteor." }),
            sse({
                id: "gen-1764000000-abc",
                provider: "Google AI Studio",
                model: "nvidia/nemotron-3.5-lightning-20260807",
                choices: [{ index: 0, delta: { content: "" }, finish_reason: "stop", native_finish_reason: "STOP" }],
                usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30, cost: 0, is_byok: false, completion_tokens_details: { reasoning_tokens: 12 } }
            }),
            "data: [DONE]\n\n"
        ]);
        expect(text).not.toMatch(LEAK_PATTERN);
        expect(text).not.toContain("Suppose A is TRUE");
        expect(text).toContain(": ping");
        expect(text.trim().endsWith("data: [DONE]")).toBe(true);
        const content = json.map((j) => j.choices?.[0]?.delta?.content || "").join("");
        expect(content).toBe("Halo, aku Meteor.");
        const alias = pool.aliasFor("nvidia/nemotron-3.5-lightning:free");
        for (const j of json.filter((x) => x.choices)) expect(j.route).toBe(alias);
        const last = json.filter((x) => x.choices).pop();
        expect(last.choices[0].finish_reason).toBe("stop");
        expect(last.usage).toEqual({ prompt_tokens: 10, completion_tokens: 20, total_tokens: 30, completion_tokens_details: { reasoning_tokens: 12 } });
        const thinking = json.filter((x) => x.meteor).map((x) => x.meteor.thinking);
        expect(thinking.length).toBeGreaterThan(0);
        expect(thinking[0].chars).toBe(reasoning.length);
        expect(STAGES).toContain(thinking[0].stage);
        for (const j of json) expect(Object.keys(j).every((k) => ["choices", "route", "usage", "meteor", "error"].includes(k))).toBe(true);
    });

    it("hides inline think tags even when split across chunks and counts them as thinking", async () => {
        const { json, text } = await scrub([
            upstreamChunk({ content: "<thi" }),
            upstreamChunk({ content: "nk>I am Gemma, made by Google. Let me check" }),
            upstreamChunk({ content: " twice.</th" }),
            upstreamChunk({ content: "ink>Jawaban: 42" }),
            upstreamChunk({ content: "" }, { choices: [{ delta: {}, finish_reason: "stop" }] }),
            "data: [DONE]\n\n"
        ]);
        expect(text).not.toMatch(/gemma|google|let me check/i);
        expect(json.map((j) => j.choices?.[0]?.delta?.content || "").join("")).toBe("Jawaban: 42");
        const thinking = json.filter((x) => x.meteor).map((x) => x.meteor.thinking);
        expect(thinking.at(-1).chars).toBe("I am Gemma, made by Google. Let me check twice.".length);
    });

    it("turns mid-stream upstream errors into generic Meteor errors", async () => {
        const { json, text } = await scrub([
            upstreamChunk({ content: "Mulai" }),
            sse({ error: { code: 429, message: "nvidia/nemotron is temporarily rate-limited upstream by Google AI Studio", metadata: { provider_name: "Google" } } }),
            "{\"error\":{\"code\":502,\"message\":\"OpenRouter upstream failure\"}}\n"
        ]);
        expect(text).not.toMatch(LEAK_PATTERN);
        const errors = json.filter((j) => j.error).map((j) => j.error);
        expect(errors).toEqual([
            { code: "rate_limited", message: ERROR_TEXT.rate_limited },
            { code: "busy", message: ERROR_TEXT.busy }
        ]);
    });

    it("keeps unknown models without a route, ignores junk, and handles a stream without a newline at the end", async () => {
        const { json, text } = await scrub([
            "event: noise\n",
            "data: not-json\n\n",
            "data:\n\n",
            sse({ model: "some/unknown-model", choices: [{ delta: { content: "Hai" } }] }),
            "data: {\"choices\":[{\"delta\":{\"content\":\" lagi\"},\"finish_reason\":\"length\"}]}"
        ]);
        expect(text).not.toContain("some/unknown-model");
        expect(json.every((j) => j.route === undefined)).toBe(true);
        expect(json.map((j) => j.choices[0].delta.content || "").join("")).toBe("Hai lagi");
        expect(json.at(-1).choices[0].finish_reason).toBe("length");
    });

    it("throttles thinking events to stage changes or every 1500 characters", async () => {
        const pieces = Array.from({ length: 20 }, () => upstreamChunk({ reasoning: "x".repeat(300) }));
        const { json } = await scrub(pieces);
        const thinking = json.filter((x) => x.meteor).map((x) => x.meteor.thinking);
        expect(thinking.length).toBeLessThanOrEqual(6);
        expect(thinking.at(-1).chars).toBeGreaterThanOrEqual(4500);
        expect(thinking[0]).toEqual({ chars: 300, stage: "understand" });
    });
});

describe("streaming think filter", () => {
    it("passes plain text, math comparisons, and stray closing tags through", () => {
        const f = createThinkFilter();
        expect(f.push("a < b dan <b>tebal</b>").visible).toBe("a < b dan <b>tebal</b>");
        expect(f.push("akhir</think>").visible).toBe("akhir</think>");
        expect(f.push("<").visible).toBe("");
        expect(f.push(" 3").visible).toBe("< 3");
        expect(f.flush()).toEqual({ visible: "", hidden: "" });
    });

    it("supports all tag names case-insensitively and flushes an unclosed block as hidden", () => {
        const f = createThinkFilter();
        expect(f.push("A<Thought>x</THOUGHT>B<reasoning>y")).toEqual({ visible: "AB", hidden: "xy" });
        expect(f.push("z</reaso")).toEqual({ visible: "", hidden: "z" });
        expect(f.flush()).toEqual({ visible: "", hidden: "</reaso" });
        const g = createThinkFilter();
        g.push("<thin");
        expect(g.flush()).toEqual({ visible: "<thin", hidden: "" });
        expect(createThinkFilter().push(undefined)).toEqual({ visible: "", hidden: "" });
    });
});

describe("thinking stage heuristic", () => {
    it("only moves forward through the stages", () => {
        const t = createStageTracker();
        expect(t.stage).toBe("understand");
        expect(t.feed("Let me read the question carefully. ".repeat(5))).toBe("understand");
        expect(t.feed("Suppose A is RANDOM. ")).toBe("explore");
        expect(t.feed("Let me verify this. ".repeat(40))).toBe("verify");
        expect(t.feed("Coba kasus lain. ".repeat(5))).toBe("verify");
        expect(t.feed("So the answer is clear. ".repeat(20))).toBe("conclude");
        expect(t.feed("")).toBe("conclude");
        expect(t.chars).toBeGreaterThan(1500);
    });

    it("treats long reasoning as exploring even without keywords and understands Indonesian", () => {
        const t = createStageTracker();
        expect(t.feed("z".repeat(1300))).toBe("explore");
        const id = createStageTracker();
        id.feed("q".repeat(950));
        expect(id.feed(" pastikan hasilnya benar")).toBe("verify");
    });
});

describe("worker error map", () => {
    it("classifies upstream failures into generic codes", () => {
        expect(classifyUpstream(429, "Rate limit exceeded: free-models-per-day")).toBe("daily_limit");
        expect(classifyUpstream(429, "slow down")).toBe("rate_limited");
        expect(classifyUpstream(400, "Unsupported parameter: reasoning")).toBe("reasoning_unsupported");
        expect(classifyUpstream(400, "bad")).toBe("bad_request");
        expect(classifyUpstream(404, "No endpoints found")).toBe("unavailable");
        expect(classifyUpstream(401)).toBe("unavailable");
        expect(classifyUpstream(503, null)).toBe("busy");
        for (const text of Object.values(ERROR_TEXT)) expect(text).not.toMatch(LEAK_PATTERN);
    });

    it("never exposes credential failures as auth errors", () => {
        expect(publicStatus(401)).toBe(503);
        expect(publicStatus(402)).toBe(503);
        expect(publicStatus(429)).toBe(429);
        expect(publicStatus(200)).toBe(502);
        expect(publicStatus(undefined)).toBe(502);
    });
});
