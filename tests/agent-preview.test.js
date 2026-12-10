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

describe("buildPreviewDocument sources and local images", () => {
    const withImages = (files, images) => {
        const ws = createMemoryWorkspace(files);
        return {
            ...ws,
            readDataUrl: async (path) => {
                if (!(path in images)) throw Object.assign(new Error(`File tidak ditemukan: ${path}`), { name: "NotFoundError" });
                return images[path];
            }
        };
    };

    it("returns the raw text of the page and every inlined asset", async () => {
        const ws = createMemoryWorkspace({
            "index.html": "<html><head><link rel=\"stylesheet\" href=\"s.css\"></head><body><script src=\"a.js\"></script><img src=\"i.svg\"></body></html>",
            "s.css": "h1{}",
            "a.js": "var a=1;",
            "i.svg": "<svg></svg>"
        });
        const doc = await buildPreviewDocument(ws, "index.html");
        expect(Object.keys(doc.sources).sort()).toEqual(["a.js", "i.svg", "index.html", "s.css"]);
        expect(doc.sources["s.css"]).toBe("h1{}");
        expect(doc.sources["index.html"]).toContain("<link rel=\"stylesheet\"");
    });

    it("keeps the php source and leaves out files that do not exist", async () => {
        const ws = createMemoryWorkspace({ "p.php": "<?php echo 1; ?><script src=\"gone.js\"></script><p>x</p>", "login.php": "<?php echo 1;" });
        const doc = await buildPreviewDocument(ws, "p.php");
        expect(doc.sources["p.php"]).toContain("<?php");
        expect(Object.keys(doc.sources)).toEqual(["p.php"]);
        expect(doc.missing).toEqual(["gone.js"]);
        const only = await buildPreviewDocument(ws, "login.php");
        expect(only.sources).toEqual({ "login.php": "<?php echo 1;" });
    });

    it("inlines raster images as data urls when the workspace can read them", async () => {
        const ws = withImages({ "index.html": "<body><img src=\"img/a.png\" alt=\"a\"><img src=\"b.jpg\"></body>" }, { "img/a.png": "data:image/png;base64,AAAA", "b.jpg": "data:image/jpeg;base64,BBBB" });
        const doc = await buildPreviewDocument(ws, "index.html");
        expect(doc.html).toContain("src=\"data:image/png;base64,AAAA\"");
        expect(doc.html).toContain("src=\"data:image/jpeg;base64,BBBB\"");
        expect(doc.inlined).toEqual(["img/a.png", "b.jpg"]);
        expect(doc.sources["img/a.png"]).toBe("data:image/png;base64,AAAA");
        expect(doc.unsupported).toEqual([]);
    });

    it("lists images that cannot be read as missing", async () => {
        const ws = withImages({ "index.html": "<body><img src=\"gone.png\"></body>" }, {});
        const doc = await buildPreviewDocument(ws, "index.html");
        expect(doc.missing).toEqual(["gone.png"]);
        expect(doc.html).toContain("src=\"gone.png\"");
    });

    it("keeps raster images unsupported for workspaces without readDataUrl", async () => {
        const ws = createMemoryWorkspace({ "index.html": "<body><img src=\"foto.png\"></body>" });
        const doc = await buildPreviewDocument(ws, "index.html");
        expect(doc.unsupported).toEqual(["foto.png"]);
        expect(doc.missing).toEqual([]);
    });

    it("stops inlining images once the document would pass 8 MB", async () => {
        const big = `data:image/png;base64,${"A".repeat(5 * 1024 * 1024)}`;
        const ws = withImages({ "index.html": "<body><img src=\"a.png\"><img src=\"b.png\"></body>" }, { "a.png": big, "b.png": big });
        const doc = await buildPreviewDocument(ws, "index.html");
        expect(doc.inlined).toEqual(["a.png"]);
        expect(doc.unsupported).toEqual(["b.png"]);
    });
});
