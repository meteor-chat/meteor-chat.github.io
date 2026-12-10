import { describe, it, expect } from "vitest";
import { createMemoryWorkspace } from "../src/agent/workspace-idb.js";
import { buildPreviewDocument, previewTargetFor } from "../src/agent/agent-preview.js";

const SVG = "<svg xmlns=\"http://www.w3.org/2000/svg\"><circle r=\"4\"/></svg>";

describe("buildPreviewDocument", () => {
    it("moves deferred and async scripts to the end of body in order", async () => {
        const ws = createMemoryWorkspace({
            "index.html": "<!doctype html><html><head><script src=\"a.js\" defer></script><script src=\"b.js\" async></script></head><body><p id=\"x\">hi</p></body></html>",
            "a.js": "window.A = 1;",
            "b.js": "window.B = 2;"
        });
        const doc = await buildPreviewDocument(ws, "index.html");
        const head = doc.html.slice(0, doc.html.indexOf("<body>"));
        expect(head).not.toContain("window.A");
        const tail = doc.html.slice(doc.html.indexOf("<p id=\"x\">"));
        expect(tail.indexOf("window.A = 1;")).toBeGreaterThan(0);
        expect(tail.indexOf("window.A = 1;")).toBeLessThan(tail.indexOf("window.B = 2;"));
        expect(tail.indexOf("window.B = 2;")).toBeLessThan(tail.indexOf("</body>"));
        expect(doc.html).not.toMatch(/\b(defer|async)\b/);
        expect(doc.inlined).toEqual(["a.js", "b.js"]);
    });

    it("keeps module scripts in place", async () => {
        const ws = createMemoryWorkspace({
            "index.html": "<html><head><script type=\"module\" src=\"m.js\"></script></head><body><p>x</p></body></html>",
            "m.js": "export const m = 1;"
        });
        const doc = await buildPreviewDocument(ws);
        expect(doc.html).toContain("<head><script type=\"module\">export const m = 1;</script></head>");
    });

    it("inlines relative svg images", async () => {
        const ws = createMemoryWorkspace({ "index.html": "<body><img src=\"img/logo.svg\" alt=\"logo\"></body>", "img/logo.svg": SVG });
        const doc = await buildPreviewDocument(ws);
        const src = /<img src="([^"]+)"/.exec(doc.html)[1];
        expect(src.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
        expect(decodeURIComponent(src.slice(src.indexOf(",") + 1))).toBe(SVG);
        expect(doc.inlined).toContain("img/logo.svg");
    });

    it("reports relative raster images and leaves absolute urls alone", async () => {
        const ws = createMemoryWorkspace({ "index.html": "<body><img src=\"foto.jpg\"><img src=\"https://x.test/a.png\"></body>" });
        const doc = await buildPreviewDocument(ws);
        expect(doc.unsupported).toEqual(["foto.jpg"]);
        expect(doc.html).toContain("<img src=\"foto.jpg\">");
        expect(doc.missing).toEqual([]);
    });
});

describe("previewTargetFor", () => {
    const files = ["about.html", "index.html", "style.css", "app.js", "README.md"];

    it("previews an edited html file itself", () => {
        expect(previewTargetFor("about.html", { lastPreviewPath: "index.html", files })).toBe("about.html");
    });

    it("keeps the last previewed page for css and js edits", () => {
        expect(previewTargetFor("style.css", { lastPreviewPath: "about.html", files })).toBe("about.html");
        expect(previewTargetFor("app.js", { lastPreviewPath: null, files })).toBe("index.html");
        expect(previewTargetFor("style.css", { lastPreviewPath: "gone.html", files })).toBe("index.html");
    });

    it("falls back to the first html file and ignores other files", () => {
        expect(previewTargetFor("style.css", { lastPreviewPath: null, files: ["z.html", "b/a.html", "style.css"] })).toBe("b/a.html");
        expect(previewTargetFor("style.css", { lastPreviewPath: null, files: ["style.css"] })).toBeNull();
        expect(previewTargetFor("README.md", { lastPreviewPath: "index.html", files })).toBeNull();
    });
});

describe("buildPreviewDocument for php files", () => {
    it("strips php blocks and keeps the html with its css", async () => {
        const ws = createMemoryWorkspace({
            "dashboard.php": "<?php session_start(); ?>\n<html><head><link rel=\"stylesheet\" href=\"style.css\"></head><body><h1>Halo <?= $nama ?></h1><?php if (true) { ?><p>isi</p><?php } ?></body></html>",
            "style.css": "h1{color:red}"
        });
        const doc = await buildPreviewDocument(ws, "dashboard.php");
        expect(doc.php).toBe(true);
        expect(doc.serverOnly).toBe(false);
        expect(doc.html).not.toContain("<?");
        expect(doc.html).toContain("<style>h1{color:red}</style>");
        expect(doc.html).toContain("<h1>Halo </h1>");
        expect(doc.html).toContain("<p>isi</p>");
    });

    it("explains that a php-only file needs a php server", async () => {
        const ws = createMemoryWorkspace({ "login.php": "<?php\n$conn = new mysqli('localhost', 'root', '', 'db');\necho 'ok';\n" });
        const doc = await buildPreviewDocument(ws, "login.php");
        expect(doc.php).toBe(true);
        expect(doc.serverOnly).toBe(true);
        expect(doc.html).toContain("login.php perlu server PHP");
        expect(doc.html).toContain("htdocs");
        expect(doc.html).toContain("http://localhost/");
        expect(doc.html).not.toContain("mysqli");
    });

    it("keeps rejecting non-web files and marks html as not php", async () => {
        const ws = createMemoryWorkspace({ "a.txt": "x", "index.html": "<p>x</p>" });
        await expect(buildPreviewDocument(ws, "a.txt")).rejects.toThrow(/\.html/);
        const doc = await buildPreviewDocument(ws, "index.html");
        expect(doc.php).toBe(false);
        expect(doc.serverOnly).toBe(false);
    });
});
