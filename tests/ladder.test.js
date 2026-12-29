import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { describe, it, expect, beforeEach } from "vitest";
import { JSDOM } from "jsdom";
import { LADDER_RUNGS, findItem, findRung, validateLadderGraph } from "../src/ladder/ladder-data.js";
import { createLadderApp } from "../src/ladder/ladder-app.js";

function loadLadderDom(url = "https://meteor.fqh.workers.dev/ladder") {
    const html = fs.readFileSync(path.resolve(process.cwd(), "ladder.html"), "utf8");
    return new JSDOM(html, { url });
}

describe("7 Anak Tangga data model and cross-rung graph", () => {
    it("defines exactly 7 ordered rungs with valid cross-rung references", () => {
        expect(LADDER_RUNGS.length).toBe(7);
        expect(LADDER_RUNGS.map((r) => r.step)).toEqual([1, 2, 3, 4, 5, 6, 7]);
        expect(LADDER_RUNGS.map((r) => r.id)).toEqual([
            "definisi",
            "aksioma",
            "proposisi",
            "konjektur",
            "lema",
            "teorema",
            "korolari"
        ]);
        for (const rung of LADDER_RUNGS) {
            expect(rung.items.length).toBeGreaterThanOrEqual(4);
            expect(rung.analogy.length).toBeGreaterThan(20);
        }
        expect(validateLadderGraph()).toEqual({ valid: true, errors: [] });
        expect(findRung("teorema")?.label).toBe("Teorema");
        expect(findItem("teo-pythagoras")?.rung.id).toBe("teorema");
    });
});

describe("7 Anak Tangga plain page and interactions", () => {
    let dom;
    let doc;

    beforeEach(() => {
        dom = loadLadderDom();
        doc = dom.window.document;
    });

    it("starts plain with 7 ascending left-to-right rungs, static stars, and no Meteor header", () => {
        createLadderApp(doc, { historyApi: dom.window.history, locationObj: dom.window.location });

        expect(doc.querySelector(".mui-header")).toBeNull();
        expect(doc.querySelector(".mui-subnav")).toBeNull();
        expect(doc.querySelector("svg.ladder-stars")?.getAttribute("aria-hidden")).toBe("true");
        expect(doc.querySelector("a.ladder-back-link")?.getAttribute("href")).toBe("/think");

        const main = doc.getElementById("ladder-main");
        const panel = doc.getElementById("ladder-panel");
        expect(main.dataset.open).toBe("false");
        expect(panel.classList.contains("hidden")).toBe(true);

        const list = doc.getElementById("ladder-list");
        expect(list.hasAttribute("reversed")).toBe(false);
        const buttons = Array.from(list.querySelectorAll(".ladder-step-btn"));
        expect(buttons.length).toBe(7);
        expect(buttons.map((b) => b.dataset.rungId)).toEqual([
            "definisi",
            "aksioma",
            "proposisi",
            "konjektur",
            "lema",
            "teorema",
            "korolari"
        ]);
        expect(buttons[0].textContent).toBe("definisi");
        expect(buttons[6].textContent).toBe("korolari");
        expect(dom.window.localStorage.length).toBe(0);
    });

    it("opens Teorema, jumps across rungs via link chips, and closes cleanly on Escape", () => {
        createLadderApp(doc, { historyApi: dom.window.history, locationObj: dom.window.location });

        const teoremaBtn = doc.getElementById("ladder-btn-teorema");
        teoremaBtn.click();

        const main = doc.getElementById("ladder-main");
        const panel = doc.getElementById("ladder-panel");
        expect(main.dataset.open).toBe("true");
        expect(panel.classList.contains("hidden")).toBe(false);
        expect(teoremaBtn.getAttribute("aria-expanded")).toBe("true");
        expect(panel.textContent).toContain("Teorema Pythagoras");
        expect(panel.textContent).toContain("1 + 1 = 2");
        expect(dom.window.location.search).toBe("?step=teorema");

        const jumpChip = panel.querySelector("[data-jump-item='kor-jarak-euclid']");
        expect(jumpChip).not.toBeNull();
        jumpChip.click();

        expect(dom.window.location.search).toBe("?step=korolari&item=kor-jarak-euclid");
        expect(doc.getElementById("ladder-panel-title").textContent).toBe("Korolari");
        expect(doc.getElementById("item-kor-jarak-euclid").classList.contains("is-target")).toBe(true);

        doc.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape" }));
        expect(main.dataset.open).toBe("false");
        expect(panel.classList.contains("hidden")).toBe(true);
        expect(dom.window.location.search).toBe("");
        expect(doc.activeElement?.id).toBe("ladder-btn-korolari");
    });

    it("supports deep links, stepper navigation, arrow keys, and KaTeX fallback", () => {
        const origKatex = globalThis.katex;
        globalThis.katex = undefined;
        try {
            const deepDom = loadLadderDom("https://meteor.fqh.workers.dev/ladder?step=konjektur&item=kon-collatz");
            const deepDoc = deepDom.window.document;
            createLadderApp(deepDoc, { historyApi: deepDom.window.history, locationObj: deepDom.window.location });

            expect(deepDoc.getElementById("ladder-panel-title").textContent).toBe("Konjektur");
            expect(deepDoc.getElementById("item-kon-collatz").classList.contains("is-target")).toBe(true);
            expect(deepDoc.getElementById("item-kon-collatz").textContent).toContain("2^71");

            deepDoc.querySelector("[data-step-nav='next']").click();
            expect(deepDoc.getElementById("ladder-panel-title").textContent).toBe("Lema");

            deepDoc.querySelector("[data-step-nav='prev']").click();
            expect(deepDoc.getElementById("ladder-panel-title").textContent).toBe("Konjektur");

            const startBtn = deepDoc.getElementById("ladder-btn-definisi");
            startBtn.focus();
            startBtn.dispatchEvent(new deepDom.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
            expect(deepDoc.activeElement?.id).toBe("ladder-btn-aksioma");
            deepDoc.activeElement.dispatchEvent(new deepDom.window.KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
            expect(deepDoc.activeElement?.id).toBe("ladder-btn-proposisi");
            deepDoc.activeElement.dispatchEvent(new deepDom.window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
            expect(deepDoc.activeElement?.id).toBe("ladder-btn-aksioma");
            deepDoc.activeElement.dispatchEvent(new deepDom.window.KeyboardEvent("keydown", { key: "End", bubbles: true }));
            expect(deepDoc.activeElement?.id).toBe("ladder-btn-korolari");
            deepDoc.activeElement.dispatchEvent(new deepDom.window.KeyboardEvent("keydown", { key: "Home", bubbles: true }));
            expect(deepDoc.activeElement?.id).toBe("ladder-btn-definisi");
        } finally {
            globalThis.katex = origKatex;
        }
    });

    it("uses globalThis.katex.render when available", () => {
        const origKatex = globalThis.katex;
        const calls = [];
        globalThis.katex = {
            render(latex, node) {
                calls.push(latex);
                node.textContent = `KATEX:${latex}`;
            }
        };
        try {
            createLadderApp(doc, { historyApi: dom.window.history, locationObj: dom.window.location });
            doc.getElementById("ladder-btn-teorema").click();
            expect(calls.length).toBeGreaterThan(0);
            expect(doc.getElementById("item-teo-pythagoras").textContent).toContain("KATEX:a^2 + b^2 = c^2");
        } finally {
            globalThis.katex = origKatex;
        }
    });
});

describe("7 Anak Tangga repository standards compliance", () => {
    it("keeps ladder.html identical to ladder/index.html with zero comments, dashes, or unsafe patterns", () => {
        const pairA = fs.readFileSync(path.resolve(process.cwd(), "ladder.html"), "utf8").replace(/\r\n/g, "\n");
        const pairB = fs.readFileSync(path.resolve(process.cwd(), "ladder/index.html"), "utf8").replace(/\r\n/g, "\n");
        expect(pairA).toBe(pairB);

        const blockRe = new RegExp("\\/\\*[\\s\\S]*?\\*\\/");
        const lineRe = new RegExp("(^|\\s)\\/\\/");
        const htmlOpen = String.fromCharCode(60, 33, 45, 45);
        const htmlCommentRe = new RegExp(`${htmlOpen}[\\s\\S]*?-->`);
        const inlineRe = /<script(?![^>]*\bsrc=)(?![^>]*type=["'](?:application\/ld\+json|importmap)["'])[^>]*>/i;

        const files = [
            "ladder.html",
            "ladder/index.html",
            "styles/ladder.css",
            "src/ladder/ladder-data.js",
            "src/ladder/ladder-app.js",
            "tests/ladder.test.js"
        ];
        for (const rel of files) {
            const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
            expect(content.split(/\r?\n/).length, rel).toBeLessThanOrEqual(1000);
            expect(content.includes("\u2014"), rel).toBe(false);
            expect(content.includes("\u2013"), rel).toBe(false);
            expect(blockRe.test(content), rel).toBe(false);
            expect(lineRe.test(content), rel).toBe(false);
            expect(htmlCommentRe.test(content), rel).toBe(false);
            if (rel.endsWith(".html")) {
                expect(inlineRe.test(content), rel).toBe(false);
            }
            if (rel.startsWith("src/ladder/")) {
                expect(content.includes("innerHTML"), rel).toBe(false);
                expect(content.includes("localStorage"), rel).toBe(false);
                expect(content.includes("mountMeteorShell"), rel).toBe(false);
                expect(content.includes("/api/chat"), rel).toBe(false);
                expect(content.includes("api-client"), rel).toBe(false);
            }
        }

        const css = fs.readFileSync(path.resolve(process.cwd(), "styles/ladder.css"), "utf8");
        expect(css).not.toMatch(/font-weight:\s*(700|800|900|bold)\b/i);
        expect(css).not.toMatch(/backdrop-filter\s*:/i);
        expect(css).not.toMatch(/radial-gradient\(/i);
    });
});
