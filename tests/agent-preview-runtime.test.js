import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { PREVIEW_SOURCE, injectPreviewRuntime, previewRuntime } from "../src/agent/preview-runtime.js";

const { DOMException, ErrorEvent, MouseEvent } = globalThis;

let dispose = null;
let msgs = [];
let seq = 0;
let activeToken = "";
const onMessage = (e) => {
    if (e.data?.token === activeToken) msgs.push(e.data);
};
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const start = (config = {}) => {
    dispose = previewRuntime(window, { source: PREVIEW_SOURCE, token: activeToken, initialHash: "", reportDelayMs: 0, ...config });
};
const click = (el) => {
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    return ev;
};
const nonReport = () => msgs.filter((m) => m.type !== "report");
const report = () => msgs.find((m) => m.type === "report")?.report;
const waitForReport = async (maxMs = 500) => {
    const end = Date.now() + maxMs;
    while (!report() && Date.now() < end) await wait(10);
    return report();
};

describe("previewRuntime", () => {
    beforeEach(() => {
        document.body.innerHTML = "";
        msgs = [];
        activeToken = `t${++seq}`;
        window.addEventListener("message", onMessage);
    });

    afterEach(() => {
        dispose?.();
        dispose = null;
        window.removeEventListener("message", onMessage);
    });

    it("scrolls hash links in place without leaving the document", async () => {
        document.body.innerHTML = "<a id=\"l\" href=\"#kontak\">k</a><section id=\"kontak\"></section>";
        const target = document.getElementById("kontak");
        target.scrollIntoView = vi.fn();
        start();
        expect(click(document.getElementById("l")).defaultPrevented).toBe(true);
        expect(target.scrollIntoView).toHaveBeenCalled();
        await wait();
        expect(nonReport()).toEqual([]);
    });

    it("blocks bare # links and leaves javascript: links alone", async () => {
        document.body.innerHTML = "<a id=\"a\" href=\"#\">a</a><a id=\"b\" href=\"javascript:void(0)\">b</a>";
        start();
        expect(click(document.getElementById("a")).defaultPrevented).toBe(true);
        let preventedByRuntime = null;
        const after = (e) => {
            preventedByRuntime = e.defaultPrevented;
            e.preventDefault();
        };
        window.addEventListener("click", after);
        click(document.getElementById("b"));
        window.removeEventListener("click", after);
        expect(preventedByRuntime).toBe(false);
        await wait();
        expect(nonReport()).toEqual([]);
    });

    it("asks the host to open relative pages and external links", async () => {
        document.body.innerHTML = "<a id=\"r\" href=\"about.html#team\">r</a><a id=\"x\" href=\"https://example.com\">x</a>";
        start();
        expect(click(document.getElementById("r")).defaultPrevented).toBe(true);
        expect(click(document.getElementById("x")).defaultPrevented).toBe(true);
        await wait();
        expect(nonReport()).toEqual([
            { source: PREVIEW_SOURCE, token: activeToken, type: "navigate", href: "about.html#team" },
            { source: PREVIEW_SOURCE, token: activeToken, type: "external", href: "https://example.com" }
        ]);
    });

    it("leaves clicks the page already handled", async () => {
        document.body.innerHTML = "<a id=\"r\" href=\"about.html\">r</a>";
        document.getElementById("r").addEventListener("click", (e) => e.preventDefault());
        start();
        click(document.getElementById("r"));
        await wait();
        expect(nonReport()).toEqual([]);
    });

    it("blocks form submissions that would leave the preview and reports them", async () => {
        document.body.innerHTML = "<form id=\"f\" action=\"kirim.php\"><button>k</button></form><p>isi</p>";
        start();
        const ev = new Event("submit", { bubbles: true, cancelable: true });
        document.getElementById("f").dispatchEvent(ev);
        expect(ev.defaultPrevented).toBe(true);
        const r = await waitForReport();
        expect(r.blockedNavigations).toEqual(["kirim.php"]);
    });

    it("replaces a blocked localStorage with an in-memory store", () => {
        const own = Object.getOwnPropertyDescriptor(window, "localStorage");
        Object.defineProperty(window, "localStorage", {
            configurable: true,
            get() {
                throw new DOMException("blocked", "SecurityError");
            }
        });
        try {
            start();
            expect(window.localStorage.getItem("k")).toBeNull();
            window.localStorage.setItem("k", "v");
            expect(window.localStorage.getItem("k")).toBe("v");
            expect(window.localStorage.length).toBe(1);
        } finally {
            if (own) Object.defineProperty(window, "localStorage", own);
            else delete window.localStorage;
        }
    });

    it("collects script errors, rejections, and failed resources", async () => {
        document.body.innerHTML = "<p>isi</p>";
        start();
        window.dispatchEvent(new ErrorEvent("error", { message: "boom", filename: "app.js", lineno: 3 }));
        const rejection = new Event("unhandledrejection");
        rejection.reason = new Error("nope");
        window.dispatchEvent(rejection);
        const img = document.createElement("img");
        img.setAttribute("src", "foto.png");
        document.body.appendChild(img);
        img.dispatchEvent(new Event("error"));
        const r = await waitForReport();
        expect(r.errors).toEqual([
            { message: "boom", source: "app.js", line: 3 },
            { message: "nope", source: "", line: null }
        ]);
        expect(r.failedResources).toEqual(["foto.png"]);
        expect(r.ok).toBe(false);
    });

    it("flags a page whose only text is invisible as blank", async () => {
        document.body.innerHTML = "<div style=\"opacity:0\">Halo</div>";
        start();
        expect(await waitForReport()).toMatchObject({ blank: true, ok: false, textChars: 4, visibleTextChars: 0 });
    });

    it("reports a normal page as ok", async () => {
        document.title = "Profil";
        document.body.innerHTML = "<h1>Halo</h1><script>var x = 1;</script>";
        start();
        expect(await waitForReport()).toMatchObject({ ok: true, blank: false, title: "Profil", textChars: 4, visibleTextChars: 4, errors: [], failedResources: [] });
        expect(msgs.find((m) => m.type === "report")).toMatchObject({ source: PREVIEW_SOURCE, token: activeToken });
    });
});

describe("injectPreviewRuntime", () => {
    it("puts the runtime first in head and escapes the config", () => {
        const out = injectPreviewRuntime("<!doctype html><html><head><script>window.page=1</script></head><body></body></html>", { token: "</script>x", initialHash: "", reportDelayMs: 0 });
        expect(out.startsWith("<!doctype html><html><head><script>(")).toBe(true);
        expect(out.indexOf(PREVIEW_SOURCE)).toBeLessThan(out.indexOf("window.page=1"));
        expect(out).not.toContain("\"</script>x\"");
        expect(out).toContain("\\u003c/script>x");
    });

    it("keeps the doctype first when there is no head", () => {
        expect(injectPreviewRuntime("<!DOCTYPE html><p>x</p>", { token: "a" }).startsWith("<!DOCTYPE html><script>(")).toBe(true);
        expect(injectPreviewRuntime("<p>x</p>", { token: "a" }).startsWith("<script>(")).toBe(true);
    });
});

describe("previewRuntime form notice", () => {
    beforeEach(() => {
        document.body.innerHTML = "";
        msgs = [];
        activeToken = `t${++seq}`;
        window.addEventListener("message", onMessage);
    });

    afterEach(() => {
        dispose?.();
        dispose = null;
        window.removeEventListener("message", onMessage);
    });

    it("tells the host right away when a form submission is blocked", async () => {
        document.body.innerHTML = "<form id=\"f\" action=\"login.php\"><button>k</button></form><p>isi</p>";
        start({ reportDelayMs: 5000 });
        document.getElementById("f").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        const end = Date.now() + 500;
        while (!msgs.some((m) => m.type === "form") && Date.now() < end) await wait(10);
        expect(msgs).toContainEqual({ source: PREVIEW_SOURCE, token: activeToken, type: "form", action: "login.php" });
    });
});
