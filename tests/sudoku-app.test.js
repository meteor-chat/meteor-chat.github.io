import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { readFileSync } from "fs";
import { createSudokuApp } from "../src/sudoku/sudoku-app.js";
import { BIT, serializeGrid } from "../src/sudoku/sudoku-core.js";
import { STORAGE_KEYS, loadStats, recordWin } from "../src/sudoku/sudoku-state.js";

const SUDOKU_HTML = readFileSync("sudoku.html", "utf8");
const SUDOKU_INDEX_HTML = readFileSync("sudoku/index.html", "utf8");
const SUDOKU_CSS = readFileSync("styles/sudoku.css", "utf8");

function mountDom(search = "") {
    document.documentElement.innerHTML = SUDOKU_HTML;
    localStorage.clear();
    window.history.replaceState({}, "", `/sudoku${search}`);
}

describe("sudoku static invariants", () => {
    it("keeps sudoku.html and sudoku/index.html byte-for-byte identical without inline scripts", () => {
        expect(SUDOKU_HTML).toBe(SUDOKU_INDEX_HTML);
        expect(SUDOKU_HTML).toContain('<base href="/">');
        expect(SUDOKU_HTML).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
        expect(SUDOKU_HTML).not.toContain("fonts.googleapis.com");
    });

    it("enforces zero comments, zero em-dashes, <= 1000 lines, and css font-weight <= 600", () => {
        const files = [
            "sudoku.html",
            "sudoku/index.html",
            "styles/sudoku.css",
            "styles/sudoku-focus.css",
            "src/sudoku/sudoku-core.js",
            "src/sudoku/sudoku-focus.js",
            "src/sudoku/sudoku-solver.js",
            "src/sudoku/sudoku-techniques.js",
            "src/sudoku/sudoku-techniques-advanced.js",
            "src/sudoku/sudoku-generator.js",
            "src/sudoku/sudoku-state.js",
            "src/sudoku/sudoku-audio.js",
            "src/sudoku/sudoku-app.js",
            "tests/sudoku-engine.test.js",
            "tests/sudoku-app.test.js",
            "tests/sudoku-focus.test.js"
        ];

        for (const filePath of files) {
            const content = readFileSync(filePath, "utf8");
            const lines = content.split(/\r?\n/);
            expect(lines.length, `${filePath} exceeds 1000 lines`).toBeLessThanOrEqual(1000);
            expect(content.includes("\u2014"), `${filePath} contains em-dash`).toBe(false);
            if (filePath.endsWith(".html")) {
                expect(content.includes("<!--"), `${filePath} contains HTML comment`).toBe(false);
            } else {
                expect(/\/\*[\s\S]*?\*\//.test(content), `${filePath} contains block comment`).toBe(false);
                expect(/^\s*\/\//m.test(content), `${filePath} contains line comment`).toBe(false);
            }
        }

        const badWeight = SUDOKU_CSS.match(/font-weight\s*:\s*(700|800|900|bold)\b/i);
        expect(badWeight).toBeNull();
    });
});

describe("sudoku-app DOM gameplay, coach, import and persistence", () => {
    let app = null;

    beforeEach(() => {
        mountDom("");
        app = createSudokuApp(document, { autoMountShell: false });
        app.init();
    });

    afterEach(() => {
        if (app) app.destroy();
    });

    it("renders 81 cells, supports notes auto-clean, undo/redo, and progressive 3-stage coach", () => {
        const cells = document.querySelectorAll("#sdk-board .sdk-cell");
        expect(cells.length).toBe(81);

        const initial = app.getState();
        const emptyIdx = initial.puzzle.indexOf(0);
        const correctDigit = initial.solution[emptyIdx];
        expect(emptyIdx).toBeGreaterThanOrEqual(0);

        cells[emptyIdx].click();
        document.getElementById("sdk-notes-btn").click();
        expect(app.getState().notesMode).toBe(true);

        const numBtn = document.querySelector(`#sdk-numpad .sdk-num-btn[data-digit="${correctDigit}"]`);
        numBtn.click();
        expect(app.getState().notes[emptyIdx] & BIT[correctDigit]).toBeGreaterThan(0);

        document.getElementById("sdk-undo-btn").click();
        expect(app.getState().notes[emptyIdx] & BIT[correctDigit]).toBe(0);

        document.getElementById("sdk-redo-btn").click();
        expect(app.getState().notes[emptyIdx] & BIT[correctDigit]).toBeGreaterThan(0);

        document.getElementById("sdk-notes-btn").click();
        numBtn.click();
        expect(app.getState().board[emptyIdx]).toBe(correctDigit);
        expect(app.getState().notes[emptyIdx]).toBe(0);

        const hintBtn = document.getElementById("sdk-hint-btn");
        hintBtn.click();
        const coachCard = document.getElementById("sdk-coach-card");
        expect(coachCard.classList.contains("hidden")).toBe(false);
        expect(document.getElementById("sdk-coach-step-pill").textContent).toBe("1 / 3");

        document.getElementById("sdk-coach-next-btn").click();
        expect(document.getElementById("sdk-coach-step-pill").textContent).toBe("2 / 3");

        document.getElementById("sdk-coach-next-btn").click();
        expect(document.getElementById("sdk-coach-step-pill").textContent).toBe("3 / 3");

        document.getElementById("sdk-coach-apply-btn").click();
        expect(coachCard.classList.contains("hidden")).toBe(true);
        expect(localStorage.getItem(STORAGE_KEYS.state)).toBeTruthy();
    });

    it("supports keyboard navigation, custom import validation, and ?s= shared links", () => {
        const beforeSel = app.getState().selectedCell;
        document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        expect(app.getState().selectedCell).not.toBe(beforeSel);

        document.getElementById("sdk-import-btn").click();
        const modal = document.getElementById("sdk-import-modal");
        expect(modal.classList.contains("hidden")).toBe(false);

        const textarea = document.getElementById("sdk-import-textarea");
        textarea.value = "1".repeat(81);
        textarea.dispatchEvent(new window.Event("input", { bubbles: true }));
        expect(document.getElementById("sdk-import-play-btn").disabled).toBe(true);

        document.getElementById("sdk-import-sample-btn").click();
        expect(document.getElementById("sdk-import-play-btn").disabled).toBe(false);
        expect(document.getElementById("sdk-import-validation").textContent).toContain("Solusi Unik");

        document.getElementById("sdk-import-coach-btn").click();
        expect(modal.classList.contains("hidden")).toBe(true);
        expect(app.getState().customSource).toBe(true);
        expect(document.getElementById("sdk-coach-card").classList.contains("hidden")).toBe(false);

        const sharedGrid = "530070000600195000098000060800060003400803001700020006060000280000419005000080079";
        app.destroy();
        mountDom(`?s=${sharedGrid}`);
        app = createSudokuApp(document, { autoMountShell: false });
        app.init();
        expect(serializeGrid(app.getState().puzzle)).toBe(sharedGrid);
    });

    it("tracks stats and daily streaks in localStorage", () => {
        const dailyState = {
            ...app.getState(),
            isDaily: true,
            dateKey: "2026-12-15",
            difficulty: "mudah",
            elapsedSec: 95
        };
        recordWin(dailyState, localStorage);
        const stats = loadStats(localStorage);
        expect(stats.totalWins).toBe(1);
        expect(stats.dailyStreak).toBe(1);
        expect(stats.winsByTier.mudah.bestSec).toBe(95);
    });

    it("exposes amatir and beginner difficulty tiers in UI and stats modal", () => {
        const select = document.getElementById("sdk-difficulty-select");
        const values = Array.from(select.options).map((o) => o.value);
        expect(values).toEqual(["amatir", "beginner", "mudah", "sedang", "sulit", "ahli", "master"]);

        select.value = "amatir";
        select.dispatchEvent(new window.Event("change", { bubbles: true }));
        expect(app.getState().difficulty).toBe("amatir");
        expect(document.getElementById("sdk-mode-badge").textContent).toBe("Amatir");
        const amatirClues = app.getState().puzzle.filter(Boolean).length;
        expect(amatirClues).toBeGreaterThanOrEqual(51);

        select.value = "beginner";
        select.dispatchEvent(new window.Event("change", { bubbles: true }));
        expect(app.getState().difficulty).toBe("beginner");
        expect(document.getElementById("sdk-mode-badge").textContent).toBe("Beginner");
        const beginnerClues = app.getState().puzzle.filter(Boolean).length;
        expect(beginnerClues).toBeGreaterThanOrEqual(43);
        expect(beginnerClues).toBeLessThan(amatirClues);

        document.getElementById("sdk-stats-btn").click();
        const rows = document.querySelectorAll("#sdk-stats-body tbody tr");
        expect(rows.length).toBe(7);
    });

    it("loads today's daily board when ?mode=daily is passed even with an older non-daily saved game", () => {
        document.getElementById("sdk-difficulty-select").value = "sulit";
        document.getElementById("sdk-difficulty-select").dispatchEvent(new window.Event("change", { bubbles: true }));
        expect(app.getState().isDaily).toBe(false);
        const nonDailySaved = localStorage.getItem(STORAGE_KEYS.state);
        expect(nonDailySaved).toBeTruthy();

        app.destroy();
        document.documentElement.innerHTML = SUDOKU_HTML;
        localStorage.setItem(STORAGE_KEYS.state, nonDailySaved);
        window.history.replaceState({}, "", "/sudoku?mode=daily");
        app = createSudokuApp(document, { autoMountShell: false });
        app.init();

        expect(app.getState().isDaily).toBe(true);
    });
});
