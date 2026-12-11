import { GROQ_MODELS } from "./proxy-groq.js";
import { GEMINI_MODELS } from "./proxy-gemini.js";
import { ZAI_MODELS } from "./proxy-zai.js";
import { CF_AI_MODELS } from "./proxy-cf-ai.js";

function unique(list) {
    return Object.freeze([...new Set(list)]);
}

export const PROVIDER_MODELS = Object.freeze({
    groq: Object.freeze({ prefix: "g", models: unique([...GROQ_MODELS.heavy, ...GROQ_MODELS.fast]) }),
    gemini: Object.freeze({ prefix: "m", models: unique([...GEMINI_MODELS.heavy, ...GEMINI_MODELS.fast]) }),
    zai: Object.freeze({ prefix: "z", models: unique([...ZAI_MODELS]) }),
    cf: Object.freeze({ prefix: "c", models: unique([...CF_AI_MODELS.heavy, ...CF_AI_MODELS.fast]) })
});

export function aliasForProviderModel(provider, model) {
    const entry = PROVIDER_MODELS[provider];
    if (!entry || typeof model !== "string") return null;
    const idx = entry.models.indexOf(model);
    return idx >= 0 ? `${entry.prefix}${idx + 1}` : null;
}

export function resolvePreferredAlias(alias) {
    const match = /^([gmzc])(\d{1,3})$/.exec(typeof alias === "string" ? alias : "");
    if (!match) return null;
    for (const [provider, entry] of Object.entries(PROVIDER_MODELS)) {
        if (entry.prefix !== match[1]) continue;
        const model = entry.models[Number(match[2]) - 1];
        return model ? { provider, model } : null;
    }
    return null;
}

export function selectCandidateModels(baseModels, onlyModel = null, avoidModels = [], allowSkipAll = false) {
    if (onlyModel) return [onlyModel];
    if (!Array.isArray(avoidModels) || avoidModels.length === 0) return baseModels;
    const avoidSet = new Set(avoidModels);
    const filtered = baseModels.filter((m) => !avoidSet.has(m));
    if (filtered.length > 0) return filtered;
    return allowSkipAll ? [] : baseModels;
}
