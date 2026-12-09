import { describe, it, expect } from "vitest";
import { latestAttempts, renderSummaryMarkdown, summarize } from "../evals/lib/report.js";

function attempt(taskId, category, repeat, status, overrides = {}) {
    return {
        taskId,
        title: `Tugas ${taskId}`,
        category,
        repeat,
        status,
        failedChecks: status === "fail" ? ["testsPass"] : [],
        checks: [{ name: "noMutations", type: "noMutations", required: true, pass: status === "pass" }],
        metrics: {
            turns: 1,
            steps: 4,
            tools: 4,
            toolFailed: 1,
            invalidArgs: 0,
            lengthStops: 0,
            limitReachedTurns: 0,
            mutations: 1,
            writeFileOnExisting: 0,
            listFilesCalls: 1,
            commands: 1,
            rejectedCommands: 0,
            verifiedEdit: true,
            fileDump: false,
            redundantListFiles: false,
            tokens: { prompt: 100, completion: 10, total: 110 },
            requests: 4
        },
        upstream: [{ provider: "groq", status: 200, servedModel: "openai/gpt-oss-120b", requestedModel: "openai/gpt-oss-120b" }],
        durationMs: 1000,
        ...overrides
    };
}

const results = [
    attempt("T01", "bug", 1, "pass"),
    attempt("T01", "bug", 2, "pass", { metrics: { ...attempt("T01", "bug", 2, "pass").metrics, steps: 6 } }),
    attempt("T02", "bug", 1, "pass"),
    attempt("T02", "bug", 2, "fail", { metrics: { ...attempt("T02", "bug", 2, "fail").metrics, verifiedEdit: false, fileDump: true, lengthStops: 1 } }),
    attempt("T13", "ambiguous", 1, "fail", { checks: [{ name: "noMutations", type: "noMutations", required: true, pass: false }], metrics: { ...attempt("T13", "ambiguous", 1, "fail").metrics, verifiedEdit: null, listFilesCalls: 3 } }),
    attempt("T13", "ambiguous", 2, "pass", { checks: [{ name: "noMutations", type: "noMutations", required: true, pass: true }], metrics: { ...attempt("T13", "ambiguous", 2, "pass").metrics, verifiedEdit: null } }),
    attempt("T19", "navigation", 1, "infra_error", { metrics: null, upstream: [{ provider: "groq", status: 429, servedModel: null, requestedModel: "openai/gpt-oss-120b" }], error: { code: "rate_limited" } }),
    attempt("T04", "bug", 1, "skipped", { metrics: null, upstream: [] })
];

describe("latestAttempts", () => {
    it("keeps the last record per task and repeat so resumed retries replace infra errors", () => {
        const merged = latestAttempts([attempt("T19", "navigation", 1, "infra_error"), attempt("T19", "navigation", 1, "pass")]);
        expect(merged).toHaveLength(1);
        expect(merged[0].status).toBe("pass");
    });
});

describe("summarize", () => {
    const s = summarize(results);

    it("counts pass rates without infra errors or skipped attempts", () => {
        expect(s.attempts).toBe(8);
        expect(s.counted).toBe(6);
        expect(s.passed).toBe(4);
        expect(s.passRate).toBeCloseTo(4 / 6);
        expect(s.infraErrors).toBe(1);
        expect(s.skipped).toBe(1);
        expect(s.infraRate).toBeCloseTo(1 / 8);
        expect(s.byCategory.bug).toEqual({ counted: 4, passed: 3, rate: 0.75 });
        expect(s.byCategory.ambiguous).toEqual({ counted: 2, passed: 1, rate: 0.5 });
        expect(s.byCategory.navigation).toEqual({ counted: 0, passed: 0, rate: null });
    });

    it("separates stable, mixed, and failing tasks", () => {
        expect(s.stableTasks).toEqual(["T01"]);
        expect(s.mixedTasks).toEqual(["T02", "T13"]);
        expect(s.failingTasks).toEqual([]);
        expect(s.byTask.T02.statuses).toEqual(["pass", "fail"]);
    });

    it("aggregates behaviour metrics over counted attempts", () => {
        expect(s.medianStepsPassed).toBe(4);
        expect(s.toolErrorRate).toBeCloseTo(6 / 24);
        expect(s.lengthStopRate).toBeCloseTo(1 / 26);
        expect(s.ambiguousNoEditRate).toBe(0.5);
        expect(s.verifiedEditRate).toBeCloseTo(3 / 4);
        expect(s.fileDumpRate).toBeCloseTo(1 / 6);
        expect(s.avgListFilesPerTurn).toBeCloseTo(8 / 6);
        expect(s.topFailedChecks).toEqual([["testsPass", 2]]);
    });

    it("counts quota use and serving providers across all attempts", () => {
        expect(s.requests).toBe(24);
        expect(s.tokens.total).toBe(660);
        expect(s.providers).toEqual({ groq: 6 });
        expect(s.models).toEqual({ "openai/gpt-oss-120b": 6 });
        expect(s.upstreamErrors).toEqual({ "groq 429": 1 });
    });
});

describe("renderSummaryMarkdown", () => {
    it("renders headline numbers, categories, tasks, and providers", () => {
        const md = renderSummaryMarkdown(summarize(results), {
            stamp: "2026-12-09T10-00-00Z",
            git: { commit: "abc1234", dirty: true },
            node: "v24.19.0",
            promptHash: "p123",
            toolsHash: "t456",
            dryRun: false,
            flags: { repeat: 2, profile: "all", maxRequests: 150 },
            providers: [{ name: "groq", keys: 2 }]
        });
        expect(md).toContain("# Meteor Agent eval 2026-12-09T10-00-00Z");
        expect(md).toContain("abc1234 (ada perubahan belum di-commit)");
        expect(md).toContain("| Tingkat lulus | 67% (4/6) |");
        expect(md).toContain("| bug | 3/4 | 75% |");
        expect(md).toContain("| navigation | 0/0 | - |");
        expect(md).toContain("| T02 | bug | pass, fail | testsPass |");
        expect(md).toContain("| groq | 6 |");
        expect(md.includes("\u2014")).toBe(false);
    });
});
