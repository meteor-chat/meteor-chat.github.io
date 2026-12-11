import { describe, it, expect, vi } from "vitest";
import { parseAgentStream } from "../src/agent/agent-stream.js";
import { createMemoryWorkspace } from "../src/agent/workspace-idb.js";
import { runAgentTurn } from "../src/agent/agent-loop.js";

const { ReadableStream, Response, TextEncoder, AbortController } = globalThis;
const encoder = new TextEncoder();

function sseResponse(events) {
    const body = new ReadableStream({
        start(controller) {
            for (const ev of events) controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
        }
    });
    return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function call(id, name, args) {
    return { index: Number(id.replace(/\D/g, "")) || 0, id, type: "function", function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) } };
}

function toolStep(route, calls, usage = null) {
    const chunk = { route, choices: [{ delta: { tool_calls: calls.map((c, i) => ({ ...c, index: i })) }, finish_reason: "tool_calls" }] };
    if (usage) chunk.usage = usage;
    return () => sseResponse([chunk]);
}

function textStep(route, text, finishReason = "stop") {
    return () => sseResponse([{ route, choices: [{ delta: { content: text }, finish_reason: finishReason }] }]);
}

function scripted(steps) {
    const queue = [...steps];
    return vi.fn(async () => {
        const next = queue.shift();
        if (!next) throw new Error("no scripted response left");
        return next();
    });
}

function clock(start = 1000, stepMs = 250) {
    let t = start;
    return () => {
        const v = t;
        t += stepMs;
        return v;
    };
}

describe("parseAgentStream route", () => {
    it("returns the first non-empty route alias in the stream", async () => {
        const res = sseResponse([
            { meteor: { thinking: { stage: "plan", chars: 4 } } },
            { route: "", choices: [{ delta: { content: "a" } }] },
            { route: "r12", choices: [{ delta: { content: "b" } }] },
            { route: "r99", choices: [{ delta: { content: "c" }, finish_reason: "stop" }] }
        ]);
        const parsed = await parseAgentStream(res.body);
        expect(parsed.route).toBe("r12");
        expect(parsed.text).toBe("abc");
    });

    it("returns null when the stream has no route", async () => {
        const parsed = await parseAgentStream(sseResponse([{ choices: [{ delta: { content: "x" }, finish_reason: "stop" }] }]).body);
        expect(parsed.route).toBeNull();
    });
});

describe("runAgentTurn telemetry", () => {
    it("records steps, tool outcomes, mutations, length stops, usage, and duration", async () => {
        const ws = createMemoryWorkspace({ "a.txt": "a\n" });
        const usage = { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 };
        const fetchImpl = scripted([
            toolStep("r3", [
                call("c1", "list_files", { dir: "." }),
                call("c2", "read_file", { path: "missing.txt" }),
                call("c3", "read_file", "{oops"),
                call("c4", "fly_away", { to: "moon" })
            ], usage),
            toolStep("r3", [
                call("c5", "write_file", { path: "a.txt", content: "b\n" }),
                call("c6", "write_file", { path: "deny.txt", content: "x\n" })
            ]),
            textStep("r7", "Selesai sebagian", "length")
        ]);

        const res = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "kerjakan" }],
            fetchImpl,
            now: clock(1000, 250),
            requestApproval: async (req) => ({ approved: req.path !== "deny.txt" })
        });

        const t = res.telemetry;
        expect(t.steps).toEqual([
            { step: 1, route: "r3", finishReason: "tool_calls", toolCalls: 4, textChars: 0, usage },
            { step: 2, route: "r3", finishReason: "tool_calls", toolCalls: 2, textChars: 0, usage: null },
            { step: 3, route: "r7", finishReason: "length", toolCalls: 0, textChars: 16, usage: null }
        ]);
        expect(t.tools.total).toBe(6);
        expect(t.tools.byOutcome).toEqual({ ok: 2, error: 1, rejected: 1, invalid_args: 1, unknown_tool: 1, nonzero_exit: 0 });
        expect(t.tools.byName.read_file).toEqual({ total: 2, failed: 2 });
        expect(t.tools.byName.write_file).toEqual({ total: 2, failed: 1 });
        expect(t.tools.byName.fly_away).toEqual({ total: 1, failed: 1 });
        expect(t.listFilesCalls).toBe(1);
        expect(t.mutations).toBe(1);
        expect(t.writeFileOnExisting).toBe(1);
        expect(t.lengthStops).toBe(1);
        expect(t.limitReached).toBe(false);
        expect(t.commands).toEqual([]);
        expect(t.durationMs).toBe(250);
        expect(t.error).toBeNull();
        expect((await ws.readFile({ path: "a.txt" })).raw).toBe("b\n");
    });

    it("records command results, user rejections, missing terminal, and command errors", async () => {
        const runCommand = vi
            .fn()
            .mockResolvedValueOnce({ exitCode: 0, stdout: "ok" })
            .mockResolvedValueOnce({ exitCode: 1, stdout: "fail" })
            .mockRejectedValueOnce(new Error("Perintah tidak diizinkan: npm install"));
        const ws = { ...createMemoryWorkspace({}), kind: "bridge", label: "repo", supportsTerminal: true, runCommand };
        const fetchImpl = scripted([
            toolStep("r1", [
                call("c1", "run_command", { command: "node --test" }),
                call("c2", "run_command", { command: "npm test" }),
                call("c3", "run_command", { command: "rm -rf /" }),
                call("c4", "run_command", { command: "npm install" })
            ]),
            textStep("r1", "Tes dijalankan.")
        ]);

        const res = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "jalankan tes" }],
            fetchImpl,
            requestApproval: async (req) => ({ approved: req.command !== "rm -rf /" })
        });

        expect(res.telemetry.commands).toEqual([
            { command: "node --test", exitCode: 0, rejected: false, error: null },
            { command: "npm test", exitCode: 1, rejected: false, error: null },
            { command: "rm -rf /", exitCode: null, rejected: true, error: null },
            { command: "npm install", exitCode: null, rejected: false, error: "Perintah tidak diizinkan: npm install" }
        ]);
        expect(res.telemetry.tools.byOutcome).toEqual({ ok: 1, error: 1, rejected: 1, invalid_args: 0, unknown_tool: 0, nonzero_exit: 1 });

        const noTerminal = createMemoryWorkspace({});
        const res2 = await runAgentTurn({
            workspace: noTerminal,
            history: [{ role: "user", content: "jalankan tes" }],
            fetchImpl: scripted([toolStep("r2", [call("c1", "run_command", { command: "npm test" })]), textStep("r2", "Tidak bisa.")])
        });
        expect(res2.telemetry.commands).toEqual([
            { command: "npm test", exitCode: null, rejected: false, error: expect.stringMatching(/Terminal Bridge belum tersambung/) }
        ]);
        expect(res2.telemetry.tools.byOutcome.error).toBe(1);
    });

    it("marks the step limit", async () => {
        const ws = createMemoryWorkspace({ "a.txt": "a\n" });
        let n = 0;
        const fetchImpl = vi.fn(async () => toolStep("r5", [call(`c${++n}`, "list_files", { dir: ".", max_depth: n })])());
        const res = await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "x" }], fetchImpl });
        expect(res.limitReached).toBe(true);
        expect(res.telemetry.limitReached).toBe(true);
        expect(res.telemetry.steps).toHaveLength(12);
        expect(res.telemetry.listFilesCalls).toBe(12);
    });

    it("attaches telemetry to errors from a failed request and from an abort", async () => {
        const ws = createMemoryWorkspace({ "a.txt": "a\n" });
        const fetchImpl = scripted([
            toolStep("r3", [call("c1", "list_files", { dir: "." })]),
            () => new Response(JSON.stringify({ error: { message: "Meteor sedang ramai.", code: "rate_limited" } }), { status: 429 })
        ]);
        const err = await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "x" }], fetchImpl, now: clock(0, 100) }).catch((e) => e);
        expect(err.message).toBe("Meteor sedang ramai.");
        expect(err.code).toBe("rate_limited");
        expect(err.telemetry.steps).toHaveLength(2);
        expect(err.telemetry.steps[1]).toMatchObject({ step: 2, route: null, httpStatus: 429 });
        expect(err.telemetry.tools.byOutcome.ok).toBe(1);
        expect(err.telemetry.error).toBe("Meteor sedang ramai.");
        expect(err.telemetry.durationMs).toBe(100);

        const ac = new AbortController();
        ac.abort();
        const aborted = await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "x" }], signal: ac.signal }).catch((e) => e);
        expect(aborted.name).toBe("AbortError");
        expect(aborted.telemetry.steps).toEqual([]);
        expect(aborted.telemetry.error).toBe("Dibatalkan oleh pengguna.");
    });
});
