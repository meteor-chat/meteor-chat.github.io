import { describe, expect, it } from "vitest";
import {
    computeParetoFrontier,
    estimateMonthlyCost,
    filterAndSortModels,
    formatMetric,
    getValueRatio,
    parseCustomAaJson
} from "../src/ai/ai-metrics.js";
import { normalizeLanguageModel, normalizeMediaModel } from "../scripts/sync-aa-snapshot.mjs";

const SAMPLE_MODELS = [
    {
        id: "m1",
        name: "Alpha Pro",
        slug: "alpha-pro",
        creator: "Lab A",
        evaluations: { intelligence: 50, engineering: 55 },
        pricing: { input: 2.0, output: 8.0, cache_hit: 0.5 },
        performance_v3: { output_tps: 80, ttft: 1.5, ttfat: 10 }
    },
    {
        id: "m2",
        name: "Beta Fast",
        slug: "beta-fast",
        creator: "Lab B",
        evaluations: { intelligence: 35, engineering: 40 },
        pricing: { input: 0.2, output: 0.6, cache_hit: null },
        performance_v3: { output_tps: 180, ttft: 0.5, ttfat: 3 }
    },
    {
        id: "m3",
        name: "Gamma Slow Expensive",
        slug: "gamma-slow",
        creator: "Lab C",
        evaluations: { intelligence: 30, engineering: null },
        pricing: { input: 3.0, output: 10.0, cache_hit: 1.0 },
        performance_v3: { output_tps: 40, ttft: 3.0, ttfat: 20 }
    }
];

describe("ai-metrics", () => {
    it("formats null and finite numbers cleanly", () => {
        expect(formatMetric(null, 2, "$")).toBe("—");
        expect(formatMetric(undefined, 1)).toBe("—");
        expect(formatMetric(1.4, 2, "$")).toBe("$1.40");
        expect(formatMetric(62.36, 1, "", " tok/s")).toBe("62.4 tok/s");
    });

    it("filters by query and sorts with null values last", () => {
        const byEngineering = filterAndSortModels(SAMPLE_MODELS, { domain: "engineering", sortBy: "score" });
        expect(byEngineering.map((m) => m.id)).toEqual(["m1", "m2", "m3"]);

        const bySpeed = filterAndSortModels(SAMPLE_MODELS, { sortBy: "speed" });
        expect(bySpeed.map((m) => m.id)).toEqual(["m2", "m1", "m3"]);

        const searched = filterAndSortModels(SAMPLE_MODELS, { query: "lab b" });
        expect(searched.map((m) => m.id)).toEqual(["m2"]);
    });

    it("computes value ratio and Pareto frontier", () => {
        expect(getValueRatio(SAMPLE_MODELS[1], "intelligence")).toBeCloseTo(175, 5);

        const points = SAMPLE_MODELS.map((m) => ({
            id: m.id,
            x: m.pricing.input,
            y: m.evaluations.intelligence
        }));
        const { frontierIds, frontierPoints } = computeParetoFrontier(points);
        expect(frontierIds.has("m1")).toBe(true);
        expect(frontierIds.has("m2")).toBe(true);
        expect(frontierIds.has("m3")).toBe(false);
        expect(frontierPoints.map((p) => p.id)).toEqual(["m2", "m1"]);
    });

    it("estimates monthly cost and falls back to input price when cache_hit is null", () => {
        expect(estimateMonthlyCost(SAMPLE_MODELS[0], { inputM: 10, cacheM: 2, outputM: 3 })).toBeCloseTo(45, 5);
        expect(estimateMonthlyCost(SAMPLE_MODELS[1], { inputM: 10, cacheM: 2, outputM: 3 })).toBeCloseTo(4.2, 5);
    });

    it("parses raw Free API response JSON", () => {
        const raw = JSON.stringify({
            tier: "free",
            intelligence_index_version: 5,
            data: [
                {
                    id: "x1",
                    name: "Model X",
                    slug: "model-x",
                    model_creator: { name: "Creator X", color: "#111111" },
                    evaluations: { artificial_analysis_intelligence_index: 41.2 },
                    pricing: { price_1m_input_tokens: 0.5, price_1m_output_tokens: 1.5 },
                    performance_v3: { mean_output_tokens_per_second: 110, mean_time_to_first_token_seconds: 0.9 }
                }
            ]
        });
        const snap = parseCustomAaJson(raw);
        expect(snap.isSample).toBe(false);
        expect(snap.languageModels).toHaveLength(1);
        expect(snap.languageModels[0].evaluations.intelligence).toBe(41.2);
        expect(snap.languageModels[0].performance_v3.output_tps).toBe(110);
        expect(() => parseCustomAaJson("{}")).toThrow();
    });

    it("normalizes API v2 language and media payloads while preserving nulls", () => {
        const lang = normalizeLanguageModel({
            id: "l1",
            name: "GLM-5.3",
            slug: "glm-5-3",
            model_creator: { name: "Z AI", color: "#1c7ff8" },
            evaluations: { artificial_analysis_intelligence_index: 31.7, artificial_analysis_engineering_index: null },
            pricing: { price_1m_input_tokens: 1.4, price_1m_output_tokens: 4.4, price_1m_cache_hit_tokens: null },
            performance_v3: { mean_output_tokens_per_second: 62.36, mean_time_to_first_token_seconds: 3.45 }
        });
        expect(lang.evaluations.engineering).toBeNull();
        expect(lang.pricing.cache_hit).toBeNull();
        expect(lang.performance_v3.output_tps).toBe(62.36);

        const eloMedia = normalizeMediaModel({ id: "i1", name: "GPT Image", elo: 1266, ci_95: 11 }, "elo");
        expect(eloMedia.elo).toBe(1266);
        expect(eloMedia.ci_95).toBe(11);

        const werMedia = normalizeMediaModel({ id: "s1", name: "Transcribe", aa_wer_index: 0.045 }, "wer");
        expect(werMedia.aa_wer_index).toBe(0.045);
    });
});
