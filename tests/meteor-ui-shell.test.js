import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { JSDOM } from "jsdom";
import { resolveTheme, getSavedTheme, applyTheme, mountMeteorShell } from "../src/core/meteor-shell.js";

const ROOT = resolve(import.meta.dirname, "..");

describe("meteor-shell theme and navigation", () => {
    let dom;
    let doc;

    beforeEach(() => {
        dom = new JSDOM("<!doctype html><html><head><meta name='theme-color' content='#000000'></head><body data-hub='tools'><main id='hub-main'></main></body></html>", {
            url: "https://meteor-chat.github.io/tools"
        });
        doc = dom.window.document;
        dom.window.localStorage.clear();
    });

    it("defaults to dark theme when no preference is saved", () => {
        expect(getSavedTheme(doc)).toBe("dark");
        expect(resolveTheme("dark", true)).toBe("dark");
        const applied = applyTheme("dark", doc);
        expect(applied).toEqual({ pref: "dark", resolved: "dark" });
        expect(doc.documentElement.getAttribute("data-theme")).toBe("dark");
    });

    it("supports light and system themes", () => {
        expect(applyTheme("light", doc)).toEqual({ pref: "light", resolved: "light" });
        expect(doc.documentElement.getAttribute("data-theme")).toBe("light");

        expect(resolveTheme("system", false)).toBe("light");
        expect(resolveTheme("system", true)).toBe("dark");
    });

    it("mounts 64px header, 47px sub-nav, and 3-way theme toggle", () => {
        mountMeteorShell(doc, {
            activeNav: "tools",
            subLinks: [
                { label: "All Tools", href: "#tools-catalog", active: true },
                { label: "PDF Studio", href: "/doc" }
            ]
        });

        const header = doc.querySelector(".mui-header");
        const subnav = doc.querySelector(".mui-subnav");
        expect(header).not.toBeNull();
        expect(subnav).not.toBeNull();

        const activeNav = header.querySelector('.mui-nav-link[aria-current="page"]');
        expect(activeNav).not.toBeNull();
        expect(activeNav.textContent.trim()).toBe("Tools");

        const segButtons = header.querySelectorAll(".mui-seg-btn");
        expect(segButtons.length).toBe(3);
    });
});

describe("tools.html and Nov 22 standards compliance", () => {
    it("tools.html and tools/index.html include meteor-ui.css and Split Hero", () => {
        for (const relPath of ["tools.html", "tools/index.html"]) {
            const html = readFileSync(resolve(ROOT, relPath), "utf8");
            expect(html).toContain("./styles/meteor-ui.css");
            expect(html).toContain('class="tools-hero"');
            expect(html).toContain('id="hub-grid"');
        }
    });

    it("all new and modified files pass Nov 22 standards (no comments, no em-dashes, no bold 700)", () => {
        const files = [
            "styles/meteor-ui.css",
            "src/core/meteor-shell.js",
            "src/core/hub-page.js",
            "tools.html",
            "tools/index.html"
        ];
        for (const relPath of files) {
            const content = readFileSync(resolve(ROOT, relPath), "utf8");
            expect(content).not.toContain("\u2014");
            expect(content).not.toMatch(/<!--[\s\S]*?-->/);
            expect(content).not.toMatch(/\/\*[\s\S]*?\*\//);
            expect(content).not.toMatch(/(^|\s)\/\/[^\n]*/);
            expect(content).not.toMatch(/font-weight:\s*(700|bold)\b/i);
        }
    });
});
