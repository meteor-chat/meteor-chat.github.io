export const DOMAIN_OPTIONS = [
    { key: "intelligence", label: "Intelligence Index" },
    { key: "engineering", label: "Engineering" },
    { key: "finance", label: "Finance & Accounting" },
    { key: "strategy", label: "Strategy & Ops" },
    { key: "legal", label: "Legal" },
    { key: "healthcare", label: "Healthcare & Medical" },
    { key: "economics", label: "Economics" }
];

export function formatMetric(value, decimals = 1, prefix = "", suffix = "") {
    if (typeof value !== "number" || !Number.isFinite(value)) return "—";
    return `${prefix}${value.toFixed(decimals)}${suffix}`;
}

export function getModelScore(model, domain = "intelligence") {
    const val = model?.evaluations?.[domain];
    return typeof val === "number" && Number.isFinite(val) ? val : null;
}

export function getValueRatio(model, domain = "intelligence") {
    const score = getModelScore(model, domain);
    const inputPrice = model?.pricing?.input;
    if (score === null || typeof inputPrice !== "number" || inputPrice <= 0) return null;
    return score / inputPrice;
}

function compareNullable(a, b, asc = false) {
    const aNull = a === null || a === undefined || !Number.isFinite(a);
    const bNull = b === null || b === undefined || !Number.isFinite(b);
    if (aNull && bNull) return 0;
    if (aNull) return 1;
    if (bNull) return -1;
    return asc ? a - b : b - a;
}

export function filterAndSortModels(models, { query = "", domain = "intelligence", sortBy = "score" } = {}) {
    const q = query.trim().toLowerCase();
    const filtered = (models || []).filter((m) => {
        if (!q) return true;
        return (
            (m.name || "").toLowerCase().includes(q) ||
            (m.creator || "").toLowerCase().includes(q) ||
            (m.slug || "").toLowerCase().includes(q)
        );
    });

    return [...filtered].sort((a, b) => {
        switch (sortBy) {
            case "speed":
                return compareNullable(a.performance_v3?.output_tps, b.performance_v3?.output_tps, false);
            case "ttft":
                return compareNullable(a.performance_v3?.ttft, b.performance_v3?.ttft, true);
            case "input_price":
                return compareNullable(a.pricing?.input, b.pricing?.input, true);
            case "output_price":
                return compareNullable(a.pricing?.output, b.pricing?.output, true);
            case "value":
                return compareNullable(getValueRatio(a, domain), getValueRatio(b, domain), false);
            case "score":
            default:
                return compareNullable(getModelScore(a, domain), getModelScore(b, domain), false);
        }
    });
}

export function computeParetoFrontier(points, { minimizeX = true, maximizeY = true } = {}) {
    const valid = (points || []).filter(
        (p) => typeof p.x === "number" && Number.isFinite(p.x) && typeof p.y === "number" && Number.isFinite(p.y)
    );
    const frontierIds = new Set();

    for (const candidate of valid) {
        const dominated = valid.some((other) => {
            if (other.id === candidate.id) return false;
            const xBetterOrEq = minimizeX ? other.x <= candidate.x : other.x >= candidate.x;
            const yBetterOrEq = maximizeY ? other.y >= candidate.y : other.y <= candidate.y;
            const xStrict = minimizeX ? other.x < candidate.x : other.x > candidate.x;
            const yStrict = maximizeY ? other.y > candidate.y : other.y < candidate.y;
            return xBetterOrEq && yBetterOrEq && (xStrict || yStrict);
        });
        if (!dominated) frontierIds.add(candidate.id);
    }

    const frontierPoints = valid
        .filter((p) => frontierIds.has(p.id))
        .sort((a, b) => (minimizeX ? a.x - b.x : b.x - a.x));

    return { frontierIds, frontierPoints };
}

export function estimateMonthlyCost(model, { inputM = 10, cacheM = 2, outputM = 3 } = {}) {
    const pIn = model?.pricing?.input;
    const pOut = model?.pricing?.output;
    if (typeof pIn !== "number" || typeof pOut !== "number") return null;
    const pCache = typeof model?.pricing?.cache_hit === "number" ? model.pricing.cache_hit : pIn;
    return inputM * pIn + cacheM * pCache + outputM * pOut;
}

export function parseCustomAaJson(rawText) {
    const parsed = JSON.parse(rawText);
    if (Array.isArray(parsed.languageModels)) {
        return {
            ...parsed,
            isSample: false
        };
    }
    if (Array.isArray(parsed.data)) {
        return {
            syncedAt: new Date().toISOString(),
            isSample: false,
            source: "Custom JSON Import",
            tier: parsed.tier || "free",
            intelligenceIndexVersion: parsed.intelligence_index_version || 5,
            languageModels: parsed.data.map((item) => {
                const ev = item.evaluations || {};
                const pr = item.pricing || {};
                const v3 = item.performance_v3 || {};
                const leg = item.performance || {};
                return {
                    id: item.id || item.slug || item.name,
                    name: item.name || "Unknown",
                    slug: item.slug || "",
                    release_date: item.release_date || null,
                    creator: item.model_creator?.name || "Unknown",
                    creator_color: item.model_creator?.color || "#38bdf8",
                    evaluations: {
                        intelligence: ev.artificial_analysis_intelligence_index ?? null,
                        finance: ev.artificial_analysis_finance_and_accounting_index ?? null,
                        strategy: ev.artificial_analysis_strategy_and_ops_index ?? null,
                        legal: ev.artificial_analysis_legal_index ?? null,
                        healthcare: ev.artificial_analysis_healthcare_and_medical_index ?? null,
                        engineering: ev.artificial_analysis_engineering_index ?? null,
                        economics: ev.artificial_analysis_economics_index ?? null
                    },
                    pricing: {
                        input: pr.price_1m_input_tokens ?? null,
                        output: pr.price_1m_output_tokens ?? null,
                        cache_hit: pr.price_1m_cache_hit_tokens ?? null
                    },
                    performance_v3: {
                        output_tps: v3.mean_output_tokens_per_second ?? leg.median_output_tokens_per_second ?? null,
                        ttft: v3.mean_time_to_first_token_seconds ?? leg.median_time_to_first_token_seconds ?? null,
                        ttfat: v3.mean_time_to_first_answer_token_seconds ?? leg.median_time_to_first_answer_token_seconds ?? null
                    },
                    eval_cost_total: item.artificial_analysis_intelligence_index_cost?.total_cost ?? null
                };
            }),
            mediaArenas: {}
        };
    }
    throw new Error("Format JSON tidak dikenali. Gunakan aa-snapshot.json atau respons /api/v2/language/models/free.");
}
