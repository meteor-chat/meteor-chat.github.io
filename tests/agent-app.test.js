import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import { handleChatRequest, resetWorkerState } from "../worker/chat-proxy.js";
import { applyExactPatch, computeLineDiff, formatNumberedLines, summarizeDiff } from "../src/agent/agent-tools.js";
import { parseAgentStream } from "../src/agent/agent-stream.js";
import { createMemoryWorkspace } from "../src/agent/workspace-idb.js";
import { createCheckpointStore } from "../src/agent/checkpoint-store.js";
import { loadWorkspaceRules } from "../src/agent/rules-loader.js";
import { runAgentTurn } from "../src/agent/agent-loop.js";
import { matchToolIntent } from "../src/chat/intent-router.js";
import { getFeatureContext } from "../src/chat/feature-context.js";
import { createToolCard, renderCodeLines, renderDiffRows, renderFileTree } from "../src/agent/agent-view.js";
import { buildAgentBridgeCommand } from "../src/agent/workspace-bridge.js";

const { ReadableStream, Response, TextEncoder, AbortController } = globalThis;
const encoder = new TextEncoder();

function sseResponse(events) {
    const body = new ReadableStream({
        start(controller) {
            for (const ev of events) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
            }
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
        }
    });
    return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

describe("meteor agent workbench logic and fast composer loop", () => {
    it("applies exact patches, computes line diffs, and rejects ambiguous targets", () => {
        const source = "const a = 1;\nconst b = 2;\n";
        const ok = applyExactPatch(source, "const b = 2;", "const b = 99;");
        expect(ok.after).toBe("const a = 1;\nconst b = 99;\n");

        const rows = computeLineDiff(source, ok.after);
        expect(summarizeDiff(rows)).toEqual({ added: 1, removed: 1 });
        expect(formatNumberedLines(ok.after, 1, 2).content).toContain("2: const b = 99;");

        const dup = applyExactPatch("x\nx\n", "x", "y");
        expect(dup.error).toMatch(/lebih dari sekali/i);
        const miss = applyExactPatch("abc", "zzz", "y");
        expect(miss.error).toMatch(/tidak ditemukan/i);
    });

    it("accumulates parallel delta.tool_calls cleanly even when providers omit index", async () => {
        const res = sseResponse([
            { meteor: { thinking: { stage: "explore", chars: 20 } } },
            { choices: [{ delta: { tool_calls: [{ id: "c1", type: "function", function: { name: "read_file", arguments: '{"pa' } }] } }] },
            { choices: [{ delta: { tool_calls: [{ id: "c2", type: "function", function: { name: "list_files", arguments: '{"dir":"."}' } }] } }] },
            { choices: [{ delta: { tool_calls: [{ id: "c1", function: { arguments: 'th":"a.js"}', sig: "s1" } }] }, finish_reason: "tool_calls" }] }
        ]);
        const thinkingSeen = [];
        const parsed = await parseAgentStream(res.body, {
            onThinking: (t) => thinkingSeen.push(t.stage)
        });
        expect(thinkingSeen).toEqual(["explore"]);
        expect(parsed.finishReason).toBe("tool_calls");
        expect(parsed.toolCalls).toEqual([
            { id: "c1", type: "function", function: { name: "read_file", arguments: '{"path":"a.js"}', sig: "s1" } },
            { id: "c2", type: "function", function: { name: "list_files", arguments: '{"dir":"."}' } }
        ]);
    });

    it("runs multi-step read -> approved patch -> final verification and supports checkpoint rollback", async () => {
        const ws = createMemoryWorkspace({
            "AGENTS.md": "Always keep functions pure.\n",
            "src/calc.js": "export function add(a, b) {\n    return a - b;\n}\n"
        });
        const tree = await ws.listFiles();
        const rules = await loadWorkspaceRules(ws, tree.items);
        expect(rules.hasAgentsMd).toBe(true);
        expect(rules.text).toContain("Always keep functions pure");

        const checkpoints = createCheckpointStore();
        const approvalCalls = [];
        const fetchMock = vi
            .fn()
            .mockImplementationOnce(async () =>
                sseResponse([
                    {
                        choices: [
                            {
                                delta: {
                                    tool_calls: [{ index: 0, id: "t1", type: "function", function: { name: "read_file", arguments: '{"path":"src/calc.js"}' } }]
                                },
                                finish_reason: "tool_calls"
                            }
                        ]
                    }
                ])
            )
            .mockImplementationOnce(async () =>
                sseResponse([
                    {
                        choices: [
                            {
                                delta: {
                                    tool_calls: [
                                        {
                                            index: 0,
                                            id: "t2",
                                            type: "function",
                                            function: { name: "patch_file", arguments: JSON.stringify({ path: "src/calc.js", search: "return a - b;", replace: "return a + b;" }) }
                                        }
                                    ]
                                },
                                finish_reason: "tool_calls"
                            }
                        ]
                    }
                ])
            )
            .mockImplementationOnce(async () =>
                sseResponse([{ choices: [{ delta: { content: "Bug pengurangan pada src/calc.js sudah diperbaiki." }, finish_reason: "stop" }] }])
            );

        const result = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "perbaiki bug di src/calc.js" }],
            rulesText: rules.text,
            checkpoints,
            fetchImpl: fetchMock,
            requestApproval: async (req) => {
                approvalCalls.push(req);
                return { approved: true };
            }
        });

        expect(approvalCalls).toHaveLength(1);
        expect(approvalCalls[0].stats).toEqual({ added: 1, removed: 1 });
        expect(result.text).toContain("diperbaiki");
        expect((await ws.readFile({ path: "src/calc.js" })).raw).toContain("return a + b;");
        expect(checkpoints.count()).toBe(1);

        await checkpoints.rollbackLast(ws);
        expect((await ws.readFile({ path: "src/calc.js" })).raw).toContain("return a - b;");
        expect(checkpoints.count()).toBe(0);
    });

    it("keeps files untouched when user denies edit approval and supports aborting", async () => {
        const ws = createMemoryWorkspace({ "a.txt": "original" });
        const fetchMock = vi
            .fn()
            .mockImplementationOnce(async () =>
                sseResponse([
                    {
                        choices: [
                            {
                                delta: {
                                    tool_calls: [{ index: 0, id: "w1", type: "function", function: { name: "write_file", arguments: '{"path":"a.txt","content":"overwritten"}' } }]
                                },
                                finish_reason: "tool_calls"
                            }
                        ]
                    }
                ])
            )
            .mockImplementationOnce(async () =>
                sseResponse([{ choices: [{ delta: { content: "Baik, file tidak diubah." }, finish_reason: "stop" }] }])
            );

        const res = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "ubah a.txt" }],
            fetchImpl: fetchMock,
            requestApproval: async () => ({ approved: false })
        });
        expect(res.text).toContain("tidak diubah");
        expect((await ws.readFile({ path: "a.txt" })).raw).toBe("original");

        const ac = new AbortController();
        ac.abort();
        await expect(runAgentTurn({ workspace: ws, history: [{ role: "user", content: "tes" }], signal: ac.signal })).rejects.toThrow(/dibatalkan/i);
    });

    it("routes coding agent chat intents cleanly to /agent", () => {
        expect(matchToolIntent("buka meteor agent")?.href).toBe("/agent");
        expect(getFeatureContext("coding agent lokal")).toContain("/agent");
    });

    it("renders file trees, code lines, and diff views safely via textContent without XSS and builds bridge commands", () => {
        const treeEl = document.createElement("div");
        renderFileTree(treeEl, [{ path: "src/<img onerror=alert(1)>.js", type: "file" }], {
            modifiedSet: new Set(["src/<img onerror=alert(1)>.js"])
        });
        expect(treeEl.querySelector("img")).toBeNull();
        expect(treeEl.textContent).toContain("<img onerror=alert(1)>.js");

        const codeEl = document.createElement("div");
        renderCodeLines(codeEl, "<script>x</script>\nline 2");
        expect(codeEl.querySelector("script")).toBeNull();
        expect(codeEl.querySelectorAll(".ag-code-row")).toHaveLength(2);

        const diffEl = document.createElement("div");
        renderDiffRows(diffEl, computeLineDiff("a\nb", "a\nc"));
        expect(diffEl.querySelectorAll(".ag-code-row.del")).toHaveLength(1);
        expect(diffEl.querySelectorAll(".ag-code-row.add")).toHaveLength(1);

        const card = createToolCard("patch_file", { path: "src/app.js" });
        card.finish(true, "+1 -1");
        expect(card.el.classList.contains("ok")).toBe(true);

        expect(buildAgentBridgeCommand("http://127.0.0.1:8787")).toContain("--allow-localhost");
        expect(buildAgentBridgeCommand("https://meteor.fqh.workers.dev")).toBe("npx meteor-agent-bridge@1");
    });

    it("executes full client-to-worker end-to-end tool loop through handleChatRequest and boots agent.html cleanly", async () => {
        resetWorkerState();
        const ws = createMemoryWorkspace({ "src/greet.js": "export const hi = 'halo';\n" });
        const upstreamFetch = vi
            .fn()
            .mockImplementationOnce(async () =>
                sseResponse([
                    {
                        choices: [
                            {
                                delta: {
                                    tool_calls: [{ index: 0, id: "e2e_1", type: "function", function: { name: "patch_file", arguments: JSON.stringify({ path: "src/greet.js", search: "'halo'", replace: "'hai'" }) } }]
                                },
                                finish_reason: "tool_calls"
                            }
                        ]
                    }
                ])
            )
            .mockImplementationOnce(async () =>
                sseResponse([{ choices: [{ delta: { content: "Selesai diubah via Worker." }, finish_reason: "stop" }] }])
            );

        const workerBackedFetch = async (url, init) => {
            const req = new globalThis.Request(`https://meteor.fqh.workers.dev${url}`, {
                method: init.method,
                headers: { ...init.headers, Origin: "https://meteor.fqh.workers.dev" },
                body: init.body
            });
            return handleChatRequest(req, { OPENROUTER_API_KEYS: "sk-test" }, upstreamFetch);
        };

        const out = await runAgentTurn({
            workspace: ws,
            history: [{ role: "user", content: "ganti halo jadi hai" }],
            autoApproveEdits: true,
            fetchImpl: workerBackedFetch
        });
        expect(out.text).toBe("Selesai diubah via Worker.");
        expect((await ws.readFile({ path: "src/greet.js" })).raw).toBe("export const hi = 'hai';\n");

        const html = readFileSync("agent.html", "utf8");
        const bodyMatch = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html);
        document.body.innerHTML = bodyMatch[1].replace(/<script[\s\S]*?<\/script>/gi, "");
        await import("../src/agent/agent-app.js");
        await new Promise((r) => setTimeout(r, 30));

        const tree = document.getElementById("ag-file-tree");
        expect(tree.textContent).toContain("README.md");
        expect(tree.textContent).toContain("src/app.js");

        const appBtn = [...tree.querySelectorAll(".ag-tree-item")].find((b) => b.textContent.includes("src/app.js"));
        appBtn.click();
        await new Promise((r) => setTimeout(r, 20));
        expect(document.getElementById("ag-code-view").textContent).toContain("export function greet");

        const promptEl = document.getElementById("ag-prompt");
        promptEl.value = "cek @src";
        promptEl.dispatchEvent(new Event("input"));
        expect(document.getElementById("ag-mention-menu").classList.contains("hidden")).toBe(false);
    });
});
