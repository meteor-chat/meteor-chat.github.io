import { describe, it, expect } from "vitest";
import { MODEL_TIERS, ROUTES, createModelPool } from "../worker/model-pool.js";

const SMALLEST = "liquid/lfm-3-1.7b:free";

function simulate(pool, route, requests, avoid = []) {
    const usage = new Map();
    const batches = [];
    for (let i = 0; i < requests; i += 1) {
        const models = pool.select(route, avoid);
        batches.push(models);
        for (const m of models) usage.set(m, (usage.get(m) || 0) + 1);
    }
    return { usage, batches };
}

describe("worker model pool", () => {
    it("holds every tier once, free variants in the free tiers, and the known routes", () => {
        const pool = createModelPool();
        const freeTiers = [...MODEL_TIERS.heavy, ...MODEL_TIERS.fast, ...MODEL_TIERS.last];
        expect(new Set(pool.models).size).toBe(pool.models.length);
        expect(pool.models).toHaveLength(freeTiers.length + MODEL_TIERS.pro.length);
        for (const m of freeTiers) expect(m).toMatch(/^[\w.-]+\/[\w.-]+:free$/);
        for (const m of MODEL_TIERS.pro) expect(m).not.toMatch(/:free$/);
        expect(ROUTES).toEqual(["micro", "standard", "heavy", "summary"]);
    });

    it("keeps the paid Pro tier separate, aliased, and used only by the pro route", () => {
        const pool = createModelPool();
        expect(MODEL_TIERS.pro.length).toBeGreaterThanOrEqual(3);
        expect(pool.models.slice(-MODEL_TIERS.pro.length)).toEqual([...MODEL_TIERS.pro]);
        for (const m of MODEL_TIERS.pro) {
            expect(pool.aliasFor(m)).toMatch(/^r\d+$/);
            expect(pool.modelForAlias(pool.aliasFor(m))).toBe(m);
        }
        for (const batch of simulate(pool, "pro", 12).batches) {
            expect(batch).toHaveLength(3);
            for (const m of batch) expect(MODEL_TIERS.pro).toContain(m);
        }
        for (const route of ROUTES) {
            for (const batch of simulate(createModelPool(), route, 30).batches) {
                for (const m of batch) expect(MODEL_TIERS.pro).not.toContain(m);
            }
        }
    });

    it("keeps the active free model pool with slow or small models only in the last tier", () => {
        const pool = createModelPool();
        const freeModels = pool.models.filter((m) => !MODEL_TIERS.pro.includes(m));
        expect(freeModels).toHaveLength(11);
        expect(MODEL_TIERS.last).toEqual(["liquid/lfm-3-1.7b:free", "recursive/flint-v1.1:free"]);
        expect(freeModels.slice(-2)).toEqual([...MODEL_TIERS.last]);
        const all = [...MODEL_TIERS.heavy, ...MODEL_TIERS.fast, ...MODEL_TIERS.last];
        expect(new Set(all).size).toBe(all.length);
        expect(MODEL_TIERS.heavy.length).toBeGreaterThanOrEqual(3);
        expect(MODEL_TIERS.fast.length).toBeGreaterThanOrEqual(3);
        for (const removed of ["poolside/laguna-xs-2.1:free", "inclusionai/ling-3.2-flash:free"]) expect(pool.models).not.toContain(removed);
    });

    it("always returns three distinct pool models for every route", () => {
        const pool = createModelPool();
        for (const route of ROUTES) {
            for (const batch of simulate(pool, route, 40).batches) {
                expect(batch).toHaveLength(3);
                expect(new Set(batch).size).toBe(3);
                for (const m of batch) expect(pool.models).toContain(m);
            }
        }
    });

    it("draws from the route tier and rotates across all of it", () => {
        const heavy = simulate(createModelPool(), "heavy", 12);
        for (const batch of heavy.batches) for (const m of batch) expect(MODEL_TIERS.heavy).toContain(m);
        for (const m of MODEL_TIERS.heavy) expect(heavy.usage.get(m), m).toBeGreaterThan(0);
        for (const route of ["micro", "standard", "summary"]) {
            const fast = simulate(createModelPool(), route, 12);
            for (const batch of fast.batches) for (const m of batch) expect(MODEL_TIERS.fast).toContain(m);
            for (const m of MODEL_TIERS.fast) expect(fast.usage.get(m), m).toBeGreaterThan(0);
        }
    });

    it("moves to a disjoint group on consecutive heavy requests and spreads load evenly", () => {
        const { batches } = simulate(createModelPool(), "heavy", 2);
        expect(batches[0].filter((m) => batches[1].includes(m))).toHaveLength(0);
        const { usage } = simulate(createModelPool(), "heavy", 60);
        const counts = MODEL_TIERS.heavy.map((m) => usage.get(m));
        expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    });

    it("never puts the smallest model in a batch while others are available", () => {
        for (const route of ROUTES) {
            for (const batch of simulate(createModelPool(), route, 60).batches) expect(batch).not.toContain(SMALLEST);
        }
    });

    it("skips cooling and avoided models and borrows from other tiers", () => {
        let t = 0;
        const pool = createModelPool({ now: () => t });
        pool.markFailed(MODEL_TIERS.heavy.slice(0, 3), 1000);
        const avoid = MODEL_TIERS.heavy.slice(3, 5).map((m) => pool.aliasFor(m));
        for (const batch of simulate(pool, "heavy", 10, avoid).batches) {
            expect(batch).toHaveLength(3);
            for (const m of MODEL_TIERS.heavy.slice(0, 5)) expect(batch).not.toContain(m);
            expect(batch[0]).toBe(MODEL_TIERS.heavy[5]);
        }
        expect(pool.excluded()).toHaveLength(3);
        t = 1000;
        expect(pool.excluded()).toEqual([]);
    });

    it("still answers when every model is cooling and tops up when too few remain", () => {
        const pool = createModelPool();
        pool.markFailed(pool.models, 60000);
        const all = pool.select("heavy");
        expect(all).toHaveLength(3);
        expect(MODEL_TIERS.heavy).toContain(all[0]);
        pool.clear();
        pool.markFailed(pool.models.filter((m) => m !== MODEL_TIERS.heavy[0]), 60000);
        const few = pool.select("heavy");
        expect(few[0]).toBe(MODEL_TIERS.heavy[0]);
        expect(new Set(few).size).toBe(3);
    });

    it("maps models to stable opaque aliases, including dated upstream ids", () => {
        const pool = createModelPool();
        pool.models.forEach((m, i) => {
            expect(pool.aliasFor(m)).toBe(`r${i + 1}`);
            expect(pool.modelForAlias(`r${i + 1}`)).toBe(m);
        });
        const lightning = "nvidia/nemotron-3.5-lightning:free";
        expect(pool.aliasFor("nvidia/nemotron-3.5-lightning-20260807")).toBe(pool.aliasFor(lightning));
        expect(pool.aliasFor("nvidia/nemotron-3.5-lightning")).toBe(pool.aliasFor(lightning));
        expect(pool.aliasFor("other/model")).toBeNull();
        expect(pool.aliasFor("")).toBeNull();
        expect(pool.aliasFor(null)).toBeNull();
        expect(pool.modelForAlias("r0")).toBeNull();
        expect(pool.modelForAlias("r999")).toBeNull();
        expect(pool.modelForAlias("x1")).toBeNull();
        expect(pool.modelForAlias(undefined)).toBeNull();
    });

    it("works with small custom tiers and an empty pool", () => {
        const tiny = createModelPool({ tiers: { heavy: ["a/h:free"], fast: ["a/f:free"], last: [] } });
        expect(tiny.select("heavy")).toEqual(["a/h:free", "a/f:free"]);
        expect(tiny.select("micro")).toEqual(["a/f:free", "a/h:free"]);
        const empty = createModelPool({ tiers: { heavy: [], fast: [], last: [] } });
        expect(empty.select("heavy")).toEqual([]);
    });
});
