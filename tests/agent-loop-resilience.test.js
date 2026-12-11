import { describe, it, expect, vi } from "vitest";
import { createMemoryWorkspace } from "../src/agent/workspace-idb.js";
import { runAgentTurn } from "../src/agent/agent-loop.js";

const { ReadableStream, Response, TextEncoder } = globalThis;
const encoder = new TextEncoder();

function sse(events) {
    return new Response(new ReadableStream({
        start(controller) {
            for (const ev of events) controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
        }
    }), { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function emptyStep(route = "g1") {
    return sse([{ route, choices: [{ delta: {}, finish_reason: null }] }]);
}

function textStep(text, route = "g2") {
    return sse([{ route, choices: [{ delta: { content: text }, finish_reason: "stop" }] }]);
}

function toolStep(id, name, args, route = "g1") {
    return sse([{
        route,
        choices: [{
            delta: { tool_calls: [{ index: 0, id, type: "function", function: { name, arguments: JSON.stringify(args) } }] },
            finish_reason: "tool_calls"
        }]
    }]);
}

describe("agent loop resilience against empty streams and duplicate loops", () => {
    it("retries empty responses, drops prefer, passes failing route in avoid, and recovers", async () => {
        const ws = createMemoryWorkspace({ "index.html": "<h1>Halo</h1>" });
        const bodies = [];
        let call = 0;
        const fetchImpl = vi.fn(async (_url, init) => {
            bodies.push(JSON.parse(init.body));
            call++;
            if (call === 1) return toolStep("r1", "read_file", { path: "index.html" }, "g1");
            if (call === 2) return emptyStep("g1");
            return textStep("File index.html berhasil dibaca.", "g2");
        });

        const res = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "baca index.html" }],
            fetchImpl
        });

        expect(res.text).toBe("File index.html berhasil dibaca.");
        expect(res.steps).toBe(3);
        expect(bodies[1].prefer).toBe("g1");
        expect(bodies[2].prefer).toBeUndefined();
        expect(bodies[2].avoid).toEqual(["g1"]);
        expect(bodies[2].max_tokens).toBe(6144);
    });

    it("returns a clear Indonesian fallback when all empty retries exhaust", async () => {
        const ws = createMemoryWorkspace({});
        const noEditFetch = vi.fn(async () => emptyStep("g1"));
        const noEditRes = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "run" }],
            fetchImpl: noEditFetch
        });
        expect(noEditFetch).toHaveBeenCalledTimes(3);
        expect(noEditRes.text).toMatch(/Respons model kosong/i);

        let step = 0;
        const afterEditFetch = vi.fn(async () => {
            step++;
            if (step === 1) return toolStep("w1", "write_file", { path: "index.html", content: "<h1>Hi</h1>" }, "g1");
            return emptyStep("g1");
        });
        const afterEditRes = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "buat index.html" }],
            autoApproveEdits: true,
            fetchImpl: afterEditFetch
        });
        expect(afterEditRes.text).toContain("index.html");
        expect(afterEditRes.text).toMatch(/Perubahan telah diterapkan/i);
    });

    it("short-circuits repeated identical read/preview calls until an edit occurs and aborts stall loops early", async () => {
        const ws = createMemoryWorkspace({ "index.html": "<h1>Awal</h1>" });
        const events = [];
        const toolResults = [];
        let step = 0;
        const fetchImpl = vi.fn(async (_url, init) => {
            const body = JSON.parse(init.body);
            for (const m of body.messages) {
                if (m.role === "tool" && !toolResults.some((x) => x.id === m.tool_call_id)) {
                    toolResults.push({ id: m.tool_call_id, body: JSON.parse(m.content) });
                }
            }
            step++;
            if (step <= 4) return toolStep(`p${step}`, "preview_html", { path: "index.html" }, "g1");
            return textStep("Selesai.");
        });
        const openPreview = vi.fn(async () => ({ ok: true, blank: false, errors: [], failedResources: [] }));

        const res = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "cek index.html" }],
            openPreview,
            onToolEvent: (ev) => events.push(ev),
            fetchImpl
        });

        expect(openPreview).toHaveBeenCalledTimes(1);
        expect(res.steps).toBe(4);
        expect(res.limitReached).toBe(true);
        expect(res.text).toMatch(/mengulang pemanggilan tool yang sama/i);
        expect(toolResults.filter((t) => t.body.duplicate)).toHaveLength(2);

        let editStep = 0;
        const resetOpenPreview = vi.fn(async () => ({ ok: true, blank: false, errors: [], failedResources: [] }));
        const resetFetch = vi.fn(async () => {
            editStep++;
            if (editStep === 1) return toolStep("a1", "preview_html", { path: "index.html" });
            if (editStep === 2) return toolStep("a2", "write_file", { path: "index.html", content: "<h1>Baru</h1>" });
            if (editStep === 3) return toolStep("a3", "preview_html", { path: "index.html" });
            return textStep("Sudah diperbarui.");
        });
        const resetRes = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "ubah index.html" }],
            autoApproveEdits: true,
            openPreview: resetOpenPreview,
            fetchImpl: resetFetch
        });
        expect(resetOpenPreview).toHaveBeenCalledTimes(2);
        expect(resetRes.text).toBe("Sudah diperbarui.");
    });

    it("reports tool_done ok=false and attaches timeout guidance when preview_html times out", async () => {
        const ws = createMemoryWorkspace({ "index.html": "<h1>Test</h1>" });
        const events = [];
        const sent = [];
        let call = 0;
        const fetchImpl = vi.fn(async (_url, init) => {
            sent.push(JSON.parse(init.body));
            call++;
            if (call === 1) return toolStep("p1", "preview_html", { path: "index.html" });
            return textStep("Selesai.");
        });
        const openPreview = vi.fn(async () => ({ ok: false, timedOut: true, blank: false, errors: [], failedResources: [] }));

        await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "preview index.html" }],
            openPreview,
            onToolEvent: (ev) => events.push(ev),
            fetchImpl
        });

        const doneEv = events.find((e) => e.type === "tool_done" && e.name === "preview_html");
        expect(doneEv.ok).toBe(false);
        const toolMsg = sent[1].messages.find((m) => m.role === "tool" && m.tool_call_id === "p1");
        const parsed = JSON.parse(toolMsg.content);
        expect(parsed.ok).toBe(false);
        expect(parsed.note).toMatch(/Jangan membuat file tes baru/i);
    });
});
