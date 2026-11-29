import { mkdirSync, writeFileSync } from "node:fs";
import process from "node:process";

const BASE_URL = "https://artificialanalysis.ai/api/v2";

export const MEDIA_ENDPOINTS = [
    { key: "text_to_image", label: "Text-to-Image v2.1", group: "image", metric: "elo", path: "/media/text-to-image/models/free" },
    { key: "image_editing", label: "Image Editing v2.1", group: "image", metric: "elo", path: "/media/image-editing/models/free" },
    { key: "text_to_video", label: "Text-to-Video Silent v2.1", group: "video", metric: "elo", path: "/media/text-to-video/models/free" },
    { key: "image_to_video", label: "Image-to-Video Silent v2.1", group: "video", metric: "elo", path: "/media/image-to-video/models/free" },
    { key: "text_to_video_audio", label: "Text-to-Video Audio v2.1", group: "video", metric: "elo", path: "/media/text-to-video-audio/models/free" },
    { key: "image_to_video_audio", label: "Image-to-Video Audio v2.1", group: "video", metric: "elo", path: "/media/image-to-video-audio/models/free" },
    { key: "text_to_speech", label: "Text-to-Speech Arena", group: "speech", metric: "elo", path: "/media/text-to-speech/models/free" },
    { key: "speech_to_speech", label: "Speech-to-Speech", group: "speech", metric: "s2s", path: "/media/speech-to-speech/models/free" },
    { key: "speech_to_text", label: "Speech-to-Text (WER)", group: "speech", metric: "wer", path: "/media/speech-to-text/models/free" },
    { key: "music_instrumental", label: "Music Instrumental v1.1", group: "music", metric: "elo", path: "/media/music/instrumental/models/free" },
    { key: "music_vocal", label: "Music With Vocals v1.1", group: "music", metric: "elo", path: "/media/music/with-vocals/models/free" }
];

function numOrNull(val) {
    return typeof val === "number" && Number.isFinite(val) ? val : null;
}

export function normalizeLanguageModel(item) {
    const ev = item?.evaluations || {};
    const pr = item?.pricing || {};
    const v3 = item?.performance_v3 || {};
    const legacy = item?.performance || {};
    const cost = item?.artificial_analysis_intelligence_index_cost || {};

    return {
        id: item?.id || "",
        name: item?.name || "Unknown",
        slug: item?.slug || "",
        release_date: item?.release_date || null,
        creator: item?.model_creator?.name || "Unknown",
        creator_color: item?.model_creator?.color || "#38bdf8",
        evaluations: {
            intelligence: numOrNull(ev.artificial_analysis_intelligence_index),
            finance: numOrNull(ev.artificial_analysis_finance_and_accounting_index),
            strategy: numOrNull(ev.artificial_analysis_strategy_and_ops_index),
            legal: numOrNull(ev.artificial_analysis_legal_index),
            healthcare: numOrNull(ev.artificial_analysis_healthcare_and_medical_index),
            engineering: numOrNull(ev.artificial_analysis_engineering_index),
            economics: numOrNull(ev.artificial_analysis_economics_index)
        },
        pricing: {
            input: numOrNull(pr.price_1m_input_tokens),
            output: numOrNull(pr.price_1m_output_tokens),
            cache_hit: numOrNull(pr.price_1m_cache_hit_tokens)
        },
        performance_v3: {
            output_tps: numOrNull(v3.mean_output_tokens_per_second) ?? numOrNull(legacy.median_output_tokens_per_second),
            ttft: numOrNull(v3.mean_time_to_first_token_seconds) ?? numOrNull(legacy.median_time_to_first_token_seconds),
            ttfat: numOrNull(v3.mean_time_to_first_answer_token_seconds) ?? numOrNull(legacy.median_time_to_first_answer_token_seconds)
        },
        eval_cost_total: numOrNull(cost.total_cost)
    };
}

export function normalizeMediaModel(item, metric) {
    const base = {
        id: item?.id || "",
        name: item?.name || "Unknown",
        slug: item?.slug || null,
        creator: item?.model_creator?.name || "Unknown"
    };
    if (metric === "elo") {
        return {
            ...base,
            elo: numOrNull(item?.elo),
            ci_95: numOrNull(item?.ci_95)
        };
    }
    if (metric === "s2s") {
        return {
            ...base,
            bba_score: numOrNull(item?.bba_score),
            fdb_score: numOrNull(item?.fdb_score),
            tau_voice_score: numOrNull(item?.tau_voice_score)
        };
    }
    return {
        ...base,
        aa_wer_index: numOrNull(item?.aa_wer_index)
    };
}

async function fetchJson(path, apiKey) {
    const res = await fetch(`${BASE_URL}${path}`, {
        headers: {
            "x-api-key": apiKey,
            Accept: "application/json"
        }
    });
    if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} on ${path}: ${body.slice(0, 200)}`);
    }
    return {
        json: await res.json(),
        headers: {
            tier: res.headers.get("X-AA-Tier"),
            limit: res.headers.get("X-RateLimit-Limit"),
            remaining: res.headers.get("X-RateLimit-Remaining")
        }
    };
}

async function fetchAllLanguageModels(apiKey) {
    const models = [];
    let page = 1;
    let hasMore = true;
    let tier = "free";
    let intelligenceIndexVersion = 5;
    let rateMeta = null;

    while (hasMore && page <= 10) {
        const { json, headers } = await fetchJson(`/language/models/free?page=${page}`, apiKey);
        tier = json.tier || tier;
        if (json.intelligence_index_version != null) {
            intelligenceIndexVersion = json.intelligence_index_version;
        }
        if (Array.isArray(json.data)) {
            for (const row of json.data) {
                models.push(normalizeLanguageModel(row));
            }
        }
        rateMeta = headers;
        hasMore = Boolean(json.pagination?.has_more);
        page += 1;
    }

    return { models, tier, intelligenceIndexVersion, rateMeta };
}

export async function buildSnapshot(apiKey) {
    const lang = await fetchAllLanguageModels(apiKey);
    const media = {};
    let rateMeta = lang.rateMeta;

    for (const ep of MEDIA_ENDPOINTS) {
        const { json, headers } = await fetchJson(ep.path, apiKey);
        rateMeta = headers;
        const rows = Array.isArray(json.data)
            ? json.data.map((item) => normalizeMediaModel(item, ep.metric))
            : [];
        media[ep.key] = {
            label: ep.label,
            group: ep.group,
            metric: ep.metric,
            items: rows
        };
    }

    return {
        syncedAt: new Date().toISOString(),
        isSample: false,
        source: "https://artificialanalysis.ai/api/v2",
        tier: lang.tier,
        intelligenceIndexVersion: lang.intelligenceIndexVersion,
        rateLimit: rateMeta,
        languageModels: lang.models,
        mediaArenas: media
    };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));
if (isMain) {
    const apiKey = process.env.AA_API_KEY?.trim();
    if (!apiKey) {
        console.error("Missing AA_API_KEY environment variable.");
        process.exit(1);
    }
    const snapshot = await buildSnapshot(apiKey);
    const root = new URL("../", import.meta.url);
    const outDir = new URL("assets/data/", root);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(new URL("aa-snapshot.json", outDir), JSON.stringify(snapshot, null, 2) + "\n", "utf8");
    console.log(`Synced ${snapshot.languageModels.length} language models and ${Object.keys(snapshot.mediaArenas).length} media arenas.`);
}
