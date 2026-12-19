import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { matchCommands, getAllCommands } from "../src/core/command-palette.js";
import { matchToolIntent } from "../src/chat/intent-router.js";

describe("Zero-cognitive-fatigue UX navigation & routing", () => {
    it("fixes hub.css .hidden rule and enables responsive 2-column grid", () => {
        const css = readFileSync("styles/hub.css", "utf8");
        expect(css).toContain(".hidden { display: none !important; }");
        expect(css).toContain("grid-template-columns: repeat(2, minmax(0, 1fr))");
    });

    it("matches commands and <50ms tool intents accurately", () => {
        const all = getAllCommands();
        expect(all.length).toBeGreaterThanOrEqual(21);

        const ktpHits = matchCommands("ktp");
        expect(ktpHits[0].href).toBe("/doc?tab=ktp");

        const dijkstraHits = matchCommands("dijkstra");
        expect(dijkstraHits.some((h) => h.href === "/search")).toBe(true);

        expect(matchToolIntent("merge pdf")?.href).toBe("/doc?tab=pdf");
        expect(matchToolIntent("kompres foto 200kb")?.href).toBe("/doc?tab=compress");
        expect(matchToolIntent("sensor bukti chat")?.href).toBe("/scan?tab=stitch");
        expect(matchToolIntent("kirim file airdrop")?.href).toBe("/drop");
        expect(matchToolIntent("what is photosynthesis")).toBeNull();
        expect(matchToolIntent("apa itu fakta vs opini")).toBeNull();
        expect(matchToolIntent("fakta vs opini")).toBeNull();
        expect(matchToolIntent("think")).toBeNull();
        expect(matchToolIntent("ai slop")).toBeNull();
        expect(matchToolIntent("komentar bot")).toBeNull();
        expect(matchToolIntent("bacaan panjang")).toBeNull();
        expect(matchToolIntent("audit jawaban")).toBeNull();
        expect(matchToolIntent("kalibrasi")).toBeNull();
        expect(matchToolIntent("metakognisi")).toBeNull();
        expect(matchToolIntent("think carefully about math")).toBeNull();
        expect(matchToolIntent("buka radar konsensus")?.href).toBe("/radar");
        expect(matchToolIntent("latihan literasi pisa level 5")?.href).toBe("/literacy");
        expect(matchToolIntent("buka lab exoskeleton")?.href).toBe("/exoskeleton");
    });

    it("verifies home starter chips, chat topbar, cipher back link, and Nov 22 standards", () => {
        const indexHtml = readFileSync("index.html", "utf8");
        expect(indexHtml).toContain('id="landing-intent-hint"');
        expect(indexHtml).toContain('id="home-cmdk-btn"');
        expect(indexHtml).toContain('id="chat-new-btn"');
        expect(indexHtml).toContain('href="/think"');
        expect(indexHtml).toContain('href="/lab"');

        const cipherHtml = readFileSync("cipher.html", "utf8");
        expect(cipherHtml).toContain('href="/learn"');

        const files = [
            "styles/hub.css",
            "index.html",
            "cipher.html",
            "src/core/command-palette.js",
            "src/core/hub-page.js",
            "src/core/all-features.js",
            "src/chat/intent-router.js",
            "src/chat/main.js",
            "src/chat/thinking-view.js"
        ];
        const commentExempt = new Set(["index.html"]);
        for (const file of files) {
            const content = readFileSync(file, "utf8");
            const lines = content.split(/\r?\n/);
            expect(lines.length, file).toBeLessThanOrEqual(1000);
            expect(content.includes("\u2014"), file).toBe(false);
            if (!commentExempt.has(file)) {
                expect(content.includes("/*"), file).toBe(false);
                expect(content.includes("<!--"), file).toBe(false);
                for (const line of lines) {
                    expect(/^\s*\/\//.test(line), `${file}: ${line}`).toBe(false);
                }
            }
        }
        const hubCss = readFileSync("styles/hub.css", "utf8");
        expect(hubCss).not.toMatch(/font-weight:\s*(700|800|900|bold)/i);
    });
});
