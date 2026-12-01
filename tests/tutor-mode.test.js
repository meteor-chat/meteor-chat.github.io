import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { callChatAPI, resetApiHealth } from "../src/chat/api/api-client.js";
import { TUTOR_GUIDE } from "../src/core/config.js";
import { state } from "../src/core/app-state.js";
import { getQueryType, isTutorQuery } from "../src/core/text-utils.js";

const { Response, ReadableStream, TextEncoder } = globalThis;

const TUTOR_POSITIVE = [
    "mulai belajar logistic regression",
    "ajari aku gradient descent pelan-pelan",
    "ajarin sigmoid dari nol dong",
    "aku tidak tahu apa itu e dan z",
    "kenapa tiba-tiba kita menggunakan ln?",
    "coba buat data baru untuk logistic regression",
    "kasih latihan soal log loss"
];

const TUTOR_NEGATIVE = [
    "",
    "halo",
    "ibukota Jepang?",
    "python vs javascript untuk backend?",
    "buatkan kode python untuk sorting"
];

describe("Socratic tutor mode detection", () => {
    it("detects beginner learning and practice prompts", () => {
        for (const text of TUTOR_POSITIVE) {
            expect(isTutorQuery(text, []), text).toBe(true);
        }
    });

    it("ignores ordinary greetings, factual questions, and coding requests", () => {
        for (const text of TUTOR_NEGATIVE) {
            expect(isTutorQuery(text, []), text).toBe(false);
        }
    });

    it("keeps multi-turn tutor sessions active on short follow-ups and calculations", () => {
        const history = [
            { role: "user", content: "mulai belajar logistic regression" },
            { role: "assistant", content: "Giliranmu! Hitung untuk Baris 2: berapa hasilnya?" }
        ];
        expect(isTutorQuery("oke lanjut", history)).toBe(true);
        expect(isTutorQuery("w0 = 0.5 - 0 = 0.5", history)).toBe(true);
        expect(isTutorQuery("cuaca hari ini gimana?", history)).toBe(false);
    });

    it("promotes short tutor prompts from micro to standard tier", () => {
        expect(getQueryType("mulai belajar logistic regression")).toBe("standard");
        expect(getQueryType("ajarin sigmoid dari nol")).toBe("standard");
    });
});

describe("TUTOR_GUIDE system prompt injection", () => {
    const originalFetch = globalThis.fetch;
    const encoder = new TextEncoder();

    function mockFetch() {
        const bodies = [];
        globalThis.fetch = vi.fn(async (_url, init) => {
            bodies.push(JSON.parse(init.body));
            const chunk = { model: "m/x", choices: [{ delta: { content: "Siap! Kita mulai pelan-pelan." }, finish_reason: "stop" }] };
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

    it("injects TUTOR_GUIDE for learning prompts and omits it for ordinary prompts", async () => {
        const bodies = mockFetch();
        const p1 = callChatAPI([{ role: "user", content: "mulai belajar logistic regression" }], () => {});
        await vi.advanceTimersByTimeAsync(2000);
        await p1;
        expect(bodies[0].messages[0].content).toContain(TUTOR_GUIDE);
        expect(bodies[0].messages[0].content).toContain("/math/ai/12");

        const p2 = callChatAPI([{ role: "user", content: "Apa ibukota Australia?" }], () => {});
        await vi.advanceTimersByTimeAsync(2000);
        await p2;
        expect(bodies[1].messages[0].content).not.toContain(TUTOR_GUIDE);
    });
});
