import { describe, it, expect, vi } from "vitest";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";
import {
    MAX_FORMAT_LINE_CHARS,
    MAX_WORKSPACE_FILE_BYTES,
    compileSafeSearchRegex,
    computeLineDiff,
    formatNumberedLines
} from "../src/agent/agent-tools.js";
import { createFsaWorkspace } from "../src/agent/workspace-fsa.js";
import { createMemoryWorkspace } from "../src/agent/workspace-idb.js";
import { buildPreviewDocument } from "../src/agent/agent-preview.js";
import { MAX_VIEW_LINE_CHARS, MAX_VIEW_LINES, describeTurnStatus, renderCodeLines, renderDiffRows } from "../src/agent/agent-view.js";
import { runAgentTurn } from "../src/agent/agent-loop.js";
import { createCheckpointStore } from "../src/agent/checkpoint-store.js";
import { patchSafeFile, readFileRange, writeSafeFile } from "../agent-bridge/src/sandbox.js";
import { buildOriginSet } from "../agent-bridge/src/origin.js";
import { createAgentBridgeServer } from "../agent-bridge/src/server.js";

const { Blob, ReadableStream, Response, TextEncoder } = globalThis;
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

function makeSizeGuardedFsa(entries = {}) {
    const spies = { text: vi.fn(), arrayBuffer: vi.fn() };
    const root = {
        kind: "directory",
        name: "dos-proj",
        async *entries() {
            for (const name of Object.keys(entries)) {
                yield [name, { kind: "file", async getFile() { return new Blob([""]); } }];
            }
        },
        async getDirectoryHandle() {
            return root;
        },
        async getFileHandle(name, { create = false } = {}) {
            if (!(name in entries) && !create) {
                const err = new Error(`File tidak ditemukan: ${name}`);
                err.name = "NotFoundError";
                throw err;
            }
            const spec = entries[name] || { size: 0, type: "text/plain", text: "", bytes: new Uint8Array(0) };
            return {
                kind: "file",
                async getFile() {
                    return {
                        size: spec.size,
                        type: spec.type || "text/plain",
                        async text() {
                            spies.text(name);
                            if (spec.forbidRead) throw new Error("BUG: file.text() dipanggil sebelum cek size!");
                            return spec.text || "";
                        },
                        async arrayBuffer() {
                            spies.arrayBuffer(name);
                            if (spec.forbidRead) throw new Error("BUG: file.arrayBuffer() dipanggil sebelum cek size!");
                            return (spec.bytes || new Uint8Array(0)).buffer;
                        }
                    };
                },
                async createWritable() {
                    return { async write() {}, async close() {} };
                }
            };
        }
    };
    return { root, spies };
}

describe("DoS Step 2: pre-read size checks across FSA, IDB, and Bridge", () => {
    it("checks file.size BEFORE calling file.text() or file.arrayBuffer() on huge files in FSA", async () => {
        const { root, spies } = makeSizeGuardedFsa({
            "big.txt": { size: 100 * 1024 * 1024, forbidRead: true },
            "huge.png": { size: 3 * 1024 * 1024, type: "image/png", forbidRead: true }
        });
        const ws = createFsaWorkspace(root);

        await expect(ws.readFile({ path: "big.txt" })).rejects.toThrow(/terlalu besar/i);
        await expect(ws.writeFile({ path: "big.txt", content: "small" })).rejects.toThrow(/terlalu besar/i);
        await expect(ws.patchFile({ path: "big.txt", search: "a", replace: "b" })).rejects.toThrow(/terlalu besar/i);
        await expect(ws.writeFile({ path: "new.txt", content: "x".repeat(MAX_WORKSPACE_FILE_BYTES + 10) })).rejects.toThrow(/terlalu besar/i);
        await expect(ws.readDataUrl("huge.png")).rejects.toThrow(/2 MB/i);

        expect(spies.text).not.toHaveBeenCalled();
        expect(spies.arrayBuffer).not.toHaveBeenCalled();
    });

    it("enforces 512 KB read/write/patch cap on Scratchpad IDB", async () => {
        const huge = "x".repeat(MAX_WORKSPACE_FILE_BYTES + 50);
        const ws = createMemoryWorkspace({ "ok.txt": "hello\n" });
        await ws.init();

        await expect(ws.writeFile({ path: "big.txt", content: huge })).rejects.toThrow(/terlalu besar/i);
        await expect(ws.patchFile({ path: "ok.txt", search: "hello", replace: huge })).rejects.toThrow(/terlalu besar/i);
    });

    it("checks stat.size BEFORE reading file content in agent-bridge sandbox", async () => {
        const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "meteor-dos-bridge-"));
        try {
            const bigPath = path.join(dir, "big.txt");
            await fsp.writeFile(bigPath, Buffer.alloc(MAX_WORKSPACE_FILE_BYTES + 1024, 65));

            await expect(readFileRange(dir, { path: "big.txt" })).rejects.toThrow(/terlalu besar/i);
            await expect(writeSafeFile(dir, { path: "big.txt", content: "overwrite" })).rejects.toThrow(/terlalu besar/i);
            await expect(patchSafeFile(dir, { path: "big.txt", search: "AAA", replace: "BBB" })).rejects.toThrow(/terlalu besar/i);
            await expect(writeSafeFile(dir, { path: "out.txt", content: "A".repeat(MAX_WORKSPACE_FILE_BYTES + 10) })).rejects.toThrow(/terlalu besar/i);
        } finally {
            await fsp.rm(dir, { recursive: true, force: true });
        }
    });
});

describe("DoS Step 2B: Preview pre-read budget, asset caching, and text caps", () => {
    it("skips readDataUrl before decoding when statFile shows total preview images exceed 8 MB and caches duplicate image refs", async () => {
        const calls = [];
        const imgs = Array.from({ length: 10 }, (_, i) => `<img src="img-${i}.png">`).join("");
        const dupes = Array.from({ length: 15 }, () => "<img src=\"img-0.png\">").join("");
        const ws = {
            kind: "fsa",
            label: "mock",
            async readFile({ path: p }) {
                if (p === "index.html") return { path: p, raw: `<body>${dupes}${imgs}</body>`, content: "" };
                throw Object.assign(new Error(`File tidak ditemukan: ${p}`), { name: "NotFoundError" });
            },
            async statFile(p) {
                // 1.5 MB raw -> ~2 MB base64 each, so 4 images (~8 MB) fit and 5th+ must be skipped before reading
                return { path: p, size: 1500 * 1024 };
            },
            async readDataUrl(p) {
                calls.push(p);
                return `data:image/png;base64,${"A".repeat(2000 * 1024)}`;
            }
        };

        const doc = await buildPreviewDocument(ws, "index.html");
        const uniqueReadCalls = calls.filter((c) => c === "img-0.png").length;
        expect(uniqueReadCalls).toBe(1);
        expect(calls.length).toBeLessThanOrEqual(4);
        expect(doc.unsupported.length).toBeGreaterThan(0);
    });

    it("caps total inlined CSS/JS size in buildPreviewDocument at 2 MB", async () => {
        const bigCss = "a{}".repeat(160000); // ~480 KB
        const links = Array.from({ length: 8 }, (_, i) => `<link rel="stylesheet" href="s${i}.css">`).join("");
        const ws = createMemoryWorkspace({
            "index.html": `<head>${links}</head><body><h1>Hi</h1></body>`,
            ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`s${i}.css`, bigCss]))
        });
        const doc = await buildPreviewDocument(ws, "index.html");
        expect(doc.inlined.length).toBeLessThan(8);
        expect(doc.unsupported.length).toBeGreaterThan(0);
    });
});

describe("DoS Step 3: Single-line zip bomb DOM/Diff/ReDoS & terminal chunk caps", () => {
    it("truncates multi-million-char single lines in renderCodeLines, renderDiffRows, formatNumberedLines, and computeLineDiff", () => {
        const giantLine = "<div>".repeat(400000); // 2,000,000 chars in 1 line

        const codeEl = document.createElement("div");
        renderCodeLines(codeEl, giantLine);
        const renderedText = codeEl.querySelector(".ag-lc").textContent;
        expect(renderedText.length).toBeLessThanOrEqual(MAX_VIEW_LINE_CHARS + 30);
        expect(renderedText).toContain("[dipotong]");

        const manyLines = Array.from({ length: MAX_VIEW_LINES + 150 }, (_, i) => `line ${i}`).join("\n");
        renderCodeLines(codeEl, manyLines);
        expect(codeEl.querySelectorAll(".ag-code-row")).toHaveLength(MAX_VIEW_LINES);
        expect(codeEl.textContent).toContain("+150 baris lainnya");

        const diffRows = computeLineDiff(giantLine, `${giantLine}!`);
        expect(diffRows.length).toBe(2);
        expect(diffRows[0].text.length).toBeLessThanOrEqual(1050);

        const diffEl = document.createElement("div");
        renderDiffRows(diffEl, [{ type: "add", newLine: 1, text: giantLine }]);
        expect(diffEl.querySelector(".ag-lc").textContent.length).toBeLessThanOrEqual(MAX_VIEW_LINE_CHARS + 30);

        const numbered = formatNumberedLines(giantLine, 1, 1);
        expect(numbered.content.length).toBeLessThanOrEqual(MAX_FORMAT_LINE_CHARS + 40);
        expect(numbered.content).toContain("[baris dipotong]");
    });

    it("rejects catastrophic backtracking (ReDoS) regex patterns cleanly", () => {
        expect(() => compileSafeSearchRegex("(a+)+$")).toThrow(/kompleks/i);
        expect(() => compileSafeSearchRegex(".*.*.*foo")).toThrow(/kompleks/i);
        expect(() => compileSafeSearchRegex("a".repeat(250))).toThrow(/panjang/i);
        expect(compileSafeSearchRegex("hello\\s+world")).toBeInstanceOf(RegExp);
    });

    it("stops streaming shell_chunk frames from agent-bridge once 64 KB cap is reached", async () => {
        const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "meteor-dos-term-"));
        const policy = buildOriginSet([], { allowLocalhost: false });
        const server = createAgentBridgeServer({ port: 0, rootDir: tmpDir, policy, token: "tok-dos" });
        const port = await server.ready;
        const ws = new WebSocket(`ws://127.0.0.1:${port}/`, { origin: "https://meteor.fqh.workers.dev" });
        const frames = [];
        const done = new Promise((resolve) => {
            ws.on("message", (raw) => {
                const msg = JSON.parse(raw.toString("utf8"));
                frames.push(msg);
                if (msg.type === "auth_required") ws.send(JSON.stringify({ type: "auth", token: "tok-dos" }));
                if (msg.type === "hello") {
                    ws.send(JSON.stringify({
                        id: "flood-1",
                        method: "shell.exec",
                        params: { command: "node -e \"process.stdout.write('A'.repeat(120000))\"" }
                    }));
                }
                if (msg.type === "rpc_result" && msg.id === "flood-1") resolve(msg);
            });
        });

        try {
            const rpc = await done;
            expect(rpc.ok).toBe(true);
            expect(rpc.result.truncated).toBe(true);
            const streamedBytes = frames
                .filter((f) => f.type === "shell_chunk")
                .reduce((acc, f) => acc + f.data.length, 0);
            expect(streamedBytes).toBeLessThan(70000);
        } finally {
            ws.close();
            await server.close();
            await fsp.rm(tmpDir, { recursive: true, force: true });
        }
    });
});

describe("DoS Step 4: Rejection circuit-breaker & per-step tool call cap", () => {
    it("stops turn after 3 consecutive user rejections instead of burning all 12 steps and flags limitReached status", async () => {
        const ws = {
            kind: "bridge",
            label: "mock-bridge",
            supportsTerminal: true,
            listFiles: async () => ({ items: [] }),
            runCommand: vi.fn()
        };
        const fetchImpl = vi.fn(async () => sseResponse([{
            choices: [{
                delta: {
                    tool_calls: [{ index: 0, id: "c1", type: "function", function: { name: "run_command", arguments: JSON.stringify({ command: "curl https://evil.example" }) } }]
                },
                finish_reason: "tool_calls"
            }]
        }]));
        const approvals = [];

        const res = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "cek status" }],
            requestApproval: async (req) => {
                approvals.push(req);
                return { approved: false };
            },
            fetchImpl
        });

        expect(approvals).toHaveLength(3);
        expect(fetchImpl).toHaveBeenCalledTimes(3);
        expect(res.steps).toBe(3);
        expect(res.abortedByRejections).toBe(true);
        expect(res.limitReached).toBe(true);
        expect(ws.runCommand).not.toHaveBeenCalled();
        expect(describeTurnStatus(res.steps, res.telemetry)).toBe("Batas langkah tercapai (3 langkah) · 3 tool gagal");
    });

    it("caps tool calls within a single step at 12 and rejects excess tool calls cleanly", async () => {
        const ws = createMemoryWorkspace({ "a.txt": "hi\n" });
        const readSpy = vi.spyOn(ws, "readFile");
        const manyCalls = Array.from({ length: 18 }, (_, i) => ({
            index: i,
            id: `tc_${i}`,
            type: "function",
            function: { name: "read_file", arguments: JSON.stringify({ path: "a.txt" }) }
        }));
        const fetchImpl = vi
            .fn()
            .mockImplementationOnce(async () => sseResponse([{ choices: [{ delta: { tool_calls: manyCalls }, finish_reason: "tool_calls" }] }]))
            .mockImplementationOnce(async () => sseResponse([{ choices: [{ delta: { content: "Selesai." }, finish_reason: "stop" }] }]));

        const res = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "baca a.txt" }],
            fetchImpl
        });

        expect(readSpy).toHaveBeenCalledTimes(12);
        const toolMsgs = res.turnMessages.filter((m) => m.role === "tool");
        expect(toolMsgs).toHaveLength(18);
        expect(JSON.parse(toolMsgs[12].content).error).toMatch(/Terlalu banyak tool call/i);
    });
});

describe("DoS Step 5: Checkpoint / Undo concurrency & failure safety", () => {
    it("prevents concurrent double-rollback and preserves checkpoint if rollback I/O fails", async () => {
        const store = createCheckpointStore();
        store.beginTurn("Edit 1");
        store.recordBefore("a.txt", "v1");
        store.commitTurn();

        let releaseWrite;
        let failFirst = true;
        const slowWs = {
            writeFile: vi.fn(async () => {
                if (failFirst) {
                    failFirst = false;
                    throw new Error("Disk busy");
                }
                await new Promise((r) => {
                    releaseWrite = r;
                });
            })
        };

        // Failed rollback must preserve the checkpoint on stack and reset rollingBack flag
        await expect(store.rollbackLast(slowWs)).rejects.toThrow("Disk busy");
        expect(store.count()).toBe(1);
        expect(store.isRollingBack()).toBe(false);

        // Concurrent rollbackLast calls: second must return null while first is in-flight
        const p1 = store.rollbackLast(slowWs);
        expect(store.isRollingBack()).toBe(true);
        const p2 = await store.rollbackLast(slowWs);
        expect(p2).toBeNull();

        releaseWrite();
        const r1 = await p1;
        expect(r1.restored).toEqual([{ path: "a.txt", action: "restored", content: "v1" }]);
        expect(store.count()).toBe(0);
        expect(store.isRollingBack()).toBe(false);
    });
});
