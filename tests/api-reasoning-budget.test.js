import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { callChatAPI, resetApiHealth, FULL_REASONING, LOW_REASONING, HEAVY_DEADLINE_MS } from "../src/chat/api/api-client.js";
import { state } from "../src/core/app-state.js";

const { Response, ReadableStream, TextEncoder } = globalThis;
const encoder = new TextEncoder();
const PUZZLE = "Three gods stand before you: A, B, and C. Your mission is to identify all three gods with exactly 3 questions.";

function controlledStream() {
    let ctrl;
    const body = new ReadableStream({ start(c) { ctrl = c; } });
    const send = (obj) => ctrl.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
    return {
        response: new Response(body, { status: 200 }),
        thinking: (chars, stage = "explore", route = "r4") => send({ route, meteor: { thinking: { chars, stage } } }),
        ping: () => ctrl.enqueue(encoder.encode(": ping\n\n")),
        answer: (text, route = "r4") => {
            send({ route, choices: [{ delta: { content: text }, finish_reason: "stop" }] });
            ctrl.enqueue(encoder.encode("data: [DONE]\n\n"));
            ctrl.close();
        }
    };
}

function answerResponse(text, route = "r2") {
    const s = controlledStream();
    s.answer(text, route);
    return s.response;
}

function installFetch(factories) {
    const bodies = [];
    const times = [];
    globalThis.fetch = vi.fn(async (_url, init) => {
        bodies.push(JSON.parse(init.body));
        times.push(Date.now());
        const next = factories.length > 1 ? factories.shift() : factories[0];
        return next();
    });
    return { bodies, times };
}

async function advance(ms, step = 5000, onStep = () => {}) {
    for (let t = 0; t < ms; t += step) {
        await vi.advanceTimersByTimeAsync(Math.min(step, ms - t));
        onStep();
    }
}

describe("reasoning budget for heavy questions", () => {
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

    it("uses the published limits", () => {
        expect(FULL_REASONING).toEqual({ ms: 60000, chars: 40000, maxTokens: 8192 });
        expect(LOW_REASONING).toEqual({ ms: 14000, chars: 6000 });
        expect(HEAVY_DEADLINE_MS).toBe(90000);
    });

    it("lets a logic puzzle think for 59 seconds on full reasoning and reports progress", async () => {
        const stream = controlledStream();
        const { bodies } = installFetch([() => stream.response]);
        const events = [];
        const promise = callChatAPI([{ role: "user", content: PUZZLE }], () => {}, (e) => events.push(e));
        await vi.advanceTimersByTimeAsync(0);
        stream.thinking(1500, "understand");
        await advance(58000, 5000, () => stream.ping());
        stream.thinking(39000, "verify");
        await vi.advanceTimersByTimeAsync(1000);
        stream.answer("A adalah TRUE.");
        const result = await promise;
        expect(result.text).toBe("A adalah TRUE.");
        expect(bodies).toHaveLength(1);
        expect(bodies[0].reasoning).toBeUndefined();
        expect(bodies[0].max_tokens).toBe(8192);
        expect(bodies[0].route).toBe("standard");
        expect(events).toEqual([
            { type: "thinking", chars: 1500, stage: "understand" },
            { type: "thinking", chars: 39000, stage: "verify" }
        ]);
    });

    it("stops the full attempt at 60 seconds and retries with low reasoning", async () => {
        const stream = controlledStream();
        const { bodies, times } = installFetch([() => stream.response, () => answerResponse("Jawaban ringkas.")]);
        const events = [];
        const promise = callChatAPI([{ role: "user", content: PUZZLE }], () => {}, (e) => events.push(e));
        await vi.advanceTimersByTimeAsync(0);
        stream.thinking(2000);
        await advance(61000, 5000, () => {
            try { stream.ping(); } catch { return; }
        });
        const result = await promise;
        expect(result.text).toBe("Jawaban ringkas.");
        expect(bodies).toHaveLength(2);
        expect(times[1] - times[0]).toBeGreaterThanOrEqual(60000);
        expect(times[1] - times[0]).toBeLessThan(61000);
        expect(bodies[1].reasoning).toBe("low");
        expect(bodies[1].max_tokens).toBe(3584);
        expect(bodies[1].avoid).toContain("r4");
        expect(events).toContainEqual({ type: "retry", simplified: true });
    });

    it("cuts the full attempt as soon as hidden reasoning passes 40000 characters", async () => {
        const stream = controlledStream();
        const { bodies } = installFetch([() => stream.response, () => answerResponse("Oke.")]);
        const promise = callChatAPI([{ role: "user", content: PUZZLE }], () => {});
        await vi.advanceTimersByTimeAsync(0);
        stream.thinking(40000);
        await vi.advanceTimersByTimeAsync(10);
        expect(bodies).toHaveLength(1);
        stream.thinking(40001);
        await vi.advanceTimersByTimeAsync(2000);
        const result = await promise;
        expect(result.text).toBe("Oke.");
        expect(bodies).toHaveLength(2);
        expect(bodies[1].reasoning).toBe("low");
    });

    it("never starts an attempt that would end after the 90 second deadline", async () => {
        const { bodies, times } = installFetch([() => {
            const s = controlledStream();
            s.thinking(100);
            const timer = setInterval(() => {
                try { s.ping(); } catch { clearInterval(timer); }
            }, 5000);
            return s.response;
        }]);
        const promise = callChatAPI([{ role: "user", content: PUZZLE }], () => {});
        const assertion = expect(promise).rejects.toMatchObject({ message: "Meteor belum berhasil menyusun jawaban. Coba lagi." });
        await advance(120000);
        await assertion;
        expect(bodies).toHaveLength(3);
        expect(bodies.map((b) => b.reasoning)).toEqual([undefined, "low", "low"]);
        expect(times[2] - times[0] + LOW_REASONING.ms).toBeLessThanOrEqual(HEAVY_DEADLINE_MS);
        vi.clearAllTimers();
    });

    it("keeps ordinary questions on the short budget", async () => {
        const stream = controlledStream();
        const { bodies, times } = installFetch([() => stream.response, () => answerResponse("Halo!")]);
        const promise = callChatAPI([{ role: "user", content: "halo" }], () => {});
        await vi.advanceTimersByTimeAsync(0);
        stream.thinking(100);
        await advance(15000, 5000, () => {
            try { stream.ping(); } catch { return; }
        });
        const result = await promise;
        expect(result.text).toBe("Halo!");
        expect(bodies[0].reasoning).toBe("low");
        expect(bodies[0].max_tokens).toBe(2048);
        expect(times[1] - times[0]).toBeGreaterThanOrEqual(14000);
        expect(times[1] - times[0]).toBeLessThan(15000);
    });

    it("stops reporting thinking progress once the answer is visible", async () => {
        const stream = controlledStream();
        installFetch([() => stream.response]);
        const events = [];
        const promise = callChatAPI([{ role: "user", content: "halo" }], () => {}, (e) => events.push(e));
        await vi.advanceTimersByTimeAsync(0);
        stream.thinking(300, "understand");
        stream.answer("Hai");
        await promise;
        expect(events).toEqual([{ type: "thinking", chars: 300, stage: "understand" }]);
    });
});
