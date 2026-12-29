import { fmtNum } from "./math-calc-39-engine.js";

export const DEFAULT_KNN_POINTS = [
    { id: "S1", att: 80, asg: 75, outcome: "pass" },
    { id: "S2", att: 45, asg: 40, outcome: "fail" },
    { id: "S3", att: 70, asg: 85, outcome: "pass" },
    { id: "S4", att: 55, asg: 50, outcome: "fail" },
    { id: "S5", att: 90, asg: 60, outcome: "pass" },
    { id: "S6", att: 35, asg: 65, outcome: "fail" },
    { id: "S7", att: 65, asg: 55, outcome: "fail" },
    { id: "S8", att: 75, asg: 90, outcome: "pass" }
];

export const DEFAULT_KNN_QUERY = Object.freeze({ att: 72, asg: 58, k: 3 });

export { fmtNum };

export function fmtDist(val, digits = 4) {
    if (!Number.isFinite(val)) return "0";
    if (Math.abs(val) < 1e-12) return "0";
    return val.toFixed(digits);
}

function normalizeRows(rawRows) {
    if (!Array.isArray(rawRows)) return [];
    const out = [];
    rawRows.forEach((row, idx) => {
        if (!row) return;
        const att = typeof row.att === "number" ? row.att : parseFloat(row.att);
        const asg = typeof row.asg === "number" ? row.asg : parseFloat(row.asg);
        const outcome = String(row.outcome ?? "").trim().toLowerCase();
        if (!Number.isFinite(att) || !Number.isFinite(asg)) return;
        if (outcome !== "pass" && outcome !== "fail") return;
        const id = String(row.id ?? "").trim() || `S${idx + 1}`;
        out.push({ rowIndex: idx, id, att, asg, outcome });
    });
    return out;
}

function median(values) {
    if (!values || values.length === 0) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) return sorted[mid];
    return (sorted[mid - 1] + sorted[mid]) * 0.5;
}

function computeTypicalNearestDistance(rows) {
    if (!rows || rows.length < 2) return 0;
    const nearestDists = rows.map((row, idx) => {
        let bestD2 = Infinity;
        rows.forEach((other, j) => {
            if (idx === j) return;
            const dx = row.att - other.att;
            const dy = row.asg - other.asg;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) bestD2 = d2;
        });
        return Math.sqrt(bestD2);
    });
    return median(nearestDists);
}

function computeWeightedStats(neighbors) {
    const hasZero = neighbors.some((r) => r.d2 <= 1e-12);
    let wPass = 0;
    let wFail = 0;
    const rows = neighbors.map((r) => {
        const weight = hasZero
            ? (r.d2 <= 1e-12 ? 1 : 0)
            : (1 / r.d2);
        if (r.outcome === "pass") wPass += weight;
        else wFail += weight;
        return { ...r, weight };
    });
    let prediction = wPass >= wFail ? "pass" : "fail";
    if (Math.abs(wPass - wFail) <= 1e-12 && neighbors.length > 0) {
        prediction = neighbors[0].outcome;
    }
    return { rows, wPass, wFail, prediction, exactMatch: hasZero };
}

function summarizeVote(sorted, kSize) {
    const slice = sorted.slice(0, kSize);
    let passCount = 0;
    let failCount = 0;
    slice.forEach((r) => {
        if (r.outcome === "pass") passCount += 1;
        else failCount += 1;
    });
    const weighted = computeWeightedStats(slice);
    const isVoteTie = passCount === failCount;
    let prediction = passCount > failCount ? "pass" : "fail";
    if (isVoteTie) {
        prediction = weighted.prediction;
    }
    return {
        k: kSize,
        neighbors: slice,
        passCount,
        failCount,
        isVoteTie,
        prediction,
        weighted
    };
}

export function computeKnn(rawRows, attQ = 72, asgQ = 58, kRaw = 3) {
    const points = normalizeRows(rawRows);
    const n = points.length;
    if (n === 0) {
        return {
            valid: false,
            code: "empty",
            reason: "Isi minimal 1 baris data lengkap (attendance, assignment, outcome).",
            points: [],
            n: 0
        };
    }
    if (!Number.isFinite(attQ) || !Number.isFinite(asgQ)) {
        return {
            valid: false,
            code: "query",
            reason: "Nilai query attendance dan assignment harus berupa angka.",
            points,
            n
        };
    }
    const kNum = Number(kRaw);
    if (!Number.isFinite(kNum) || !Number.isInteger(kNum) || kNum < 1) {
        return {
            valid: false,
            code: "k",
            reason: "Nilai k harus berupa bilangan bulat >= 1.",
            points,
            n
        };
    }

    const kRequested = kNum;
    const kEff = Math.min(kRequested, n);
    const kClamped = kRequested > n;

    const computed = points.map((p) => {
        const dx = p.att - attQ;
        const dy = p.asg - asgQ;
        const dx2 = dx * dx;
        const dy2 = dy * dy;
        const d2 = dx2 + dy2;
        const d = Math.sqrt(d2);
        return { ...p, dx, dy, dx2, dy2, d2, d };
    });

    const sorted = computed.slice().sort((a, b) => {
        if (Math.abs(a.d2 - b.d2) > 1e-11) return a.d2 - b.d2;
        return a.rowIndex - b.rowIndex;
    });

    const d2Counts = new Map();
    sorted.forEach((r) => {
        const key = Number(r.d2.toFixed(9));
        d2Counts.set(key, (d2Counts.get(key) || 0) + 1);
    });

    const rankByRow = new Map();
    sorted.forEach((r, idx) => {
        const rank = idx + 1;
        const isTie = (d2Counts.get(Number(r.d2.toFixed(9))) || 0) > 1;
        r.rank = rank;
        r.isSelected = rank <= kEff;
        r.isTie = isTie;
        rankByRow.set(r.rowIndex, { rank, isSelected: rank <= kEff, isTie });
    });

    const rows = computed.map((r) => {
        const meta = rankByRow.get(r.rowIndex);
        return { ...r, ...meta };
    });

    const tieGroups = [];
    for (let i = 0; i < sorted.length;) {
        let j = i + 1;
        while (j < sorted.length && Math.abs(sorted[j].d2 - sorted[i].d2) <= 1e-11) {
            j += 1;
        }
        if (j - i > 1) {
            tieGroups.push({
                d2: sorted[i].d2,
                d: sorted[i].d,
                rows: sorted.slice(i, j),
                crossesBoundary: i < kEff && j > kEff
            });
        }
        i = j;
    }

    const boundaryTie = kEff < sorted.length && Math.abs(sorted[kEff - 1].d2 - sorted[kEff].d2) <= 1e-11;
    const active = summarizeVote(sorted, kEff);
    const kPresets = [1, 3, 5, 7].filter((kv) => kv <= n);
    if (kPresets.length === 0) kPresets.push(n);
    const kSummary = kPresets.map((kv) => summarizeVote(sorted, kv));

    const maxVotes = Math.max(active.passCount, active.failCount);
    const voteMarginPct = (maxVotes / kEff) * 100;
    const nearest = sorted[0];
    const farthest = sorted[sorted.length - 1];
    const activeBoundary = sorted[kEff - 1];
    const typicalNearestDist = computeTypicalNearestDistance(points);
    const isFarQuery = typicalNearestDist > 1e-9 && nearest.d > typicalNearestDist * 2.5;
    const weightedFlipped = active.weighted.prediction !== active.prediction;

    const passTotal = points.filter((p) => p.outcome === "pass").length;
    const failTotal = n - passTotal;

    return {
        valid: true,
        n,
        passTotal,
        failTotal,
        attQ,
        asgQ,
        kRequested,
        kEff,
        kClamped,
        rows,
        sorted,
        nearest,
        farthest,
        activeBoundary,
        tieGroups,
        boundaryTie,
        selected: active.neighbors,
        passCount: active.passCount,
        failCount: active.failCount,
        isVoteTie: active.isVoteTie,
        prediction: active.prediction,
        voteMarginPct,
        typicalNearestDist,
        isFarQuery,
        kSummary,
        weighted: active.weighted,
        weightedFlipped
    };
}
