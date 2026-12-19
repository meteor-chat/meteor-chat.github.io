import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createSudokuApp } from "../src/sudoku/sudoku-app.js";
import { STORAGE_KEYS } from "../src/sudoku/sudoku-state.js";

const html = readFileSync("sudoku.html", "utf8");
const puzzle = "530070000600195000098000060800060003400803001700020006060000280000419005000080079";
const byId = id => document.getElementById("sdk-" + id);
const click = id => byId(id).click();
const cell = i => byId("board").children[i];
const digit = d => byId("numpad").children[d - 1].click();
const key = key => document.dispatchEvent(new window.KeyboardEvent("keydown", { key }));

const playConflict = vi.hoisted(() => vi.fn());
vi.mock("../src/sudoku/sudoku-audio.js", async importOriginal => {
    const audio = await importOriginal();
    return {
        createSudokuAudio: enabled => ({ ...audio.createSudokuAudio(enabled), playConflict })
    };
});

describe("Sudoku mobile focus mode", () => {
    let app, media;
    beforeEach(() => {
        document.documentElement.innerHTML = html;
        window.history.replaceState({}, "", "/sudoku?s=" + puzzle);
        localStorage.clear();
        playConflict.mockClear();
        media = Object.assign(new window.EventTarget(), { matches: true });
        vi.stubGlobal("matchMedia", () => media);
        app = createSudokuApp(document, { autoMountShell: false });
        app.init();
    });

    afterEach(() => {
        app.destroy();
        vi.unstubAllGlobals();
    });

    it("keeps selection, history and hidden notes safe when toggling focus", () => {
        expect(document.body.classList.contains("sdk-focus")).toBe(false);
        cell(2).click();
        click("notes-btn");
        digit(4);
        const saved = app.getState();
        click("focus-btn");
        expect(cell(2).textContent).toBe("");
        click("erase-btn");
        key("Backspace");
        key("n");
        key("h");
        expect(app.getState()).toEqual(saved);
        cell(3).click();
        digit(6);
        expect(cell(3).textContent).toBe("6");
        key("Escape");
        expect(cell(2).textContent).toBe("4");
        expect(app.getState().selectedCell).toBe(3);
        expect(app.getState().notesMode).toBe(true);
        click("undo-btn");
        expect(cell(3).textContent).toBe("");
        expect(app.getState().history).toEqual(saved.history);
    });

    it.each([[2, 7, 4], [3, 8, 39], [2, 6, 9]])("checks cell %i against duplicate %i only on request", (index, d, peer) => {
        click("focus-btn");
        cell(index).click();
        digit(d);
        expect(playConflict).not.toHaveBeenCalled();
        expect(document.querySelector(".is-conflict")).toBeNull();
        click("check-btn");
        for (const i of [index, peer]) expect(cell(i).classList.contains("is-conflict")).toBe(true);
        cell(5).click();
        expect(cell(index).classList.contains("is-conflict")).toBe(true);
        digit(1);
        expect(document.querySelector(".is-conflict")).toBeNull();
        expect(byId("toast").textContent).toBe("");
        click("focus-btn");
        expect(cell(index).classList.contains("is-conflict")).toBe(true);
        cell(index).click();
        click("erase-btn");
        digit(d);
        expect(playConflict).toHaveBeenCalledOnce();
    });

    it("erases only player entries and keeps the original clues locked", () => {
        click("focus-btn");
        cell(0).click();
        click("erase-btn");
        expect(cell(0).textContent).toBe("5");
        cell(2).click();
        digit(4);
        click("erase-btn");
        expect(cell(2).textContent).toBe("");
        expect(app.getState().history).toHaveLength(2);
    });

    it("does not expose solution checks and exits when the viewport becomes wide", () => {
        cell(2).click();
        digit(1);
        click("check-btn");
        expect(cell(2).classList.contains("is-wrong")).toBe(true);
        click("focus-btn");
        click("check-btn");
        expect(document.querySelector(".is-wrong, .is-conflict")).toBeNull();
        expect(byId("toast").textContent).toContain("Tidak ada bentrok");
        media.matches = false;
        media.dispatchEvent(new window.Event("change"));
        expect(document.body.classList.contains("sdk-focus")).toBe(false);
        expect(cell(2).classList.contains("is-wrong")).toBe(true);
    });

    it("only replaces the saved board when a new difficulty is confirmed", () => {
        click("focus-btn");
        cell(2).click();
        digit(4);
        const saved = localStorage.getItem(STORAGE_KEYS.state);
        const dialog = byId("focus-dialog");
        dialog.showModal = () => { dialog.open = true; };
        dialog.close = () => { dialog.open = false; };
        click("focus-new");
        expect(dialog.open).toBe(true);
        const select = byId("focus-difficulty");
        expect(select.options).toHaveLength(7);
        select.value = "amatir";
        select.dispatchEvent(new Event("change", { bubbles: true }));
        key("8");
        click("focus-cancel");
        expect(dialog.open).toBe(false);
        expect(localStorage.getItem(STORAGE_KEYS.state)).toBe(saved);
        expect(cell(2).textContent).toBe("4");
        click("focus-new");
        select.value = "amatir";
        click("focus-confirm");
        expect(dialog.open).toBe(false);
        expect(app.getState().difficulty).toBe("amatir");
        expect(app.getState().history).toHaveLength(0);
        expect(document.body.classList.contains("sdk-focus")).toBe(true);
    });
});
