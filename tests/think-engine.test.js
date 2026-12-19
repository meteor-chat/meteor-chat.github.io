import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { describe, it, expect } from "vitest";
import { LITERACY_CASES } from "../src/think/think-cases-literacy.js";
import { RADAR_CASES } from "../src/think/think-cases-radar.js";
import { EXOSKELETON_CASES } from "../src/think/think-cases-exoskeleton.js";
import { getLocalDateKey, getDailyBundle } from "../src/think/think-daily.js";
import {
    THINK_STORAGE_KEY,
    SUDOKU_STATS_KEY,
    CONFIDENCE_MAP,
    loadThinkProfile,
    resetThinkProfile,
    readSudokuSummary,
    recordCaseAttempt,
    markDailyStepComplete,
    computeProfileMetrics
} from "../src/think/think-profile.js";

const MODEL_TRACE = /:free\b|openrouter|nemotron|gemma-|gemini|ernie-|baidu\/|cohere\/|liquid\/|lfm-\d|dots-studio|particle-ai|recursive\/flint|model lain|dari provider|provider ai/i;
const CHAT_TRACE = /cloudflare|provider|api key|secret|nvidia|google ai|googleapis|generativelanguage|vertex|claude|gpt-|llama|qwen|deepseek|mistral|anthropic|openai/i;

function createMemoryStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => { map.set(k, String(v)); },
        removeItem: (k) => { map.delete(k); }
    };
}

describe("Think curated offline case banks", () => {
    it("provides at least 5 long-form PISA L5 literacy cases with valid micro-checks and statements", () => {
        expect(Array.isArray(LITERACY_CASES)).toBe(true);
        expect(LITERACY_CASES.length).toBeGreaterThanOrEqual(5);
        const ids = new Set();
        const validKinds = new Set(["fakta", "opini", "tak_memadai"]);

        for (const item of LITERACY_CASES) {
            expect(item.id).toBeTruthy();
            expect(ids.has(item.id)).toBe(false);
            ids.add(item.id);
            expect(item.title.length).toBeGreaterThan(8);
            expect(item.topic.length).toBeGreaterThan(3);
            expect(item.sections.length).toBeGreaterThanOrEqual(2);

            let totalParagraphs = 0;
            for (const sec of item.sections) {
                expect(sec.heading.length).toBeGreaterThan(3);
                expect(sec.paragraphs.length).toBeGreaterThanOrEqual(1);
                totalParagraphs += sec.paragraphs.length;
                expect(sec.microCheck.question.length).toBeGreaterThan(10);
                expect(sec.microCheck.options.length).toBeGreaterThanOrEqual(3);
                expect(sec.microCheck.correctIndex).toBeGreaterThanOrEqual(0);
                expect(sec.microCheck.correctIndex).toBeLessThan(sec.microCheck.options.length);
                expect(sec.microCheck.feedback.length).toBeGreaterThan(10);
            }
            expect(totalParagraphs).toBeGreaterThanOrEqual(4);

            expect(item.statements.length).toBeGreaterThanOrEqual(3);
            for (const st of item.statements) {
                expect(st.id).toBeTruthy();
                expect(st.text.length).toBeGreaterThan(12);
                expect(validKinds.has(st.kind)).toBe(true);
                expect(st.paragraphRef).toBeGreaterThanOrEqual(1);
                expect(st.paragraphRef).toBeLessThanOrEqual(totalParagraphs);
                expect(st.explain.length).toBeGreaterThan(10);
            }

            expect(item.inferenceQuestion.prompt.length).toBeGreaterThan(12);
            expect(item.inferenceQuestion.options.length).toBeGreaterThanOrEqual(3);
            expect(item.inferenceQuestion.correctIndex).toBeGreaterThanOrEqual(0);
            expect(item.inferenceQuestion.correctIndex).toBeLessThan(item.inferenceQuestion.options.length);
            expect(item.inferenceQuestion.explain.length).toBeGreaterThan(10);
        }
    });

    it("provides at least 8 radar scenarios including >= 2 valid controls with stance-aware evidence", () => {
        expect(Array.isArray(RADAR_CASES)).toBe(true);
        expect(RADAR_CASES.length).toBeGreaterThanOrEqual(8);
        const validVerdicts = new Set(["manipulatif", "perlu_verifikasi", "valid_terverifikasi"]);
        const validHighlightKinds = new Set(["red_flag", "verified_cue"]);
        const ids = new Set();
        let controlCount = 0;

        for (const item of RADAR_CASES) {
            expect(item.id).toBeTruthy();
            expect(ids.has(item.id)).toBe(false);
            ids.add(item.id);
            expect(validVerdicts.has(item.verdict)).toBe(true);
            expect(item.comments.length).toBeGreaterThanOrEqual(3);
            expect(item.highlights.length).toBeGreaterThanOrEqual(2);
            const hay = `${item.postText}\n${item.sourceNote}\n${item.comments.map((c) => c.text).join("\n")}`;

            for (const h of item.highlights) {
                expect(h.id).toBeTruthy();
                expect(validHighlightKinds.has(h.kind)).toBe(true);
                expect(hay.includes(h.snippet), `${item.id}:${h.id}`).toBe(true);
                expect(h.explain.length).toBeGreaterThan(10);
            }

            if (item.verdict === "valid_terverifikasi") {
                controlCount += 1;
                const verifiedCues = item.highlights.filter((h) => h.kind === "verified_cue");
                expect(verifiedCues.length).toBeGreaterThanOrEqual(2);
            }
            if (item.id === "rad-sad-music-slop") {
                const audioObs = item.highlights.find((h) => h.id === "h2");
                expect(audioObs.kind).toBe("verified_cue");
                const missingLabel = item.highlights.find((h) => h.snippet.includes("label konten sintetis"));
                expect(missingLabel?.kind).toBe("red_flag");
            }
            expect(item.forensicSummary.length).toBeGreaterThan(15);
        }
        expect(controlCount).toBeGreaterThanOrEqual(2);
    });

    it("provides at least 6 exoskeleton audit cases with neutral wording and >= 1 healthy control", () => {
        expect(Array.isArray(EXOSKELETON_CASES)).toBe(true);
        expect(EXOSKELETON_CASES.length).toBeGreaterThanOrEqual(6);
        const validSegKinds = new Set(["akurat", "halusinasi", "bias_konteks"]);
        const ids = new Set();
        let healthyControls = 0;

        for (const item of EXOSKELETON_CASES) {
            expect(item.id).toBeTruthy();
            expect(ids.has(item.id)).toBe(false);
            ids.add(item.id);
            expect(item.riskHints.length).toBeGreaterThanOrEqual(3);
            expect(item.expectedRiskIndices.length).toBeGreaterThanOrEqual(1);
            expect(item.aiDraftSegments.length).toBeGreaterThanOrEqual(3);

            for (const seg of item.aiDraftSegments) {
                expect(seg.id).toBeTruthy();
                expect(validSegKinds.has(seg.kind)).toBe(true);
                expect(seg.text.length).toBeGreaterThan(15);
                expect(seg.explain.length).toBeGreaterThan(10);
            }

            if (item.aiDraftSegments.every((s) => s.kind === "akurat")) {
                healthyControls += 1;
            }
            expect(item.mirrorTakeaway.length).toBeGreaterThan(15);
        }
        expect(healthyControls).toBeGreaterThanOrEqual(1);
    });

    it("enforces zero-comment, zero-dash, line limits, and zero model-leak phrases in think engine files", () => {
        const blockRe = new RegExp("\\/\\*[\\s\\S]*?\\*\\/");
        const lineRe = new RegExp("(^|\\s)\\/\\/");
        const files = [
            "src/think/think-cases-literacy.js",
            "src/think/think-cases-radar.js",
            "src/think/think-cases-exoskeleton.js",
            "src/think/think-profile.js",
            "src/think/think-daily.js",
            "tests/think-engine.test.js"
        ];
        for (const rel of files) {
            const text = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
            expect(text.split(/\r?\n/).length, rel).toBeLessThanOrEqual(1000);
            expect(text.includes("\u2014"), rel).toBe(false);
            expect(text.includes("\u2013"), rel).toBe(false);
            expect(blockRe.test(text), rel).toBe(false);
            expect(lineRe.test(text), rel).toBe(false);
            if (rel.startsWith("src/think/")) {
                expect(MODEL_TRACE.test(text), rel).toBe(false);
                expect(CHAT_TRACE.test(text), rel).toBe(false);
                expect(text.includes("/api/chat"), rel).toBe(false);
            }
        }
    });
});

describe("Think profile, calibration, Sudoku bridge, and daily bundle engine", () => {
    it("recovers gracefully when localStorage contains corrupted JSON", () => {
        const store = createMemoryStorage();
        store.setItem(THINK_STORAGE_KEY, "{not valid json");
        store.setItem(SUDOKU_STATS_KEY, "corrupted[");

        const profile = loadThinkProfile(store);
        expect(profile.version).toBe(1);
        expect(profile.literacy.attempts).toBe(0);
        expect(profile.calibration).toEqual([]);

        const sudoku = readSudokuSummary(store);
        expect(sudoku).toEqual({ totalWins: 0, dailyStreak: 0, bestDailyStreak: 0, lastDailyWinDate: "" });
    });

    it("handles globalThis.localStorage SecurityError getters without throwing", () => {
        const desc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
        Object.defineProperty(globalThis, "localStorage", {
            configurable: true,
            get() {
                throw new Error("SecurityError: blocked");
            }
        });
        try {
            const p = loadThinkProfile();
            const s = readSudokuSummary();
            expect(p.version).toBe(1);
            expect(s.totalWins).toBe(0);
        } finally {
            if (desc) Object.defineProperty(globalThis, "localStorage", desc);
            else delete globalThis.localStorage;
        }
    });

    it("records case completion idempotently per caseId and prevents stat farming", () => {
        const store = createMemoryStorage();
        expect(CONFIDENCE_MAP.ragu).toBe(0.4);
        expect(CONFIDENCE_MAP.yakin).toBe(0.7);
        expect(CONFIDENCE_MAP.sangat_yakin).toBe(0.95);

        const r1 = recordCaseAttempt(
            { axis: "radar", caseId: "rad-health-slop", score: 1, confidence: "yakin", falseAlarms: 0, missedTraps: 0 },
            store,
            "2026-12-19"
        );
        expect(r1.isFirstCompletion).toBe(true);
        expect(r1.profile.radar.attempts).toBe(1);
        expect(r1.profile.calibration.length).toBe(1);

        const r2 = recordCaseAttempt(
            { axis: "radar", caseId: "rad-health-slop", score: 0.2, confidence: "sangat_yakin", falseAlarms: 3, missedTraps: 2 },
            store,
            "2026-12-19"
        );
        expect(r2.isFirstCompletion).toBe(false);
        expect(r2.profile.radar.attempts).toBe(1);
        expect(r2.profile.radar.correctScoreSum).toBe(1);
        expect(r2.profile.radar.falseAlarms).toBe(0);
        expect(r2.profile.radar.missedTraps).toBe(0);
        expect(r2.profile.calibration.length).toBe(1);
    });

    it("computes calibration bias statuses and merges Sudoku stats into Axis 4", () => {
        const store = createMemoryStorage();
        store.setItem(SUDOKU_STATS_KEY, JSON.stringify({
            totalWins: 7,
            dailyStreak: 3,
            bestDailyStreak: 5,
            lastDailyWinDate: "2026-12-19"
        }));

        recordCaseAttempt({ axis: "literacy", caseId: "c1", score: 0, confidence: "sangat_yakin" }, store, "2026-12-19");
        let metrics = computeProfileMetrics(loadThinkProfile(store), readSudokuSummary(store), "2026-12-19");
        expect(metrics.calibrationStatus).toBe("Butuh 3+ Sesi");
        expect(metrics.sudokuWins).toBe(7);
        expect(metrics.sudokuStreak).toBe(3);

        recordCaseAttempt({ axis: "radar", caseId: "c2", score: 0, confidence: "sangat_yakin" }, store, "2026-12-19");
        recordCaseAttempt({ axis: "exoskeleton", caseId: "c3", score: 0.2, confidence: "sangat_yakin" }, store, "2026-12-19");
        metrics = computeProfileMetrics(loadThinkProfile(store), readSudokuSummary(store), "2026-12-19");
        expect(metrics.calibrationStatus).toBe("Waspada Overconfident");

        resetThinkProfile(store);
        recordCaseAttempt({ axis: "literacy", caseId: "d1", score: 1, confidence: "ragu" }, store, "2026-12-19");
        recordCaseAttempt({ axis: "radar", caseId: "d2", score: 1, confidence: "ragu" }, store, "2026-12-19");
        recordCaseAttempt({ axis: "exoskeleton", caseId: "d3", score: 0.9, confidence: "ragu" }, store, "2026-12-19");
        metrics = computeProfileMetrics(loadThinkProfile(store), readSudokuSummary(store), "2026-12-19");
        expect(metrics.calibrationStatus).toBe("Terlalu Ragu");

        resetThinkProfile(store);
        recordCaseAttempt({ axis: "literacy", caseId: "e1", score: 0.75, confidence: "yakin" }, store, "2026-12-19");
        recordCaseAttempt({ axis: "radar", caseId: "e2", score: 1, confidence: "sangat_yakin" }, store, "2026-12-19");
        recordCaseAttempt({ axis: "exoskeleton", caseId: "e3", score: 0.4, confidence: "ragu" }, store, "2026-12-19");
        metrics = computeProfileMetrics(loadThinkProfile(store), readSudokuSummary(store), "2026-12-19");
        expect(metrics.calibrationStatus).toBe("Terkalibrasi Baik");
        expect(metrics.calibrationPct).toBeGreaterThanOrEqual(90);
    });

    it("generates deterministic daily bundles and updates streak only on full 3-step days", () => {
        expect(getLocalDateKey(new Date(2026, 11, 19))).toBe("2026-12-19");
        const a = getDailyBundle("2026-12-19");
        const b = getDailyBundle("2026-12-19");
        expect(a.literacyCase.id).toBe(b.literacyCase.id);
        expect(a.radarCase.id).toBe(b.radarCase.id);
        expect(a.exoskeletonCase.id).toBe(b.exoskeletonCase.id);

        const store = createMemoryStorage();
        markDailyStepComplete("literacy", "2026-12-18", store);
        markDailyStepComplete("radar", "2026-12-18", store);
        expect(loadThinkProfile(store).daily.streak).toBe(0);

        markDailyStepComplete("exoskeleton", "2026-12-18", store);
        expect(loadThinkProfile(store).daily.streak).toBe(1);
        expect(loadThinkProfile(store).daily.totalDaysCompleted).toBe(1);

        recordCaseAttempt({ axis: "literacy", caseId: a.literacyCase.id, score: 1, confidence: "yakin" }, store, "2026-12-19");
        expect(loadThinkProfile(store).daily.completedSteps).toContain("literacy");
        markDailyStepComplete("radar", "2026-12-19", store);
        markDailyStepComplete("exoskeleton", "2026-12-19", store);
        expect(loadThinkProfile(store).daily.streak).toBe(2);

        markDailyStepComplete("literacy", "2026-12-21", store);
        markDailyStepComplete("radar", "2026-12-21", store);
        markDailyStepComplete("exoskeleton", "2026-12-21", store);
        expect(loadThinkProfile(store).daily.streak).toBe(1);
        expect(loadThinkProfile(store).daily.totalDaysCompleted).toBe(3);
    });
});
