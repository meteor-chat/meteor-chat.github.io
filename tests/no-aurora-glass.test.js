import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SKIP_DIRS = new Set([
    "node_modules",
    ".git",
    ".wrangler",
    ".agents",
    ".kiro",
    "vendor",
    "fonts",
    "assets",
    "evals",
    "proofs",
    "tests"
]);

const HUD_3D_ALLOWLIST = new Set([
    "styles/gta.css",
    "styles/voxel.css",
    "styles/voxel-lan.css",
    "styles/voxel-settings.css",
    "styles/solar-system.css",
    "styles/multiwindow.css"
]);

const MEET_LIVE_OVERLAY_RE = /^\.(meet-tile-name|meet-screen-annotate-btn|meet-screen-annotate-bar)\b/;

function walkFiles(dir = ".", out = []) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (SKIP_DIRS.has(entry.name)) continue;
        const full = dir === "." ? entry.name : join(dir, entry.name);
        if (entry.isDirectory()) {
            walkFiles(full, out);
        } else if (/\.(css|html|js|mjs)$/i.test(entry.name)) {
            out.push(full.replace(/\\/g, "/"));
        }
    }
    return out;
}

describe("no aurora and non-HUD glassmorphism regression guard", () => {
    it("removes all legacy aurora source files and DOM/script hooks", () => {
        expect(existsSync("src/chat/chat-aurora.js")).toBe(false);
        expect(existsSync("src/math/math-aurora.js")).toBe(false);
        expect(existsSync("src/math/math-aurora-shaders.js")).toBe(false);

        for (const file of [
            "index.html",
            "math.html",
            "math/index.html",
            "src/chat/main.js",
            "src/math/math-main.js"
        ]) {
            const text = readFileSync(file, "utf8");
            expect(text, `${file} still references chat-aurora or math-aurora`).not.toMatch(/chat-aurora|math-aurora/i);
        }

        const indexHtml = readFileSync("index.html", "utf8");
        expect(indexHtml).toContain('<link rel="modulepreload" href="./src/chat/main.js?v=12">');
        expect(indexHtml).toContain('<script type="module" src="./src/chat/main.js?v=12"></script>');
    });

    it("forbids backdrop-filter outside 3D HUD styles and live video overlay pills in meet.css", () => {
        const files = walkFiles(".");
        const violations = [];

        for (const file of files) {
            if (HUD_3D_ALLOWLIST.has(file)) continue;
            const lines = readFileSync(file, "utf8").split(/\r?\n/);
            for (let i = 0; i < lines.length; i += 1) {
                const line = lines[i];
                if (!/backdrop-filter\s*:/i.test(line)) continue;
                if (file === "styles/meet.css" && MEET_LIVE_OVERLAY_RE.test(line.trim())) continue;
                violations.push(`${file}:${i + 1}`);
            }
        }

        expect(violations).toEqual([]);
    });

    it("forbids ambient radial-gradient backgrounds in flat UI stylesheets", () => {
        const flatSheets = [
            "styles/math.css",
            "styles/doc.css",
            "styles/drop.css",
            "styles/scan.css",
            "styles/reader.css",
            "styles/cube.css",
            "styles/barchart.css",
            "styles/wordcloud.css",
            "styles/linechart.css",
            "styles/piechart.css"
        ];
        for (const sheet of flatSheets) {
            const css = readFileSync(sheet, "utf8");
            expect(css, `${sheet} contains radial-gradient`).not.toMatch(/radial-gradient\(/i);
        }
    });
});
