import {
    ALL_UNITS,
    BIT,
    BOX_OF,
    BOX_UNITS,
    COL_OF,
    COL_UNITS,
    LOWBIT_DIGIT,
    PEERS,
    POPCOUNT,
    ROW_OF,
    ROW_UNITS,
    cellCoord,
    computeCandidates,
    countGivens,
    findConflicts,
    formatCellIndonesian,
    isBoardSolved,
    maskToDigits
} from "./sudoku-core.js";
import {
    findSkyscraper,
    findSwordfish,
    findTwoStringKite,
    findXWing,
    findYWing,
    formatElimSummary,
    mergeEliminations
} from "./sudoku-techniques-advanced.js";

export const TECHNIQUE_META = Object.freeze({
    conflict_fix: { id: "conflict_fix", name: "Periksa Konflik", tier: "Dasar", rank: 0, score: 0 },
    wrong_entry: { id: "wrong_entry", name: "Koreksi Angka", tier: "Dasar", rank: 0, score: 0 },
    naked_single: { id: "naked_single", name: "Naked Single", tier: "Mudah", rank: 1, score: 1 },
    hidden_single: { id: "hidden_single", name: "Hidden Single", tier: "Mudah", rank: 2, score: 2 },
    pointing: { id: "pointing", name: "Locked Candidates (Pointing)", tier: "Sedang", rank: 3, score: 4 },
    claiming: { id: "claiming", name: "Locked Candidates (Claiming)", tier: "Sedang", rank: 4, score: 5 },
    naked_pair: { id: "naked_pair", name: "Naked Pair", tier: "Sulit", rank: 5, score: 8 },
    hidden_pair: { id: "hidden_pair", name: "Hidden Pair", tier: "Sulit", rank: 6, score: 10 },
    naked_triple: { id: "naked_triple", name: "Naked Triple", tier: "Sulit", rank: 7, score: 12 },
    hidden_triple: { id: "hidden_triple", name: "Hidden Triple", tier: "Sulit", rank: 8, score: 14 },
    x_wing: { id: "x_wing", name: "X-Wing", tier: "Ahli", rank: 9, score: 20 },
    skyscraper: { id: "skyscraper", name: "Skyscraper", tier: "Ahli", rank: 10, score: 24 },
    two_string_kite: { id: "two_string_kite", name: "Two-String Kite", tier: "Ahli", rank: 10, score: 24 },
    y_wing: { id: "y_wing", name: "Y-Wing (XY-Wing)", tier: "Master", rank: 11, score: 32 },
    swordfish: { id: "swordfish", name: "Swordfish", tier: "Master", rank: 11, score: 34 },
    guided_cell: { id: "guided_cell", name: "Deduksi Lanjutan", tier: "Master", rank: 12, score: 40 }
});

function uniqueCells(cells) {
    return Array.from(new Set(cells));
}

function findNakedSingle(board, cands) {
    for (let i = 0; i < 81; i += 1) {
        if (board[i] !== 0) continue;
        const m = cands[i];
        if (POPCOUNT[m] === 1) {
            const d = LOWBIT_DIGIT[m];
            const region = uniqueCells([
                ...ROW_UNITS[ROW_OF[i]],
                ...COL_UNITS[COL_OF[i]],
                ...BOX_UNITS[BOX_OF[i]]
            ]);
            return {
                techniqueId: "naked_single",
                name: TECHNIQUE_META.naked_single.name,
                tier: TECHNIQUE_META.naked_single.tier,
                kind: "place",
                digit: d,
                placements: [{ index: i, digit: d }],
                eliminations: [],
                focusCells: [i],
                regionCells: region,
                stages: [
                    "Tahap 1 - Naked Single: Cari satu sel kosong yang hanya memiliki tepat satu kandidat angka tersisa setelah melihat baris, kolom, dan kotaknya.",
                    `Tahap 2 - Fokus ke ${formatCellIndonesian(i)}: Semua angka lain sudah dipakai di baris, kolom, atau kotak yang menyentuh sel ini.`,
                    `Tahap 3 - Kesimpulan: Satu-satunya angka yang valid di ${cellCoord(i)} adalah ${d}.`
                ]
            };
        }
    }
    return null;
}

function findHiddenSingle(board, cands) {
    for (const unit of ALL_UNITS) {
        for (let d = 1; d <= 9; d += 1) {
            const bit = BIT[d];
            const spots = [];
            for (const idx of unit.cells) {
                if (board[idx] === 0 && (cands[idx] & bit)) {
                    spots.push(idx);
                }
            }
            if (spots.length === 1) {
                const target = spots[0];
                return {
                    techniqueId: "hidden_single",
                    name: TECHNIQUE_META.hidden_single.name,
                    tier: TECHNIQUE_META.hidden_single.tier,
                    kind: "place",
                    digit: d,
                    placements: [{ index: target, digit: d }],
                    eliminations: [],
                    focusCells: [target],
                    regionCells: [...unit.cells],
                    stages: [
                        `Tahap 1 - Hidden Single: Periksa ${unit.label} untuk mencari angka yang hanya dapat ditempatkan di satu posisi saja.`,
                        `Tahap 2 - Sorot ${unit.label}: Angka ${d} hanya memiliki satu sel yang masih terbuka di ${formatCellIndonesian(target)}.`,
                        `Tahap 3 - Kesimpulan: Karena angka ${d} wajib muncul di ${unit.label}, letakkan ${d} di ${cellCoord(target)}.`
                    ]
                };
            }
        }
    }
    return null;
}

function findPointing(board, cands) {
    for (let b = 0; b < 9; b += 1) {
        const boxCells = BOX_UNITS[b];
        for (let d = 1; d <= 9; d += 1) {
            const bit = BIT[d];
            const spots = boxCells.filter((idx) => board[idx] === 0 && (cands[idx] & bit));
            if (spots.length < 2) continue;

            for (const isRow of [true, false]) {
                const lineVal = isRow ? ROW_OF[spots[0]] : COL_OF[spots[0]];
                const sameLine = spots.every((idx) => (isRow ? ROW_OF[idx] : COL_OF[idx]) === lineVal);
                if (!sameLine) continue;

                const lineCells = isRow ? ROW_UNITS[lineVal] : COL_UNITS[lineVal];
                const elim = [];
                for (const idx of lineCells) {
                    if (BOX_OF[idx] !== b && board[idx] === 0 && (cands[idx] & bit)) {
                        elim.push({ index: idx, digits: [d] });
                    }
                }
                if (elim.length > 0) {
                    const merged = mergeEliminations(elim);
                    const lineWord = isRow ? "baris" : "kolom";
                    const lineLabel = isRow ? `Baris ${lineVal + 1}` : `Kolom ${lineVal + 1}`;
                    return {
                        techniqueId: "pointing",
                        name: TECHNIQUE_META.pointing.name,
                        tier: TECHNIQUE_META.pointing.tier,
                        kind: "eliminate",
                        digit: d,
                        placements: [],
                        eliminations: merged,
                        focusCells: spots,
                        regionCells: uniqueCells([...boxCells, ...lineCells]),
                        stages: [
                            `Tahap 1 - Locked Candidates (Pointing): Ketika seluruh kandidat suatu angka di dalam satu kotak sejajar pada satu ${lineWord}, kandidat itu di luar kotak dapat dihapus.`,
                            `Tahap 2 - Sorot Kotak ${b + 1} dan ${lineLabel}: Di Kotak ${b + 1}, semua kandidat angka ${d} (${spots.map(cellCoord).join(", ")}) berada di ${lineLabel}.`,
                            `Tahap 3 - Kesimpulan: Karena ${d} pasti jatuh di Kotak ${b + 1} pada ${lineWord} ini, ${formatElimSummary(merged)}.`
                        ]
                    };
                }
            }
        }
    }
    return null;
}

function findClaiming(board, cands) {
    const lineUnits = ALL_UNITS.filter((u) => u.type === "row" || u.type === "col");
    for (const unit of lineUnits) {
        for (let d = 1; d <= 9; d += 1) {
            const bit = BIT[d];
            const spots = unit.cells.filter((idx) => board[idx] === 0 && (cands[idx] & bit));
            if (spots.length < 2) continue;
            const b0 = BOX_OF[spots[0]];
            if (!spots.every((idx) => BOX_OF[idx] === b0)) continue;

            const elim = [];
            for (const idx of BOX_UNITS[b0]) {
                const sameLine = unit.type === "row" ? ROW_OF[idx] === unit.index : COL_OF[idx] === unit.index;
                if (!sameLine && board[idx] === 0 && (cands[idx] & bit)) {
                    elim.push({ index: idx, digits: [d] });
                }
            }
            if (elim.length > 0) {
                const merged = mergeEliminations(elim);
                return {
                    techniqueId: "claiming",
                    name: TECHNIQUE_META.claiming.name,
                    tier: TECHNIQUE_META.claiming.tier,
                    kind: "eliminate",
                    digit: d,
                    placements: [],
                    eliminations: merged,
                    focusCells: spots,
                    regionCells: uniqueCells([...unit.cells, ...BOX_UNITS[b0]]),
                    stages: [
                        "Tahap 1 - Locked Candidates (Claiming): Jika seluruh kandidat suatu angka dalam satu baris atau kolom berada di dalam satu kotak yang sama, kotak itu mengklaim angka tersebut.",
                        `Tahap 2 - Sorot ${unit.label} dan Kotak ${b0 + 1}: Kandidat angka ${d} di ${unit.label} hanya ada di ${spots.map(cellCoord).join(", ")}, semuanya di Kotak ${b0 + 1}.`,
                        `Tahap 3 - Kesimpulan: Karena ${d} milik ${unit.label} di Kotak ${b0 + 1}, ${formatElimSummary(merged)}.`
                    ]
                };
            }
        }
    }
    return null;
}

function findNakedPair(board, cands) {
    for (const unit of ALL_UNITS) {
        const twoCells = unit.cells.filter((idx) => board[idx] === 0 && POPCOUNT[cands[idx]] === 2);
        for (let i = 0; i < twoCells.length; i += 1) {
            for (let j = i + 1; j < twoCells.length; j += 1) {
                const a = twoCells[i];
                const b = twoCells[j];
                if (cands[a] !== cands[b]) continue;
                const mask = cands[a];
                const digits = maskToDigits(mask);
                const elim = [];
                for (const idx of unit.cells) {
                    if (idx === a || idx === b || board[idx] !== 0) continue;
                    const overlap = cands[idx] & mask;
                    if (overlap) elim.push({ index: idx, digits: maskToDigits(overlap) });
                }
                if (elim.length > 0) {
                    const merged = mergeEliminations(elim);
                    return {
                        techniqueId: "naked_pair",
                        name: TECHNIQUE_META.naked_pair.name,
                        tier: TECHNIQUE_META.naked_pair.tier,
                        kind: "eliminate",
                        digit: digits[0],
                        placements: [],
                        eliminations: merged,
                        focusCells: [a, b],
                        regionCells: [...unit.cells],
                        stages: [
                            "Tahap 1 - Naked Pair: Dua sel dalam satu unit yang hanya memiliki pasangan dua kandidat identik mengunci kedua angka tersebut.",
                            `Tahap 2 - Sorot ${cellCoord(a)} dan ${cellCoord(b)} di ${unit.label}: Kedua sel tepat memiliki kandidat {${digits.join(", ")}}.`,
                            `Tahap 3 - Kesimpulan: Sel lain di ${unit.label} tidak boleh memakai ${digits.join(" atau ")}, maka ${formatElimSummary(merged)}.`
                        ]
                    };
                }
            }
        }
    }
    return null;
}

function findHiddenPair(board, cands) {
    for (const unit of ALL_UNITS) {
        const spotsByDigit = new Map();
        for (let d = 1; d <= 9; d += 1) {
            const bit = BIT[d];
            const spots = unit.cells.filter((idx) => board[idx] === 0 && (cands[idx] & bit));
            if (spots.length === 2) spotsByDigit.set(d, spots);
        }
        const digits = Array.from(spotsByDigit.keys());
        for (let i = 0; i < digits.length; i += 1) {
            for (let j = i + 1; j < digits.length; j += 1) {
                const d1 = digits[i];
                const d2 = digits[j];
                const s1 = spotsByDigit.get(d1);
                const s2 = spotsByDigit.get(d2);
                if (s1[0] !== s2[0] || s1[1] !== s2[1]) continue;
                const keepMask = BIT[d1] | BIT[d2];
                const elim = [];
                for (const idx of s1) {
                    const extra = cands[idx] & ~keepMask;
                    if (extra) elim.push({ index: idx, digits: maskToDigits(extra) });
                }
                if (elim.length > 0) {
                    const merged = mergeEliminations(elim);
                    return {
                        techniqueId: "hidden_pair",
                        name: TECHNIQUE_META.hidden_pair.name,
                        tier: TECHNIQUE_META.hidden_pair.tier,
                        kind: "eliminate",
                        digit: d1,
                        placements: [],
                        eliminations: merged,
                        focusCells: [...s1],
                        regionCells: [...unit.cells],
                        stages: [
                            "Tahap 1 - Hidden Pair: Jika dua angka di dalam satu unit hanya muncul pada dua sel yang sama, kandidat lain di kedua sel itu bisa dihapus.",
                            `Tahap 2 - Sorot ${cellCoord(s1[0])} dan ${cellCoord(s1[1])} di ${unit.label}: Angka ${d1} dan ${d2} hanya bisa berada di dua sel ini.`,
                            `Tahap 3 - Kesimpulan: Kunci kedua sel ke {${d1}, ${d2}} lalu ${formatElimSummary(merged)}.`
                        ]
                    };
                }
            }
        }
    }
    return null;
}

function findNakedTriple(board, cands) {
    for (const unit of ALL_UNITS) {
        const pool = unit.cells.filter((idx) => {
            const pc = POPCOUNT[cands[idx]];
            return board[idx] === 0 && pc >= 2 && pc <= 3;
        });
        for (let i = 0; i < pool.length; i += 1) {
            for (let j = i + 1; j < pool.length; j += 1) {
                for (let k = j + 1; k < pool.length; k += 1) {
                    const a = pool[i];
                    const b = pool[j];
                    const c = pool[k];
                    const unionMask = cands[a] | cands[b] | cands[c];
                    if (POPCOUNT[unionMask] !== 3) continue;
                    const elim = [];
                    for (const idx of unit.cells) {
                        if (idx === a || idx === b || idx === c || board[idx] !== 0) continue;
                        const overlap = cands[idx] & unionMask;
                        if (overlap) elim.push({ index: idx, digits: maskToDigits(overlap) });
                    }
                    if (elim.length > 0) {
                        const digits = maskToDigits(unionMask);
                        const merged = mergeEliminations(elim);
                        return {
                            techniqueId: "naked_triple",
                            name: TECHNIQUE_META.naked_triple.name,
                            tier: TECHNIQUE_META.naked_triple.tier,
                            kind: "eliminate",
                            digit: digits[0],
                            placements: [],
                            eliminations: merged,
                            focusCells: [a, b, c],
                            regionCells: [...unit.cells],
                            stages: [
                                "Tahap 1 - Naked Triple: Tiga sel dalam satu unit yang total gabungannya hanya memuat tiga kandidat akan mengunci ketiga angka itu.",
                                `Tahap 2 - Sorot ${cellCoord(a)}, ${cellCoord(b)}, dan ${cellCoord(c)} di ${unit.label}: Ketiga sel berbagi tepat kandidat {${digits.join(", ")}}.`,
                                `Tahap 3 - Kesimpulan: Angka {${digits.join(", ")}} terkunci pada tiga sel ini, sehingga ${formatElimSummary(merged)}.`
                            ]
                        };
                    }
                }
            }
        }
    }
    return null;
}

function findHiddenTriple(board, cands) {
    for (const unit of ALL_UNITS) {
        const digitPos = [];
        for (let d = 1; d <= 9; d += 1) {
            const bit = BIT[d];
            let posMask = 0;
            for (let p = 0; p < 9; p += 1) {
                const idx = unit.cells[p];
                if (board[idx] === 0 && (cands[idx] & bit)) posMask |= 1 << p;
            }
            const pc = POPCOUNT[posMask];
            if (pc === 2 || pc === 3) digitPos.push({ d, posMask });
        }
        for (let i = 0; i < digitPos.length; i += 1) {
            for (let j = i + 1; j < digitPos.length; j += 1) {
                for (let k = j + 1; k < digitPos.length; k += 1) {
                    const a = digitPos[i];
                    const b = digitPos[j];
                    const c = digitPos[k];
                    const unionPos = a.posMask | b.posMask | c.posMask;
                    if (POPCOUNT[unionPos] !== 3) continue;
                    const keepMask = BIT[a.d] | BIT[b.d] | BIT[c.d];
                    const tripleCells = [];
                    const elim = [];
                    for (let p = 0; p < 9; p += 1) {
                        if (!(unionPos & (1 << p))) continue;
                        const idx = unit.cells[p];
                        tripleCells.push(idx);
                        const extra = cands[idx] & ~keepMask;
                        if (extra) elim.push({ index: idx, digits: maskToDigits(extra) });
                    }
                    if (elim.length > 0) {
                        const merged = mergeEliminations(elim);
                        return {
                            techniqueId: "hidden_triple",
                            name: TECHNIQUE_META.hidden_triple.name,
                            tier: TECHNIQUE_META.hidden_triple.tier,
                            kind: "eliminate",
                            digit: a.d,
                            placements: [],
                            eliminations: merged,
                            focusCells: tripleCells,
                            regionCells: [...unit.cells],
                            stages: [
                                "Tahap 1 - Hidden Triple: Jika tiga angka dalam satu unit hanya tersebar pada tepat tiga sel, semua kandidat lain di tiga sel tersebut dapat dihapus.",
                                `Tahap 2 - Sorot ${tripleCells.map(cellCoord).join(", ")} di ${unit.label}: Angka ${a.d}, ${b.d}, dan ${c.d} hanya muncul di tiga sel ini.`,
                                `Tahap 3 - Kesimpulan: Pertahankan {${a.d}, ${b.d}, ${c.d}} pada sel fokus dan ${formatElimSummary(merged)}.`
                            ]
                        };
                    }
                }
            }
        }
    }
    return null;
}

const ORDERED_TECHNIQUES = [
    findNakedSingle,
    findHiddenSingle,
    findPointing,
    findClaiming,
    findNakedPair,
    findHiddenPair,
    findNakedTriple,
    findHiddenTriple,
    findXWing,
    findSkyscraper,
    findTwoStringKite,
    findYWing,
    findSwordfish
];

export function findNextLogicalStep(board, candidates = null, solution = null) {
    const conflicts = findConflicts(board);
    if (conflicts.size > 0) {
        const list = Array.from(conflicts).sort((a, b) => a - b);
        return {
            techniqueId: "conflict_fix",
            name: TECHNIQUE_META.conflict_fix.name,
            tier: TECHNIQUE_META.conflict_fix.tier,
            kind: "fix",
            digit: board[list[0]],
            placements: [],
            eliminations: [],
            focusCells: list,
            regionCells: [],
            stages: [
                "Tahap 1 - Konflik Terdeteksi: Ada angka yang muncul lebih dari sekali pada baris, kolom, atau kotak yang sama.",
                `Tahap 2 - Sorot sel bermasalah: Periksa ${list.slice(0, 4).map(cellCoord).join(", ")}.`,
                "Tahap 3 - Kesimpulan: Perbaiki atau hapus angka isian yang berbenturan sebelum melanjutkan deduksi."
            ]
        };
    }

    if (solution) {
        const wrong = [];
        for (let i = 0; i < 81; i += 1) {
            if (board[i] !== 0 && board[i] !== solution[i]) wrong.push(i);
        }
        if (wrong.length > 0) {
            const firstWrong = wrong[0];
            return {
                techniqueId: "wrong_entry",
                name: TECHNIQUE_META.wrong_entry.name,
                tier: TECHNIQUE_META.wrong_entry.tier,
                kind: "fix",
                digit: board[firstWrong],
                placements: [],
                eliminations: [],
                focusCells: wrong,
                regionCells: [],
                stages: [
                    "Tahap 1 - Ketidakcocokan Solusi: Meskipun belum terlihat bentrok langsung, ada angka isian yang tidak sesuai dengan solusi unik papan ini.",
                    `Tahap 2 - Periksa sel ${wrong.slice(0, 3).map(cellCoord).join(", ")}: Hapus atau evaluasi ulang nilai yang dimasukkan.`,
                    `Tahap 3 - Kesimpulan: Mengosongkan ${cellCoord(firstWrong)} akan mengembalikan jalur deduksi yang valid.`
                ]
            };
        }
    }

    const activeCands = candidates ? Uint16Array.from(candidates) : computeCandidates(board);
    for (let i = 0; i < 81; i += 1) {
        if (board[i] !== 0) activeCands[i] = 0;
    }

    for (const detector of ORDERED_TECHNIQUES) {
        const step = detector(board, activeCands);
        if (step) return step;
    }

    if (solution) {
        let bestIdx = -1;
        let bestCount = 10;
        for (let i = 0; i < 81; i += 1) {
            if (board[i] === 0 && solution[i] >= 1) {
                const pc = POPCOUNT[activeCands[i]] || 9;
                if (pc < bestCount) {
                    bestCount = pc;
                    bestIdx = i;
                }
            }
        }
        if (bestIdx !== -1) {
            const d = solution[bestIdx];
            return {
                techniqueId: "guided_cell",
                name: TECHNIQUE_META.guided_cell.name,
                tier: TECHNIQUE_META.guided_cell.tier,
                kind: "place",
                digit: d,
                placements: [{ index: bestIdx, digit: d }],
                eliminations: [],
                focusCells: [bestIdx],
                regionCells: [],
                stages: [
                    "Tahap 1 - Deduksi Lanjutan: Posisi ini memerlukan rantai forcing/AIC di luar 11 teknik dasar.",
                    `Tahap 2 - Fokus ke ${formatCellIndonesian(bestIdx)} sebagai titik pembuka berikutnya.`,
                    `Tahap 3 - Kesimpulan: Nilai yang benar untuk ${cellCoord(bestIdx)} adalah ${d}.`
                ]
            };
        }
    }

    return null;
}

export function gradePuzzle(board) {
    const simBoard = Uint8Array.from(board);
    const simCands = computeCandidates(simBoard);
    const techniqueCounts = {};
    let maxRank = 0;
    let maxTechniqueId = "naked_single";
    let score = 0;

    for (let guard = 0; guard < 600; guard += 1) {
        if (isBoardSolved(simBoard)) break;
        const step = findNextLogicalStep(simBoard, simCands, null);
        if (!step) break;

        techniqueCounts[step.techniqueId] = (techniqueCounts[step.techniqueId] || 0) + 1;
        const meta = TECHNIQUE_META[step.techniqueId];
        if (meta) {
            score += meta.score;
            if (meta.rank > maxRank) {
                maxRank = meta.rank;
                maxTechniqueId = step.techniqueId;
            }
        }

        if (step.kind === "place") {
            for (const p of step.placements) {
                simBoard[p.index] = p.digit;
                simCands[p.index] = 0;
                const bit = BIT[p.digit];
                for (const peer of PEERS[p.index]) simCands[peer] &= ~bit;
            }
        } else if (step.kind === "eliminate") {
            for (const e of step.eliminations) {
                for (const d of e.digits) simCands[e.index] &= ~BIT[d];
            }
        }
    }

    const initialClues = countGivens(board);
    const solvableByHuman = isBoardSolved(simBoard);
    let difficulty = "mudah";
    if (!solvableByHuman || maxRank >= 11) {
        difficulty = "master";
    } else if (maxRank >= 9) {
        difficulty = "ahli";
    } else if (maxRank >= 5) {
        difficulty = "sulit";
    } else if (maxRank >= 3 || score >= 75) {
        difficulty = "sedang";
    } else if (maxRank <= 1 && initialClues >= 51) {
        difficulty = "amatir";
    } else if (maxRank <= 1 && initialClues >= 43) {
        difficulty = "beginner";
    }

    const maxTier = TECHNIQUE_META[maxTechniqueId]?.tier || "Master";
    return {
        solvableByHuman,
        maxTechniqueId,
        maxTier,
        techniqueCounts,
        difficulty,
        score
    };
}
