import { describe, it, expect, vi } from "vitest";
import { isMissingFileError } from "../src/agent/agent-tools.js";
import { createMemoryWorkspace } from "../src/agent/workspace-idb.js";
import { createCheckpointStore } from "../src/agent/checkpoint-store.js";
import { runAgentTurn } from "../src/agent/agent-loop.js";

const { ReadableStream, Response, TextEncoder } = globalThis;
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

function toolStep(id, name, args) {
    return sseResponse([
        { choices: [{ delta: { tool_calls: [{ index: 0, id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: "tool_calls" }] }
    ]);
}

function textStep(text) {
    return sseResponse([{ choices: [{ delta: { content: text }, finish_reason: "stop" }] }]);
}

function namedError(name, message) {
    const err = new Error(message);
    err.name = name;
    return err;
}

describe("isMissingFileError", () => {
    it("recognises missing-file errors from every workspace backend", () => {
        expect(isMissingFileError(new Error("File tidak ditemukan: a.txt"))).toBe(true);
        expect(isMissingFileError(namedError("NotFoundError", "A requested file or directory could not be found."))).toBe(true);
        expect(isMissingFileError(new Error("ENOENT: no such file or directory, stat 'x'"))).toBe(true);
        expect(isMissingFileError(Object.assign(new Error("gone"), { code: "ENOENT" }))).toBe(true);
    });

    it("treats transient and size errors as not missing", () => {
        expect(isMissingFileError(new Error("Koneksi bridge terputus."))).toBe(false);
        expect(isMissingFileError(new Error("Terminal Bridge belum tersambung."))).toBe(false);
        expect(isMissingFileError(new Error("File terlalu besar untuk dibaca langsung (> 512 KB)."))).toBe(false);
        expect(isMissingFileError(null)).toBe(false);
    });
});

describe("write_file never records a fake new-file checkpoint", () => {
    it("refuses to overwrite when the old content cannot be read for a reason other than missing", async () => {
        const ws = createMemoryWorkspace({ "big.txt": "keep me\n" });
        ws.readFile = async () => {
            throw new Error("Koneksi bridge terputus.");
        };
        const writeSpy = vi.spyOn(ws, "writeFile");
        const approval = vi.fn(async () => ({ approved: true }));
        const checkpoints = createCheckpointStore();
        const fetchMock = vi
            .fn()
            .mockImplementationOnce(async () => toolStep("w1", "write_file", { path: "big.txt", content: "new\n" }))
            .mockImplementationOnce(async () => textStep("Gagal menulis."));

        const res = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "tulis ulang big.txt" }],
            checkpoints,
            fetchImpl: fetchMock,
            requestApproval: approval
        });

        expect(writeSpy).not.toHaveBeenCalled();
        expect(approval).not.toHaveBeenCalled();
        expect(checkpoints.count()).toBe(0);
        const toolMsg = res.messages.find((m) => m.role === "tool");
        expect(toolMsg.content).toMatch(/tidak bisa dibaca/i);
        expect(toolMsg.content).toContain("Koneksi bridge terputus.");
    });

    it("still lets Undo delete a file that the turn really created", async () => {
        const ws = createMemoryWorkspace({ "a.txt": "a\n" });
        const checkpoints = createCheckpointStore();
        const fetchMock = vi
            .fn()
            .mockImplementationOnce(async () => toolStep("w1", "write_file", { path: "new.txt", content: "hi\n" }))
            .mockImplementationOnce(async () => textStep("Dibuat."));

        const res = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "buat new.txt" }],
            autoApproveEdits: true,
            checkpoints,
            fetchImpl: fetchMock
        });
        expect(checkpoints.count()).toBe(1);
        expect(res.checkpointId).toBe(checkpoints.list()[0].id);
        expect(res.turnMessages.map((m) => m.role)).toEqual(["assistant", "tool"]);
        expect(res.turnMessages[0].tool_calls[0].id).toBe("w1");

        await checkpoints.rollbackLast(ws);
        await expect(ws.readFile({ path: "new.txt" })).rejects.toThrow(/tidak ditemukan/i);
        expect((await ws.readFile({ path: "a.txt" })).raw).toBe("a\n");
    });
});
