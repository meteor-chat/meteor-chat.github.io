import {
    countGivens,
    getLocalDateKey,
    hashSeed,
    mulberry32,
    parseGridString,
    shuffleInPlace
} from "./sudoku-core.js";
import { countSolutions, generateFullBoard, solveExact } from "./sudoku-solver.js";
import { gradePuzzle } from "./sudoku-techniques.js";

export const DIFFICULTY_META = Object.freeze({
    amatir: { id: "amatir", label: "Amatir", clueTarget: 55, desc: "Sangat Ramah Pemula (55 petunjuk)" },
    beginner: { id: "beginner", label: "Beginner", clueTarget: 45, desc: "Naked Single Dasar (45 petunjuk)" },
    mudah: { id: "mudah", label: "Mudah", clueTarget: 37, desc: "Naked & Hidden Single" },
    sedang: { id: "sedang", label: "Sedang", clueTarget: 30, desc: "Pointing & Claiming" },
    sulit: { id: "sulit", label: "Sulit", clueTarget: 26, desc: "Pairs & Triples" },
    ahli: { id: "ahli", label: "Ahli", clueTarget: 26, desc: "X-Wing, Skyscraper, Kite" },
    master: { id: "master", label: "Master", clueTarget: 26, desc: "Y-Wing & Swordfish" }
});

export const DIFFICULTY_ORDER = Object.freeze(["amatir", "beginner", "mudah", "sedang", "sulit", "ahli", "master"]);

const CANONICAL_SEEDS = Object.freeze({
    amatir: [
        "245031978973400206861090400100003045658947321320800009002080697706009134419370582",
        "812056349000280600603100720268049175504612903391570462035001207006027000927430816",
        "749050301605138794030490265910074600060981070007360049586019020394625807201040956",
        "398615742251874006007390500060043870480050023023960050006037200900526381532189467"
    ],
    beginner: [
        "000800406146950083800406090200640015704295608360078002050704009480029367902001000",
        "010830205005162780000570136500428073000010000740395008153047000098251300206083050",
        "109584760076021008820709100000600400604157309002008000008205091200910830061843205",
        "005038207438200501720106408000619000092070610000824000203501076607003142901760300"
    ],
    mudah: [
        "017409000325760040480000600000350094900020008150078000002000071090017423000205980",
        "000007900714020005900460712409001000001375200000900107197058003600090851005100000",
        "300014056600900010580300402809107020000050000020403105905001048040009001130540009",
        "301070000079251080000004109600700051910040063530002008105400000090137640000060802"
    ],
    sedang: [
        "000260500040001700052000080007805020080040050090106800030000910005700060006019000",
        "000009300000500601070006080030001800050060020001200030060140050403002000002700000",
        "005000000000806005012095060000050370900030004027080000080060420000204090000000500",
        "060002000000900008001380005102000000700598002000000406600013200900006000000400050"
    ],
    sulit: [
        "051000890020080610400017000003008000500090003000400100000560008089030020035000960",
        "000001203100050060090000000050078109000040000207390040000000070340060008501800000",
        "403000700000030080810007040000500003020060000500009060070600052050010000008050107",
        "000005000705380090002000180000250010004030700090006000029000300080063402000100000"
    ],
    ahli: [
        "093805016510600000002000003051000000080010040000000120600000500000003097370109860",
        "020054008058730000000200100300000020060325070090000006002003000000012740400570090",
        "000000006000506940100890000040089020036040580020630070000064008083907000400000000",
        "020900010030500000000008507402080100000090000005040902700800006000003070060709030"
    ],
    master: [
        "100530870900002001080400500000087000030040020000150000004008010600300007073015006",
        "620000050490030200015000008003850000500020006000049700800000570001090083030000042",
        "230080010009000007701002000600200000390010040000009005000730409900000100080060050",
        "782000000000000300060005008000504160010090050059706000100300020006000000020000597"
    ]
});

export function transformBoard(puzzle, solution, rng) {
    const digitPerm = shuffleInPlace([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
    const bandOrder = shuffleInPlace([0, 1, 2], rng);
    const stackOrder = shuffleInPlace([0, 1, 2], rng);
    const rows = [];
    const cols = [];
    for (const b of bandOrder) {
        const inner = shuffleInPlace([0, 1, 2], rng);
        for (const r of inner) rows.push(b * 3 + r);
    }
    for (const s of stackOrder) {
        const inner = shuffleInPlace([0, 1, 2], rng);
        for (const c of inner) cols.push(s * 3 + c);
    }
    const transpose = rng() < 0.5;
    const nextPuzzle = new Uint8Array(81);
    const nextSolution = new Uint8Array(81);

    for (let r = 0; r < 9; r += 1) {
        for (let c = 0; c < 9; c += 1) {
            const sr = transpose ? rows[c] : rows[r];
            const sc = transpose ? cols[r] : cols[c];
            const srcIdx = sr * 9 + sc;
            const dstIdx = r * 9 + c;
            const pv = puzzle[srcIdx];
            const sv = solution[srcIdx];
            nextPuzzle[dstIdx] = pv ? digitPerm[pv - 1] : 0;
            nextSolution[dstIdx] = sv ? digitPerm[sv - 1] : 0;
        }
    }

    return { puzzle: nextPuzzle, solution: nextSolution };
}

function digSymmetric(rng, targetClues) {
    const full = generateFullBoard(rng);
    const board = Uint8Array.from(full);
    const pairs = [];
    for (let i = 0; i < 40; i += 1) {
        pairs.push([i, 80 - i]);
    }
    shuffleInPlace(pairs, rng);

    let clues = 81;
    for (const [a, b] of pairs) {
        if (clues <= targetClues) break;
        const va = board[a];
        const vb = board[b];
        board[a] = 0;
        board[b] = 0;
        if (countSolutions(board, 2) === 1) {
            clues -= 2;
        } else {
            board[a] = va;
            board[b] = vb;
        }
    }

    if (clues > targetClues) {
        const center = 40;
        if (board[center] !== 0) {
            const vc = board[center];
            board[center] = 0;
            if (countSolutions(board, 2) === 1) {
                clues -= 1;
            } else {
                board[center] = vc;
            }
        }
    }

    return { puzzle: board, solution: full };
}

function fromCanonicalSeed(difficulty, rng) {
    const list = CANONICAL_SEEDS[difficulty] || CANONICAL_SEEDS.sedang;
    const raw = list[Math.floor(rng() * list.length)];
    const basePuzzle = parseGridString(raw);
    const exact = solveExact(basePuzzle, 2);
    const transformed = transformBoard(basePuzzle, exact.solution, rng);
    return {
        puzzle: transformed.puzzle,
        solution: transformed.solution,
        grade: gradePuzzle(transformed.puzzle)
    };
}

export function generatePuzzle(difficulty = "sedang", seedInput = null) {
    const cleanTier = DIFFICULTY_META[difficulty] ? difficulty : "sedang";
    const seed = seedInput || `${cleanTier}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const rng = mulberry32(hashSeed(seed));

    if (cleanTier === "amatir" || cleanTier === "beginner" || cleanTier === "mudah" || cleanTier === "sedang" || cleanTier === "sulit") {
        const maxAttempts = cleanTier === "amatir" || cleanTier === "beginner" || cleanTier === "mudah" ? 5 : 10;
        const target = DIFFICULTY_META[cleanTier].clueTarget;
        for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
            const candidate = digSymmetric(rng, target);
            const grade = gradePuzzle(candidate.puzzle);
            if (grade.solvableByHuman && grade.difficulty === cleanTier) {
                return {
                    puzzle: candidate.puzzle,
                    solution: candidate.solution,
                    difficulty: cleanTier,
                    clues: countGivens(candidate.puzzle),
                    grade,
                    seed,
                    isDaily: false
                };
            }
        }
    }

    const fallback = fromCanonicalSeed(cleanTier, rng);
    return {
        puzzle: fallback.puzzle,
        solution: fallback.solution,
        difficulty: cleanTier,
        clues: countGivens(fallback.puzzle),
        grade: fallback.grade,
        seed,
        isDaily: false
    };
}

export function getDailyDifficulty(dateKey) {
    const parts = String(dateKey || "").split("-").map(Number);
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
        const dt = new Date(parts[0], parts[1] - 1, parts[2]);
        const day = dt.getDay();
        const map = ["master", "mudah", "sedang", "sedang", "sulit", "sulit", "ahli"];
        return map[day] || "sedang";
    }
    return "sedang";
}

export function generateDailyPuzzle(dateKey = getLocalDateKey()) {
    const difficulty = getDailyDifficulty(dateKey);
    const seed = `meteor-sudoku-daily-${dateKey}`;
    const generated = generatePuzzle(difficulty, seed);
    return {
        ...generated,
        isDaily: true,
        dateKey
    };
}
