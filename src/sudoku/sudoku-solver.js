import {
    ALL_MASK,
    BIT,
    BOX_OF,
    COL_OF,
    LOWBIT_DIGIT,
    POPCOUNT,
    ROW_OF,
    shuffleInPlace
} from "./sudoku-core.js";

function initMaskState(board) {
    if (!board || board.length !== 81) return null;
    const grid = new Uint8Array(81);
    const rowUsed = new Uint16Array(9);
    const colUsed = new Uint16Array(9);
    const boxUsed = new Uint16Array(9);

    for (let i = 0; i < 81; i += 1) {
        const val = board[i];
        grid[i] = val;
        if (val === 0) continue;
        if (val < 1 || val > 9) return null;
        const bit = BIT[val];
        const r = ROW_OF[i];
        const c = COL_OF[i];
        const b = BOX_OF[i];
        if ((rowUsed[r] & bit) || (colUsed[c] & bit) || (boxUsed[b] & bit)) {
            return null;
        }
        rowUsed[r] |= bit;
        colUsed[c] |= bit;
        boxUsed[b] |= bit;
    }

    return { grid, rowUsed, colUsed, boxUsed };
}

function pickBestCell(state) {
    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i += 1) {
        if (state.grid[i] !== 0) continue;
        const used = state.rowUsed[ROW_OF[i]] | state.colUsed[COL_OF[i]] | state.boxUsed[BOX_OF[i]];
        const avail = ALL_MASK & ~used;
        const count = POPCOUNT[avail];
        if (count === 0) return { idx: i, mask: 0, count: 0 };
        if (count < bestCount) {
            bestIdx = i;
            bestMask = avail;
            bestCount = count;
            if (count === 1) break;
        }
    }

    return { idx: bestIdx, mask: bestMask, count: bestCount };
}

export function solveExact(board, limit = 2) {
    const state = initMaskState(board);
    if (!state) {
        return { status: "invalid", solution: null, count: 0 };
    }

    let count = 0;
    let firstSolution = null;

    function search() {
        const pick = pickBestCell(state);
        if (pick.idx === -1) {
            count += 1;
            if (!firstSolution) {
                firstSolution = Uint8Array.from(state.grid);
            }
            return count >= limit;
        }
        if (pick.count === 0) return false;

        const r = ROW_OF[pick.idx];
        const c = COL_OF[pick.idx];
        const b = BOX_OF[pick.idx];
        let m = pick.mask;

        while (m) {
            const d = LOWBIT_DIGIT[m];
            const bit = BIT[d];
            m &= ~bit;

            state.grid[pick.idx] = d;
            state.rowUsed[r] |= bit;
            state.colUsed[c] |= bit;
            state.boxUsed[b] |= bit;

            if (search()) {
                state.grid[pick.idx] = 0;
                state.rowUsed[r] &= ~bit;
                state.colUsed[c] &= ~bit;
                state.boxUsed[b] &= ~bit;
                return true;
            }

            state.grid[pick.idx] = 0;
            state.rowUsed[r] &= ~bit;
            state.colUsed[c] &= ~bit;
            state.boxUsed[b] &= ~bit;
        }

        return false;
    }

    search();

    if (count === 0) {
        return { status: "invalid", solution: null, count: 0 };
    }
    if (count === 1) {
        return { status: "unique", solution: firstSolution, count: 1 };
    }
    return { status: "multiple", solution: firstSolution, count };
}

export function countSolutions(board, limit = 2) {
    return solveExact(board, limit).count;
}

export function generateFullBoard(rng = Math.random) {
    const state = initMaskState(new Uint8Array(81));

    function fill() {
        const pick = pickBestCell(state);
        if (pick.idx === -1) return true;
        if (pick.count === 0) return false;

        const digits = [];
        let m = pick.mask;
        while (m) {
            const d = LOWBIT_DIGIT[m];
            digits.push(d);
            m &= ~BIT[d];
        }
        shuffleInPlace(digits, rng);

        const r = ROW_OF[pick.idx];
        const c = COL_OF[pick.idx];
        const b = BOX_OF[pick.idx];

        for (const d of digits) {
            const bit = BIT[d];
            state.grid[pick.idx] = d;
            state.rowUsed[r] |= bit;
            state.colUsed[c] |= bit;
            state.boxUsed[b] |= bit;

            if (fill()) return true;

            state.grid[pick.idx] = 0;
            state.rowUsed[r] &= ~bit;
            state.colUsed[c] &= ~bit;
            state.boxUsed[b] &= ~bit;
        }

        return false;
    }

    fill();
    return state.grid;
}
