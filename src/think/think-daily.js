import { LITERACY_CASES } from "./think-cases-literacy.js";
import { RADAR_CASES } from "./think-cases-radar.js";
import { EXOSKELETON_CASES } from "./think-cases-exoskeleton.js";

function pad2(num) {
    return String(num).padStart(2, "0");
}

export function getLocalDateKey(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) {
        const now = new Date();
        return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    }
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function fnv1aSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

function pickIndex(seedKey, salt, len) {
    let a = fnv1aSeed(`${seedKey}:${salt}`) || 1;
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return Math.floor(u * len) % len;
}

export function getDailyBundle(dateKey = getLocalDateKey()) {
    const key = typeof dateKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
        ? dateKey
        : getLocalDateKey();
    const litIdx = pickIndex(key, "lit", LITERACY_CASES.length);
    const radIdx = pickIndex(key, "rad", RADAR_CASES.length);
    const exoIdx = pickIndex(key, "exo", EXOSKELETON_CASES.length);
    return {
        dateKey: key,
        literacyCase: LITERACY_CASES[litIdx],
        radarCase: RADAR_CASES[radIdx],
        exoskeletonCase: EXOSKELETON_CASES[exoIdx]
    };
}
