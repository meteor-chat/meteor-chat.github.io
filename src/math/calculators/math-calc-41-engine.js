import { fmtNum } from "./math-calc-39-engine.js";
import { ELEMENTS, ELEMENT_BY_Z, AUFBAU_ORDER, CONFIG_EXCEPTIONS } from "./math-calc-41-data.js";

export const KJ_PER_EV = 96.4853;

const SLATER_GROUPS = [
    { key: "1s", n: 1, kind: "sp", subs: ["1s"] },
    { key: "2s,2p", n: 2, kind: "sp", subs: ["2s", "2p"] },
    { key: "3s,3p", n: 3, kind: "sp", subs: ["3s", "3p"] },
    { key: "3d", n: 3, kind: "df", subs: ["3d"] },
    { key: "4s,4p", n: 4, kind: "sp", subs: ["4s", "4p"] },
    { key: "4d", n: 4, kind: "df", subs: ["4d"] },
    { key: "4f", n: 4, kind: "df", subs: ["4f"] },
    { key: "5s,5p", n: 5, kind: "sp", subs: ["5s", "5p"] },
    { key: "5d", n: 5, kind: "df", subs: ["5d"] },
    { key: "5f", n: 5, kind: "df", subs: ["5f"] },
    { key: "6s,6p", n: 6, kind: "sp", subs: ["6s", "6p"] },
    { key: "6d", n: 6, kind: "df", subs: ["6d"] },
    { key: "7s,7p", n: 7, kind: "sp", subs: ["7s", "7p"] }
];

const NOBLE_CORES = [
    { z: 86, sym: "Rn" },
    { z: 54, sym: "Xe" },
    { z: 36, sym: "Kr" },
    { z: 18, sym: "Ar" },
    { z: 10, sym: "Ne" },
    { z: 2, sym: "He" }
];

const configCache = new Map();
const slaterCache = new Map();

export function getElement(z) {
    return ELEMENT_BY_Z.get(Number(z)) || ELEMENT_BY_Z.get(1);
}

export function getRadiusValue(el, radiusMode = "calc") {
    if (!el) return null;
    if (radiusMode === "cov") return el.rCov;
    if (radiusMode === "vdw") return el.rVdw;
    return el.rCalc;
}

export function getIeValue(el, ieUnit = "kj") {
    if (!el || el.ie === null || el.ie === undefined) return null;
    return ieUnit === "ev" ? el.ie / KJ_PER_EV : el.ie;
}

export function getElectronConfig(z) {
    const num = Number(z);
    if (configCache.has(num)) return configCache.get(num);
    let rem = num;
    const map = {};
    for (let i = 0; i < AUFBAU_ORDER.length; i++) {
        const sub = AUFBAU_ORDER[i];
        const key = `${sub.n}${sub.l}`;
        const take = Math.min(rem, sub.cap);
        if (take > 0) {
            map[key] = take;
            rem -= take;
        }
        if (rem <= 0) break;
    }
    const exc = CONFIG_EXCEPTIONS[num];
    if (exc) {
        Object.entries(exc).forEach(([k, v]) => {
            if (v <= 0) delete map[k];
            else map[k] = v;
        });
    }

    const subshells = AUFBAU_ORDER
        .map((s) => {
            const key = `${s.n}${s.l}`;
            return { n: s.n, l: s.l, key, count: map[key] || 0 };
        })
        .filter((s) => s.count > 0);

    const shellsMap = new Map();
    let maxN = 1;
    subshells.forEach((s) => {
        if (s.n > maxN) maxN = s.n;
        shellsMap.set(s.n, (shellsMap.get(s.n) || 0) + s.count);
    });

    const shells = [];
    for (let n = 1; n <= maxN; n++) {
        shells.push(shellsMap.get(n) || 0);
    }

    const valenceCount = shells[maxN - 1] || 0;
    const fullTex = subshells.map((s) => `${s.n}${s.l}^{${s.count}}`).join("\\,");

    const core = NOBLE_CORES.find((c) => num > c.z);
    let shortTex = fullTex;
    if (core) {
        const coreCfg = getElectronConfig(core.z);
        const coreSet = new Set(coreCfg.subshells.map((s) => `${s.key}:${s.count}`));
        const tail = subshells.filter((s) => !coreSet.has(`${s.key}:${s.count}`));
        shortTex = `[\\mathrm{${core.sym}}]\\,${tail.map((s) => `${s.n}${s.l}^{${s.count}}`).join("\\,")}`;
    }

    const out = {
        z: num,
        subshells,
        subshellMap: map,
        shells,
        shellCount: maxN,
        valenceCount,
        fullTex,
        shortTex
    };
    configCache.set(num, out);
    return out;
}

export function computeSlaterZeff(z) {
    const num = Number(z);
    if (slaterCache.has(num)) return slaterCache.get(num);
    const cfg = getElectronConfig(num);
    const groups = SLATER_GROUPS.map((g) => {
        const count = g.subs.reduce((acc, k) => acc + (cfg.subshellMap[k] || 0), 0);
        return { ...g, count };
    }).filter((g) => g.count > 0);

    const targetIdx = groups.length - 1;
    const target = groups[targetIdx];
    const terms = [];
    let sTotal = 0;

    const sameOthers = Math.max(0, target.count - 1);
    const sameWeight = target.key === "1s" ? 0.3 : 0.35;
    if (sameOthers > 0) {
        const contrib = sameOthers * sameWeight;
        sTotal += contrib;
        terms.push({ label: target.key, count: sameOthers, weight: sameWeight, contrib });
    }

    if (target.kind === "sp" && target.n >= 2) {
        let nMinus1 = 0;
        let inner = 0;
        for (let i = 0; i < targetIdx; i++) {
            const g = groups[i];
            if (g.n === target.n - 1) nMinus1 += g.count;
            else if (g.n <= target.n - 2) inner += g.count;
        }
        if (nMinus1 > 0) {
            const contrib = nMinus1 * 0.85;
            sTotal += contrib;
            terms.push({ label: `n = ${target.n - 1}`, count: nMinus1, weight: 0.85, contrib });
        }
        if (inner > 0) {
            const contrib = inner * 1.0;
            sTotal += contrib;
            terms.push({ label: `n \\le ${target.n - 2}`, count: inner, weight: 1.0, contrib });
        }
    } else if (target.kind === "df") {
        let lower = 0;
        for (let i = 0; i < targetIdx; i++) {
            lower += groups[i].count;
        }
        if (lower > 0) {
            const contrib = lower * 1.0;
            sTotal += contrib;
            terms.push({ label: "\\text{dalam}", count: lower, weight: 1.0, contrib });
        }
    }

    const sRounded = Math.round(sTotal * 1000) / 1000;
    const zeff = Math.round((num - sRounded) * 1000) / 1000;
    const groupsTex = groups.map((g) => `(${g.key})^{${g.count}}`).join("\\,");
    const sFormulaTex = terms.length > 0
        ? terms.map((t) => `${t.count} \\cdot ${fmtNum(t.weight, 2)}`).join(" + ")
        : "0";

    const out = {
        z: num,
        targetGroup: target.key,
        groups,
        groupsTex,
        terms,
        s: sRounded,
        zeff,
        sFormulaTex
    };
    slaterCache.set(num, out);
    return out;
}

export function classifyBond(elA, elB) {
    if (!elA || !elB) return { type: "unknown", label: "Tidak Tersedia", deltaEn: null, ionicPct: null };
    if (elA.en === null || elB.en === null) {
        return { type: "noble", label: "Gas Mulia / Tak Terdefinisi", deltaEn: null, ionicPct: null };
    }
    const deltaEn = Math.abs(elA.en - elB.en);
    const ionicPct = (1 - Math.exp(-0.25 * deltaEn * deltaEn)) * 100;
    if (elA.z === elB.z || deltaEn < 0.4) {
        return { type: "nonpolar", label: "Kovalen Nonpolar", deltaEn, ionicPct };
    }
    if (deltaEn < 1.7) {
        return { type: "polar", label: "Kovalen Polar", deltaEn, ionicPct };
    }
    return { type: "ionic", label: "Ikatan Ionik", deltaEn, ionicPct };
}

function detectIeAnomaly(elA, elB) {
    if (!elA || !elB || elA.period !== elB.period || elA.ie === null || elB.ie === null) return null;
    const low = elA.z < elB.z ? elA : elB;
    const high = elA.z < elB.z ? elB : elA;
    if (high.z - low.z !== 1) return null;
    if (low.ie <= high.ie) return null;
    if (low.group === 2 && high.group === 13) {
        return {
            kind: "filled-s",
            low,
            high,
            subshellTex: `${low.period}s^2`
        };
    }
    if (low.group === 15 && high.group === 16) {
        return {
            kind: "half-p",
            low,
            high,
            subshellTex: `${low.period}p^3`
        };
    }
    return {
        kind: "dip",
        low,
        high,
        subshellTex: `${low.period}${low.block}`
    };
}

export function computeTrendDomain(propKey, radiusMode = "calc", ieUnit = "kj") {
    let min = Infinity;
    let max = -Infinity;
    ELEMENTS.forEach((el) => {
        let v = null;
        if (propKey === "radius") v = getRadiusValue(el, radiusMode);
        else if (propKey === "en") v = el.en;
        else if (propKey === "ie") v = getIeValue(el, ieUnit);
        else if (propKey === "zeff") v = computeSlaterZeff(el.z).zeff;
        if (v !== null && Number.isFinite(v)) {
            if (v < min) min = v;
            if (v > max) max = v;
        }
    });
    if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 };
    return { min, max };
}

export function compareElements(zA, zB, radiusMode = "calc", ieUnit = "kj") {
    const elA = getElement(zA);
    const elB = getElement(zB);
    const cfgA = getElectronConfig(elA.z);
    const cfgB = getElectronConfig(elB.z);
    const slaterA = computeSlaterZeff(elA.z);
    const slaterB = computeSlaterZeff(elB.z);

    const rA = getRadiusValue(elA, radiusMode);
    const rB = getRadiusValue(elB, radiusMode);
    const deltaR = rA !== null && rB !== null ? rB - rA : null;
    const ratioR = rA !== null && rB !== null && rB > 0 ? rA / rB : null;

    const bond = classifyBond(elA, elB);

    const ieA = getIeValue(elA, ieUnit);
    const ieB = getIeValue(elB, ieUnit);
    const deltaIe = ieA !== null && ieB !== null ? ieB - ieA : null;
    const anomaly = detectIeAnomaly(elA, elB);

    return {
        radiusMode,
        ieUnit,
        elA,
        elB,
        cfgA,
        cfgB,
        slaterA,
        slaterB,
        rA,
        rB,
        deltaR,
        ratioR,
        bond,
        ieA,
        ieB,
        deltaIe,
        anomaly
    };
}
