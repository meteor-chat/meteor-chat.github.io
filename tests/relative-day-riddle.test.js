import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { callChatAPI, resetApiHealth } from "../src/chat/api/api-client.js";
import { LOGIC_GUIDE, MATH_GUIDE } from "../src/core/config.js";
import { state } from "../src/core/app-state.js";
import { getQueryType, isLogicOrMathQuery, isLogicQuery } from "../src/core/text-utils.js";

const { Response, ReadableStream, TextEncoder } = globalThis;

const RIDDLES = [
    "If tomorrow is yesterday, what day is today?",
    "Jika besok adalah kemarin, hari ini hari apa?",
    "If yesterday was tomorrow, today would be Friday. What day is it?",
    "When the day after tomorrow is yesterday, today will be as far from Sunday as today was from Sunday when the day before yesterday was tomorrow. What day is it?",
    "Kalau lusa adalah kemarin, hari ini hari apa?"
];

const PLAIN_DAY_QUESTIONS = [
    "besok hari apa?",
    "kemarin hari apa?",
    "kemarin lusa hari apa?",
    "besok lusa hari apa?",
    "lusa hari apa?",
    "what day is tomorrow?",
    "kemarin aku ke pasar, besok mau ke mana?"
];

describe("relative-day riddle detection", () => {
    it("treats riddles that mix two relative days with a day question as logic", () => {
        for (const text of RIDDLES) {
            expect(isLogicQuery(text), text).toBe(true);
            expect(isLogicOrMathQuery(text), text).toBe(true);
        }
    });

    it("keeps plain day questions and ordinary sentences out of the logic route", () => {
        for (const text of PLAIN_DAY_QUESTIONS) {
            expect(isLogicQuery(text), text).toBe(false);
            expect(isLogicOrMathQuery(text), text).toBe(false);
        }
        expect(getQueryType("besok hari apa?")).toBe("micro");
        expect(getQueryType("kemarin lusa hari apa?")).toBe("micro");
    });
});

describe("LOGIC_GUIDE for underdetermined questions", () => {
    it("accepts 'cannot be determined' as a firm answer unless the user forces a choice", () => {
        expect(LOGIC_GUIDE).toContain("'tidak bisa ditentukan' atau 'tidak ada' juga jawaban tegas yang sah");
        expect(LOGIC_GUIDE).toContain("kecuali pengguna mewajibkan memilih salah satu opsi");
        expect(LOGIC_GUIDE).toContain("patuhi batasan pengguna tersebut secara ketat");
    });
});

describe("relative-day riddle routing", () => {
    const originalFetch = globalThis.fetch;
    const encoder = new TextEncoder();

    function mockFetch() {
        const bodies = [];
        globalThis.fetch = vi.fn(async (_url, init) => {
            bodies.push(JSON.parse(init.body));
            const chunk = { route: "r1", choices: [{ delta: { content: "Jawaban." }, finish_reason: "stop" }] };
            const body = new ReadableStream({
                start(controller) {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`));
                    controller.close();
                }
            });
            return new Response(body, { status: 200 });
        });
        return bodies;
    }

    beforeEach(() => {
        vi.useFakeTimers();
        resetApiHealth();
        state.jadwalData = {};
        state.usageLog = [];
    });

    afterEach(() => {
        globalThis.fetch = originalFetch;
        vi.useRealTimers();
    });

    it("sends the tomorrow-is-yesterday riddle to heavy/deep with LOGIC_GUIDE", async () => {
        const bodies = mockFetch();
        const promise = callChatAPI([{ role: "user", content: RIDDLES[0] }], () => {});
        await vi.advanceTimersByTimeAsync(2000);
        await promise;
        expect(bodies[0].route).toBe("heavy");
        expect(bodies[0].reasoning).toBe("deep");
        expect(bodies[0].messages[0].content).toContain(LOGIC_GUIDE);
        expect(bodies[0].messages[0].content).not.toContain(MATH_GUIDE);
    });

    it("keeps a plain day question on the fast route without LOGIC_GUIDE", async () => {
        const bodies = mockFetch();
        const promise = callChatAPI([{ role: "user", content: "besok hari apa?" }], () => {});
        await vi.advanceTimersByTimeAsync(2000);
        await promise;
        expect(bodies[0].route).toBe("micro");
        expect(bodies[0].reasoning).toBe("low");
        expect(bodies[0].messages[0].content).not.toContain(LOGIC_GUIDE);
    });
});
