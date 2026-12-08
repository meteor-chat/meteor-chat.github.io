import { describe, it, expect, beforeEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import {
    initFilters,
    applyFilter,
    getActiveFilter,
    getSearchQuery,
    setSearchQuery,
    resetAllFilters,
    setViewMode,
    openScientist,
    getViewState
} from "../src/math/math-filter.js";
import {
    SCIENTISTS,
    getScientistBySlug,
    getScientistsForFormula,
    getScientistContributions,
    getScientistFormulaCount
} from "../src/math/math-scientists.js";
import { LANDMARK_FORMULAS } from "../src/math/math-landmark-formulas.js";
import { LANDMARK_KATEX_HTML } from "../src/math/math-landmark-katex.js";
import { parseScientistUrl, isMathMenuUrl } from "../src/math/math-routes.js";

describe("Math Hub Catalog UI and Filter Unit Tests", () => {
    let container;

    beforeEach(() => {
        const html = fs.readFileSync(path.resolve(process.cwd(), "math.html"), "utf8");
        const bodyContent = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1];
        document.body.innerHTML = bodyContent;
        container = document.body;
        window.history.pushState({}, "", "/math");
    });

    it("verifies math catalog DOM structure and route parity", () => {
        const rootPage = fs.readFileSync(path.resolve(process.cwd(), "math.html"), "utf8");
        const subPage = fs.readFileSync(path.resolve(process.cwd(), "math/index.html"), "utf8");
        expect(rootPage.length).toBeGreaterThan(0);
        expect(subPage.length).toBeGreaterThan(0);

        const headHtml = rootPage.slice(0, rootPage.indexOf("</head>"));
        const headUrls = Array.from(headHtml.matchAll(/(?:href|src)="([^"]+)"/g), (m) => m[1]);
        expect(headUrls.length).toBeGreaterThan(5);
        headUrls.forEach((rawUrl) => {
            if (/^https?:/.test(rawUrl) || rawUrl === "/") return;
            const rel = rawUrl.split("?")[0].replace(/^\.\//, "").replace(/^\//, "");
            expect(fs.existsSync(path.resolve(process.cwd(), rel))).toBe(true);
        });

        const searchInput = container.querySelector("#math-search-input");
        const filterContainer = container.querySelector("#math-filter-container");
        const emptyState = container.querySelector("#math-empty-state");
        const formulaCards = container.querySelectorAll(".math-grid .math-card[data-formula]");

        expect(searchInput).not.toBeNull();
        expect(filterContainer).not.toBeNull();
        expect(emptyState).not.toBeNull();
        expect(formulaCards.length).toBe(43);
    });

    it("initializes dynamic category counts and default counter", () => {
        initFilters();
        const allBtnCount = container.querySelector('.math-filter-btn[data-filter=""] .math-filter-count');
        expect(allBtnCount.textContent).toBe("43");

        const aiBtnCount = container.querySelector('.math-filter-btn[data-filter="Kecerdasan Artifisial"] .math-filter-count');
        expect(aiBtnCount.textContent).toBe("13");

        const bmBtnCount = container.querySelector('.math-filter-btn[data-filter="Matematika Dasar"] .math-filter-count');
        expect(bmBtnCount.textContent).toBe("4");

        const pmBtnCount = container.querySelector('.math-filter-btn[data-filter="Manajemen Proyek"] .math-filter-count');
        expect(pmBtnCount.textContent).toBe("12");

        const chemBtnCount = container.querySelector('.math-filter-btn[data-filter="Kimia"] .math-filter-count');
        expect(chemBtnCount.textContent).toBe("1");

        const counterEl = container.querySelector("#math-search-counter");
        expect(counterEl.textContent).toBe("Menampilkan 43 rumus");
    });

    it("filters cards correctly by category and updates title and counter", () => {
        initFilters();
        applyFilter("Kecerdasan Artifisial");

        expect(getActiveFilter()).toBe("Kecerdasan Artifisial");
        expect(document.title).toBe("Kecerdasan Artifisial - Meteor");

        const visibleCards = Array.from(container.querySelectorAll(".math-grid .math-card[data-formula]")).filter(
            (c) => !c.classList.contains("math-hidden")
        );
        expect(visibleCards.length).toBe(13);

        const counterEl = container.querySelector("#math-search-counter");
        expect(counterEl.textContent).toBe("Menampilkan 13 dari 43 rumus");

        const aiBtn = container.querySelector('.math-filter-btn[data-filter="Kecerdasan Artifisial"]');
        expect(aiBtn.classList.contains("active")).toBe(true);
        expect(aiBtn.getAttribute("aria-pressed")).toBe("true");

        applyFilter(null);
        expect(getActiveFilter()).toBeNull();
        expect(document.title).toBe("Math - Meteor");
        const allVisible = Array.from(container.querySelectorAll(".math-grid .math-card[data-formula]")).filter(
            (c) => !c.classList.contains("math-hidden")
        );
        expect(allVisible.length).toBe(43);
    });

    it("searches formula cards by title, id, and aria label", () => {
        initFilters();
        setSearchQuery("kumulatif");

        expect(getSearchQuery()).toBe("kumulatif");
        const visibleCards = Array.from(container.querySelectorAll(".math-grid .math-card[data-formula]")).filter(
            (c) => !c.classList.contains("math-hidden")
        );
        expect(visibleCards.length).toBe(1);
        expect(visibleCards[0].dataset.formula).toBe("5");

        const clearBtn = container.querySelector("#math-search-clear");
        expect(clearBtn.classList.contains("hidden")).toBe(false);

        setSearchQuery("#01");
        const card1 = Array.from(container.querySelectorAll(".math-grid .math-card[data-formula]")).filter(
            (c) => !c.classList.contains("math-hidden")
        );
        expect(card1.length).toBe(1);
        expect(card1[0].dataset.formula).toBe("1");
    });

    it("combines category filter and search query", () => {
        initFilters();
        applyFilter("Kalkulus");
        setSearchQuery("rata-rata");

        const visibleCards = Array.from(container.querySelectorAll(".math-grid .math-card[data-formula]")).filter(
            (c) => !c.classList.contains("math-hidden")
        );
        expect(visibleCards.length).toBe(1);
        expect(visibleCards[0].dataset.category).toBe("Kalkulus");
        expect(visibleCards[0].dataset.formula).toBe("18");

        setSearchQuery("kumulatif");
        const noMatchCards = Array.from(container.querySelectorAll(".math-grid .math-card[data-formula]")).filter(
            (c) => !c.classList.contains("math-hidden")
        );
        expect(noMatchCards.length).toBe(0);

        const emptyState = container.querySelector("#math-empty-state");
        expect(emptyState.classList.contains("hidden")).toBe(false);
    });

    it("resets all filters when empty reset button is clicked", () => {
        initFilters();
        applyFilter("Fisika");
        setSearchQuery("nonexistentquery12345");

        const emptyResetBtn = container.querySelector("#math-empty-reset");
        emptyResetBtn.click();

        expect(getActiveFilter()).toBeNull();
        expect(getSearchQuery()).toBe("");

        const visibleCards = Array.from(container.querySelectorAll(".math-grid .math-card[data-formula]")).filter(
            (c) => !c.classList.contains("math-hidden")
        );
        expect(visibleCards.length).toBe(43);

        const emptyState = container.querySelector("#math-empty-state");
        expect(emptyState.classList.contains("hidden")).toBe(true);
    });

    it("handles keyboard shortcuts for slash and escape", () => {
        initFilters();
        const searchInput = container.querySelector("#math-search-input");
        const focusSpy = vi.spyOn(searchInput, "focus");

        window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "/" }));
        expect(focusSpy).toHaveBeenCalled();

        setSearchQuery("test");
        expect(searchInput.value).toBe("test");

        searchInput.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" }));
        expect(getSearchQuery()).toBe("");

        applyFilter("Kimia");
        setSearchQuery("Slater");
        resetAllFilters();
        expect(getActiveFilter()).toBeNull();
        expect(getSearchQuery()).toBe("");
    });

    it("verifies scientists dataset integrity, historical accuracy, portrait files, and generated static routes", () => {
        expect(SCIENTISTS.length).toBe(40);
        const slugs = new Set();
        for (const s of SCIENTISTS) {
            expect(slugs.has(s.slug)).toBe(false);
            slugs.add(s.slug);
            expect(s.formulas.length).toBeGreaterThanOrEqual(1);
            const contribs = getScientistContributions(s);
            const idContribs = contribs.filter((c) => c.id !== undefined).map((c) => c.id);
            expect(idContribs).toEqual(s.formulas);
            for (const c of contribs) {
                if (c.landmarkKey) {
                    expect(LANDMARK_FORMULAS[c.landmarkKey]).toBeDefined();
                    expect(LANDMARK_KATEX_HTML[c.landmarkKey]).toContain("katex");
                } else {
                    expect(c.id).toBeGreaterThanOrEqual(1);
                    expect(c.id).toBeLessThanOrEqual(43);
                }
                expect(c.role.length).toBeGreaterThan(3);
                expect(c.source.length).toBeGreaterThan(3);
            }
            if (s.portrait) {
                const rel = s.portrait.replace(/^\.\//, "");
                expect(fs.existsSync(path.resolve(process.cwd(), rel))).toBe(true);
            }
            const routePath = path.resolve(process.cwd(), "math", "scientists", s.slug, "index.html");
            expect(fs.existsSync(routePath)).toBe(true);
        }

        expect(slugs.has("dmitri-mendeleev")).toBe(false);
        expect(slugs.has("joseph-lagrange")).toBe(false);
        expect(fs.existsSync(path.resolve(process.cwd(), "math", "scientists", "dmitri-mendeleev"))).toBe(false);
        expect(fs.existsSync(path.resolve(process.cwd(), "math", "scientists", "joseph-lagrange"))).toBe(false);

        expect(getScientistsForFormula(41).map((s) => s.slug).sort()).toEqual(["john-slater", "linus-pauling"]);
        expect(getScientistsForFormula(24).map((s) => s.slug).sort()).toEqual(["democritus", "eudoxus"]);
        expect(getScientistsForFormula(3)).toEqual([]);
        expect(getScientistsForFormula(5)).toEqual([]);
        expect(getScientistsForFormula(6)).toEqual([]);
        expect(getScientistsForFormula(23)).toEqual([]);
        expect(getScientistsForFormula(11).map((s) => s.slug).sort()).toEqual(["carl-gauss", "friedrich-bessel", "karl-pearson"]);
        expect(getScientistsForFormula(14).map((s) => s.slug).sort()).toEqual(["baudhayana", "euclid", "pythagoras"]);
        expect(getScientistsForFormula(36).map((s) => s.slug).sort()).toEqual(["anders-celsius", "daniel-fahrenheit", "lord-kelvin", "rene-reaumur"]);
        expect(getScientistsForFormula(38).map((s) => s.slug).sort()).toEqual(["ludwig-boltzmann", "nicholas-metropolis", "scott-kirkpatrick"]);

        const sciIndexPath = path.resolve(process.cwd(), "math", "scientists", "index.html");
        expect(fs.existsSync(sciIndexPath)).toBe(true);
        const sciIndexHtml = fs.readFileSync(sciIndexPath, "utf8");
        expect(sciIndexHtml).toContain("<title>Ilmuwan - Meteor</title>");

        const slaterHtml = fs.readFileSync(
            path.resolve(process.cwd(), "math", "scientists", "john-slater", "index.html"),
            "utf8"
        );
        expect(slaterHtml).toContain("<title>John Clarke Slater - Meteor</title>");

        expect(parseScientistUrl("/math/scientists")).toEqual({ view: "scientists", slug: null });
        expect(parseScientistUrl("/math/scientists/isaac-newton")).toEqual({ view: "scientists", slug: "isaac-newton" });
        expect(parseScientistUrl("/math/scientists/dmitri-mendeleev")).toEqual({ view: "scientists", slug: null });
        expect(isMathMenuUrl("/math/scientists/john-holland")).toBe(true);
    });

    it("switches modes via WAI-ARIA tablist keyboard & click and supports cross-mode search", () => {
        initFilters();

        setSearchQuery("Newton");
        const newtonFormulas = Array.from(container.querySelectorAll(".math-grid .math-card[data-formula]")).filter(
            (c) => !c.classList.contains("math-hidden")
        );
        expect(newtonFormulas.map((c) => c.dataset.formula)).toEqual(["16", "17"]);
        setSearchQuery("");

        const tabSubjects = container.querySelector("#math-mode-tab-subjects");
        const tabScientists = container.querySelector("#math-mode-tab-scientists");
        expect(tabSubjects.getAttribute("aria-selected")).toBe("true");
        expect(tabScientists.getAttribute("aria-selected")).toBe("false");

        tabSubjects.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        expect(getViewState().mode).toBe("scientists");
        expect(tabScientists.getAttribute("aria-selected")).toBe("true");
        expect(container.querySelector("#math-subjects-panel").classList.contains("hidden")).toBe(true);
        expect(container.querySelector("#math-scientists-panel").classList.contains("hidden")).toBe(false);
        expect(container.querySelectorAll("#math-scientist-grid .sci-card").length).toBe(40);

        const calcGroupBtn = container.querySelector('.math-sci-filter-btn[data-sci-group="Kalkulus & Aljabar"]');
        calcGroupBtn.click();
        expect(container.querySelectorAll("#math-scientist-grid .sci-card").length).toBe(6);

        setSearchQuery("Newton");
        const cards = container.querySelectorAll("#math-scientist-grid .sci-card");
        expect(cards.length).toBe(1);
        expect(cards[0].dataset.scientist).toBe("isaac-newton");

        tabScientists.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Home", bubbles: true }));
        expect(getViewState().mode).toBe("subjects");
    });

    it("renders adaptive radial constellation levels with role & source provenance badges", () => {
        initFilters();
        setViewMode("scientists", { pushHistory: false });

        openScientist("thomas-bayes", { pushHistory: false });
        let stage = container.querySelector(".sci-constellation-stage");
        expect(stage.dataset.layout).toBe("single");
        expect(stage.querySelectorAll(".sci-constellation-node").length).toBe(1);

        openScientist("irving-fisher", { pushHistory: false });
        stage = container.querySelector(".sci-constellation-stage");
        expect(stage.dataset.layout).toBe("pair");
        expect(stage.querySelectorAll(".sci-constellation-node").length).toBe(2);

        openScientist("isaac-newton", { pushHistory: false });
        stage = container.querySelector(".sci-constellation-stage");
        expect(stage.dataset.layout).toBe("radial");
        expect(stage.querySelectorAll(".sci-constellation-node").length).toBe(5);

        openScientist("john-holland", { pushHistory: false });
        stage = container.querySelector(".sci-constellation-stage");
        expect(stage.dataset.layout).toBe("radial");
        expect(stage.querySelectorAll(".sci-constellation-node").length).toBe(3);
        expect(container.querySelector(".sci-hub-frame .sci-monogram-svg")).not.toBeNull();
        expect(stage.querySelector(".sci-node-role").textContent).toContain("1975");
        expect(stage.querySelector(".sci-node-source").textContent).toContain("Adaptation");

        const backBtn = container.querySelector("#sci-detail-back-btn");
        backBtn.click();
        expect(getViewState().scientistSlug).toBeNull();
        expect(container.querySelector("#math-scientist-detail").classList.contains("hidden")).toBe(true);
        expect(container.querySelector("#math-scientist-grid").classList.contains("hidden")).toBe(false);
    });

    it("enriches existing scientists with 29 verified landmark formulas and valid solvers", () => {
        expect(Object.keys(LANDMARK_FORMULAS).length).toBe(29);
        expect(getScientistFormulaCount(getScientistBySlug("isaac-newton"))).toBe(5);
        expect(getScientistFormulaCount(getScientistBySlug("archimedes"))).toBe(4);
        expect(getScientistFormulaCount(getScientistBySlug("carl-gauss"))).toBe(4);
        expect(getScientistFormulaCount(getScientistBySlug("karl-pearson"))).toBe(4);
        expect(getScientistFormulaCount(getScientistBySlug("pierre-laplace"))).toBe(4);
        expect(getScientistFormulaCount(getScientistBySlug("ludwig-boltzmann"))).toBe(3);

        const grav = LANDMARK_FORMULAS["newton-gravity"].compute({ m1: 5.972e24, m2: 1, r: 6.371e6 });
        expect(grav.ok).toBe(true);
        expect(Number(grav.resultValue.split(" ")[0])).toBeCloseTo(9.82, 1);
        expect(LANDMARK_FORMULAS["newton-gravity"].compute({ m1: 10, m2: 10, r: 0 }).ok).toBe(false);

        expect(LANDMARK_FORMULAS["archimedes-sphere"].compute({ r: 3 }).ok).toBe(true);
        expect(LANDMARK_FORMULAS["boltzmann-entropy"].compute({ w: 1 }).resultValue).toContain("0");
        expect(LANDMARK_FORMULAS["euclid-gcd"].compute({ a: 252, b: 105 }).resultValue).toContain("21");
        expect(LANDMARK_FORMULAS["pearson-correlation"].compute({ xs: "1,2,3", ys: "2,4,6" }).resultValue).toContain("1");
        expect(LANDMARK_FORMULAS["pearson-chisq"].compute({ obs: "10,20", exp: "15,15" }).ok).toBe(true);
        expect(LANDMARK_FORMULAS["bernoulli-e"].compute({ n: 1000 }).resultValue).toContain("2.71");
        expect(LANDMARK_FORMULAS["binet-fibonacci"].compute({ n: 10 }).resultValue).toBe("55");
        expect(LANDMARK_FORMULAS["pauling-ionic"].compute({ dchi: 0 }).resultValue).toBe("0%");
        expect(LANDMARK_FORMULAS["kelvin-carnot"].compute({ tc: 300, th: 600 }).resultValue).toContain("50%");
        expect(LANDMARK_FORMULAS["fisher-equation"].compute({ nominal: 10, inflation: 10 }).resultValue).toContain("0%");
    });

    it("opens interactive landmark modal, recalculates live, navigates cross-scientist, and closes on Escape", () => {
        initFilters();
        setViewMode("scientists", { pushHistory: false });
        openScientist("isaac-newton", { pushHistory: false });

        const gravNode = container.querySelector('.sci-constellation-node[data-landmark="newton-gravity"]');
        expect(gravNode).not.toBeNull();
        gravNode.click();

        const modal = document.getElementById("sci-landmark-modal");
        expect(modal).not.toBeNull();
        expect(modal.classList.contains("hidden")).toBe(false);
        expect(modal.querySelector(".sci-landmark-hist-src").textContent).toContain("Principia");
        expect(modal.querySelector(".sci-landmark-hist-caveat").textContent).toContain("Cavendish");

        const m2Input = document.getElementById("sci-lm-in-m2");
        m2Input.value = "140";
        m2Input.dispatchEvent(new window.Event("input", { bubbles: true }));
        expect(document.getElementById("sci-landmark-result-val").textContent).toContain("137");

        window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        expect(modal.classList.contains("hidden")).toBe(true);

        openScientist("carl-gauss", { pushHistory: false });
        const normNode = container.querySelector('.sci-constellation-node[data-landmark="gauss-normal"]');
        normNode.click();
        const laplaceBtn = modal.querySelector('button[data-related-scientist="pierre-laplace"]');
        expect(laplaceBtn).not.toBeNull();
        laplaceBtn.click();
        expect(modal.classList.contains("hidden")).toBe(true);
        expect(getViewState().scientistSlug).toBe("pierre-laplace");
    });
});
