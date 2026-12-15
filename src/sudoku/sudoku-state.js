import {
    BIT,
    PEERS,
    computeCandidates,
    isBoardSolved,
    parseGridString,
    serializeGrid
} from "./sudoku-core.js";
import { solveExact } from "./sudoku-solver.js";

export const STORAGE_KEYS = Object.freeze({
    state: "meteor_sudoku_state_v1",
    stats: "meteor_sudoku_stats_v1",
    prefs: "meteor_sudoku_prefs_v1"
});

const MAX_HISTORY = 250;

function cloneNotes(notes) {
    return Uint16Array.from(notes || new Uint16Array(81));
}

function createSnapshot(state) {
    return {
        board: Uint8Array.from(state.board),
        notes: cloneNotes(state.notes)
    };
}

function pushUndo(state) {
    const snap = createSnapshot(state);
    const history = [...state.history, snap];
    if (history.length > MAX_HISTORY) {
        history.shift();
    }
    return history;
}

export function createGameState(puzzleData) {
    const puzzle = Uint8Array.from(puzzleData.puzzle);
    const exact = puzzleData.solution
        ? { solution: Uint8Array.from(puzzleData.solution) }
        : solveExact(puzzle, 2);
    const solution = exact.solution || new Uint8Array(81);

    return {
        puzzle,
        solution,
        board: Uint8Array.from(puzzle),
        notes: new Uint16Array(81),
        difficulty: puzzleData.difficulty || "sedang",
        isDaily: Boolean(puzzleData.isDaily),
        dateKey: puzzleData.dateKey || "",
        seed: puzzleData.seed || "",
        customSource: Boolean(puzzleData.customSource),
        selectedCell: puzzle.indexOf(0) !== -1 ? puzzle.indexOf(0) : 0,
        notesMode: false,
        elapsedSec: 0,
        paused: false,
        won: false,
        hintsUsed: 0,
        checksUsed: 0,
        history: [],
        future: [],
        activeHint: null,
        hintStage: 0,
        wrongCells: new Set()
    };
}

export function isGivenCell(state, idx) {
    return idx >= 0 && idx < 81 && state.puzzle[idx] !== 0;
}

export function placeDigit(state, index, digit) {
    if (state.won || state.paused || index < 0 || index >= 81) return state;
    if (isGivenCell(state, index) || digit < 1 || digit > 9) return state;

    const history = pushUndo(state);
    const nextBoard = Uint8Array.from(state.board);
    const nextNotes = cloneNotes(state.notes);

    if (nextBoard[index] === digit) {
        nextBoard[index] = 0;
    } else {
        nextBoard[index] = digit;
        nextNotes[index] = 0;
        const bit = BIT[digit];
        for (const peer of PEERS[index]) {
            nextNotes[peer] &= ~bit;
        }
    }

    const won = isBoardSolved(nextBoard);
    const wrongCells = new Set(state.wrongCells);
    wrongCells.delete(index);

    return {
        ...state,
        board: nextBoard,
        notes: nextNotes,
        history,
        future: [],
        won,
        activeHint: null,
        hintStage: 0,
        wrongCells
    };
}

export function toggleNote(state, index, digit) {
    if (state.won || state.paused || index < 0 || index >= 81) return state;
    if (isGivenCell(state, index) || state.board[index] !== 0) return state;
    if (digit < 1 || digit > 9) return state;

    const history = pushUndo(state);
    const nextNotes = cloneNotes(state.notes);
    nextNotes[index] ^= BIT[digit];

    return {
        ...state,
        notes: nextNotes,
        history,
        future: [],
        activeHint: null,
        hintStage: 0
    };
}

export function eraseCell(state, index) {
    if (state.won || state.paused || index < 0 || index >= 81) return state;
    if (isGivenCell(state, index)) return state;
    if (state.board[index] === 0 && state.notes[index] === 0) return state;

    const history = pushUndo(state);
    const nextBoard = Uint8Array.from(state.board);
    const nextNotes = cloneNotes(state.notes);
    nextBoard[index] = 0;
    nextNotes[index] = 0;

    const wrongCells = new Set(state.wrongCells);
    wrongCells.delete(index);

    return {
        ...state,
        board: nextBoard,
        notes: nextNotes,
        history,
        future: [],
        activeHint: null,
        hintStage: 0,
        wrongCells
    };
}

export function autoFillNotes(state) {
    if (state.won || state.paused) return state;
    const history = pushUndo(state);
    const nextNotes = computeCandidates(state.board);

    return {
        ...state,
        notes: nextNotes,
        history,
        future: []
    };
}

export function applyHintStep(state, hint) {
    if (!hint || state.won || state.paused) return state;

    if (hint.kind === "place" && hint.placements.length > 0) {
        const history = pushUndo(state);
        const nextBoard = Uint8Array.from(state.board);
        const nextNotes = cloneNotes(state.notes);
        let focus = state.selectedCell;
        for (const p of hint.placements) {
            if (isGivenCell(state, p.index)) continue;
            nextBoard[p.index] = p.digit;
            nextNotes[p.index] = 0;
            const bit = BIT[p.digit];
            for (const peer of PEERS[p.index]) {
                nextNotes[peer] &= ~bit;
            }
            focus = p.index;
        }
        const won = isBoardSolved(nextBoard);
        return {
            ...state,
            board: nextBoard,
            notes: nextNotes,
            selectedCell: focus,
            history,
            future: [],
            won,
            activeHint: null,
            hintStage: 0,
            wrongCells: new Set()
        };
    }

    if (hint.kind === "eliminate" && hint.eliminations.length > 0) {
        const history = pushUndo(state);
        const computed = computeCandidates(state.board);
        const nextNotes = cloneNotes(state.notes);
        for (let i = 0; i < 81; i += 1) {
            if (state.board[i] === 0 && nextNotes[i] === 0) {
                nextNotes[i] = computed[i];
            }
        }
        for (const elim of hint.eliminations) {
            for (const d of elim.digits) {
                nextNotes[elim.index] &= ~BIT[d];
            }
        }
        return {
            ...state,
            notes: nextNotes,
            selectedCell: hint.focusCells[0] ?? state.selectedCell,
            history,
            future: [],
            activeHint: null,
            hintStage: 0
        };
    }

    if (hint.kind === "fix" && hint.focusCells.length > 0) {
        const userCell = hint.focusCells.find((idx) => !isGivenCell(state, idx));
        if (userCell !== undefined) {
            return eraseCell({ ...state, selectedCell: userCell }, userCell);
        }
    }

    return {
        ...state,
        activeHint: null,
        hintStage: 0
    };
}

export function checkBoard(state) {
    const wrongCells = new Set();
    if (!state.solution) return { ...state, wrongCells, checksUsed: state.checksUsed + 1 };
    for (let i = 0; i < 81; i += 1) {
        if (!isGivenCell(state, i) && state.board[i] !== 0 && state.board[i] !== state.solution[i]) {
            wrongCells.add(i);
        }
    }
    return {
        ...state,
        wrongCells,
        checksUsed: state.checksUsed + 1
    };
}

export function undoMove(state) {
    if (state.paused || state.history.length === 0) return state;
    const history = [...state.history];
    const prev = history.pop();
    const future = [createSnapshot(state), ...state.future].slice(0, MAX_HISTORY);

    return {
        ...state,
        board: Uint8Array.from(prev.board),
        notes: cloneNotes(prev.notes),
        history,
        future,
        won: isBoardSolved(prev.board),
        activeHint: null,
        hintStage: 0,
        wrongCells: new Set()
    };
}

export function redoMove(state) {
    if (state.paused || state.future.length === 0) return state;
    const future = [...state.future];
    const next = future.shift();
    const history = pushUndo(state);

    return {
        ...state,
        board: Uint8Array.from(next.board),
        notes: cloneNotes(next.notes),
        history,
        future,
        won: isBoardSolved(next.board),
        activeHint: null,
        hintStage: 0,
        wrongCells: new Set()
    };
}

export function restartGame(state) {
    const history = pushUndo(state);
    return {
        ...state,
        board: Uint8Array.from(state.puzzle),
        notes: new Uint16Array(81),
        elapsedSec: 0,
        paused: false,
        won: false,
        history,
        future: [],
        activeHint: null,
        hintStage: 0,
        wrongCells: new Set()
    };
}

export function serializeGameState(state) {
    return JSON.stringify({
        puzzle: serializeGrid(state.puzzle),
        solution: serializeGrid(state.solution),
        board: serializeGrid(state.board),
        notes: Array.from(state.notes),
        difficulty: state.difficulty,
        isDaily: state.isDaily,
        dateKey: state.dateKey,
        seed: state.seed,
        customSource: state.customSource,
        elapsedSec: state.elapsedSec,
        won: state.won,
        hintsUsed: state.hintsUsed,
        checksUsed: state.checksUsed
    });
}

export function deserializeGameState(raw) {
    if (!raw) return null;
    try {
        const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        const puzzle = parseGridString(parsed.puzzle);
        const solution = parseGridString(parsed.solution);
        const board = parseGridString(parsed.board);
        if (!puzzle || !solution || !board) return null;

        const base = createGameState({
            puzzle,
            solution,
            difficulty: parsed.difficulty,
            isDaily: parsed.isDaily,
            dateKey: parsed.dateKey,
            seed: parsed.seed,
            customSource: parsed.customSource
        });

        const notes = new Uint16Array(81);
        if (Array.isArray(parsed.notes) && parsed.notes.length === 81) {
            for (let i = 0; i < 81; i += 1) {
                notes[i] = Number(parsed.notes[i]) & 0x1ff;
            }
        }

        return {
            ...base,
            board,
            notes,
            elapsedSec: Math.max(0, Number(parsed.elapsedSec) || 0),
            won: Boolean(parsed.won) || isBoardSolved(board),
            hintsUsed: Math.max(0, Number(parsed.hintsUsed) || 0),
            checksUsed: Math.max(0, Number(parsed.checksUsed) || 0)
        };
    } catch {
        return null;
    }
}

export function saveGameState(state, storage = typeof localStorage !== "undefined" ? localStorage : null) {
    if (!storage) return;
    try {
        storage.setItem(STORAGE_KEYS.state, serializeGameState(state));
    } catch {}
}

export function loadGameState(storage = typeof localStorage !== "undefined" ? localStorage : null) {
    if (!storage) return null;
    try {
        return deserializeGameState(storage.getItem(STORAGE_KEYS.state));
    } catch {
        return null;
    }
}

export function defaultStats() {
    return {
        winsByTier: {
            amatir: { wins: 0, bestSec: null },
            beginner: { wins: 0, bestSec: null },
            mudah: { wins: 0, bestSec: null },
            sedang: { wins: 0, bestSec: null },
            sulit: { wins: 0, bestSec: null },
            ahli: { wins: 0, bestSec: null },
            master: { wins: 0, bestSec: null }
        },
        totalWins: 0,
        dailyStreak: 0,
        bestDailyStreak: 0,
        lastDailyWinDate: ""
    };
}

export function loadStats(storage = typeof localStorage !== "undefined" ? localStorage : null) {
    const base = defaultStats();
    if (!storage) return base;
    try {
        const raw = storage.getItem(STORAGE_KEYS.stats);
        if (!raw) return base;
        const parsed = JSON.parse(raw);
        for (const tier of Object.keys(base.winsByTier)) {
            if (parsed.winsByTier && parsed.winsByTier[tier]) {
                base.winsByTier[tier] = {
                    wins: Math.max(0, Number(parsed.winsByTier[tier].wins) || 0),
                    bestSec: parsed.winsByTier[tier].bestSec === null ? null : Math.max(0, Number(parsed.winsByTier[tier].bestSec) || 0)
                };
            }
        }
        base.totalWins = Math.max(0, Number(parsed.totalWins) || 0);
        base.dailyStreak = Math.max(0, Number(parsed.dailyStreak) || 0);
        base.bestDailyStreak = Math.max(0, Number(parsed.bestDailyStreak) || 0);
        base.lastDailyWinDate = typeof parsed.lastDailyWinDate === "string" ? parsed.lastDailyWinDate : "";
        return base;
    } catch {
        return base;
    }
}

function isYesterday(prevKey, currKey) {
    if (!prevKey || !currKey) return false;
    const p = prevKey.split("-").map(Number);
    const c = currKey.split("-").map(Number);
    if (p.length !== 3 || c.length !== 3) return false;
    const prevDate = new Date(p[0], p[1] - 1, p[2]);
    const currDate = new Date(c[0], c[1] - 1, c[2]);
    const diffDays = Math.round((currDate - prevDate) / 86400000);
    return diffDays === 1;
}

export function recordWin(state, storage = typeof localStorage !== "undefined" ? localStorage : null) {
    const stats = loadStats(storage);
    const tier = stats.winsByTier[state.difficulty] ? state.difficulty : "sedang";
    const entry = stats.winsByTier[tier];
    entry.wins += 1;
    if (entry.bestSec === null || state.elapsedSec < entry.bestSec) {
        entry.bestSec = state.elapsedSec;
    }
    stats.totalWins += 1;

    if (state.isDaily && state.dateKey) {
        if (stats.lastDailyWinDate !== state.dateKey) {
            if (isYesterday(stats.lastDailyWinDate, state.dateKey)) {
                stats.dailyStreak += 1;
            } else {
                stats.dailyStreak = 1;
            }
            stats.lastDailyWinDate = state.dateKey;
            if (stats.dailyStreak > stats.bestDailyStreak) {
                stats.bestDailyStreak = stats.dailyStreak;
            }
        }
    }

    if (storage) {
        try {
            storage.setItem(STORAGE_KEYS.stats, JSON.stringify(stats));
        } catch {}
    }
    return stats;
}

export function loadPrefs(storage = typeof localStorage !== "undefined" ? localStorage : null) {
    const fallback = { soundEnabled: false };
    if (!storage) return fallback;
    try {
        const raw = storage.getItem(STORAGE_KEYS.prefs);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        return { soundEnabled: Boolean(parsed.soundEnabled) };
    } catch {
        return fallback;
    }
}

export function savePrefs(prefs, storage = typeof localStorage !== "undefined" ? localStorage : null) {
    if (!storage) return;
    try {
        storage.setItem(STORAGE_KEYS.prefs, JSON.stringify({ soundEnabled: Boolean(prefs.soundEnabled) }));
    } catch {}
}
