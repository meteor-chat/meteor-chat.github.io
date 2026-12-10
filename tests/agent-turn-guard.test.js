import { describe, it, expect, vi } from "vitest";
import { reviewTurn, stripFakeActivity } from "../src/agent/turn-guard.js";
import { createMemoryWorkspace } from "../src/agent/workspace-idb.js";
import { runAgentTurn } from "../src/agent/agent-loop.js";

const { ReadableStream, Response, TextEncoder } = globalThis;
const encoder = new TextEncoder();
const LONG_PHP = ["```php", "<?php", ...Array.from({ length: 16 }, (_, i) => `$a${i} = ${i};`), "?>", "```"].join("\n");

describe("stripFakeActivity", () => {
    it("removes activity blocks written by the model and lists what they claim", () => {
        const out = stripFakeActivity("Sudah ditambahkan.\n\n[Aktivitas tool]\npatch_file login.php: ok +4 -0\nread_file a.js: ok\n\nSelesai.");
        expect(out.text).toBe("Sudah ditambahkan.\n\nSelesai.");
        expect(out.claims).toEqual([{ name: "patch_file", path: "login.php" }, { name: "read_file", path: "a.js" }]);
    });

    it("leaves normal answers alone", () => {
        expect(stripFakeActivity("Halo.")).toEqual({ text: "Halo.", claims: [] });
    });
});

describe("reviewTurn", () => {
    const base = { prompt: "buat backend", editedPaths: [], existingFiles: ["login.html", "style.css"] };

    it("flags claimed edits that did not happen in this turn", () => {
        const r = reviewTurn({ ...base, text: "Oke.\n[Aktivitas tool]\npatch_file login.php: ok +4 -0" });
        expect(r.text).toBe("Oke.");
        expect(r.issues).toEqual(["Kamu menulis patch_file login.php sudah dijalankan, padahal di giliran ini tidak ada tool untuk file itu. Jalankan tool-nya atau koreksi jawabanmu."]);
    });

    it("accepts claims that match real edits", () => {
        const r = reviewTurn({ ...base, editedPaths: ["login.php"], existingFiles: [...base.existingFiles, "login.php"], text: "[Aktivitas tool]\nwrite_file login.php: ok +4 -0\nSelesai" });
        expect(r.issues).toEqual([]);
    });

    it("flags files described as created that are not in the workspace", () => {
        const r = reviewTurn({ ...base, text: "| login.php (baru) | Skrip PHP |\n\nlogin.html sudah diubah." });
        expect(r.issues).toEqual(["File login.php tidak ada di workspace. Tulis dengan write_file, lalu jawab ringkas."]);
    });

    it("does not flag files that already exist, even in a subfolder", () => {
        const r = reviewTurn({ ...base, existingFiles: ["src/login.php"], text: "login.php sudah dibuat sebelumnya." });
        expect(r.issues).toEqual([]);
    });

    it("flags long code pasted in chat when nothing was written", () => {
        const r = reviewTurn({ ...base, prompt: "skrip SQL", text: `Berikut kodenya:\n${LONG_PHP.replace("```php", "```sql")}` });
        expect(r.issues).toEqual(["Jangan menempel kode panjang di chat. Simpan kode itu ke file di workspace (misalnya setup.sql) dengan write_file, lalu jawab ringkas tanpa menempel isinya."]);
    });

    it("allows long code when the user asks to see it or when the turn wrote files", () => {
        expect(reviewTurn({ ...base, prompt: "tampilkan kode login.php", existingFiles: ["login.php"], text: LONG_PHP }).issues).toEqual([]);
        expect(reviewTurn({ ...base, editedPaths: ["setup.sql"], existingFiles: ["setup.sql"], text: LONG_PHP }).issues).toEqual([]);
        expect(reviewTurn({ ...base, text: ["```", ...Array.from({ length: 20 }, () => "log line"), "```"].join("\n") }).issues).toEqual([]);
    });
});

function sse(events) {
    return new Response(new ReadableStream({
        start(c) {
            for (const ev of events) c.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
            c.close();
        }
    }), { status: 200 });
}

const toolStep = (id, name, args) => () => sse([{ route: "g1", choices: [{ delta: { tool_calls: [{ index: 0, id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: "tool_calls" }] }]);
const textStep = (t, route = "g1") => () => sse([{ route, choices: [{ delta: { content: t }, finish_reason: "stop" }] }]);

function scripted(steps) {
    const queue = [...steps];
    const bodies = [];
    const fn = vi.fn(async (_url, init) => {
        bodies.push(JSON.parse(init.body));
        const next = queue.shift();
        if (!next) throw new Error("tidak ada respons tiruan tersisa");
        return typeof next === "function" ? next() : next;
    });
    return { fn, bodies };
}

describe("runAgentTurn with the turn guard", () => {
    it("sends one correction when the answer claims a file that was never written", async () => {
        const ws = createMemoryWorkspace({ "login.html": "<form></form>" });
        const { fn, bodies } = scripted([
            textStep("File login.php (baru) sudah dibuat.\n\n[Aktivitas tool]\nwrite_file login.php: ok +41 -0"),
            toolStep("w1", "write_file", { path: "login.php", content: "<?php echo 1;" }),
            textStep("login.php dibuat.")
        ]);
        const res = await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "buat backend" }], fetchImpl: fn, autoApproveEdits: true });
        expect(fn).toHaveBeenCalledTimes(3);
        expect(bodies[1].messages.at(-2)).toEqual({ role: "assistant", content: "File login.php (baru) sudah dibuat." });
        const note = bodies[1].messages.at(-1);
        expect(note.role).toBe("user");
        expect(note.content).toMatch(/^\[Catatan sistem\]\n- /);
        expect(note.content).toContain("write_file login.php sudah dijalankan");
        expect(note.content).toContain("File login.php tidak ada di workspace");
        expect(res.text).toBe("login.php dibuat.");
        expect((await ws.readFile({ path: "login.php" })).raw).toBe("<?php echo 1;");
    });

    it("corrects at most once per turn and still cleans the final answer", async () => {
        const ws = createMemoryWorkspace({});
        const fake = "a.php (baru) dibuat.\n[Aktivitas tool]\nwrite_file a.php: ok +1 -0";
        const { fn } = scripted([textStep(fake), textStep(fake)]);
        const res = await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "x" }], fetchImpl: fn });
        expect(fn).toHaveBeenCalledTimes(2);
        expect(res.text).toBe("a.php (baru) dibuat.");
    });
});

describe("network retry", () => {
    it("retries once after a network failure", async () => {
        const ws = createMemoryWorkspace({});
        const { fn } = scripted([]);
        fn.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockImplementationOnce(async () => textStep("Halo.")());
        const res = await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "hai" }], fetchImpl: fn, retryDelayMs: 0 });
        expect(fn).toHaveBeenCalledTimes(2);
        expect(res.text).toBe("Halo.");
    });

    it("gives a clear network error after the retry fails", async () => {
        const ws = createMemoryWorkspace({});
        const fn = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
        const err = await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "hai" }], fetchImpl: fn, retryDelayMs: 0 }).catch((e) => e);
        expect(fn).toHaveBeenCalledTimes(2);
        expect(err.code).toBe("network");
        expect(err.message).toBe("Koneksi ke Meteor terputus. Periksa internet lalu coba lagi.");
        expect(err.telemetry).toBeTruthy();
    });

    it("does not retry when the user stops the turn", async () => {
        const ws = createMemoryWorkspace({});
        const ac = new AbortController();
        const fn = vi.fn(async () => {
            ac.abort();
            throw Object.assign(new Error("aborted"), { name: "AbortError" });
        });
        const err = await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "hai" }], fetchImpl: fn, signal: ac.signal, retryDelayMs: 0 }).catch((e) => e);
        expect(fn).toHaveBeenCalledTimes(1);
        expect(err.name).toBe("AbortError");
    });
});
