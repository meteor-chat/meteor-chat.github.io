export const MODEL_TIERS = Object.freeze({
    heavy: Object.freeze([
        "nvidia/nemotron-3.5-super-vl:free",
        "nvidia/nemotron-3-ultra-550b-a55b:free",
        "google/gemma-4-31b-it:free",
        "particle-ai/particle-1:free",
        "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
        "scaledown/toolcall:free"
    ]),
    fast: Object.freeze([
        "baidu/ernie-5.5-flash-preview:free",
        "google/gemma-4-26b-a4b-it:free",
        "nvidia/nemotron-3.5-lightning:free"
    ]),
    last: Object.freeze([
        "liquid/lfm-3-1.7b:free",
        "recursive/flint-v1.1:free"
    ]),
    pro: Object.freeze([
        "google/gemini-2.5-flash-lite",
        "openai/gpt-4o-mini",
        "deepseek/deepseek-chat"
    ])
});

export const ROUTES = Object.freeze(["micro", "standard", "heavy", "summary"]);
export const POOL_COOLDOWN = Object.freeze({ rate_limit: 60000, server_error: 30000, unavailable: 120000 });
const PICK_COUNT = 3;
const ALIAS_PATTERN = /^r(\d{1,3})$/;

function unique(list) {
    return [...new Set(list)];
}

export function createModelPool({ tiers = MODEL_TIERS, now = () => Date.now() } = {}) {
    const models = unique([...tiers.fast, ...tiers.heavy, ...tiers.last, ...(tiers.pro || [])]);
    const failures = new Map();
    const cursors = new Map();

    const excluded = () => {
        const current = now();
        const out = [];
        for (const [model, h] of failures) {
            if (current - h.failedAt >= h.cooldown) failures.delete(model);
            else out.push(model);
        }
        return out;
    };

    const aliasFor = (modelId) => {
        if (typeof modelId !== "string" || !modelId) return null;
        let best = -1;
        let bestLen = 0;
        models.forEach((id, i) => {
            const base = id.replace(/:free$/, "");
            const hit = modelId === id || modelId === base || modelId.startsWith(`${base}-`) || modelId.startsWith(`${base}:`);
            if (hit && base.length > bestLen) {
                best = i;
                bestLen = base.length;
            }
        });
        return best >= 0 ? `r${best + 1}` : null;
    };

    const modelForAlias = (alias) => {
        const match = ALIAS_PATTERN.exec(typeof alias === "string" ? alias : "");
        return match ? models[Number(match[1]) - 1] || null : null;
    };

    const select = (route, avoidAliases = []) => {
        const isPro = route === "pro";
        const isHeavy = route === "heavy" || route === "agent";
        const proList = isPro && Array.isArray(tiers.pro) && tiers.pro.length > 0 ? tiers.pro : null;
        const primaryAll = unique(proList || (isHeavy ? tiers.heavy : tiers.fast));
        const restAll = unique([...(isHeavy ? tiers.fast : tiers.heavy), ...tiers.last]).filter((m) => !primaryAll.includes(m));
        const ranked = [...primaryAll, ...restAll];
        if (ranked.length === 0) return [];
        const avoid = avoidAliases.map(modelForAlias).filter(Boolean);
        const skip = new Set([...excluded(), ...avoid]);
        let primary = primaryAll.filter((m) => !skip.has(m));
        let rest = restAll.filter((m) => !skip.has(m));
        if (primary.length + rest.length === 0) {
            primary = primaryAll;
            rest = restAll;
        }
        const key = isPro ? "pro" : isHeavy ? "heavy" : "fast";
        const cursor = cursors.get(key) || 0;
        const num = Math.min(PICK_COUNT, ranked.length);
        const selected = [];
        for (let i = 0; i < Math.min(num, primary.length); i++) {
            selected.push(primary[(cursor + i) % primary.length]);
        }
        for (const m of [...rest, ...ranked]) {
            if (selected.length >= num) break;
            if (!selected.includes(m)) selected.push(m);
        }
        cursors.set(key, (cursor + num) % Math.max(1, primary.length));
        return selected;
    };

    return {
        models,
        select,
        aliasFor,
        modelForAlias,
        excluded,
        markFailed(list, cooldownMs) {
            const failedAt = now();
            for (const model of list) failures.set(model, { failedAt, cooldown: cooldownMs });
        },
        clear() {
            failures.clear();
            cursors.clear();
        }
    };
}
