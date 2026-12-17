import { describe, it, expect } from "vitest";
import { readFileSync, existsSync, readdirSync } from "fs";

describe("Los Santos 3D Routing, Importmap & Compliance", () => {
    it("wires /lab featured card, standalone HTML pages, back link to /lab, and 404 SPA routes", () => {
        const catalog = readFileSync("src/core/catalog.js", "utf8");
        expect(catalog).toContain('href: "/gta"');
        expect(catalog).toContain("Los Santos 3D");
        expect(catalog).toContain('hub: "explore"');

        const notFoundHtml = readFileSync("404.html", "utf8");
        expect(notFoundHtml).toContain("./src/core/not-found-boot.js");
        const notFoundBoot = readFileSync("src/core/not-found-boot.js", "utf8");
        expect(notFoundBoot).toContain('"/gta"');
        expect(notFoundBoot).toContain('"/lab/gta"');
        expect(notFoundBoot).toContain('"/los-santos"');
        expect(notFoundBoot).toContain('"/gta.html"');

        expect(existsSync("gta.html")).toBe(true);
        expect(existsSync("gta/index.html")).toBe(true);
        const pageHtml = readFileSync("gta.html", "utf8");
        expect(pageHtml).toBe(readFileSync("gta/index.html", "utf8"));
        expect(pageHtml).toContain('href="/explore"');
        expect(pageHtml).toContain("assets/svg/back.svg");
        expect(pageHtml).toContain("LOS SANTOS");
    });

    it("pins Three.js and JoltPhysics.js WASM-compat in importmap and includes desktop guard + HUD shell", () => {
        const html = readFileSync("gta.html", "utf8");
        expect(html).toContain('<script type="importmap">');
        expect(html).toContain("three@0.187.0/build/three.module.js");
        expect(html).toContain("jolt-physics@1.1.2/dist/jolt-physics.wasm-compat.js");
        expect(html).toContain("/styles/gta.css");
        expect(html).toContain("./src/lab/gta/gta-boot.js");
        const gtaBoot = readFileSync("src/lab/gta/gta-boot.js", "utf8");
        expect(gtaBoot).toContain("./gta-device-guard.js");
        expect(gtaBoot).toContain("./gta-controller.js");
        expect(html).not.toMatch(/voxel/i);
        expect(html).not.toMatch(/wanted|police|lspd|data-gta-star/i);
        expect(html).toContain("data-gta-gl");
        expect(html).toContain("data-gta-radar");
        expect(html).toContain("data-gta-cash");
        expect(html).toContain("data-gta-speedo");
        expect(html).toContain("data-gta-settings");
        expect(html).toContain('data-gta-quality="balanced"');
        expect(html).toMatch(/data-gta-context-lost[^>]*hidden/);
        expect(html).toMatch(/data-gta-gpu hidden/);

        const vehSrc = readFileSync("src/lab/gta/gta-vehicle-meshes.js", "utf8");
        expect(vehSrc).not.toMatch(/transmission\s*:/);
    });

    it("keeps every GTA file <= 1000 lines with zero comments, zero em-dashes, and font-weight <= 600", () => {
        const gtaTests = readdirSync("tests")
            .filter((f) => f.startsWith("gta-") && f.endsWith(".test.js"))
            .map((f) => `tests/${f}`);
        const files = [
            ...readdirSync("src/lab/gta").map((f) => `src/lab/gta/${f}`),
            "styles/gta.css",
            "gta.html",
            "gta/index.html",
            ...gtaTests
        ];
        const slashLineRe = new RegExp("(^|\\s)/" + "/");
        const blockComRe = new RegExp("/" + "\\*");
        const htmlComRe = new RegExp("<!" + "--");
        for (const file of files) {
            const raw = readFileSync(file, "utf8");
            const lines = raw.split(/\r?\n/);
            expect(lines.length, `${file} line count (${lines.length})`).toBeLessThanOrEqual(1000);
            expect(raw, `${file} must contain zero line comments`).not.toMatch(slashLineRe);
            expect(raw, `${file} must contain zero block comments`).not.toMatch(blockComRe);
            expect(raw, `${file} must contain zero HTML comments`).not.toMatch(htmlComRe);
            expect(raw, `${file} must contain zero em-dashes`).not.toContain("\u2014");
            if (!file.startsWith("tests/")) {
                expect(raw, `${file} must not reference voxel modules or styles`).not.toMatch(/voxel/i);
            }
        }
        for (const file of ["gta.html", "styles/gta.css"]) {
            const raw = readFileSync(file, "utf8");
            for (const match of raw.matchAll(/font-weight\s*:\s*([^;]+)/g)) {
                const nums = match[1].match(/\d+/g) || [];
                for (const n of nums) {
                    expect(Number(n), `${file} weight ${n}`).toBeLessThanOrEqual(600);
                }
            }
        }
    });
});
