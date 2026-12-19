import { getDailyBundle, getLocalDateKey } from "./think-daily.js";

export const THINK_STORAGE_KEY = "meteor_think_profile_v1";
export const SUDOKU_STATS_KEY = "meteor_sudoku_stats_v1";
export const CONFIDENCE_MAP = Object.freeze({
    ragu: 0.4,
    yakin: 0.7,
    sangat_yakin: 0.95
});

const CORE_DAILY_AXES = ["literacy", "radar", "exoskeleton"];
const MAX_CALIBRATION = 120;

function safeStorage(storage) {
    if (storage && typeof storage.getItem === "function") return storage;
    try {
        return typeof localStorage !== "undefined" ? localStorage : null;
    } catch {
        return null;
    }
}

function defaultProfile() {
    return {
        version: 1,
        literacy: { attempts: 0, correctScoreSum: 0, completedIds: [] },
        radar: { attempts: 0, correctScoreSum: 0, completedIds: [], falseAlarms: 0, missedTraps: 0 },
        exoskeleton: { attempts: 0, correctScoreSum: 0, completedIds: [] },
        calibration: [],
        daily: {
            lastCompletedDate: "",
            activeDate: "",
            completedSteps: [],
            streak: 0,
            totalDaysCompleted: 0
        }
    };
}

function clamp01(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.min(1, Math.max(0, n));
}

function sanitizeAxis(raw, includeRadar = false) {
    const src = raw && typeof raw === "object" ? raw : {};
    const ids = Array.isArray(src.completedIds)
        ? src.completedIds.filter((id) => typeof id === "string" && id.length > 0)
        : [];
    const base = {
        attempts: Math.max(0, Number(src.attempts) || 0),
        correctScoreSum: Math.max(0, Number(src.correctScoreSum) || 0),
        completedIds: Array.from(new Set(ids))
    };
    if (includeRadar) {
        base.falseAlarms = Math.max(0, Number(src.falseAlarms) || 0);
        base.missedTraps = Math.max(0, Number(src.missedTraps) || 0);
    }
    return base;
}

function sanitizeCalibration(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList
        .filter((e) => e && typeof e === "object" && Number.isFinite(Number(e.expected)) && Number.isFinite(Number(e.score)))
        .map((e) => ({
            caseId: typeof e.caseId === "string" ? e.caseId : "",
            axis: typeof e.axis === "string" ? e.axis : "",
            expected: clamp01(e.expected),
            score: clamp01(e.score)
        }))
        .slice(-MAX_CALIBRATION);
}

export function loadThinkProfile(storage = null) {
    const store = safeStorage(storage);
    const base = defaultProfile();
    if (!store) return base;
    try {
        const raw = store.getItem(THINK_STORAGE_KEY);
        if (!raw) return base;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return base;
        base.literacy = sanitizeAxis(parsed.literacy, false);
        base.radar = sanitizeAxis(parsed.radar, true);
        base.exoskeleton = sanitizeAxis(parsed.exoskeleton, false);
        base.calibration = sanitizeCalibration(parsed.calibration);
        const d = parsed.daily && typeof parsed.daily === "object" ? parsed.daily : {};
        base.daily = {
            lastCompletedDate: typeof d.lastCompletedDate === "string" ? d.lastCompletedDate : "",
            activeDate: typeof d.activeDate === "string" ? d.activeDate : "",
            completedSteps: Array.isArray(d.completedSteps)
                ? Array.from(new Set(d.completedSteps.filter((x) => CORE_DAILY_AXES.includes(x))))
                : [],
            streak: Math.max(0, Number(d.streak) || 0),
            totalDaysCompleted: Math.max(0, Number(d.totalDaysCompleted) || 0)
        };
        return base;
    } catch {
        return base;
    }
}

export function saveThinkProfile(profile, storage = null) {
    const store = safeStorage(storage);
    if (!store) return;
    try {
        store.setItem(THINK_STORAGE_KEY, JSON.stringify(profile));
    } catch {}
}

export function resetThinkProfile(storage = null) {
    const fresh = defaultProfile();
    const store = safeStorage(storage);
    if (store) {
        try {
            if (typeof store.removeItem === "function") store.removeItem(THINK_STORAGE_KEY);
            else store.setItem(THINK_STORAGE_KEY, JSON.stringify(fresh));
        } catch {}
    }
    return fresh;
}

export function readSudokuSummary(storage = null) {
    const fallback = { totalWins: 0, dailyStreak: 0, bestDailyStreak: 0, lastDailyWinDate: "" };
    const store = safeStorage(storage);
    if (!store) return fallback;
    try {
        const raw = store.getItem(SUDOKU_STATS_KEY);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return fallback;
        return {
            totalWins: Math.max(0, Number(parsed.totalWins) || 0),
            dailyStreak: Math.max(0, Number(parsed.dailyStreak) || 0),
            bestDailyStreak: Math.max(0, Number(parsed.bestDailyStreak) || 0),
            lastDailyWinDate: typeof parsed.lastDailyWinDate === "string" ? parsed.lastDailyWinDate : ""
        };
    } catch {
        return fallback;
    }
}

function isYesterday(prevKey, currKey) {
    if (!prevKey || !currKey) return false;
    const p = prevKey.split("-").map(Number);
    const c = currKey.split("-").map(Number);
    if (p.length !== 3 || c.length !== 3) return false;
    const prevDate = new Date(p[0], p[1] - 1, p[2]);
    const currDate = new Date(c[0], c[1] - 1, c[2]);
    return Math.round((currDate - prevDate) / 86400000) === 1;
}

function applyDailyStep(profile, axis, dateKey) {
    if (!CORE_DAILY_AXES.includes(axis)) return profile;
    if (profile.daily.activeDate !== dateKey) {
        profile.daily.activeDate = dateKey;
        profile.daily.completedSteps = [];
    }
    if (!profile.daily.completedSteps.includes(axis)) {
        profile.daily.completedSteps.push(axis);
    }
    const allDone = CORE_DAILY_AXES.every((a) => profile.daily.completedSteps.includes(a));
    if (allDone && profile.daily.lastCompletedDate !== dateKey) {
        profile.daily.streak = isYesterday(profile.daily.lastCompletedDate, dateKey)
            ? profile.daily.streak + 1
            : 1;
        profile.daily.lastCompletedDate = dateKey;
        profile.daily.totalDaysCompleted += 1;
    }
    return profile;
}

export function markDailyStepComplete(axis, dateKey = getLocalDateKey(), storage = null) {
    const store = safeStorage(storage);
    const profile = loadThinkProfile(store);
    applyDailyStep(profile, axis, dateKey);
    saveThinkProfile(profile, store);
    return profile;
}

function dailyCaseIdForAxis(bundle, axis) {
    if (axis === "literacy") return bundle.literacyCase.id;
    if (axis === "radar") return bundle.radarCase.id;
    if (axis === "exoskeleton") return bundle.exoskeletonCase.id;
    return "";
}

export function recordCaseAttempt(
    { axis, caseId, score, confidence = "yakin", falseAlarms = 0, missedTraps = 0 },
    storage = null,
    dateKey = getLocalDateKey()
) {
    const store = safeStorage(storage);
    const profile = loadThinkProfile(store);
    if (!CORE_DAILY_AXES.includes(axis) || !caseId) {
        return { profile, isFirstCompletion: false };
    }

    const bucket = profile[axis];
    const cleanScore = clamp01(score);
    const bundle = getDailyBundle(dateKey);
    let isFirstCompletion = false;

    if (!bucket.completedIds.includes(caseId)) {
        isFirstCompletion = true;
        bucket.completedIds.push(caseId);
        bucket.attempts += 1;
        bucket.correctScoreSum += cleanScore;
        if (axis === "radar") {
            bucket.falseAlarms += Math.max(0, Number(falseAlarms) || 0);
            bucket.missedTraps += Math.max(0, Number(missedTraps) || 0);
        }
        const expected = CONFIDENCE_MAP[confidence] ?? CONFIDENCE_MAP.yakin;
        profile.calibration.push({ caseId, axis, expected, score: cleanScore });
        if (profile.calibration.length > MAX_CALIBRATION) {
            profile.calibration = profile.calibration.slice(-MAX_CALIBRATION);
        }
    }

    if (dailyCaseIdForAxis(bundle, axis) === caseId) {
        applyDailyStep(profile, axis, dateKey);
    }

    saveThinkProfile(profile, store);
    return { profile, isFirstCompletion };
}

function axisPct(bucket) {
    if (!bucket || bucket.attempts <= 0) return null;
    return Math.round((bucket.correctScoreSum / bucket.attempts) * 100);
}

export function computeProfileMetrics(
    profile,
    sudokuSummary = readSudokuSummary(),
    dateKey = getLocalDateKey()
) {
    const p = profile || defaultProfile();
    const cal = Array.isArray(p.calibration) ? p.calibration : [];
    const calCount = cal.length;
    let calPct = null;
    let calBias = 0;
    let calStatus = "Butuh 3+ Sesi";

    if (calCount >= 3) {
        let biasSum = 0;
        let absSum = 0;
        for (const item of cal) {
            const diff = item.expected - item.score;
            biasSum += diff;
            absSum += Math.abs(diff);
        }
        calBias = biasSum / calCount;
        calPct = Math.max(0, Math.round((1 - absSum / calCount) * 100));
        if (calBias > 0.15) calStatus = "Waspada Overconfident";
        else if (calBias < -0.15) calStatus = "Terlalu Ragu";
        else calStatus = "Terkalibrasi Baik";
    }

    const doneSteps = p.daily.activeDate === dateKey ? p.daily.completedSteps.slice() : [];

    return {
        literacyPct: axisPct(p.literacy),
        literacyCount: p.literacy.completedIds.length,
        radarPct: axisPct(p.radar),
        radarCount: p.radar.completedIds.length,
        radarFalseAlarms: p.radar.falseAlarms,
        radarMissedTraps: p.radar.missedTraps,
        exoskeletonPct: axisPct(p.exoskeleton),
        exoskeletonCount: p.exoskeleton.completedIds.length,
        sudokuWins: sudokuSummary.totalWins,
        sudokuStreak: sudokuSummary.dailyStreak,
        sudokuLastDailyWin: sudokuSummary.lastDailyWinDate,
        calibrationCount: calCount,
        calibrationPct: calPct,
        calibrationBias: calBias,
        calibrationStatus: calStatus,
        dailyStreak: p.daily.streak,
        dailyDoneSteps: doneSteps,
        totalDailyCompleted: p.daily.totalDaysCompleted
    };
}
