import { describe, it, expect } from "vitest";
import {
    buildAgentHistory,
    countMessageChars,
    createTurnRecord,
    markAllTurnsCompact,
    markTurnUndone,
    summarizeToolActivity
} from "../src/agent/agent-history.js";

function call(id, name, args) {
    return { id, type: "function", function: { name, arguments: JSON.stringify(args) } };
}

function toolMsg(id, name, content) {
    return { role: "tool", tool_call_id: id, name, content: typeof content === "string" ? content : JSON.stringify(content) };
}

function writeTurn(user, path, text, id = "w1") {
    return createTurnRecord({
        user,
        text,
        checkpointId: `cp_${id}`,
        turnMessages: [
            { role: "assistant", content: null, tool_calls: [call(id, "write_file", { path, content: "<h1>x</h1>\n" })] },
            toolMsg(id, "write_file", { ok: true, path, added: 1, removed: 0 })
        ]
    });
}

function toolPairsAreIntact(messages) {
    const seen = new Set();
    for (const m of messages) {
        if (m.role === "assistant" && Array.isArray(m.tool_calls)) for (const tc of m.tool_calls) seen.add(tc.id);
        if (m.role === "tool" && !seen.has(m.tool_call_id)) return false;
    }
    return true;
}

describe("summarizeToolActivity", () => {
    it("describes each tool outcome in one short line", () => {
        const summary = summarizeToolActivity([
            {
                role: "assistant",
                content: "Saya cek dulu.",
                tool_calls: [
                    call("a", "list_files", { dir: "." }),
                    call("b", "read_file", { path: "index.html" }),
                    call("c", "write_file", { path: "index.html", content: "x" }),
                    call("d", "patch_file", { path: "style.css", search: "a", replace: "b" }),
                    call("e", "write_file", { path: "app.js", content: "x" }),
                    call("f", "run_command", { command: "npm test" })
                ]
            },
            toolMsg("a", "list_files", { items: [{ path: "a" }, { path: "b" }] }),
            toolMsg("b", "read_file", `${JSON.stringify({ path: "index.html", content: "x".repeat(50) }).slice(0, 30)}\n[truncated]`),
            toolMsg("c", "write_file", { ok: true, path: "index.html", added: 22, removed: 0 }),
            toolMsg("d", "patch_file", { error: "Potongan target tidak ditemukan." }),
            toolMsg("e", "write_file", { rejected: true, message: "Pengguna menolak perubahan ini." }),
            toolMsg("f", "run_command", { exitCode: 1, stdout: "fail" })
        ]);
        expect(summary.split("\n")).toEqual([
            "list_files .: ok, 2 item",
            "read_file index.html: ok",
            "write_file index.html: ok +22 -0",
            "patch_file style.css: gagal (Potongan target tidak ditemukan.)",
            "write_file app.js: ditolak pengguna",
            "run_command npm test: exit 1"
        ]);
    });

    it("caps the summary at 20 lines and 800 characters", () => {
        const msgs = [{ role: "assistant", content: null, tool_calls: [] }];
        for (let i = 0; i < 30; i++) {
            msgs[0].tool_calls.push(call(`r${i}`, "read_file", { path: `src/very/long/folder/name/file-${i}.js` }));
            msgs.push(toolMsg(`r${i}`, "read_file", { path: "x", content: "y" }));
        }
        const summary = summarizeToolActivity(msgs);
        expect(summary.length).toBeLessThanOrEqual(800);
        expect(summary.split("\n").length).toBeLessThanOrEqual(21);
        expect(summary).toContain("aksi lain");
    });

    it("returns an empty string when the turn used no tools", () => {
        expect(summarizeToolActivity([])).toBe("");
    });
});

describe("buildAgentHistory", () => {
    it("sends only the new prompt when there is no history", () => {
        expect(buildAgentHistory([], "halo")).toEqual([{ role: "user", content: "halo" }]);
    });

    it("keeps the last turn in full and older turns as summaries", () => {
        const turns = [writeTurn("buat index.html", "index.html", "Sudah dibuat.", "w1"), writeTurn("buat style.css", "style.css", "CSS dibuat.", "w2")];
        const msgs = buildAgentHistory(turns, "kenapa di sidebar hilang?");

        expect(msgs[0]).toEqual({ role: "user", content: "buat index.html" });
        expect(msgs[1].role).toBe("assistant");
        expect(msgs[1].tool_calls).toBeUndefined();
        expect(msgs[1].content).toContain("Sudah dibuat.");
        expect(msgs[1].content).toContain("[Aktivitas tool]\nwrite_file index.html: ok +1 -0");

        expect(msgs[2]).toEqual({ role: "user", content: "buat style.css" });
        expect(msgs[3].tool_calls[0].id).toBe("w2");
        expect(msgs[4]).toMatchObject({ role: "tool", tool_call_id: "w2" });
        expect(msgs[5]).toEqual({ role: "assistant", content: "CSS dibuat." });
        expect(msgs[6]).toEqual({ role: "user", content: "kenapa di sidebar hilang?" });
        expect(msgs.filter((m) => m.role === "tool")).toHaveLength(1);
    });

    it("truncates long answers of older turns", () => {
        const turns = [createTurnRecord({ user: "a", text: "x".repeat(5000) }), createTurnRecord({ user: "b", text: "ok" })];
        const msgs = buildAgentHistory(turns, "c");
        expect(msgs[1].content.length).toBeLessThan(1600);
    });

    it("falls back to a summary when the last turn is too large to send in full", () => {
        const big = createTurnRecord({
            user: "baca",
            text: "Selesai dibaca.",
            turnMessages: [
                { role: "assistant", content: null, tool_calls: [call("r1", "read_file", { path: "big.js" })] },
                toolMsg("r1", "read_file", "x".repeat(5000))
            ]
        });
        const msgs = buildAgentHistory([big], "lanjut", { maxChars: 2000 });
        expect(msgs.some((m) => m.role === "tool")).toBe(false);
        expect(msgs[1].content).toContain("read_file big.js: ok");
        expect(countMessageChars(msgs)).toBeLessThanOrEqual(2000);
    });

    it("drops the oldest turns first and keeps tool calls paired with their results", () => {
        const turns = [];
        for (let i = 0; i < 10; i++) turns.push(writeTurn(`buat f${i}.html ${"p".repeat(300)}`, `f${i}.html`, `ok ${i}`, `w${i}`));
        const msgs = buildAgentHistory(turns, "lanjut", { maxChars: 2500 });
        expect(countMessageChars(msgs)).toBeLessThanOrEqual(2500);
        expect(msgs[0].content).not.toContain("f0.html");
        expect(msgs.at(-1)).toEqual({ role: "user", content: "lanjut" });
        expect(msgs.some((m) => m.role === "tool" && m.tool_call_id === "w9")).toBe(true);
        expect(toolPairsAreIntact(msgs)).toBe(true);
    });

    it("respects the message limit", () => {
        const turns = [];
        for (let i = 0; i < 10; i++) turns.push(writeTurn(`t${i}`, `f${i}.html`, `ok ${i}`, `w${i}`));
        const msgs = buildAgentHistory(turns, "lanjut", { maxMessages: 9 });
        expect(msgs.length).toBeLessThanOrEqual(9);
        expect(toolPairsAreIntact(msgs)).toBe(true);
    });

    it("counts characters the same way as the worker", () => {
        const tool_calls = [call("a", "read_file", { path: "x" })];
        expect(countMessageChars([{ role: "user", content: "abc" }, { role: "assistant", content: null, tool_calls }])).toBe(3 + JSON.stringify(tool_calls).length);
    });
});

describe("turn records after Undo and workspace switches", () => {
    it("sends an undone turn as a summary that says it was rolled back", () => {
        const turns = [writeTurn("buat index.html", "index.html", "Sudah dibuat.", "w1")];
        expect(markTurnUndone(turns, "cp_w1", [{ path: "index.html", action: "deleted" }])).toBe(true);
        const msgs = buildAgentHistory(turns, "lanjut");
        expect(msgs.some((m) => m.role === "tool")).toBe(false);
        expect(msgs[1].content).toContain("Dibatalkan lewat Undo: index.html dihapus");
        expect(markTurnUndone(turns, "cp_unknown", [])).toBe(false);
    });

    it("compacts every turn and prefixes system notes after a workspace switch", () => {
        const turns = [writeTurn("buat index.html", "index.html", "Sudah dibuat.", "w1")];
        markAllTurnsCompact(turns);
        const msgs = buildAgentHistory(turns, "lanjut", { notes: ["Workspace diganti ke Local Folder (mode fsa)."] });
        expect(msgs.some((m) => m.role === "tool")).toBe(false);
        expect(msgs.at(-1).content).toBe("[Catatan sistem]\n- Workspace diganti ke Local Folder (mode fsa).\n\nlanjut");
    });
});
