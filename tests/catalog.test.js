import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "fs";
import { CATALOG, HUBS, hubOf, featuresByHub, sectionsOf } from "../src/core/catalog.js";

const HUB_IDS = ["tools", "learn", "explore", "think"];

function pageExistsFor(href) {
    const clean = href.replace(/^\//, "");
    return existsSync(`${clean}.html`) || existsSync(`${clean}/index.html`);
}

describe("Meteor feature catalog contract", () => {
    it("defines exactly the three goal-based hubs with English titles", () => {
        expect(Object.keys(HUBS).sort()).toEqual([...HUB_IDS].sort());
        for (const id of HUB_IDS) {
            expect(HUBS[id].title).toMatch(/^[A-Z][a-z]+$/);
            expect(HUBS[id].href).toBe(`/${id}`);
            expect(HUBS[id].tagline.length).toBeGreaterThan(10);
        }
    });

    it("gives every feature a unique id and a unique href", () => {
        const ids = CATALOG.map((f) => f.id);
        const hrefs = CATALOG.map((f) => f.href);
        expect(new Set(ids).size).toBe(ids.length);
        expect(new Set(hrefs).size).toBe(hrefs.length);
    });

    it("assigns every feature to exactly one known hub", () => {
        for (const feature of CATALOG) {
            expect(HUB_IDS).toContain(feature.hub);
            expect(feature.section.length).toBeGreaterThan(0);
            expect(feature.summary.length).toBeGreaterThan(20);
            expect(Array.isArray(feature.keywords)).toBe(true);
            expect(feature.keywords.length).toBeGreaterThan(0);
        }
    });

    it("points every feature at a page file that exists in the repo", () => {
        for (const feature of CATALOG) {
            expect(pageExistsFor(feature.href), feature.href).toBe(true);
        }
    });

    it("has no duplicate feature titles", () => {
        const titles = CATALOG.map((f) => f.title);
        expect(new Set(titles).size).toBe(titles.length);
    });

    it("keeps each hub within a low choice count to limit cognitive load", () => {
        for (const id of HUB_IDS) {
            const count = featuresByHub(id).length;
            expect(count, id).toBeGreaterThan(0);
            expect(count, id).toBeLessThanOrEqual(12);
        }
    });

    it("routes the AI benchmarks page into Explore and Think arenas under Think", () => {
        expect(hubOf("ai").hub).toBe("explore");
        expect(hubOf("sudoku").hub).toBe("think");
        for (const id of ["literacy", "radar", "exoskeleton"]) {
            expect(hubOf(id).hub).toBe("think");
        }
    });

    it("groups features into named sections per hub", () => {
        const learn = sectionsOf("learn");
        expect(learn.length).toBeGreaterThanOrEqual(2);
        const total = learn.reduce((sum, s) => sum + s.items.length, 0);
        expect(total).toBe(featuresByHub("learn").length);
    });

    it("stays free of comments and em-dashes in the catalog source", () => {
        const slashSlash = String.fromCharCode(47, 47);
        const slashStar = String.fromCharCode(47, 42);
        const content = readFileSync("src/core/catalog.js", "utf8");
        expect(content.includes("\u2014")).toBe(false);
        expect(content.includes(slashStar)).toBe(false);
        for (const line of content.split(/\r?\n/)) {
            expect(line.trimStart().startsWith(slashSlash)).toBe(false);
        }
    });
});
