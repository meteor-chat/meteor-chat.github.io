import { describe, it, expect } from "vitest";
import {
    ALL_MASK,
    BIT,
    PEERS,
    computeCandidates,
    digitsToMask,
    findConflicts,
    isBoardSolved,
    parseGridString,
    serializeGrid
} from "../src/sudoku/sudoku-core.js";
import { countSolutions, generateFullBoard, solveExact } from "../src/sudoku/sudoku-solver.js";
import {
    TECHNIQUE_META,
    findNextLogicalStep,
    gradePuzzle
} from "../src/sudoku/sudoku-techniques.js";
import {
    DIFFICULTY_ORDER,
    generateDailyPuzzle,
    generatePuzzle
} from "../src/sudoku/sudoku-generator.js";

function fullCandidateCanvas() {
    const cands = new Uint16Array(81);
    cands.fill(ALL_MASK);
    return cands;
}

describe("sudoku-core and sudoku-solver", () => {
    it("computes 20 unique peers per cell and detects conflicts", () => {
        for (let i = 0; i < 81; i += 1) {
            expect(PEERS[i].length).toBe(20);
            expect(new Set(PEERS[i]).size).toBe(20);
            expect(PEERS[i]).not.toContain(i);
        }

        const raw = "530070000600195000098000060800060003400803001700020006060000280000419005000080079";
        const board = parseGridString(raw);
        expect(board).not.toBeNull();
        expect(serializeGrid(board)).toBe(raw);
        expect(findConflicts(board).size).toBe(0);

        const broken = Uint8Array.from(board);
        broken[2] = 5;
        const conflicts = findConflicts(broken);
        expect(conflicts.has(0)).toBe(true);
        expect(conflicts.has(2)).toBe(true);
    });

    it("distinguishes invalid, unique, and multi-solution boards", () => {
        const uniqueRaw = "530070000600195000098000060800060003400803001700020006060000280000419005000080079";
        const uniqueRes = solveExact(parseGridString(uniqueRaw), 2);
        expect(uniqueRes.status).toBe("unique");
        expect(uniqueRes.count).toBe(1);
        expect(isBoardSolved(uniqueRes.solution)).toBe(true);

        const emptyRes = solveExact(new Uint8Array(81), 2);
        expect(emptyRes.status).toBe("multiple");
        expect(emptyRes.count).toBe(2);

        const bad = new Uint8Array(81);
        bad[0] = 9;
        bad[1] = 9;
        expect(countSolutions(bad, 2)).toBe(0);
    });

    it("generates valid complete boards", () => {
        const full = generateFullBoard();
        expect(isBoardSolved(full)).toBe(true);
    });
});

describe("11 logical coaching techniques", () => {
    it("detects naked_single", () => {
        const board = new Uint8Array(81);
        const cands = fullCandidateCanvas();
        cands[0] = BIT[7];
        const step = findNextLogicalStep(board, cands, null);
        expect(step.techniqueId).toBe("naked_single");
        expect(step.placements).toEqual([{ index: 0, digit: 7 }]);
        expect(step.stages.length).toBe(3);
    });

    it("detects hidden_single", () => {
        const board = new Uint8Array(81);
        const cands = fullCandidateCanvas();
        for (let c = 1; c < 9; c += 1) cands[c] &= ~BIT[4];
        for (let r = 1; r < 9; r += 1) cands[r * 9] &= ~BIT[4];
        const step = findNextLogicalStep(board, cands, null);
        expect(step.techniqueId).toBe("hidden_single");
        expect(step.placements).toEqual([{ index: 0, digit: 4 }]);
        expect(step.stages.length).toBe(3);
    });

    it("detects pointing locked candidates", () => {
        const board = new Uint8Array(81);
        const cands = fullCandidateCanvas();
        for (const idx of [9, 10, 11, 18, 19, 20]) {
            cands[idx] &= ~BIT[6];
        }
        const step = findNextLogicalStep(board, cands, null);
        expect(step.techniqueId).toBe("pointing");
        expect(step.kind).toBe("eliminate");
        expect(step.digit).toBe(6);
        expect(step.eliminations.length).toBe(6);
    });

    it("detects claiming locked candidates", () => {
        const board = new Uint8Array(81);
        const cands = fullCandidateCanvas();
        for (let c = 3; c < 9; c += 1) {
            cands[c] &= ~BIT[8];
        }
        const step = findNextLogicalStep(board, cands, null);
        expect(step.techniqueId).toBe("claiming");
        expect(step.kind).toBe("eliminate");
        expect(step.digit).toBe(8);
        expect(step.eliminations.length).toBe(6);
    });

    it("detects naked_pair", () => {
        const board = new Uint8Array(81);
        const cands = fullCandidateCanvas();
        cands[0] = digitsToMask([2, 9]);
        cands[4] = digitsToMask([2, 9]);
        const step = findNextLogicalStep(board, cands, null);
        expect(step.techniqueId).toBe("naked_pair");
        expect(step.focusCells).toEqual([0, 4]);
        expect(step.eliminations.length).toBe(7);
    });

    it("detects hidden_pair", () => {
        const board = new Uint8Array(81);
        const cands = fullCandidateCanvas();
        for (let c = 0; c < 9; c += 1) {
            if (c !== 0 && c !== 5) {
                cands[c] &= ~(BIT[3] | BIT[7]);
            }
        }
        const step = findNextLogicalStep(board, cands, null);
        expect(step.techniqueId).toBe("hidden_pair");
        expect(step.focusCells).toEqual([0, 5]);
        expect(step.eliminations.length).toBe(2);
    });

    it("detects naked_triple", () => {
        const board = new Uint8Array(81);
        const cands = fullCandidateCanvas();
        cands[0] = digitsToMask([1, 2, 3]);
        cands[4] = digitsToMask([1, 2, 3]);
        cands[8] = digitsToMask([1, 2, 3]);
        const step = findNextLogicalStep(board, cands, null);
        expect(step.techniqueId).toBe("naked_triple");
        expect(step.focusCells).toEqual([0, 4, 8]);
        expect(step.eliminations.length).toBe(6);
    });

    it("detects hidden_triple", () => {
        const board = new Uint8Array(81);
        const cands = fullCandidateCanvas();
        for (let c = 0; c < 9; c += 1) {
            if (c !== 0 && c !== 4 && c !== 8) {
                cands[c] &= ~(BIT[1] | BIT[2] | BIT[4]);
            }
        }
        const step = findNextLogicalStep(board, cands, null);
        expect(step.techniqueId).toBe("hidden_triple");
        expect(step.focusCells).toEqual([0, 4, 8]);
        expect(step.eliminations.length).toBe(3);
    });

    it("detects x_wing", () => {
        const board = new Uint8Array(81);
        const cands = fullCandidateCanvas();
        for (const r of [1, 4]) {
            for (let c = 0; c < 9; c += 1) {
                if (c !== 1 && c !== 5) {
                    cands[r * 9 + c] &= ~BIT[5];
                }
            }
        }
        const step = findNextLogicalStep(board, cands, null);
        expect(step.techniqueId).toBe("x_wing");
        expect(step.digit).toBe(5);
        expect(step.eliminations.length).toBe(14);
    });

    it("detects skyscraper", () => {
        const board = new Uint8Array(81);
        const cands = fullCandidateCanvas();
        for (let c = 0; c < 9; c += 1) {
            if (c !== 1 && c !== 3) cands[1 * 9 + c] &= ~BIT[5];
            if (c !== 1 && c !== 4) cands[4 * 9 + c] &= ~BIT[5];
        }
        const step = findNextLogicalStep(board, cands, null);
        expect(step.techniqueId).toBe("skyscraper");
        expect(step.digit).toBe(5);
        expect(step.eliminations.length).toBeGreaterThan(0);
    });

    it("detects two_string_kite", () => {
        const board = new Uint8Array(81);
        const cands = fullCandidateCanvas();
        for (let c = 0; c < 9; c += 1) {
            if (c !== 0 && c !== 5) cands[0 * 9 + c] &= ~BIT[5];
        }
        for (let r = 0; r < 9; r += 1) {
            if (r !== 1 && r !== 7) cands[r * 9 + 1] &= ~BIT[5];
        }
        const step = findNextLogicalStep(board, cands, null);
        expect(step.techniqueId).toBe("two_string_kite");
        expect(step.digit).toBe(5);
        expect(step.eliminations.some((e) => e.index === 7 * 9 + 5)).toBe(true);
    });

    it("detects y_wing", () => {
        const board = new Uint8Array(81);
        const cands = fullCandidateCanvas();
        cands[0] = digitsToMask([1, 2]);
        cands[5] = digitsToMask([1, 9]);
        cands[36] = digitsToMask([2, 9]);
        const step = findNextLogicalStep(board, cands, null);
        expect(step.techniqueId).toBe("y_wing");
        expect(step.digit).toBe(9);
        expect(step.eliminations.some((e) => e.index === 36 + 5)).toBe(true);
    });

    it("detects swordfish", () => {
        const board = new Uint8Array(81);
        const cands = fullCandidateCanvas();
        for (let c = 0; c < 9; c += 1) {
            if (c !== 0 && c !== 3) cands[0 * 9 + c] &= ~BIT[5];
            if (c !== 3 && c !== 6) cands[3 * 9 + c] &= ~BIT[5];
            if (c !== 0 && c !== 6) cands[6 * 9 + c] &= ~BIT[5];
        }
        const step = findNextLogicalStep(board, cands, null);
        expect(step.techniqueId).toBe("swordfish");
        expect(step.digit).toBe(5);
        expect(step.eliminations.length).toBeGreaterThan(0);
    });

    it("detects wrong user entries and conflicts first", () => {
        const puzzle = parseGridString("530070000600195000098000060800060003400803001700020006060000280000419005000080079");
        const sol = solveExact(puzzle, 2).solution;
        const broken = Uint8Array.from(puzzle);
        broken[2] = sol[2] === 1 ? 2 : 1;
        const step = findNextLogicalStep(broken, computeCandidates(broken), sol);
        expect(step.techniqueId).toBe("wrong_entry");
        expect(TECHNIQUE_META[step.techniqueId]).toBeTruthy();
    });
});

describe("sudoku-generator and deterministic daily", () => {
    it("produces unique human-solvable puzzles across all 7 tiers", () => {
        expect(DIFFICULTY_ORDER.length).toBe(7);
        const generated = {};
        for (const tier of DIFFICULTY_ORDER) {
            const gen = generatePuzzle(tier, `test-seed-${tier}`);
            expect(gen.difficulty).toBe(tier);
            expect(countSolutions(gen.puzzle, 2)).toBe(1);
            expect(isBoardSolved(gen.solution)).toBe(true);
            const grade = gradePuzzle(gen.puzzle);
            expect(grade.solvableByHuman).toBe(true);
            expect(grade.difficulty).toBe(tier);
            generated[tier] = gen;
        }
        expect(generated.amatir.clues).toBeGreaterThan(generated.beginner.clues);
        expect(generated.beginner.clues).toBeGreaterThan(generated.mudah.clues);
    });

    it("creates deterministic daily puzzles per dateKey", () => {
        const a = generateDailyPuzzle("2026-12-15");
        const b = generateDailyPuzzle("2026-12-15");
        const c = generateDailyPuzzle("2026-12-16");
        expect(serializeGrid(a.puzzle)).toBe(serializeGrid(b.puzzle));
        expect(serializeGrid(a.puzzle)).not.toBe(serializeGrid(c.puzzle));
        expect(a.isDaily).toBe(true);
    });
});
