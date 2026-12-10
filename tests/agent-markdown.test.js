import { describe, it, expect, vi, afterEach } from "vitest";
import { renderAssistantText } from "../src/agent/agent-markdown.js";

const PAYLOAD = "<img src=x onerror=alert(1)> **tebal**";

function bubble() {
    const el = document.createElement("div");
    el.className = "ag-msg assistant";
    return el;
}

describe("renderAssistantText", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("shows plain text when the Markdown libraries are not loaded", () => {
        const el = bubble();
        expect(renderAssistantText(el, PAYLOAD)).toBe(false);
        expect(el.textContent).toBe(PAYLOAD);
        expect(el.querySelector("img")).toBeNull();
        expect(el.classList.contains("md")).toBe(false);
    });

    it("refuses to render HTML when the sanitizer is missing", () => {
        vi.stubGlobal("marked", { parse: () => "<img src=x onerror=alert(1)><p><strong>tebal</strong></p>" });
        const el = bubble();
        expect(renderAssistantText(el, PAYLOAD)).toBe(false);
        expect(el.textContent).toBe(PAYLOAD);
        expect(el.querySelector("img")).toBeNull();
    });

    it("renders sanitized Markdown when both libraries are present", () => {
        const parse = vi.fn(() => "<img src=x onerror=alert(1)><p><strong>tebal</strong></p>");
        const sanitizeFn = vi.fn((html) => html.replace(/<img[^>]*>/g, ""));
        vi.stubGlobal("marked", { parse });
        vi.stubGlobal("DOMPurify", { sanitize: sanitizeFn, addHook: vi.fn() });
        const el = bubble();
        expect(renderAssistantText(el, PAYLOAD)).toBe(true);
        expect(parse).toHaveBeenCalledWith(PAYLOAD, { breaks: true, gfm: true });
        expect(sanitizeFn).toHaveBeenCalledWith("<img src=x onerror=alert(1)><p><strong>tebal</strong></p>", expect.any(Object));
        expect(el.querySelector("strong").textContent).toBe("tebal");
        expect(el.querySelector("img")).toBeNull();
        expect(el.classList.contains("md")).toBe(true);
    });

    it("falls back to plain text when parsing fails", () => {
        vi.stubGlobal("marked", { parse: () => { throw new Error("boom"); } });
        vi.stubGlobal("DOMPurify", { sanitize: (h) => h, addHook: vi.fn() });
        const el = bubble();
        el.classList.add("md");
        expect(renderAssistantText(el, "a **b**")).toBe(false);
        expect(el.textContent).toBe("a **b**");
        expect(el.classList.contains("md")).toBe(false);
    });
});

describe("copy buttons on code blocks", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    function renderWith(html) {
        vi.stubGlobal("marked", { parse: () => html });
        vi.stubGlobal("DOMPurify", { sanitize: (h) => h, addHook: vi.fn() });
        const el = bubble();
        renderAssistantText(el, "x");
        return el;
    }

    it("adds one copy button per code block", () => {
        const el = renderWith("<p>a</p><pre><code>const a = 1;</code></pre><pre><code>b()</code></pre>");
        const buttons = el.querySelectorAll(".ag-code-block > button.ag-copy-btn");
        expect(buttons).toHaveLength(2);
        expect(buttons[0].textContent).toBe("Salin");
        expect(buttons[0].type).toBe("button");
        expect(el.querySelectorAll(".ag-code-block > pre")).toHaveLength(2);
    });

    it("copies the code text and confirms", async () => {
        const writeText = vi.fn(async () => {});
        vi.stubGlobal("navigator", { clipboard: { writeText } });
        const el = renderWith("<pre><code>const a = 1;</code></pre>");
        const btn = el.querySelector(".ag-copy-btn");
        btn.click();
        await new Promise((r) => setTimeout(r, 0));
        expect(writeText).toHaveBeenCalledWith("const a = 1;");
        expect(btn.textContent).toBe("Disalin");
    });

    it("copies a pre block without a code element", async () => {
        const writeText = vi.fn(async () => {});
        vi.stubGlobal("navigator", { clipboard: { writeText } });
        const el = renderWith("<pre>raw text</pre>");
        el.querySelector(".ag-copy-btn").click();
        await new Promise((r) => setTimeout(r, 0));
        expect(writeText).toHaveBeenCalledWith("raw text");
    });

    it("says so when copying fails", async () => {
        vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn(async () => { throw new Error("denied"); }) } });
        const el = renderWith("<pre><code>x</code></pre>");
        const btn = el.querySelector(".ag-copy-btn");
        btn.click();
        await new Promise((r) => setTimeout(r, 0));
        expect(btn.textContent).toBe("Gagal menyalin");
    });
});
