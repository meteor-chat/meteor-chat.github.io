import {
    BIT,
    BOX_OF,
    BOX_UNITS,
    COL_OF,
    COL_UNITS,
    LOWBIT_DIGIT,
    POPCOUNT,
    ROW_OF,
    ROW_UNITS,
    arePeers,
    cellCoord,
    maskToDigits
} from "./sudoku-core.js";

function uniqueCells(cells) {
    return Array.from(new Set(cells));
}

export function mergeEliminations(items) {
    const map = new Map();
    for (const item of items) {
        if (!map.has(item.index)) {
            map.set(item.index, new Set());
        }
        const set = map.get(item.index);
        for (const d of item.digits) {
            set.add(d);
        }
    }
    return Array.from(map.entries()).map(([index, set]) => ({
        index,
        digits: Array.from(set).sort((a, b) => a - b)
    }));
}

export function formatElimSummary(eliminations) {
    return (
        eliminations
            .slice(0, 4)
            .map((e) => `hapus ${e.digits.join(", ")} dari ${cellCoord(e.index)}`)
            .join("; ") + (eliminations.length > 4 ? ` (+${eliminations.length - 4} sel)` : "")
    );
}

function axisUnits(isRow) {
    return isRow ? ROW_UNITS : COL_UNITS;
}

function perpUnits(isRow) {
    return isRow ? COL_UNITS : ROW_UNITS;
}

function axisIndexOf(isRow, cell) {
    return isRow ? ROW_OF[cell] : COL_OF[cell];
}

function perpIndexOf(isRow, cell) {
    return isRow ? COL_OF[cell] : ROW_OF[cell];
}

export function findXWing(board, cands) {
    for (let d = 1; d <= 9; d += 1) {
        const bit = BIT[d];
        for (const isRow of [true, false]) {
            const lines = axisUnits(isRow);
            const perps = perpUnits(isRow);
            const pairs = [];
            for (let a = 0; a < 9; a += 1) {
                const spots = lines[a].filter((idx) => board[idx] === 0 && (cands[idx] & bit));
                if (spots.length === 2) {
                    pairs.push({
                        axis: a,
                        p1: perpIndexOf(isRow, spots[0]),
                        p2: perpIndexOf(isRow, spots[1]),
                        cells: spots
                    });
                }
            }
            for (let i = 0; i < pairs.length; i += 1) {
                for (let j = i + 1; j < pairs.length; j += 1) {
                    const first = pairs[i];
                    const second = pairs[j];
                    if (first.p1 !== second.p1 || first.p2 !== second.p2) continue;
                    const elim = [];
                    for (const perpIdx of [first.p1, first.p2]) {
                        for (const cell of perps[perpIdx]) {
                            const ax = axisIndexOf(isRow, cell);
                            if (ax !== first.axis && ax !== second.axis && board[cell] === 0 && (cands[cell] & bit)) {
                                elim.push({ index: cell, digits: [d] });
                            }
                        }
                    }
                    if (elim.length > 0) {
                        const corners = [...first.cells, ...second.cells];
                        const region = uniqueCells([
                            ...lines[first.axis],
                            ...lines[second.axis],
                            ...perps[first.p1],
                            ...perps[first.p2]
                        ]);
                        const merged = mergeEliminations(elim);
                        const axisWord = isRow ? "baris" : "kolom";
                        const perpWord = isRow ? "kolom" : "baris";
                        const aLabel = isRow ? "Baris" : "Kolom";
                        const pLabel = isRow ? "Kolom" : "Baris";
                        return {
                            techniqueId: "x_wing",
                            name: "X-Wing",
                            tier: "Ahli",
                            kind: "eliminate",
                            digit: d,
                            placements: [],
                            eliminations: merged,
                            focusCells: corners,
                            regionCells: region,
                            stages: [
                                `Tahap 1 - X-Wing: Cari dua ${axisWord} di mana satu angka hanya memiliki tepat dua kandidat pada dua ${perpWord} yang sama membentuk persegi panjang.`,
                                `Tahap 2 - Sorot empat sudut ${corners.map(cellCoord).join(", ")}: Angka ${d} di ${aLabel} ${first.axis + 1} dan ${aLabel} ${second.axis + 1} terkunci di ${pLabel} ${first.p1 + 1} dan ${first.p2 + 1}.`,
                                `Tahap 3 - Kesimpulan: ${pLabel} ${first.p1 + 1} dan ${first.p2 + 1} sudah terpenuhi oleh X-Wing ini, sehingga ${formatElimSummary(merged)}.`
                            ]
                        };
                    }
                }
            }
        }
    }
    return null;
}

export function findSkyscraper(board, cands) {
    for (let d = 1; d <= 9; d += 1) {
        const bit = BIT[d];
        for (const isRow of [true, false]) {
            const lines = axisUnits(isRow);
            const perps = perpUnits(isRow);
            const pairs = [];
            for (let a = 0; a < 9; a += 1) {
                const cells = lines[a].filter((idx) => board[idx] === 0 && (cands[idx] & bit));
                if (cells.length === 2) pairs.push(cells);
            }
            for (let i = 0; i < pairs.length; i += 1) {
                for (let j = i + 1; j < pairs.length; j += 1) {
                    const p1 = pairs[i];
                    const p2 = pairs[j];
                    const combos = [
                        [p1[0], p1[1], p2[0], p2[1]],
                        [p1[0], p1[1], p2[1], p2[0]],
                        [p1[1], p1[0], p2[0], p2[1]],
                        [p1[1], p1[0], p2[1], p2[0]]
                    ];
                    for (const [b1, t1, b2, t2] of combos) {
                        if (perpIndexOf(isRow, b1) !== perpIndexOf(isRow, b2)) continue;
                        if (perpIndexOf(isRow, t1) === perpIndexOf(isRow, t2)) continue;
                        const elim = [];
                        for (let x = 0; x < 81; x += 1) {
                            if (x === b1 || x === b2 || x === t1 || x === t2) continue;
                            if (board[x] === 0 && (cands[x] & bit) && arePeers(x, t1) && arePeers(x, t2)) {
                                elim.push({ index: x, digits: [d] });
                            }
                        }
                        if (elim.length > 0) {
                            const merged = mergeEliminations(elim);
                            const axisWord = isRow ? "baris" : "kolom";
                            const perpWord = isRow ? "kolom" : "baris";
                            return {
                                techniqueId: "skyscraper",
                                name: "Skyscraper",
                                tier: "Ahli",
                                kind: "eliminate",
                                digit: d,
                                placements: [],
                                eliminations: merged,
                                focusCells: [b1, t1, b2, t2],
                                regionCells: uniqueCells([
                                    ...lines[axisIndexOf(isRow, b1)],
                                    ...lines[axisIndexOf(isRow, b2)],
                                    ...perps[perpIndexOf(isRow, b1)]
                                ]),
                                stages: [
                                    `Tahap 1 - Skyscraper: Dua ${axisWord} dengan masing-masing dua kandidat sejajar di satu ${perpWord} dasar memaksa salah satu dari dua ujung atapnya berisi angka tersebut.`,
                                    `Tahap 2 - Sorot dasar ${cellCoord(b1)}-${cellCoord(b2)} dan puncak ${cellCoord(t1)} serta ${cellCoord(t2)} untuk angka ${d}.`,
                                    `Tahap 3 - Kesimpulan: Setidaknya satu puncak (${cellCoord(t1)} atau ${cellCoord(t2)}) bernilai ${d}, jadi sel yang melihat keduanya gugur: ${formatElimSummary(merged)}.`
                                ]
                            };
                        }
                    }
                }
            }
        }
    }
    return null;
}

export function findTwoStringKite(board, cands) {
    for (let d = 1; d <= 9; d += 1) {
        const bit = BIT[d];
        const rowPairs = [];
        const colPairs = [];
        for (let idx = 0; idx < 9; idx += 1) {
            const rc = ROW_UNITS[idx].filter((cell) => board[cell] === 0 && (cands[cell] & bit));
            if (rc.length === 2) rowPairs.push(rc);
            const cc = COL_UNITS[idx].filter((cell) => board[cell] === 0 && (cands[cell] & bit));
            if (cc.length === 2) colPairs.push(cc);
        }

        for (const [rA, rB] of rowPairs) {
            for (const [cA, cB] of colPairs) {
                const pairings = [
                    [rA, rB, cA, cB],
                    [rA, rB, cB, cA],
                    [rB, rA, cA, cB],
                    [rB, rA, cB, cA]
                ];
                for (const [inR, tipR, inC, tipC] of pairings) {
                    if (new Set([inR, tipR, inC, tipC]).size !== 4) continue;
                    if (BOX_OF[inR] !== BOX_OF[inC]) continue;
                    const elim = [];
                    for (let x = 0; x < 81; x += 1) {
                        if (x === inR || x === tipR || x === inC || x === tipC) continue;
                        if (board[x] === 0 && (cands[x] & bit) && arePeers(x, tipR) && arePeers(x, tipC)) {
                            elim.push({ index: x, digits: [d] });
                        }
                    }
                    if (elim.length > 0) {
                        const merged = mergeEliminations(elim);
                        return {
                            techniqueId: "two_string_kite",
                            name: "Two-String Kite",
                            tier: "Ahli",
                            kind: "eliminate",
                            digit: d,
                            placements: [],
                            eliminations: merged,
                            focusCells: [inR, tipR, inC, tipC],
                            regionCells: uniqueCells([
                                ...BOX_UNITS[BOX_OF[inR]],
                                ...ROW_UNITS[ROW_OF[tipR]],
                                ...COL_UNITS[COL_OF[tipC]]
                            ]),
                            stages: [
                                "Tahap 1 - Two-String Kite: Hubungkan satu pasangan baris dan satu pasangan kolom melalui kotak yang sama untuk mengeliminasi kandidat pada sel yang melihat kedua ujung ekor.",
                                `Tahap 2 - Sorot kotak penghubung ${cellCoord(inR)}-${cellCoord(inC)} serta kedua ujung ${cellCoord(tipR)} dan ${cellCoord(tipC)} untuk angka ${d}.`,
                                `Tahap 3 - Kesimpulan: Minimal salah satu dari ${cellCoord(tipR)} atau ${cellCoord(tipC)} bernilai ${d}, sehingga ${formatElimSummary(merged)}.`
                            ]
                        };
                    }
                }
            }
        }
    }
    return null;
}

export function findYWing(board, cands) {
    const bivalues = [];
    for (let i = 0; i < 81; i += 1) {
        if (board[i] === 0 && POPCOUNT[cands[i]] === 2) {
            bivalues.push(i);
        }
    }

    for (const pivot of bivalues) {
        const pMask = cands[pivot];
        const [xDigit, yDigit] = maskToDigits(pMask);
        const xBit = BIT[xDigit];
        const yBit = BIT[yDigit];

        const xWings = [];
        const yWings = [];

        for (const cand of bivalues) {
            if (cand === pivot || !arePeers(pivot, cand)) continue;
            const m = cands[cand];
            if ((m & pMask) === xBit) xWings.push(cand);
            else if ((m & pMask) === yBit) yWings.push(cand);
        }

        for (const w1 of xWings) {
            const zBit = cands[w1] & ~xBit;
            for (const w2 of yWings) {
                if ((cands[w2] & ~yBit) !== zBit) continue;
                const zDigit = LOWBIT_DIGIT[zBit];
                const elim = [];
                for (let target = 0; target < 81; target += 1) {
                    if (target === pivot || target === w1 || target === w2) continue;
                    if (board[target] === 0 && (cands[target] & zBit) && arePeers(target, w1) && arePeers(target, w2)) {
                        elim.push({ index: target, digits: [zDigit] });
                    }
                }
                if (elim.length > 0) {
                    const merged = mergeEliminations(elim);
                    return {
                        techniqueId: "y_wing",
                        name: "Y-Wing (XY-Wing)",
                        tier: "Master",
                        kind: "eliminate",
                        digit: zDigit,
                        placements: [],
                        eliminations: merged,
                        focusCells: [pivot, w1, w2],
                        regionCells: uniqueCells([pivot, w1, w2, ...merged.map((e) => e.index)]),
                        stages: [
                            "Tahap 1 - Y-Wing (XY-Wing): Sebuah sel poros {X, Y} melihat dua sel sayap {X, Z} dan {Y, Z}; apa pun isi porosnya, salah satu sayap pasti bernilai Z.",
                            `Tahap 2 - Sorot poros ${cellCoord(pivot)} {${xDigit},${yDigit}} dan sayap ${cellCoord(w1)} {${xDigit},${zDigit}} serta ${cellCoord(w2)} {${yDigit},${zDigit}}.`,
                            `Tahap 3 - Kesimpulan: Angka ${zDigit} pasti berada di ${cellCoord(w1)} atau ${cellCoord(w2)}, sehingga ${formatElimSummary(merged)}.`
                        ]
                    };
                }
            }
        }
    }
    return null;
}

export function findSwordfish(board, cands) {
    for (let d = 1; d <= 9; d += 1) {
        const bit = BIT[d];
        for (const isRow of [true, false]) {
            const lines = axisUnits(isRow);
            const perps = perpUnits(isRow);
            const lineData = [];
            for (let a = 0; a < 9; a += 1) {
                let perpMask = 0;
                for (const cell of lines[a]) {
                    if (board[cell] === 0 && (cands[cell] & bit)) {
                        perpMask |= 1 << perpIndexOf(isRow, cell);
                    }
                }
                const pc = POPCOUNT[perpMask];
                if (pc === 2 || pc === 3) {
                    lineData.push({ axis: a, mask: perpMask });
                }
            }

            for (let i = 0; i < lineData.length; i += 1) {
                for (let j = i + 1; j < lineData.length; j += 1) {
                    for (let k = j + 1; k < lineData.length; k += 1) {
                        const a = lineData[i];
                        const b = lineData[j];
                        const c = lineData[k];
                        const perpUnion = a.mask | b.mask | c.mask;
                        if (POPCOUNT[perpUnion] !== 3) continue;

                        const elim = [];
                        const focus = [];
                        const targetPerps = [];
                        for (let p = 0; p < 9; p += 1) {
                            if (!(perpUnion & (1 << p))) continue;
                            targetPerps.push(p);
                            for (const cell of perps[p]) {
                                const ax = axisIndexOf(isRow, cell);
                                if (board[cell] !== 0 || !(cands[cell] & bit)) continue;
                                if (ax === a.axis || ax === b.axis || ax === c.axis) {
                                    focus.push(cell);
                                } else {
                                    elim.push({ index: cell, digits: [d] });
                                }
                            }
                        }

                        if (elim.length > 0) {
                            const merged = mergeEliminations(elim);
                            const axisWord = isRow ? "baris" : "kolom";
                            const perpWord = isRow ? "kolom" : "baris";
                            const aLabel = isRow ? "Baris" : "Kolom";
                            const pLabel = isRow ? "Kolom" : "Baris";
                            return {
                                techniqueId: "swordfish",
                                name: "Swordfish",
                                tier: "Master",
                                kind: "eliminate",
                                digit: d,
                                placements: [],
                                eliminations: merged,
                                focusCells: focus,
                                regionCells: uniqueCells([
                                    ...lines[a.axis],
                                    ...lines[b.axis],
                                    ...lines[c.axis],
                                    ...perps[targetPerps[0]],
                                    ...perps[targetPerps[1]],
                                    ...perps[targetPerps[2]]
                                ]),
                                stages: [
                                    `Tahap 1 - Swordfish: Tiga ${axisWord} yang seluruh kandidat suatu angka hanya jatuh pada maksimal tiga ${perpWord} yang sama mengunci angka itu di tiga ${perpWord} tersebut.`,
                                    `Tahap 2 - Sorot ${aLabel} ${a.axis + 1}, ${b.axis + 1}, ${c.axis + 1} pada ${pLabel} ${targetPerps.map((v) => v + 1).join(", ")} untuk angka ${d}.`,
                                    `Tahap 3 - Kesimpulan: Angka ${d} terkunci pada perpotongan ini, sehingga ${formatElimSummary(merged)}.`
                                ]
                            };
                        }
                    }
                }
            }
        }
    }
    return null;
}
