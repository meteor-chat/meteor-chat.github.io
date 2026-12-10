import { describe, it, expect, vi } from "vitest";
import { createPreviewHost, formNotice, openExternalLink, previewSummary } from "../src/agent/preview-host.js";
import { PREVIEW_SOURCE } from "../src/agent/preview-runtime.js";
import { createMemoryWorkspace } from "../src/agent/workspace-idb.js";
import { runAgentTurn } from "../src/agent/agent-loop.js";

const { ReadableStream, Response, TextEncoder } = globalThis;
const encoder = new TextEncoder();

function setup(options = {}) {
    const win = new EventTarget();
    win.open = vi.fn();
    const frame = { contentWindow: { id: "frame" }, srcdoc: "" };
    let n = 0;
    const host = createPreviewHost({ frame, win, timeoutMs: 50, reportDelayMs: 0, newToken: () => `tok${++n}`, ...options });
    const send = (data, source = frame.contentWindow) => {
        const ev = new Event("message");
        Object.defineProperty(ev, "data", { value: data });
        Object.defineProperty(ev, "source", { value: source });
        win.dispatchEvent(ev);
    };
    return { win, frame, host, send };
}

const goodReport = { ok: true, blank: false, title: "T", textChars: 4, visibleTextChars: 4, visibleMedia: 0, errors: [], failedResources: [], blockedNavigations: [] };

describe("createPreviewHost", () => {
    it("resolves render with the matching report and injects the runtime", async () => {
        const onReport = vi.fn();
        const { frame, host, send } = setup({ onReport });
        const p = host.render({ path: "index.html", html: "<h1>x</h1>" });
        expect(frame.srcdoc).toContain(PREVIEW_SOURCE);
        expect(frame.srcdoc).toContain("\"token\":\"tok1\"");
        send({ source: PREVIEW_SOURCE, token: "tok1", type: "report", report: goodReport });
        const report = await p;
        expect(report).toMatchObject({ ok: true, path: "index.html", timedOut: false });
        expect(onReport).toHaveBeenCalledWith(report);
        expect(host.currentPath()).toBe("index.html");
    });

    it("ignores messages from other windows, other sources, and old renders", async () => {
        const { host, send } = setup();
        const first = host.render({ path: "a.html", html: "a" });
        const second = host.render({ path: "b.html", html: "b" });
        expect((await first).timedOut).toBe(true);
        send({ source: PREVIEW_SOURCE, token: "tok2", type: "report", report: goodReport }, { id: "other" });
        send({ source: "evil", token: "tok2", type: "report", report: goodReport });
        send({ source: PREVIEW_SOURCE, token: "tok1", type: "report", report: goodReport });
        const res = await second;
        expect(res.timedOut).toBe(true);
        expect(res.path).toBe("b.html");
    });

    it("hands an earlier render of the same page the newer report", async () => {
        const { host, send } = setup();
        const first = host.render({ path: "index.html", html: "a" });
        const second = host.render({ path: "index.html", html: "b" });
        send({ source: PREVIEW_SOURCE, token: "tok2", type: "report", report: goodReport });
        expect((await first).ok).toBe(true);
        expect((await second).ok).toBe(true);
    });

    it("caps untrusted report content", async () => {
        const { host, send } = setup();
        const p = host.render({ path: "index.html", html: "x" });
        const errors = Array.from({ length: 15 }, () => ({ message: "e".repeat(500), source: "s", line: 2 }));
        send({ source: PREVIEW_SOURCE, token: "tok1", type: "report", report: { ...goodReport, ok: true, errors } });
        const r = await p;
        expect(r.errors).toHaveLength(10);
        expect(r.errors[0].message).toHaveLength(300);
        expect(r.ok).toBe(false);
    });

    it("forwards navigation requests and opens safe external links", async () => {
        const onNavigate = vi.fn();
        const { win, host, send } = setup({ onNavigate });
        host.render({ path: "pages/index.html", html: "x" });
        send({ source: PREVIEW_SOURCE, token: "tok1", type: "navigate", href: "about.html#team" });
        send({ source: PREVIEW_SOURCE, token: "tok1", type: "external", href: "https://example.com/a" });
        expect(onNavigate).toHaveBeenCalledWith("about.html#team", "pages/index.html");
        expect(win.open).toHaveBeenCalledWith("https://example.com/a", "_blank", "noopener,noreferrer");
    });
});

describe("openExternalLink", () => {
    it("only opens http, https, and mailto links", () => {
        const win = { open: vi.fn() };
        expect(openExternalLink(win, "javascript:alert(1)")).toBe(false);
        expect(openExternalLink(win, "data:text/html,x")).toBe(false);
        expect(openExternalLink(win, "about.html")).toBe(false);
        expect(openExternalLink(win, "mailto:a@b.c")).toBe(true);
        expect(win.open).toHaveBeenCalledTimes(1);
    });
});

describe("previewSummary", () => {
    it("describes the report in a short label", () => {
        expect(previewSummary({ ...goodReport, timedOut: false })).toBe("preview");
        expect(previewSummary({ ...goodReport, errors: [{}], failedResources: ["a"] })).toBe("preview · 2 error");
        expect(previewSummary({ ...goodReport, blank: true })).toBe("preview · kosong");
        expect(previewSummary({ timedOut: true })).toBe("preview · belum ada laporan");
    });

    it("notes that php is not run", () => {
        expect(previewSummary({ ...goodReport, php: true })).toBe("preview · PHP tidak dijalankan");
    });

    it("names local files the page needs but the workspace does not have", () => {
        expect(previewSummary({ ...goodReport, blank: true }, ["script.js"])).toBe("preview · kosong · script.js tidak ditemukan");
        expect(previewSummary({ ...goodReport }, ["a.css", "b.js"])).toBe("preview · a.css, b.js tidak ditemukan");
        expect(previewSummary({ ...goodReport }, [])).toBe("preview");
    });
});

describe("preview_html tool result", () => {
    it("passes the runtime report back to the agent", async () => {
        const ws = createMemoryWorkspace({ "index.html": "<h1>x</h1>" });
        const sse = (events) => new Response(new ReadableStream({
            start(c) {
                for (const ev of events) c.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
                c.close();
            }
        }), { status: 200 });
        const fetchImpl = vi
            .fn()
            .mockImplementationOnce(async () => sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: "p1", type: "function", function: { name: "preview_html", arguments: "{}" } }] }, finish_reason: "tool_calls" }] }]))
            .mockImplementationOnce(async () => sse([{ choices: [{ delta: { content: "Halaman kosong." }, finish_reason: "stop" }] }]));
        const openPreview = vi.fn(async () => ({ blank: true }));
        const res = await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "run" }], fetchImpl, openPreview });
        expect(openPreview).toHaveBeenCalledWith(expect.objectContaining({ path: "index.html" }));
        const tool = res.turnMessages.find((m) => m.role === "tool");
        expect(tool.content).toContain("\"blank\":true");
        expect(JSON.parse(tool.content).ok).toBe(false);
    });
});

describe("automatic preview check after web edits", () => {
    const sse = (events) => new Response(new ReadableStream({
        start(c) {
            for (const ev of events) c.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
            c.close();
        }
    }), { status: 200 });
    const tool = (id, name, args) => () => sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: "tool_calls" }] }]);
    const text = (t) => () => sse([{ choices: [{ delta: { content: t }, finish_reason: "stop" }] }]);
    const scripted = (steps) => {
        const queue = [...steps];
        const bodies = [];
        const fn = vi.fn(async (_url, init) => {
            bodies.push(JSON.parse(init.body));
            const next = queue.shift();
            if (!next) throw new Error("tidak ada respons tiruan tersisa");
            return next();
        });
        return { fn, bodies };
    };
    const okReport = { ok: true, blank: false, errors: [], failedResources: [] };
    const page = "<html><body><h1 class=\"fade\">Halo</h1><script src=\"script.js\"></script></body></html>";

    it("previews after the agent stops, sends the problems back, and stops once the page is fine", async () => {
        const ws = createMemoryWorkspace({});
        const { fn, bodies } = scripted([
            tool("w1", "write_file", { path: "index.html", content: page }),
            text("Selesai."),
            tool("w2", "write_file", { path: "script.js", content: "document.querySelector('.fade').style.opacity = 1;" }),
            text("script.js dibuat.")
        ]);
        const openPreview = vi.fn()
            .mockResolvedValueOnce({ ok: false, blank: true, errors: [], failedResources: ["script.js"] })
            .mockResolvedValueOnce(okReport);
        const events = [];
        const res = await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "buat landing" }], fetchImpl: fn, openPreview, autoApproveEdits: true, onToolEvent: (e) => events.push(e) });
        expect(fn).toHaveBeenCalledTimes(4);
        expect(openPreview).toHaveBeenCalledTimes(2);
        expect(openPreview.mock.calls[0][0].path).toBe("index.html");
        const note = bodies[2].messages.at(-1);
        expect(note.role).toBe("user");
        expect(note.content).toMatch(/^\[Catatan sistem\]/);
        expect(note.content).toContain("script.js");
        expect(note.content).toMatch(/kosong/);
        expect(bodies[2].messages.at(-2)).toEqual({ role: "assistant", content: "Selesai." });
        expect(res.text).toBe("script.js dibuat.");
        expect(events.filter((e) => e.type === "tool_start" && e.name === "preview_html")).toHaveLength(2);
        expect(res.telemetry.tools.byName.preview_html).toEqual({ total: 2, failed: 1 });
    });

    it("gives up after two automatic checks", async () => {
        const ws = createMemoryWorkspace({});
        const { fn } = scripted([
            tool("w1", "write_file", { path: "index.html", content: page }),
            text("a"),
            tool("w2", "write_file", { path: "style.css", content: "h1{}" }),
            text("b"),
            tool("w3", "write_file", { path: "style.css", content: "h1{color:red}" }),
            text("c")
        ]);
        const openPreview = vi.fn(async () => ({ ok: false, blank: true, errors: [], failedResources: [] }));
        const res = await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "x" }], fetchImpl: fn, openPreview, autoApproveEdits: true });
        expect(openPreview).toHaveBeenCalledTimes(2);
        expect(fn).toHaveBeenCalledTimes(6);
        expect(res.text).toBe("c");
    });

    it("skips the check when the agent already previewed after its last edit or when preview is unavailable", async () => {
        const ws = createMemoryWorkspace({});
        const first = scripted([
            tool("w1", "write_file", { path: "index.html", content: "<h1>x</h1>" }),
            tool("p1", "preview_html", { path: "index.html" }),
            text("Dicek.")
        ]);
        const openPreview = vi.fn(async () => okReport);
        await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "x" }], fetchImpl: first.fn, openPreview, autoApproveEdits: true });
        expect(openPreview).toHaveBeenCalledTimes(1);
        expect(first.fn).toHaveBeenCalledTimes(3);

        const second = scripted([tool("w2", "write_file", { path: "index.html", content: "<h1>y</h1>" }), text("Ok.")]);
        const res = await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "y" }], fetchImpl: second.fn, autoApproveEdits: true });
        expect(second.fn).toHaveBeenCalledTimes(2);
        expect(res.text).toBe("Ok.");
    });

    it("does not check edits to non-web files", async () => {
        const ws = createMemoryWorkspace({ "index.html": "<h1>x</h1>" });
        const { fn } = scripted([tool("w1", "write_file", { path: "README.md", content: "# x" }), text("Ok.")]);
        const openPreview = vi.fn(async () => okReport);
        await runAgentTurn({ workspace: ws, history: [{ role: "user", content: "x" }], fetchImpl: fn, openPreview, autoApproveEdits: true });
        expect(openPreview).not.toHaveBeenCalled();
    });
});

describe("fresh preview frame per render", () => {
    it("replaces the iframe on every render, keeps its attributes, and listens to the new one", async () => {
        document.body.innerHTML = "<div id=\"wrap\"><iframe id=\"pf\" class=\"ag-preview-frame hidden\" sandbox=\"allow-scripts\" title=\"Preview\"></iframe></div>";
        const first = document.getElementById("pf");
        let n = 0;
        const host = createPreviewHost({ frame: first, win: window, timeoutMs: 200, reportDelayMs: 0, newToken: () => `fresh${++n}` });
        first.classList.remove("hidden");
        const p = host.render({ path: "index.html", html: "<h1>a</h1>" });
        const second = document.getElementById("pf");
        expect(second).not.toBe(first);
        expect(first.isConnected).toBe(false);
        expect(second.getAttribute("sandbox")).toBe("allow-scripts");
        expect(second.className).toBe("ag-preview-frame");
        expect(second.getAttribute("title")).toBe("Preview");
        expect(second.srcdoc).toContain("\"token\":\"fresh1\"");
        const ev = new Event("message");
        Object.defineProperty(ev, "data", { value: { source: PREVIEW_SOURCE, token: "fresh1", type: "report", report: goodReport } });
        Object.defineProperty(ev, "source", { value: second.contentWindow });
        window.dispatchEvent(ev);
        expect((await p).ok).toBe(true);
        host.render({ path: "index.html", html: "<h1>b</h1>" });
        expect(document.getElementById("pf")).not.toBe(second);
        expect(document.querySelectorAll("#pf")).toHaveLength(1);
    });
});

describe("form notices from the preview", () => {
    it("forwards blocked form actions with the current page", () => {
        const onFormBlocked = vi.fn();
        const { host, send } = setup({ onFormBlocked });
        host.render({ path: "login.html", html: "x" });
        send({ source: PREVIEW_SOURCE, token: "tok1", type: "form", action: "login.php" });
        send({ source: PREVIEW_SOURCE, token: "old", type: "form", action: "evil.php" });
        expect(onFormBlocked).toHaveBeenCalledTimes(1);
        expect(onFormBlocked).toHaveBeenCalledWith("login.php", "login.html");
    });

    it("describes blocked forms in a short label", () => {
        expect(formNotice("login.php")).toBe("form ke login.php butuh server PHP");
        expect(formNotice("api/kirim")).toBe("form ke api/kirim tidak dikirim di preview");
        expect(formNotice("")).toBe("form tidak dikirim di preview");
    });
});
