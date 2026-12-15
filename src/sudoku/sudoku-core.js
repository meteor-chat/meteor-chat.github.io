export const ALL_MASK = 0x1ff;

export const BIT = Object.freeze([0, 1, 2, 4, 8, 16, 32, 64, 128, 256]);

export const POPCOUNT = (() => {
    const table = new Uint8Array(512);
    for (let i = 1; i < 512; i += 1) {
        table[i] = table[i >> 1] + (i & 1);
    }
    return table;
})();

export const LOWBIT_DIGIT = (() => {
    const table = new Uint8Array(512);
    for (let i = 1; i < 512; i += 1) {
        let bit = i & -i;
        let digit = 1;
        while (bit > 1) {
            bit >>= 1;
            digit += 1;
        }
        table[i] = digit;
    }
    return table;
})();

export const ROW_OF = (() => {
    const arr = new Uint8Array(81);
    for (let i = 0; i < 81; i += 1) arr[i] = Math.floor(i / 9);
    return arr;
})();

export const COL_OF = (() => {
    const arr = new Uint8Array(81);
    for (let i = 0; i < 81; i += 1) arr[i] = i % 9;
    return arr;
})();

export const BOX_OF = (() => {
    const arr = new Uint8Array(81);
    for (let i = 0; i < 81; i += 1) {
        const r = Math.floor(i / 9);
        const c = i % 9;
        arr[i] = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    }
    return arr;
})();

export const ROW_UNITS = Array.from({ length: 9 }, (_, r) =>
    Array.from({ length: 9 }, (__, c) => r * 9 + c)
);

export const COL_UNITS = Array.from({ length: 9 }, (_, c) =>
    Array.from({ length: 9 }, (__, r) => r * 9 + c)
);

export const BOX_UNITS = Array.from({ length: 9 }, (_, b) => {
    const br = Math.floor(b / 3) * 3;
    const bc = (b % 3) * 3;
    const cells = [];
    for (let dr = 0; dr < 3; dr += 1) {
        for (let dc = 0; dc < 3; dc += 1) {
            cells.push((br + dr) * 9 + (bc + dc));
        }
    }
    return cells;
});

export const ALL_UNITS = [
    ...ROW_UNITS.map((cells, index) => ({ type: "row", index, cells, label: `Baris ${index + 1}` })),
    ...COL_UNITS.map((cells, index) => ({ type: "col", index, cells, label: `Kolom ${index + 1}` })),
    ...BOX_UNITS.map((cells, index) => ({ type: "box", index, cells, label: `Kotak ${index + 1}` }))
];

export const PEERS = Array.from({ length: 81 }, (_, idx) => {
    const r = ROW_OF[idx];
    const c = COL_OF[idx];
    const b = BOX_OF[idx];
    const set = new Set([...ROW_UNITS[r], ...COL_UNITS[c], ...BOX_UNITS[b]]);
    set.delete(idx);
    return Array.from(set);
});

const PEER_MATRIX = (() => {
    const matrix = new Uint8Array(81 * 81);
    for (let a = 0; a < 81; a += 1) {
        for (const b of PEERS[a]) {
            matrix[a * 81 + b] = 1;
        }
    }
    return matrix;
})();

export function arePeers(a, b) {
    if (a === b || a < 0 || a >= 81 || b < 0 || b >= 81) return false;
    return PEER_MATRIX[a * 81 + b] === 1;
}

export function maskToDigits(mask) {
    const digits = [];
    let m = mask & ALL_MASK;
    while (m) {
        const d = LOWBIT_DIGIT[m];
        digits.push(d);
        m &= ~BIT[d];
    }
    return digits;
}

export function digitsToMask(digits) {
    let mask = 0;
    for (const d of digits) {
        if (d >= 1 && d <= 9) {
            mask |= BIT[d];
        }
    }
    return mask;
}

export function cellCoord(idx) {
    return `R${ROW_OF[idx] + 1}C${COL_OF[idx] + 1}`;
}

export function formatCellIndonesian(idx) {
    return `Baris ${ROW_OF[idx] + 1}, Kolom ${COL_OF[idx] + 1} (${cellCoord(idx)})`;
}

export function hashSeed(input) {
    const str = String(input || "meteor-sudoku");
    let h = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

export function mulberry32(seed) {
    let a = seed >>> 0;
    return function nextRandom() {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function shuffleInPlace(arr, rng = Math.random) {
    for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
    }
    return arr;
}

export function parseGridString(raw) {
    if (typeof raw !== "string") return null;
    const compact = raw.replace(/[\s|,\-_+]/g, (ch) => (ch === "_" ? "." : ""));
    if (compact.length !== 81) return null;
    const grid = new Uint8Array(81);
    for (let i = 0; i < 81; i += 1) {
        const ch = compact[i];
        if (ch >= "1" && ch <= "9") {
            grid[i] = ch.charCodeAt(0) - 48;
        } else if (ch === "0" || ch === ".") {
            grid[i] = 0;
        } else {
            return null;
        }
    }
    return grid;
}

export function serializeGrid(board) {
    if (!board || board.length !== 81) return "";
    let out = "";
    for (let i = 0; i < 81; i += 1) {
        out += String(board[i] || 0);
    }
    return out;
}

export function countGivens(board) {
    let count = 0;
    for (let i = 0; i < 81; i += 1) {
        if (board[i] >= 1 && board[i] <= 9) count += 1;
    }
    return count;
}

export function findConflicts(board) {
    const conflicts = new Set();
    if (!board || board.length !== 81) return conflicts;
    for (let i = 0; i < 81; i += 1) {
        const val = board[i];
        if (!val) continue;
        for (const p of PEERS[i]) {
            if (board[p] === val) {
                conflicts.add(i);
                conflicts.add(p);
            }
        }
    }
    return conflicts;
}

export function computeCandidates(board) {
    const candidates = new Uint16Array(81);
    if (!board || board.length !== 81) return candidates;
    const rowUsed = new Uint16Array(9);
    const colUsed = new Uint16Array(9);
    const boxUsed = new Uint16Array(9);
    for (let i = 0; i < 81; i += 1) {
        const val = board[i];
        if (val >= 1 && val <= 9) {
            const bit = BIT[val];
            rowUsed[ROW_OF[i]] |= bit;
            colUsed[COL_OF[i]] |= bit;
            boxUsed[BOX_OF[i]] |= bit;
        }
    }
    for (let i = 0; i < 81; i += 1) {
        if (board[i] !== 0) {
            candidates[i] = 0;
            continue;
        }
        const used = rowUsed[ROW_OF[i]] | colUsed[COL_OF[i]] | boxUsed[BOX_OF[i]];
        candidates[i] = ALL_MASK & ~used;
    }
    return candidates;
}

export function isBoardSolved(board) {
    if (!board || board.length !== 81) return false;
    for (let i = 0; i < 81; i += 1) {
        if (board[i] < 1 || board[i] > 9) return false;
    }
    return findConflicts(board).size === 0;
}

export function formatClock(totalSec) {
    const safe = Math.max(0, Math.floor(Number(totalSec) || 0));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    const mm = String(mins).padStart(2, "0");
    const ss = String(secs).padStart(2, "0");
    if (hrs > 0) {
        return `${String(hrs).padStart(2, "0")}:${mm}:${ss}`;
    }
    return `${mm}:${ss}`;
}

export function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}
