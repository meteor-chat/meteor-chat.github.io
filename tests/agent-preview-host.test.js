import { describe, it, expect, vi } from "vitest";
import { createPreviewHost, openExternalLink, previewSummary } from "../src/agent/preview-host.js";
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
