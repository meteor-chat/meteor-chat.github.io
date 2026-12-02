import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "fs";
import { callChatAPI, resetApiHealth } from "../src/chat/api/api-client.js";
import { parseStream } from "../src/chat/api/api-stream.js";
import { state } from "../src/core/app-state.js";

const { Response, ReadableStream, TextEncoder } = globalThis;
const encoder = new TextEncoder();

function sseBody(events) {
    const text = events.map((e) => (typeof e === "string" && e.startsWith(":") ? `${e}\n\n` : `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`)).join("");
    return new ReadableStream({
        start(controller) {
            controller.enqueue(encoder.encode(text));
            controller.close();
        }
    });
}

const content = (text, extra = {}) => ({ route: "r3", choices: [{ delta: { content: text } }], ...extra });

describe("stream diagnostics", () => {
    it("returns the route alias, usage, and finish reason", async () => {
        const chunks = [];
        const events = [
            ": ping",
            content("Ha"),
            content("lo", { choices: [{ delta: { content: "lo" }, finish_reason: "stop" }] }),
            { route: "r9", choices: [], usage: { prompt_tokens: 5, completion_tokens: 9, completion_tokens_details: { reasoning_tokens: 4 } } },
            "[DONE]"
        ];
        const result = await parseStream(sseBody(events), (c) => chunks.push(c));
        expect(chunks.join("")).toBe("Halo");
        expect(result.route).toBe("r3");
        expect(result.model).toBeUndefined();
        expect(result.finishReason).toBe("stop");
        expect(result.usage.completion_tokens_details.reasoning_tokens).toBe(4);
    });

    it("reports a null route when the stream never names one", async () => {
        const result = await parseStream(sseBody([{ choices: [{ delta: { content: "x" } }] }, "[DONE]"]), () => {});
        expect(result.route).toBeNull();
    });

    it("forwards thinking progress with stage and route but never as answer text", async () => {
        const chunks = [];
        const progress = [];
        await parseStream(sseBody([
            { route: "r2", meteor: { thinking: { chars: 300, stage: "understand" } } },
            { route: "r2", meteor: { thinking: { chars: 1800, stage: "explore" } } },
            { route: "r2", meteor: { thinking: { chars: 1800, stage: "explore" } } },
            content("Jawab"),
            "[DONE]"
        ]), (c) => chunks.push(c), null, (chars, stage, route) => progress.push([chars, stage, route]));
        expect(chunks).toEqual(["Jawab"]);
        expect(progress).toEqual([[300, "understand", "r2"], [1800, "explore", "r2"]]);
    });

    it("still counts raw reasoning deltas from an older stream format", async () => {
        const progress = [];
        const result = await parseStream(sseBody([{ choices: [{ delta: { reasoning: "abcd" } }] }, { choices: [{ delta: { reasoning_content: "ef" } }] }]), () => {}, null, (c) => progress.push(c));
        expect(progress).toEqual([4, 6]);
        expect(result.thinkingChars).toBe(6);
    });

    it("throws a generic Meteor error instead of the raw stream error text", async () => {
        const promise = parseStream(sseBody([{ error: { code: "rate_limited", message: "nvidia is rate limited by provider" } }]), () => {});
        await expect(promise).rejects.toMatchObject({ message: "Meteor sedang ramai. Coba lagi beberapa saat lagi.", stream: true, type: "RATE_LIMIT" });
        const unknown = parseStream(sseBody([{ error: { code: "weird", message: "OpenRouter down" } }]), () => {});
        await expect(unknown).rejects.toMatchObject({ message: "Meteor sedang mengalami gangguan. Coba lagi sebentar." });
    });
});

describe("usage log diagnostics", () => {
    const originalFetch = globalThis.fetch;

    beforeEach(() => {
        vi.useFakeTimers();
        resetApiHealth();
        state.jadwalData = {};
        state.usageLog = [];
    });

    afterEach(() => {
        vi.useRealTimers();
        globalThis.fetch = originalFetch;
    });

    it("records the route alias, finish reason, and reasoning tokens of each answer", async () => {
        globalThis.fetch = vi.fn(async () => new Response(sseBody([
            content("Halo", { choices: [{ delta: { content: "Halo" }, finish_reason: "stop" }] }),
            { choices: [], usage: { prompt_tokens: 12, completion_tokens: 30, total_tokens: 42, completion_tokens_details: { reasoning_tokens: 21 } } },
            "[DONE]"
        ]), { status: 200 }));
        const promise = callChatAPI([{ role: "user", content: "halo" }], () => {});
        await vi.advanceTimersByTimeAsync(2000);
        const result = await promise;
        expect(result.route).toBe("r3");
        expect(state.usageLog).toHaveLength(1);
        expect(state.usageLog[0]).toMatchObject({ route: "r3", finishReason: "stop", reasoning_tokens: 21, completion_tokens: 30 });
        expect(state.usageLog[0].model).toBeUndefined();
        expect(state.usageLog[0].provider).toBeUndefined();
    });

    it("defaults reasoning tokens to zero when the detail is missing", async () => {
        globalThis.fetch = vi.fn(async () => new Response(sseBody([
            content("Halo"),
            { choices: [], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } },
            "[DONE]"
        ]), { status: 200 }));
        const promise = callChatAPI([{ role: "user", content: "halo" }], () => {});
        await vi.advanceTimersByTimeAsync(2000);
        await promise;
        expect(state.usageLog[0].reasoning_tokens).toBe(0);
    });
});

describe("config formatting", () => {
    it("keeps only the endpoint and prompt guides in the client config", () => {
        const source = readFileSync("src/core/config.js", "utf8");
        expect(source).toMatch(/^export const CHAT_ENDPOINT = "\/api\/chat";/m);
        expect(source).not.toMatch(/SYSTEM_MESSAGE|MODEL_TIERS|PROVIDERS|CONFIG_API_KEYS|:free/);
        expect(source).not.toMatch(/\};export const/);
    });
});
