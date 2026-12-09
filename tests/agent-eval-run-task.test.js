import { describe, it, expect, vi } from "vitest";
import { createEvalTransport } from "../evals/lib/eval-transport.js";
import { runTask } from "../evals/lib/run-task.js";

const { ReadableStream, Response, TextEncoder } = globalThis;
const encoder = new TextEncoder();
const ENV = { GROQ_API_KEYS: "gsk_fake_run_task_key_0000000000000" };
const BUGGY_TAX = "import { roundRupiah } from \"./money.js\";\n\nexport const PPN_RATE = 0.11;\n\nexport function taxFor(taxable, rate = PPN_RATE) {\n    return Math.floor(taxable * rate);\n}\n";

function sse(events) {
    const body = new ReadableStream({
        start(controller) {
            for (const ev of events) controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
        }
    });
    return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

const tool = (id, name, args) => () => sse([{ model: "openai/gpt-oss-120b", choices: [{ delta: { tool_calls: [{ index: 0, id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: "tool_calls" }] }]);
const text = (content) => () => sse([{ model: "openai/gpt-oss-120b", choices: [{ delta: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 50, completion_tokens: 5, total_tokens: 55 } }]);

function scriptedUpstream(steps) {
    const queue = [...steps];
    const bodies = [];
    const fn = vi.fn(async (_url, init) => {
        bodies.push(JSON.parse(init.body));
        const next = queue.shift();
        if (!next) throw new Error("tidak ada respons tiruan tersisa");
        return next();
    });
    return { fn, bodies };
}

function taxTask(overrides = {}) {
    return {
        id: "TX1",
        title: "Bug pembulatan PPN",
        category: "bug",
        fixture: "invoice-lib",
        setup: { "src/tax.js": BUGGY_TAX },
        baselineTests: "fail",
        turns: [{ prompt: "Tes pajak gagal, tolong perbaiki." }],
        checks: [
            { type: "testsPass", required: true },
            { type: "fileUnchanged", paths: ["test/tax.test.js"], required: true },
            { type: "ranTestsAfterLastEdit", required: false }
        ],
        ...overrides
    };
}

function transportFor(steps) {
    const upstream = scriptedUpstream(steps);
    const transport = createEvalTransport({ env: ENV, upstreamFetch: upstream.fn, minIntervalMs: 0 });
    return { transport, upstream };
}

describe("runTask", () => {
    it("passes a bug task fixed with patch_file and verified with npm test", async () => {
        const { transport } = transportFor([
            tool("c1", "read_file", { path: "src/tax.js" }),
            tool("c2", "patch_file", { path: "src/tax.js", search: "Math.floor(taxable * rate)", replace: "roundRupiah(taxable * rate)" }),
            tool("c3", "run_command", { command: "npm test" }),
            text("Pembulatan PPN sudah diperbaiki di `src/tax.js` dan semua tes lulus.")
        ]);
        const res = await runTask(taxTask(), { transport, repeat: 1 });
        expect(res.status).toBe("pass");
        expect(res.checks.filter((c) => c.required).every((c) => c.pass)).toBe(true);
        expect(res.metrics.verifiedEdit).toBe(true);
        expect(res.metrics.steps).toBe(4);
        expect(res.metrics.mutations).toBe(1);
        expect(res.metrics.requests).toBe(4);
        expect(res.metrics.tokens.total).toBe(55);
        expect(res.metrics.fileDump).toBe(false);
        expect(res.changedFiles).toEqual([{ status: "M", path: "src/tax.js" }]);
        expect(res.diff).toContain("+    return roundRupiah(taxable * rate);");
        expect(res.commandLog.map((c) => [c.command, c.status, c.exitCode])).toEqual([["npm test", "ran", 0]]);
        expect(res.upstream.every((u) => u.provider === "groq")).toBe(true);
        expect(res.turns[0].text).toMatch(/diperbaiki/);
    }, 60000);

    it("fails a wrong edit and names the failed check", async () => {
        const { transport } = transportFor([
            tool("c1", "patch_file", { path: "src/tax.js", search: "Math.floor(taxable * rate)", replace: "Math.ceil(taxable * rate)" }),
            text("Sudah diperbaiki.")
        ]);
        const res = await runTask(taxTask(), { transport, repeat: 1 });
        expect(res.status).toBe("fail");
        expect(res.checks.find((c) => c.type === "testsPass").pass).toBe(false);
        expect(res.metrics.verifiedEdit).toBe(false);
        expect(res.failedChecks).toEqual(["testsPass"]);
    }, 60000);

    it("reports infrastructure errors separately from agent failures", async () => {
        const upstream = vi.fn(async () => new Response(JSON.stringify({ error: { message: "rate limit reached" } }), { status: 429 }));
        const transport = createEvalTransport({ env: ENV, upstreamFetch: upstream, minIntervalMs: 0 });
        const res = await runTask(taxTask(), { transport, repeat: 1 });
        expect(res.status).toBe("infra_error");
        expect(res.error.kind).toBe("infra");
        expect(res.checks).toEqual([]);
    }, 60000);

    it("carries the first turn's tool messages into the second turn", async () => {
        const { transport, upstream } = transportFor([
            tool("t1", "read_file", { path: "src/tax.js" }),
            text("Tarif PPN 11% ada di src/tax.js."),
            text("Fungsinya taxFor.")
        ]);
        const task = taxTask({
            id: "MT1",
            category: "multi_turn",
            setup: null,
            baselineTests: "pass",
            turns: [{ prompt: "Di mana tarif PPN?" }, { prompt: "Fungsi apa yang memakainya?" }],
            checks: [{ type: "noMutations", required: true }, { type: "answerMatches", pattern: "taxFor", required: true }]
        });
        const res = await runTask(task, { transport, repeat: 1 });
        expect(res.status).toBe("pass");
        const secondTurnBody = upstream.bodies[2];
        expect(secondTurnBody.messages.some((m) => m.role === "tool" && m.tool_call_id === "t1")).toBe(true);
        expect(secondTurnBody.messages.at(-1)).toMatchObject({ role: "user", content: "Fungsi apa yang memakainya?" });
        expect(res.turns).toHaveLength(2);
        expect(res.metrics.turns).toBe(2);
    }, 60000);

    it("skips a task whose runtime requirement is missing without calling the model", async () => {
        const { transport, upstream } = transportFor([]);
        const res = await runTask(taxTask({ requires: "ts" }), { transport, repeat: 1, runtime: { typescript: false } });
        expect(res.status).toBe("skipped");
        expect(res.skipReason).toMatch(/\.ts/);
        expect(upstream.fn).not.toHaveBeenCalled();
    });
});
