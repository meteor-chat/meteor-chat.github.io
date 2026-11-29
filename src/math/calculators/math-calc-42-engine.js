export const DEFAULT_FIB_INPUTS = [5];
export const MAX_FIB_N = 100;
export const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2;

export function parseFibN(raw) {
    const str = String(raw ?? "").trim();
    if (!str) {
        return { ok: false, code: "empty", raw: str };
    }
    if (!/^[+-]?\d+$/.test(str)) {
        return { ok: false, code: "not-int", raw: str };
    }
    const n = Number(str);
    if (!Number.isSafeInteger(n)) {
        return { ok: false, code: "range", n };
    }
    if (n < 2) {
        return { ok: false, code: "min", n };
    }
    if (n > MAX_FIB_N) {
        return { ok: false, code: "max", n };
    }
    return { ok: true, n };
}

function ratioFromBigInt(num, den) {
    if (den <= 0n) return null;
    const scaled = (num * 1000000n) / den;
    return Number(scaled) / 1000000;
}

export function fmtRatio(num, digits = 4) {
    if (!Number.isFinite(num)) return "--";
    return Number(num.toFixed(digits)).toString();
}

export function computeFibonacciTrace(rawN) {
    const parsed = parseFibN(rawN);
    if (!parsed.ok) {
        return {
            valid: false,
            code: parsed.code,
            n: parsed.n ?? null,
            raw: parsed.raw ?? String(rawN ?? "")
        };
    }

    const n = parsed.n;
    let s1 = 0n;
    let s2 = 1n;
    let j = 0;
    let cumSum = 0n;
    const rows = [];
    const sequence = [];

    while (j < n) {
        const s1Before = s1;
        const s2Before = s2;
        const printed = s1Before;
        const temp = s1Before + s2Before;
        const nextS1 = s2Before;
        const nextS2 = temp;
        const nextJ = j + 1;
        cumSum += printed;
        sequence.push(printed);

        const prevPrinted = j >= 1 ? sequence[j - 1] : null;
        const ratio = j >= 2 && prevPrinted !== null ? ratioFromBigInt(printed, prevPrinted) : null;
        const ratioDiff = ratio !== null ? Math.abs(ratio - GOLDEN_RATIO) : null;

        rows.push({
            j,
            termPos: j + 1,
            condPassed: true,
            s1Before,
            s2Before,
            printed,
            temp,
            nextS1,
            nextS2,
            nextJ,
            cumSum,
            prevOne: j >= 1 ? sequence[j - 1] : null,
            prevTwo: j >= 2 ? sequence[j - 2] : null,
            ratio,
            ratioDiff
        });

        s1 = nextS1;
        s2 = nextS2;
        j = nextJ;
    }

    const lastRow = rows[rows.length - 1];
    const ratioRow = rows.length >= 3 ? lastRow : null;

    return {
        valid: true,
        n,
        initial: {
            n,
            s1: 0n,
            s2: 1n,
            j: 0,
            temp: null
        },
        rows,
        exitCheck: {
            j: n,
            condPassed: false,
            s1Final: s1,
            s2Final: s2
        },
        sequence,
        sequenceStr: sequence.map((v) => v.toString()).join(" "),
        lastTerm: lastRow.printed,
        sumTotal: cumSum,
        conditionChecks: n + 1,
        lastRatio: ratioRow ? ratioRow.ratio : null,
        lastRatioDiff: ratioRow ? ratioRow.ratioDiff : null
    };
}
