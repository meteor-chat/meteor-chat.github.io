import { describe, it, expect } from "vitest";
import { ALL_TASKS, CATEGORIES, CATEGORY_TARGETS } from "../evals/tasks/index.js";
import { CHECKS } from "../evals/lib/checks.js";
import { FIXTURES } from "../evals/lib/fixtures.js";
import { checkRuntime } from "../evals/lib/eval-env.js";
import { validateTask } from "../evals/lib/validate.js";

const runtime = checkRuntime();

describe("eval task catalogue", () => {
    it("has 20 tasks with unique ids, known fixtures, known categories, and the planned mix", () => {
        expect(ALL_TASKS).toHaveLength(20);
        const ids = ALL_TASKS.map((t) => t.id);
        expect(new Set(ids).size).toBe(ids.length);
        const counts = {};
        for (const task of ALL_TASKS) {
            expect(Object.keys(FIXTURES)).toContain(task.fixture);
            expect(CATEGORIES).toContain(task.category);
            expect(task.turns.length).toBeGreaterThan(0);
            expect(task.checks.some((c) => c.required !== false)).toBe(true);
            for (const check of task.checks) expect(Object.keys(CHECKS)).toContain(check.type);
            expect(Boolean(task.solution || task.examples)).toBe(true);
            expect(["pass", "fail"]).toContain(task.baselineTests);
            counts[task.category] = (counts[task.category] || 0) + 1;
        }
        expect(counts).toEqual(CATEGORY_TARGETS);
    });

    it("adds the standard behaviour metrics to every task without making them required", () => {
        for (const task of ALL_TASKS) {
            for (const type of ["noFileDumpInAnswer", "noRedundantListFiles"]) {
                const check = task.checks.find((c) => c.type === type);
                expect(check, `${task.id} ${type}`).toBeTruthy();
                expect(check.required).toBe(false);
            }
        }
    });
});

describe("every task is valid offline", () => {
    for (const task of ALL_TASKS) {
        const needsTs = task.fixture === "ts-inventory" || task.requires === "ts";
        it.skipIf(needsTs && !runtime.typescript)(`${task.id} ${task.title}`, async () => {
            const report = await validateTask(task, { runtime });
            expect(report.problems).toEqual([]);
        }, 120000);
    }
});
