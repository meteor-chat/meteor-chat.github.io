import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { callChatAPI, getModelCooldowns, resetApiHealth } from "../src/chat/api/api-client.js";
import { state } from "../src/core/app-state.js";

const { Response, ReadableStream, TextEncoder } = globalThis;
const encoder = new TextEncoder();

const words = (n) => Array.from({ length: n }, (_, i) => `kata${i}`).join(" ");

function streamResponse(text, finish = "stop", model = "vendor/model-a") {
    const body = new ReadableStream({
        start(controller) {
            const chunk = { model, choices: [{ delta: { content: text }, finish_reason: finish }] };
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`));
            controller.close();
        }
    });
    return new Response(body, { status: 200 });
}

function errorResponse(status, message) {
    return new Response(JSON.stringify({ error: { message, code: status } }), { status });
}

function installFetch(responses) {
    const bodies = [];
    globalThis.fetch = vi.fn(async (url, init) => {
        bodies.push(JSON.parse(init.body));
        const next = responses.length > 1 ? responses.shift() : responses[0];
        return typeof next === "function" ? next() : next;
    });
    return bodies;
}

async function ask(text) {
    const promise = callChatAPI([{ role: "user", content: text }], () => {});
    await vi.advanceTimersByTimeAsync(5000);
    return promise;
}

describe("reasoning budget", () => {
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

    it("asks for low reasoning effort on ordinary questions", async () => {
        const bodies = installFetch([() => streamResponse("Halo")]);
        await ask("halo");
        await ask("untuk urusan backend, lebih baik pakai javascript atau pakai python?");
        for (const body of bodies) expect(body.reasoning).toEqual({ effort: "low" });
    });

    it("leaves heavy coding requests on the model default reasoning", async () => {
        const bodies = installFetch([() => streamResponse("Kode")]);
        await ask("buatkan kode python untuk sorting");
        expect(bodies[0].reasoning).toBeUndefined();
    });

    it("leaves logic and math puzzles on full default reasoning while keeping the fast smart model pool", async () => {
        const bodies = installFetch([() => streamResponse("Switch B is ON, Switch A is OFF and warm.")]);
        await ask("Outside the room there are 3 switches and 3 light bulbs. Your mission: identify which switch controls each bulb.");
        expect(bodies[0].reasoning).toBeUndefined();
        expect(bodies[0].models[0]).toBe("baidu/ernie-5.5-flash-preview:free");
    });

    it("retries once without the reasoning parameter when a provider rejects it", async () => {
        const bodies = installFetch([
            () => errorResponse(400, "Unsupported parameter: reasoning"),
            () => streamResponse("Halo")
        ]);
        const result = await ask("halo");
        expect(result.text).toBe("Halo");
        expect(bodies).toHaveLength(2);
        expect(bodies[0].reasoning).toEqual({ effort: "low" });
        expect(bodies[1].reasoning).toBeUndefined();
    });

    it("still fails fast on other bad requests", async () => {
        installFetch([() => errorResponse(400, "Invalid messages")]);
        const promise = callChatAPI([{ role: "user", content: "halo" }], () => {});
        const assertion = expect(promise).rejects.toMatchObject({ status: 400, type: "FATAL" });
        await vi.advanceTimersByTimeAsync(5000);
        await assertion;
    });
});

describe("truncated answers", () => {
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

    it("tries another model when a very short answer was cut off by the token limit", async () => {
        const bodies = installFetch([
            () => streamResponse("Python biasanya lebih", "length", "vendor/slow-thinker"),
            () => streamResponse(words(120), "stop", "vendor/model-b")
        ]);
        const result = await ask("untuk urusan backend, lebih baik pakai javascript atau pakai python?");
        expect(bodies).toHaveLength(2);
        expect(result.model).toBe("vendor/model-b");
        expect(result.finishReason).toBe("stop");
        expect(getModelCooldowns()).toContain("vendor/slow-thinker");
    });

    it("also retries a cut off answer of a few dozen words", async () => {
        const bodies = installFetch([
            () => streamResponse(words(47), "length", "vendor/slow-thinker"),
            () => streamResponse(words(200), "stop", "vendor/model-b")
        ]);
        const result = await ask("untuk urusan backend, lebih baik pakai javascript atau pakai python?");
        expect(bodies).toHaveLength(2);
        expect(result.model).toBe("vendor/model-b");
        expect(result.text.split(" ")).toHaveLength(200);
    });

    it("keeps the short answer as a last resort when every attempt is cut off", async () => {
        installFetch([() => streamResponse("Jawaban singkat terpotong", "length")]);
        const result = await ask("halo");
        expect(result.text).toBe("Jawaban singkat terpotong");
        expect(result.finishReason).toBe("length");
    });

    it("returns a long answer that hit the limit without retrying", async () => {
        const bodies = installFetch([() => streamResponse(words(120), "length")]);
        const result = await ask("python vs javascript untuk backend?");
        expect(bodies).toHaveLength(1);
        expect(result.finishReason).toBe("length");
        expect(result.text.split(" ")).toHaveLength(120);
    });

    it("gives answers enough token room to survive long reasoning", async () => {
        const bodies = installFetch([() => streamResponse("Halo")]);
        await ask("halo");
        await ask("React atau Vue untuk pemula?");
        await ask("buatkan kode python untuk sorting");
        expect(bodies[0].max_tokens).toBe(2048);
        expect(bodies[1].max_tokens).toBe(2048);
        expect(bodies[2].max_tokens).toBe(2560);
    });

    it("does not retry normal answers", async () => {
        const bodies = installFetch([() => streamResponse("Halo juga!")]);
        const result = await ask("halo");
        expect(bodies).toHaveLength(1);
        expect(result.text).toBe("Halo juga!");
    });

    it("cools down a model that burns all tokens on hidden reasoning and escalates max_tokens on failover", async () => {
        const reasoningOnly = (model, reasoningText) => {
            const body = new ReadableStream({
                start(controller) {
                    const chunk = { model, choices: [{ delta: { reasoning: reasoningText }, finish_reason: "length" }] };
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`));
                    controller.close();
                }
            });
            return new Response(body, { status: 200 });
        };

        const statuses = [];
        const bodies = installFetch([
            () => reasoningOnly("vendor/looping-thinker", "checking x=1, x=2..."),
            () => streamResponse("No solution exists for positive integers.", "stop", "baidu/ernie-5.5-flash-preview:free")
        ]);
        const promise = callChatAPI([{ role: "user", content: "Three positive whole numbers sum to 30" }], () => {}, (s) => statuses.push(s));
        await vi.advanceTimersByTimeAsync(5000);
        const result = await promise;
        expect(bodies).toHaveLength(2);
        expect(bodies[1].max_tokens).toBe(3584);
        expect(result.text).toContain("No solution");
        expect(getModelCooldowns()).toContain("vendor/looping-thinker");
        expect(statuses).toContain("Mencoba model lain...");
    });

    it("aborts and fails over immediately when hidden reasoning exceeds character budget without visible content", async () => {
        const hugeReasoning = new ReadableStream({
            start(controller) {
                const chunk = { model: "vendor/endless-thinker", choices: [{ delta: { reasoning: "a".repeat(6200) } }] };
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
            }
        });
        const bodies = installFetch([
            () => new Response(hugeReasoning, { status: 200 }),
            () => streamResponse("Jawaban cepat dari model kedua.", "stop", "vendor/fast-answer")
        ]);
        const result = await ask("soal logika rumit");
        expect(bodies).toHaveLength(2);
        expect(result.text).toBe("Jawaban cepat dari model kedua.");
        expect(getModelCooldowns()).toContain("vendor/endless-thinker");
    });
});
