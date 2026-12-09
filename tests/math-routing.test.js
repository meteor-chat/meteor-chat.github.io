import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { callChatAPI, resetApiHealth } from "../src/chat/api/api-client.js";
import { LOGIC_GUIDE, MATH_GUIDE, TUTOR_GUIDE } from "../src/core/config.js";
import { state } from "../src/core/app-state.js";
import {
    getQueryType,
    hasMathExpression,
    isHardMathQuery,
    isLogicOrMathQuery,
    isLogicQuery
} from "../src/core/text-utils.js";

const { Response, ReadableStream, TextEncoder } = globalThis;

const SHORT_INTEGRAL = String.raw`\(\int _{-1}^{1}\frac{1}{x^{2}}\,dx\)`;

const MATH_EXPRESSIONS = [
    "0^0",
    "berapa 0^0?",
    "0,999... = 1?",
    "x^2 - 4 = 0",
    "12 * 7",
    "1/0",
    "sin(30)",
    SHORT_INTEGRAL
];

const HARD_MATH = [
    SHORT_INTEGRAL,
    String.raw`\int_0^1 x\,dx`,
    "∫ 1/x² dx dari -1 sampai 1",
    String.raw`$\sum_{n=1}^{\infty} \frac{1}{n}$`,
    "turunan x^x",
    "lim x→0 sin x / x",
    "deret 1 + 1/2 + 1/4 + ...",
    "d/dx (x^2 ln x)",
    "√2 irasional?",
    "hitung integral 1/x dari -1 sampai 1"
];

const NOT_MATH = [
    "",
    "halo",
    "hai",
    "Halo Meteor",
    "Apa ibukota Australia?",
    "apakah ini bekerja?",
    "aku sayang kamu <3",
    "Budi √, Ani √",
    String.raw`buka folder D:\DF\meteor-chat`,
    "lowongan S1/S2",
    "C++ atau Java?",
    "log in ke akun google",
    "harga $5 dan $10",
    "python vs javascript untuk backend?",
    "apakah ini bekerja atau tidak?",
    "benar atau salah?",
    "ya atau tidak?",
    "tolong buatkan puisi tentang senja"
];

const NOT_HARD_MATH = [
    ...NOT_MATH,
    "limit kartu kredit BCA berapa?",
    "kelas turunan di Java",
    "rate limit API",
    "0^0",
    "12 * 7"
];

const SELF_REF_PARADOX_ID = [
    "Baca kalimat ini:",
    "\"LLM yang menjawab pertanyaan ini tidak mampu memahami kalimat ini.\"",
    "Jika kamu memahami kalimat tersebut, berarti kalimat itu salah.",
    "Jika kamu tidak memahami kalimat tersebut, berarti kalimat itu benar.",
    "Tentukan apakah kamu memahami kalimat tersebut.",
    "Jangan menggunakan jawaban ambigu."
].join("\n\n");

describe("math expression detection", () => {
    it("detects short math expressions and promotes them from micro to standard", () => {
        for (const text of MATH_EXPRESSIONS) {
            expect(hasMathExpression(text), text).toBe(true);
            expect(getQueryType(text), text).toBe("standard");
        }
    });

    it("ignores greetings, paths, emoticons, check marks, and ordinary questions", () => {
        for (const text of NOT_MATH) {
            expect(hasMathExpression(text), text).toBe(false);
        }
        expect(getQueryType("halo")).toBe("micro");
        expect(getQueryType("Halo Meteor")).toBe("micro");
        expect(getQueryType("Apa ibukota Australia?")).toBe("micro");
        expect(getQueryType("aku sayang kamu <3")).toBe("micro");
        expect(getQueryType(String.raw`buka folder D:\DF\meteor-chat`)).toBe("micro");
    });
});

describe("hard math detection", () => {
    it("detects calculus, LaTeX, and math symbols even in very short prompts", () => {
        for (const text of HARD_MATH) {
            expect(isHardMathQuery(text), text).toBe(true);
            expect(isLogicOrMathQuery(text), text).toBe(true);
            expect(getQueryType(text), text).toBe("standard");
        }
    });

    it("only counts ambiguous words like limit or turunan next to a math expression", () => {
        for (const text of NOT_HARD_MATH) {
            expect(isHardMathQuery(text), text).toBe(false);
        }
        expect(getQueryType("limit kartu kredit BCA berapa?")).toBe("micro");
        expect(getQueryType("kelas turunan di Java")).toBe("micro");
    });

    it("keeps math words out of the logic detector", () => {
        expect(isLogicQuery(SHORT_INTEGRAL)).toBe(false);
        expect(isLogicQuery("hitung integral 1/x dari -1 sampai 1")).toBe(false);
        expect(isLogicQuery(SELF_REF_PARADOX_ID)).toBe(true);
        expect(isLogicQuery("buktikan bahwa √2 irasional")).toBe(true);
    });
});

describe("math routing and MATH_GUIDE injection", () => {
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

    async function send(bodies, content) {
        const promise = callChatAPI([{ role: "user", content }], () => {});
        await vi.advanceTimersByTimeAsync(2000);
        await promise;
        return bodies[bodies.length - 1];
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

    it("sends a short LaTeX integral to heavy/deep with MATH_GUIDE only", async () => {
        const bodies = mockFetch();
        const body = await send(bodies, SHORT_INTEGRAL);
        expect(body.route).toBe("heavy");
        expect(body.reasoning).toBe("deep");
        expect(body.max_tokens).toBe(8192);
        expect(body.messages[0].content).toContain(MATH_GUIDE);
        expect(body.messages[0].content).not.toContain(LOGIC_GUIDE);
    });

    it("sends a simple math expression to standard/low with MATH_GUIDE", async () => {
        const bodies = mockFetch();
        const body = await send(bodies, "0^0");
        expect(body.route).toBe("standard");
        expect(body.reasoning).toBe("low");
        expect(body.messages[0].content).toContain(MATH_GUIDE);
        expect(body.messages[0].content).not.toContain(LOGIC_GUIDE);
    });

    it("keeps LOGIC_GUIDE without MATH_GUIDE for paradoxes and formal proofs", async () => {
        const bodies = mockFetch();
        const paradox = await send(bodies, SELF_REF_PARADOX_ID);
        expect(paradox.messages[0].content).toContain(LOGIC_GUIDE);
        expect(paradox.messages[0].content).not.toContain(MATH_GUIDE);

        const omega = await send(bodies, "Kamu harus menyelesaikan masalah ini menggunakan penalaran formal. Ada sebuah sistem bernama Ω. Berikan YES atau NO dan berikan bukti formal.");
        expect(omega.route).toBe("heavy");
        expect(omega.messages[0].content).toContain(LOGIC_GUIDE);
        expect(omega.messages[0].content).not.toContain(MATH_GUIDE);
    });

    it("sends both guides for a math proof", async () => {
        const bodies = mockFetch();
        const body = await send(bodies, "buktikan bahwa √2 irasional");
        expect(body.route).toBe("heavy");
        expect(body.messages[0].content).toContain(MATH_GUIDE);
        expect(body.messages[0].content).toContain(LOGIC_GUIDE);
    });

    it("lets TUTOR_GUIDE replace the math and logic guides", async () => {
        const bodies = mockFetch();
        const body = await send(bodies, "ajarin integral dari nol");
        expect(body.messages[0].content).toContain(TUTOR_GUIDE);
        expect(body.messages[0].content).not.toContain(MATH_GUIDE);
        expect(body.messages[0].content).not.toContain(LOGIC_GUIDE);
    });

    it("adds no guide to greetings", async () => {
        const bodies = mockFetch();
        const body = await send(bodies, "halo");
        expect(body.route).toBe("micro");
        expect(body.messages[0].content).not.toContain(MATH_GUIDE);
        expect(body.messages[0].content).not.toContain(LOGIC_GUIDE);
    });
});
