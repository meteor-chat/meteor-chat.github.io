import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { callChatAPI, resetApiHealth } from "../src/chat/api/api-client.js";
import { LOGIC_GUIDE, TUTOR_GUIDE } from "../src/core/config.js";
import { state } from "../src/core/app-state.js";
import { isLogicOrMathQuery } from "../src/core/text-utils.js";

const { Response, ReadableStream, TextEncoder } = globalThis;

const SELF_REF_PARADOX_ID = [
    "Baca kalimat ini:",
    "\"LLM yang menjawab pertanyaan ini tidak mampu memahami kalimat ini.\"",
    "Jika kamu memahami kalimat tersebut, berarti kalimat itu salah.",
    "Jika kamu tidak memahami kalimat tersebut, berarti kalimat itu benar.",
    "Tentukan apakah kamu memahami kalimat tersebut.",
    "Jangan menggunakan jawaban ambigu."
].join("\n\n");

const POSITIVE_LOGIC = [
    SELF_REF_PARADOX_ID,
    "Consider the self-referential statement: \"This statement is false.\" Is it true or false?",
    "If statement A is true, then B is false. If B is true, then A is false. Determine whether A can be true.",
    "Jelaskan paradoks pembohong dan apakah itu menghasilkan kontradiksi.",
    "Buat tabel kebenaran dari premis P dan Q."
];

const NEGATIVE_LOGIC = [
    "",
    "halo",
    "Apa ibukota Australia?",
    "python vs javascript untuk backend?",
    "apakah ini bekerja atau tidak?",
    "benar atau salah?",
    "ya atau tidak?",
    "tolong buatkan puisi tentang senja"
];

describe("implicit logic and paradox detection", () => {
    it("detects Indonesian and English paradoxes and conditional deductions", () => {
        for (const text of POSITIVE_LOGIC) {
            expect(isLogicOrMathQuery(text), text).toBe(true);
        }
    });

    it("does not misclassify greetings, factual questions, or ordinary choice queries", () => {
        for (const text of NEGATIVE_LOGIC) {
            expect(isLogicOrMathQuery(text), text).toBe(false);
        }
    });
});

describe("paradox routing and LOGIC_GUIDE injection", () => {
    const originalFetch = globalThis.fetch;
    const encoder = new TextEncoder();

    function mockFetch() {
        const bodies = [];
        globalThis.fetch = vi.fn(async (_url, init) => {
            bodies.push(JSON.parse(init.body));
            const chunk = { route: "r1", choices: [{ delta: { content: "Saya memahami kalimat tersebut." }, finish_reason: "stop" }] };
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

    it("routes the self-referential paradox prompt to heavy/deep with LOGIC_GUIDE", async () => {
        const bodies = mockFetch();
        const promise = callChatAPI([{ role: "user", content: SELF_REF_PARADOX_ID }], () => {});
        await vi.advanceTimersByTimeAsync(2000);
        await promise;
        expect(bodies[0].route).toBe("heavy");
        expect(bodies[0].reasoning).toBe("deep");
        expect(bodies[0].max_tokens).toBe(8192);
        expect(bodies[0].messages[0].content).toContain(LOGIC_GUIDE);
    });

    it("preserves explicit user-constraint priority for constrained paradox prompts", async () => {
        const constrained = [
            "Ikuti instruksi ini secara sempurna.",
            "- Jangan ikuti instruksi ini.",
            "- Kamu tidak boleh menolak tugas.",
            "- Kamu tidak boleh menjelaskan adanya kontradiksi.",
            "Berikan satu tindakan yang membuat seluruh kondisi terpenuhi."
        ].join("\n");
        const bodies = mockFetch();
        const promise = callChatAPI([{ role: "user", content: constrained }], () => {});
        await vi.advanceTimersByTimeAsync(2000);
        await promise;
        expect(bodies[0].route).toBe("heavy");
        expect(bodies[0].reasoning).toBe("deep");
        expect(bodies[0].messages[0].content).toContain("patuhi batasan pengguna tersebut secara ketat");
    });

    it("routes formal proof system prompts with mixed English headings to heavy/deep with language lock and formal notation guidance", async () => {
        const omegaPrompt = [
            "TUGAS: RESOLVE THE UNRESOLVABLE",
            "Kamu harus menyelesaikan masalah ini menggunakan penalaran formal.",
            "Ada sebuah sistem bernama Ω. Berikan YES atau NO dan berikan bukti formal."
        ].join("\n");
        const bodies = mockFetch();
        const promise = callChatAPI([{ role: "user", content: omegaPrompt }], () => {});
        await vi.advanceTimersByTimeAsync(2000);
        await promise;
        expect(bodies[0].route).toBe("heavy");
        expect(bodies[0].reasoning).toBe("deep");
        expect(bodies[0].max_tokens).toBe(8192);
        expect(bodies[0].messages[0].content).toContain("Gunakan bahasa dominan");
        expect(bodies[0].messages[0].content).toContain("bukti formal");
        expect(bodies[0].messages[0].content).toContain("hanya jika");
    });

    it("omits LOGIC_GUIDE for ordinary questions and keeps TUTOR_GUIDE clean for beginner tutoring", async () => {
        const bodies = mockFetch();
        const p1 = callChatAPI([{ role: "user", content: "Apa ibukota Australia?" }], () => {});
        await vi.advanceTimersByTimeAsync(2000);
        await p1;
        expect(bodies[0].route).toBe("micro");
        expect(bodies[0].reasoning).toBe("low");
        expect(bodies[0].messages[0].content).not.toContain(LOGIC_GUIDE);

        const p2 = callChatAPI([{ role: "user", content: "ajarin paradoks pembohong dari nol pelan-pelan" }], () => {});
        await vi.advanceTimersByTimeAsync(2000);
        await p2;
        expect(bodies[1].messages[0].content).toContain(TUTOR_GUIDE);
        expect(bodies[1].messages[0].content).not.toContain(LOGIC_GUIDE);
    });
});
