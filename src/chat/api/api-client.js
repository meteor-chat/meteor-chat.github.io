import { PROVIDERS, SYSTEM_MESSAGE, CHOICE_GUIDE, TUTOR_GUIDE } from "../../core/config.js";
import { state } from "../../core/app-state.js";
import { parseStream } from "./api-stream.js";
import { stripThinkTags, getMaxTokens, getQueryType, isChoiceQuery, isLogicOrMathQuery, isTutorQuery } from "../../core/text-utils.js";
import { trimMessages, getScheduleContext, getLastUserText } from "../history.js";
import { ensureJadwal } from "../../core/template-loader.js";
import { getFeatureContext } from "../feature-context.js";
import { createModelHealth, createTwoTierTimeoutSignal, MODEL_COOLDOWN, selectModels } from "./api-dispatch.js";

export class ApiError extends Error {
    constructor(message, status, type, cooldown = 0, scope = "upstream") {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.type = type;
        this.cooldown = cooldown;
        this.scope = scope;
    }
}

const KEY_COOLDOWN = {
    rate_limit: 10000,
    auth_error: 3600000,
    not_found: 3600000,
    server_error: 30000,
    default: 10000
};

export function classifyError(status, retryAfterHeader, errorBody = "") {
    if (status === 401 || status === 402) {
        return new ApiError("Akses ditolak atau kredit habis (401/402).", status, "AUTH", KEY_COOLDOWN.auth_error);
    }
    if (status === 429) {
        let cd = KEY_COOLDOWN.rate_limit;
        const platform = (/free-models-per-|requests per (day|minute)|daily/i).test(errorBody);
        if ((/free-models-per-day|daily|requests per day/i).test(errorBody)) {
            cd = KEY_COOLDOWN.auth_error;
        } else if (retryAfterHeader) {
            const parsed = parseInt(retryAfterHeader, 10);
            if (!isNaN(parsed) && parsed > 0) {
                cd = Math.min(parsed * 1000, 60000);
            }
        }
        return new ApiError("Terlalu banyak request (429).", status, "RATE_LIMIT", cd, platform ? "platform" : "upstream");
    }
    if (status === 503 && /OPENROUTER_API_KEYS/i.test(errorBody)) {
        return new ApiError("Server API key belum dikonfigurasi di Cloudflare Secrets.", status, "FATAL", 0);
    }
    if (status === 404 && errorBody.includes('"error"')) {
        return new ApiError("Model sementara tidak tersedia (404).", status, "MODEL_UNAVAILABLE", MODEL_COOLDOWN.empty_reasoning);
    }
    if ((status === 404 || status === 405) && !errorBody.includes('"error"')) {
        return new ApiError("Endpoint AI chat (/api/chat) tidak tersedia di hosting ini. Gunakan versi Cloudflare Workers.", status, "FATAL", 0);
    }
    if (status >= 500) {
        return new ApiError(`Gangguan server dari provider (${status}).`, status, "SERVER", KEY_COOLDOWN.server_error);
    }
    return new ApiError(`Permintaan ditolak oleh server (${status}).`, status, "FATAL", 0);
}

const MIN_ANSWER_TOKENS = 2048;
const RETRY_ESCALATED_TOKENS = 3584;
const SHORT_TRUNCATED_WORDS = 120;
const MAX_ATTEMPTS = 6;
const MAX_HIDDEN_REASONING_MS = 14000;
const MAX_HIDDEN_REASONING_CHARS = 6000;
const countWords = (text) => text.trim().split(/\s+/).filter(Boolean).length;

const modelHealth = createModelHealth();
let currentModelIndex = 0;

export function getModelCooldowns() {
    return modelHealth.excluded();
}

export function resetApiHealth() {
    modelHealth.clear();
    currentModelIndex = 0;
}

export async function callChatAPI(messages, onChunk, onStatus = null) {
    let sysContent = SYSTEM_MESSAGE;
    const trimmed = trimMessages(messages);
    const lastText = getLastUserText(messages);
    const now = new Date();
    const timeStr = now.toISOString().slice(0, 16).replace("T", " ") + " UTC";
    let contextSuffix = `\n\n[System Note: Current time is ${timeStr}]`;
    if (isChoiceQuery(lastText)) contextSuffix += "\n" + CHOICE_GUIDE;
    if (isTutorQuery(lastText, messages)) contextSuffix += "\n" + TUTOR_GUIDE;
    let hasSchedule = false;
    if (!state.jadwalData) await ensureJadwal();
    const scheduleText = getScheduleContext(lastText, state.jadwalData, messages);
    if (scheduleText) {
        contextSuffix += `\n[System Note: Berikut adalah data jadwal kuliah saat ini:\n${scheduleText}]`;
        hasSchedule = true;
    }
    const featureText = getFeatureContext(lastText, messages);
    if (featureText) {
        contextSuffix += `\n[System Note: Panduan fitur web Meteor:\n${featureText}]`;
    }
    const sysMsg = { role: "system", content: sysContent + contextSuffix };
    const apiMessages = trimmed;
    state.abortController = new AbortController();
    const provider = PROVIDERS.openrouter;
    const modelList = provider.models;
    let attempts = 0;
    let lastError = null;
    let truncatedFallback = null;
    let limitReasoning = true;
    let escalateTokens = false;
    const queryType = getQueryType(lastText);
    const needsFullReasoning = queryType === "heavy" || isLogicOrMathQuery(lastText);

    while (attempts < MAX_ATTEMPTS) {
        if (attempts > 0 && typeof onStatus === "function") {
            onStatus("Mencoba model lain...");
        }
        const baseTokens = Math.max(getMaxTokens(lastText), MIN_ANSWER_TOKENS);
        const maxTokens = escalateTokens ? Math.max(baseTokens, RETRY_ESCALATED_TOKENS) : baseTokens;
        const { models: selectedModels, nextIndex } = selectModels(modelList, queryType, currentModelIndex, 3, modelHealth.excluded());
        currentModelIndex = nextIndex;

        const payload = {
            models: selectedModels,
            messages: [sysMsg, ...apiMessages],
            stream: true,
            max_tokens: maxTokens,
            temperature: 0.6,
            top_p: 0.9,
            stream_options: { include_usage: true }
        };
        if (!needsFullReasoning && limitReasoning) payload.reasoning = { effort: "low" };
        let receivedChunks = false;
        let receivedVisibleContent = false;
        let fullText = "";
        let streamModel = null;
        let stalledReasoning = false;
        let hiddenReasoningTimer = null;

        const attemptAbort = new AbortController();
        const onUserAbort = () => attemptAbort.abort(state.abortController?.signal?.reason);
        state.abortController.signal.addEventListener("abort", onUserAbort, { once: true });
        const { signal, resetTimeout, clear } = createTwoTierTimeoutSignal(10000, 30000, attemptAbort.signal);

        const clearAttempt = () => {
            clear();
            if (hiddenReasoningTimer) {
                clearTimeout(hiddenReasoningTimer);
                hiddenReasoningTimer = null;
            }
            state.abortController?.signal?.removeEventListener("abort", onUserAbort);
        };

        const abortStalledReasoning = () => {
            if (receivedVisibleContent || stalledReasoning) return;
            stalledReasoning = true;
            attemptAbort.abort(new Error("ReasoningStalled"));
        };

        try {
            attempts++;
            const res = await fetch(provider.url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
                signal
            });
            if (!res.ok) {
                clearAttempt();
                const errBody = await res.text().catch(() => "");
                const retryAfter = res.headers.get("Retry-After");
                const apiErr = classifyError(res.status, retryAfter, errBody);
                lastError = apiErr;
                if (apiErr.type === "RATE_LIMIT" && apiErr.scope === "upstream") {
                    modelHealth.markFailed(selectedModels, MODEL_COOLDOWN.rate_limit);
                } else if (apiErr.type === "SERVER") {
                    modelHealth.markFailed(selectedModels, MODEL_COOLDOWN.server_error);
                } else if (apiErr.type === "MODEL_UNAVAILABLE") {
                    modelHealth.markFailed(selectedModels, MODEL_COOLDOWN.empty_reasoning);
                }
                if (apiErr.type === "FATAL" && limitReasoning && payload.reasoning && (/reasoning/i).test(errBody)) {
                    limitReasoning = false;
                    continue;
                }
                if (apiErr.type === "FATAL") {
                    throw apiErr;
                }
                if (apiErr.type === "AUTH" || apiErr.type === "RATE_LIMIT" || apiErr.type === "SERVER") {
                    await new Promise((r) => setTimeout(r, 1000));
                }
                continue;
            }

            hiddenReasoningTimer = setTimeout(abortStalledReasoning, MAX_HIDDEN_REASONING_MS);

            const { usage, finishReason, model } = await parseStream(
                res.body,
                (chunk) => {
                    receivedChunks = true;
                    fullText += chunk;
                    const visibleText = stripThinkTags(fullText);
                    if (visibleText) {
                        if (!receivedVisibleContent) {
                            receivedVisibleContent = true;
                            if (hiddenReasoningTimer) {
                                clearTimeout(hiddenReasoningTimer);
                                hiddenReasoningTimer = null;
                            }
                        }
                        onChunk(visibleText);
                    }
                },
                () => {
                    resetTimeout();
                },
                (_delta, totalReasoningChars, detectedModel) => {
                    if (detectedModel && !streamModel) streamModel = detectedModel;
                    if (!receivedVisibleContent && totalReasoningChars > MAX_HIDDEN_REASONING_CHARS) {
                        abortStalledReasoning();
                        throw new Error("ReasoningStalled");
                    }
                }
            );
            clearAttempt();
            const answeredModel = model || streamModel;
            let cleanText = stripThinkTags(fullText);
            if (!cleanText) {
                const failedTarget = answeredModel || selectedModels[0];
                if (failedTarget) {
                    modelHealth.markFailed([failedTarget], MODEL_COOLDOWN.empty_reasoning);
                }
                escalateTokens = true;
                lastError = new ApiError("Pesan kosong dari provider.", 204, "EMPTY");
                continue;
            }
            if (usage) {
                const logEntry = {
                    timestamp: Date.now(),
                    prompt_tokens: usage.prompt_tokens,
                    completion_tokens: usage.completion_tokens,
                    total_tokens: usage.total_tokens,
                    hasSchedule,
                    provider: "openrouter",
                    model: answeredModel,
                    finishReason,
                    reasoning_tokens: usage.completion_tokens_details?.reasoning_tokens ?? 0
                };
                state.usageLog.push(logEntry);
            }
            if (finishReason === "length" && countWords(cleanText) < SHORT_TRUNCATED_WORDS) {
                truncatedFallback = truncatedFallback || { text: cleanText, usage, finishReason, model: answeredModel };
                lastError = new ApiError("Jawaban terpotong terlalu pendek.", 206, "EMPTY");
                if (answeredModel) modelHealth.markFailed([answeredModel], MODEL_COOLDOWN.server_error);
                escalateTokens = true;
                continue;
            }
            return { text: cleanText, usage, finishReason, model: answeredModel };
        } catch (e) {
            clearAttempt();
            if (state.abortController.signal.aborted) {
                const abortErr = new Error("AbortError");
                abortErr.name = "AbortError";
                throw abortErr;
            }
            if (stalledReasoning) {
                const failedTarget = streamModel || selectedModels[0];
                if (failedTarget) {
                    modelHealth.markFailed([failedTarget], MODEL_COOLDOWN.empty_reasoning);
                }
                escalateTokens = true;
                lastError = new ApiError("Model terlalu lama berpikir tanpa mengeluarkan jawaban.", 408, "EMPTY");
                continue;
            }
            if (e.message === "Timeout" || e.name === "TimeoutError") {
                modelHealth.markFailed(selectedModels, MODEL_COOLDOWN.server_error);
                lastError = new ApiError("Koneksi timeout (tidak ada respon terlalu lama).", 408, "SERVER", KEY_COOLDOWN.server_error);
                continue;
            }
            if (e instanceof ApiError) throw e;
            if (receivedChunks && fullText) {
                const cleanText = stripThinkTags(fullText);
                if (cleanText) {
                    return { text: cleanText, usage: null, finishReason: "interrupted" };
                }
            }
            lastError = e;
        }
    }
    if (truncatedFallback) return truncatedFallback;
    if (lastError) throw lastError;
    throw new Error("Gagal menghubungi AI. Coba lagi.");
}
