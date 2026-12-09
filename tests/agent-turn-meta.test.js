import { describe, it, expect } from "vitest";
import { createTurnMeta, describeTurnStatus } from "../src/agent/agent-view.js";

function telemetry(overrides = {}) {
    return {
        steps: [
            { step: 1, route: "r3", finishReason: "tool_calls", toolCalls: 2, textChars: 0, usage: null },
            { step: 2, route: "r3", finishReason: "stop", toolCalls: 0, textChars: 40, usage: null }
        ],
        tools: { total: 2, byOutcome: { ok: 1, error: 1, rejected: 0, invalid_args: 0, unknown_tool: 0, nonzero_exit: 0 }, byName: {} },
        mutations: 1,
        writeFileOnExisting: 0,
        listFilesCalls: 1,
        commands: [],
        lengthStops: 0,
        limitReached: false,
        durationMs: 12400,
        error: null,
        ...overrides
    };
}

describe("createTurnMeta", () => {
    it("summarizes steps, failed tools, and duration and lists every step", () => {
        const meta = createTurnMeta(telemetry());
        expect(meta.tagName).toBe("DETAILS");
        expect(meta.classList.contains("ag-turn-meta")).toBe(true);
        expect(meta.querySelector("summary").textContent).toBe("2 langkah · 1 tool gagal · 12,4 dtk");
        const rows = [...meta.querySelectorAll(".ag-turn-meta-row")].map((r) => r.textContent);
        expect(rows).toEqual(["Langkah 1 · r3 · tool_calls · 2 tool", "Langkah 2 · r3 · stop · 0 tool"]);
    });

    it("shows the tool count when nothing failed and flags length stops, limits, commands, http errors, and errors", () => {
        const meta = createTurnMeta(telemetry({
            steps: [
                { step: 1, route: null, finishReason: "length", toolCalls: 0, textChars: 10, usage: null },
                { step: 2, route: null, finishReason: null, toolCalls: 0, textChars: 0, usage: null, httpStatus: 429 }
            ],
            tools: { total: 3, byOutcome: { ok: 3, error: 0, rejected: 0, invalid_args: 0, unknown_tool: 0, nonzero_exit: 0 }, byName: {} },
            commands: [
                { command: "node --test", exitCode: 1, rejected: false, error: null },
                { command: "rm -rf /", exitCode: null, rejected: true, error: null },
                { command: "npm install", exitCode: null, rejected: false, error: "Perintah tidak diizinkan" }
            ],
            lengthStops: 1,
            limitReached: true,
            durationMs: 900,
            error: "Meteor sedang ramai."
        }));
        expect(meta.querySelector("summary").textContent).toBe("2 langkah · 3 tool · 1x terpotong · batas langkah · 0,9 dtk");
        const text = meta.textContent;
        expect(text).toContain("Langkah 1 · - · length · 0 tool");
        expect(text).toContain("Langkah 2 · HTTP 429");
        expect(text).toContain("$ node --test: exit 1");
        expect(text).toContain("$ rm -rf /: ditolak");
        expect(text).toContain("$ npm install: Perintah tidak diizinkan");
        expect(text).toContain("Error: Meteor sedang ramai.");
    });

    it("renders untrusted values as text", () => {
        const meta = createTurnMeta(telemetry({
            steps: [{ step: 1, route: "<img src=x onerror=alert(1)>", finishReason: "<b>stop</b>", toolCalls: 0, textChars: 1, usage: null }],
            commands: [{ command: "<script>x</script>", exitCode: 0, rejected: false, error: null }]
        }));
        expect(meta.querySelector("img")).toBeNull();
        expect(meta.querySelector("b")).toBeNull();
        expect(meta.querySelector("script")).toBeNull();
        expect(meta.textContent).toContain("<img src=x onerror=alert(1)>");
    });

    it("returns null without telemetry", () => {
        expect(createTurnMeta(null)).toBeNull();
    });
});

describe("describeTurnStatus", () => {
    it("adds failed tools and length warnings to the status line", () => {
        expect(describeTurnStatus(2, telemetry({ tools: { total: 1, byOutcome: { ok: 1 }, byName: {} } }))).toBe("Selesai (2 langkah)");
        expect(describeTurnStatus(2, telemetry())).toBe("Selesai (2 langkah) · 1 tool gagal");
        expect(describeTurnStatus(3, telemetry({ lengthStops: 2 }))).toBe("Selesai (3 langkah) · 1 tool gagal · jawaban terpotong batas token");
        expect(describeTurnStatus(4, null)).toBe("Selesai (4 langkah)");
    });
});
