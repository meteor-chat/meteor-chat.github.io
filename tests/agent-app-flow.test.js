import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "fs";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";

const RESTORED = "Percakapan ini dipulihkan dari sesi sebelumnya. File bisa sudah berubah, jadi baca ulang file sebelum mengubahnya. Undo dari sesi sebelumnya tidak tersedia.";
const feedTexts = () => [...document.querySelectorAll("#ag-feed .ag-msg")].map((m) => m.textContent);
const notFound = () => Object.assign(new Error("A requested file or directory could not be found."), { name: "NotFoundError" });
const fakeDir = () => ({
    kind: "directory",
    name: "proj",
    async *entries() {},
    async getDirectoryHandle() { throw notFound(); },
    async getFileHandle() { throw notFound(); },
    async isSameEntry() { return false; }
});

function sendFrameMessage(frame, data) {
    const ev = new Event("message");
    Object.defineProperty(ev, "data", { value: data });
    Object.defineProperty(ev, "source", { value: frame.contentWindow });
    window.dispatchEvent(ev);
}

const { ReadableStream, Response, TextEncoder, DOMException } = globalThis;
const encoder = new TextEncoder();
const pageHtml = readFileSync("agent.html", "utf8");
const bodyHtml = /<body[^>]*>([\s\S]*)<\/body>/i.exec(pageHtml)[1].replace(/<script[\s\S]*?<\/script>/gi, "");

let requests = [];
let queue = [];

const $ = (id) => document.getElementById(id);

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
    return () => sseResponse([
        { choices: [{ delta: { tool_calls: [{ index: 0, id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: "tool_calls" }] }
    ]);
}

function textStep(text) {
    return () => sseResponse([{ choices: [{ delta: { content: text }, finish_reason: "stop" }] }]);
}

async function waitFor(check, timeout = 3000) {
    const start = Date.now();
    while (!check()) {
        if (Date.now() - start > timeout) throw new Error("waitFor timeout");
        await new Promise((r) => setTimeout(r, 5));
    }
}

const settle = () => new Promise((r) => setTimeout(r, 40));

const OK_FRAME_REPORT = { ok: true, blank: false, title: "", textChars: 4, visibleTextChars: 4, visibleMedia: 0, errors: [], failedResources: [], blockedNavigations: [] };
let frameReport = OK_FRAME_REPORT;

function answerPreviewRenders(container) {
    const answered = new Set();
    new MutationObserver(() => {
        const frame = $("ag-preview-frame");
        const token = /"token":"([^"]+)"/.exec(String(frame?.srcdoc))?.[1];
        if (!token || answered.has(token)) return;
        answered.add(token);
        setTimeout(() => sendFrameMessage(frame, { source: "meteor-preview", token, type: "report", report: frameReport }), 0);
    }).observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ["srcdoc"] });
}

async function boot() {
    document.body.innerHTML = bodyHtml;
    answerPreviewRenders($("ag-preview-frame").parentElement);
    vi.resetModules();
    await import("../src/agent/agent-app.js");
    await waitFor(() => $("ag-file-tree").textContent.includes("README.md"));
}

async function runPrompt(text) {
    const status = $("ag-run-status");
    status.textContent = "";
    $("ag-prompt").value = text;
    $("ag-send-btn").click();
    await waitFor(() => /^(Selesai|Gagal|Dihentikan)/.test(status.textContent));
    await settle();
}

describe("meteor agent page flow", () => {
    beforeEach(() => {
        requests = [];
        queue = [];
        frameReport = OK_FRAME_REPORT;
        window.indexedDB = new IDBFactory();
        vi.stubGlobal("fetch", vi.fn(async (url, init) => {
            if (url !== "/api/chat") return new Response("", { status: 404 });
            requests.push(JSON.parse(init.body));
            const next = queue.shift();
            if (!next) throw new Error("Tidak ada respons tiruan tersisa.");
            return next();
        }));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        delete window.indexedDB;
    });

    it("keeps Undo and the file list when Scratchpad is clicked again, and keeps starter files after reload", async () => {
        await boot();
        $("ag-auto-edit").checked = true;
        queue.push(toolStep("w1", "write_file", { path: "index.html", content: "<h1>x</h1>\n" }), textStep("index.html dibuat."));
        await runPrompt("buatlah file html");
        expect($("ag-run-status").textContent).toMatch(/^Selesai/);
        expect($("ag-undo-btn").textContent).toBe("Undo Turn (1)");

        $("ag-use-scratch").click();
        await settle();
        expect($("ag-undo-btn").textContent).toBe("Undo Turn (1)");
        expect($("ag-file-tree").textContent).toContain("index.html");
        expect($("ag-file-tree").textContent).toContain("README.md");

        await boot();
        await waitFor(() => $("ag-file-tree").textContent.includes("index.html"));
        const tree = $("ag-file-tree").textContent;
        expect(tree).toContain("README.md");
        expect(tree).toContain("src/app.js");
    });

    it("carries the previous turn's tool calls into the next request and summarizes older turns", async () => {
        await boot();
        $("ag-auto-edit").checked = true;
        queue.push(toolStep("w1", "write_file", { path: "index.html", content: "<h1>x</h1>\n" }), textStep("index.html dibuat."));
        await runPrompt("buatlah file html");

        queue.push(textStep("Sidebar yang mana maksudnya?"));
        await runPrompt("kenapa di sidebar hilang?");
        const second = requests[2].messages;
        expect(second.some((m) => m.role === "assistant" && m.tool_calls?.[0]?.id === "w1")).toBe(true);
        expect(second.some((m) => m.role === "tool" && m.tool_call_id === "w1")).toBe(true);
        expect(second.at(-1)).toEqual({ role: "user", content: "kenapa di sidebar hilang?" });

        queue.push(textStep("Oke."));
        await runPrompt("sidebar file explorer");
        const third = requests[3].messages;
        expect(third.some((m) => m.role === "tool")).toBe(false);
        expect(third.some((m) => m.role === "assistant" && m.content?.includes("[Aktivitas tool]\nwrite_file index.html: ok +1 -0"))).toBe(true);
        expect(third.some((m) => m.role === "assistant" && m.content === "Sidebar yang mana maksudnya?")).toBe(true);
    });

    it("tells the agent in the next request that the last turn was undone", async () => {
        await boot();
        $("ag-auto-edit").checked = true;
        queue.push(toolStep("w1", "write_file", { path: "index.html", content: "<h1>x</h1>\n" }), textStep("index.html dibuat."));
        await runPrompt("buatlah file html");

        $("ag-undo-btn").click();
        await waitFor(() => $("ag-feed").textContent.includes("Checkpoint dikembalikan"));
        expect($("ag-file-tree").textContent).not.toContain("index.html");

        queue.push(textStep("Oke."));
        await runPrompt("lanjut");
        const msgs = requests[2].messages;
        expect(msgs.some((m) => m.role === "tool")).toBe(false);
        expect(msgs.some((m) => m.role === "assistant" && m.content?.includes("Dibatalkan lewat Undo: index.html dihapus"))).toBe(true);
    });

    it("shows turn telemetry under the answer and in the status line, also when the turn fails", async () => {
        await boot();
        queue.push(
            () => sseResponse([{ route: "r12", choices: [{ delta: { tool_calls: [{ index: 0, id: "m1", type: "function", function: { name: "read_file", arguments: JSON.stringify({ path: "nope.txt" }) } }] }, finish_reason: "tool_calls" }] }]),
            () => sseResponse([{ route: "r12", choices: [{ delta: { content: "File tidak ada." }, finish_reason: "stop" }] }])
        );
        await runPrompt("baca nope.txt");
        expect($("ag-run-status").textContent).toBe("Selesai (2 langkah) · 1 tool gagal");
        const assistants = $("ag-feed").querySelectorAll(".ag-msg.assistant");
        const meta = assistants[assistants.length - 1].nextElementSibling;
        expect(meta.classList.contains("ag-turn-meta")).toBe(true);
        expect(meta.querySelector("summary").textContent).toMatch(/^2 langkah · 1 tool gagal · /);
        expect(meta.textContent).toContain("Langkah 1 · r12 · tool_calls · 1 tool");

        queue.push(() => new Response(JSON.stringify({ error: { code: "rate_limited", message: "Meteor sedang ramai." } }), { status: 429 }));
        await runPrompt("lagi");
        expect($("ag-run-status").textContent).toBe("Gagal");
        const after = $("ag-feed").querySelectorAll(".ag-msg.assistant");
        const failedMeta = after[after.length - 1].nextElementSibling;
        expect(failedMeta.classList.contains("ag-turn-meta")).toBe(true);
        expect(failedMeta.textContent).toContain("Langkah 1 · HTTP 429");
        expect(failedMeta.textContent).toContain("Error: Meteor sedang ramai.");
    });

    it("renders the final answer as sanitized Markdown and boots without waiting for the libraries", async () => {
        await boot();
        vi.stubGlobal("marked", { parse: (t) => t.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace("<x>", "<img src=x onerror=alert(1)>") });
        vi.stubGlobal("DOMPurify", { sanitize: (h) => h.replace(/<img[^>]*>/g, ""), addHook: () => {} });
        queue.push(textStep("Berhasil: **index.html** sudah dicek. <x>"));
        await runPrompt("cek");
        const bubbles = $("ag-feed").querySelectorAll(".ag-msg.assistant");
        const last = bubbles[bubbles.length - 1];
        expect(last.classList.contains("md")).toBe(true);
        expect(last.querySelector("strong").textContent).toBe("index.html");
        expect(last.querySelector("img")).toBeNull();
        expect([...document.querySelectorAll("script")].some((s) => /marked/.test(s.src))).toBe(true);
    });

    it("keeps a separate chat per workspace and restores it when switching back", async () => {
        window.showDirectoryPicker = async () => fakeDir();
        try {
            await boot();
            queue.push(textStep("Halo dari scratchpad."));
            await runPrompt("halo");

            $("ag-open-folder").click();
            await waitFor(() => $("ag-ws-pill").textContent === "proj");
            await settle();
            expect(feedTexts()).toEqual([]);
            queue.push(textStep("Oke."));
            await runPrompt("lanjut");
            expect(requests.at(-1).messages.some((m) => m.role === "user" && m.content === "halo")).toBe(false);
            expect(requests.at(-1).messages.at(-1)).toEqual({ role: "user", content: "lanjut" });

            $("ag-use-scratch").click();
            await waitFor(() => $("ag-ws-pill").textContent === "Browser Scratchpad");
            await settle();
            expect(feedTexts()).toEqual(["halo", "Halo dari scratchpad."]);
            queue.push(textStep("Siap."));
            await runPrompt("berikutnya");
            expect(requests.at(-1).messages.at(-1).content).toBe(`[Catatan sistem]\n- ${RESTORED}\n\nberikutnya`);
        } finally {
            delete window.showDirectoryPicker;
        }
    });

    it("restores the chat after a page reload and tells the agent files may have changed", async () => {
        await boot();
        $("ag-auto-edit").checked = true;
        queue.push(toolStep("w1", "write_file", { path: "index.html", content: "<h1>x</h1>\n" }), textStep("index.html dibuat."));
        await runPrompt("buat html");
        await settle();

        await boot();
        expect(feedTexts()).toEqual(["buat html", "index.html dibuat."]);
        expect($("ag-feed").querySelector(".ag-tool-card").textContent).toContain("write_file -> index.html");
        expect($("ag-feed").querySelector(".ag-turn-meta")).not.toBeNull();
        queue.push(textStep("Oke."));
        await runPrompt("lanjut");
        const sent = requests.at(-1).messages;
        expect(sent.at(-1).content).toBe(`[Catatan sistem]\n- ${RESTORED}\n\nlanjut`);
        expect(sent.some((m) => m.role === "tool")).toBe(false);
        expect(sent.some((m) => m.role === "user" && m.content === "buat html")).toBe(true);
    });

    it("starts a new empty chat that stays empty after reload", async () => {
        await boot();
        queue.push(textStep("A."));
        await runPrompt("halo");
        $("ag-new-chat").click();
        await settle();
        expect(feedTexts()).toEqual([]);
        await boot();
        expect(feedTexts()).toEqual([]);
        queue.push(textStep("B."));
        await runPrompt("x");
        expect(requests.at(-1).messages.at(-1)).toEqual({ role: "user", content: "x" });
        expect(requests.at(-1).messages.some((m) => m.content === "halo")).toBe(false);
    });

    it("finishes the turn and says so when the chat cannot be saved", async () => {
        await boot();
        const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
            throw new DOMException("penuh", "QuotaExceededError");
        });
        try {
            queue.push(textStep("Oke."));
            await runPrompt("halo");
            await waitFor(() => $("ag-run-status").textContent.endsWith("· riwayat chat tidak tersimpan"));
            expect($("ag-run-status").textContent.startsWith("Selesai")).toBe(true);
        } finally {
            spy.mockRestore();
        }
    });

    it("switches to Preview after an html edit and shows the runtime report", async () => {
        await boot();
        $("ag-auto-edit").checked = true;
        frameReport = { ...OK_FRAME_REPORT, ok: false, errors: [{ message: "x is not defined", source: "", line: 1 }] };
        queue.push(toolStep("w1", "write_file", { path: "index.html", content: "<h1>Halo</h1>\n" }), textStep("Dibuat."), textStep("Error sudah dicek."));
        await runPrompt("buat index.html");
        expect($("ag-tab-preview").classList.contains("active")).toBe(true);
        const frame = $("ag-preview-frame");
        expect(frame.srcdoc).toContain("<h1>Halo</h1>");
        expect(frame.srcdoc).toContain("meteor-preview");
        expect(frame.classList.contains("hidden")).toBe(false);
        await waitFor(() => $("ag-active-path").textContent === "index.html (preview · 1 error)");
        const note = requests[2].messages.at(-1);
        expect(note.content).toMatch(/^\[Catatan sistem\]\n- Preview otomatis index\.html bermasalah: error JS: x is not defined/);
        expect([...$("ag-feed").querySelectorAll(".ag-tool-card")].map((c) => c.textContent)).toContain("preview_html -> index.htmlbermasalah");
    });

    it("stays on Diff after a css edit when the workspace has no html page", async () => {
        await boot();
        $("ag-auto-edit").checked = true;
        queue.push(toolStep("w1", "write_file", { path: "style.css", content: "h1{}\n" }), textStep("Ok."));
        await runPrompt("buat css");
        await settle();
        expect($("ag-tab-diff").classList.contains("active")).toBe(true);
        expect($("ag-tab-preview").classList.contains("active")).toBe(false);
    });

    it("previews the open php file instead of jumping to an html page", async () => {
        await boot();
        $("ag-auto-edit").checked = true;
        queue.push(
            toolStep("w1", "write_file", { path: "login.html", content: "<form action=\"login.php\"><button>Masuk</button></form>\n" }),
            toolStep("w2", "write_file", { path: "login.php", content: "<?php\necho 'ok';\n" }),
            textStep("Dibuat.")
        );
        await runPrompt("buat login");
        await waitFor(() => $("ag-file-tree").textContent.includes("login.php"));
        [...$("ag-file-tree").querySelectorAll(".ag-tree-item")].find((b) => b.textContent.startsWith("login.php")).click();
        await settle();
        $("ag-tab-preview").click();
        await waitFor(() => $("ag-active-path").textContent === "login.php (preview · PHP tidak dijalankan)");
        expect($("ag-preview-frame").srcdoc).toContain("login.php perlu server PHP");
    });

    it("says so when a form in the preview is sent to php", async () => {
        await boot();
        $("ag-auto-edit").checked = true;
        queue.push(toolStep("w1", "write_file", { path: "login.html", content: "<form action=\"login.php\"><button>Masuk</button></form>\n" }), textStep("Dibuat."));
        await runPrompt("buat login");
        await waitFor(() => $("ag-tab-preview").classList.contains("active"));
        await settle();
        const frame = $("ag-preview-frame");
        const token = /"token":"([^"]+)"/.exec(frame.srcdoc)[1];
        sendFrameMessage(frame, { source: "meteor-preview", token, type: "form", action: "login.php" });
        await waitFor(() => $("ag-active-path").textContent === "login.html (preview · form ke login.php butuh server PHP)");
    });
});
