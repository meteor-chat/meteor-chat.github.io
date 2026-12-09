import { CHAT_ENDPOINT, CHOICE_GUIDE, LOGIC_GUIDE, MATH_GUIDE, TUTOR_GUIDE } from "../../core/config.js";
import { state } from "../../core/app-state.js";
import { parseStream } from "./api-stream.js";
import {
    stripThinkTags,
    getMaxTokens,
    getQueryType,
    hasMathExpression,
    isChoiceQuery,
    isHardMathQuery,
    isLogicOrMathQuery,
    isLogicQuery,
    isTutorQuery
} from "../../core/text-utils.js";
import { trimMessages, getScheduleContext, getLastUserText } from "../history.js";
import { ensureJadwal } from "../../core/template-loader.js";
import { getFeatureContext } from "../feature-context.js";
import { createModelHealth, createTwoTierTimeoutSignal, MODEL_COOLDOWN } from "./api-dispatch.js";
import { ApiError, CLIENT_ERROR_TEXT, classifyError } from "./api-errors.js";

export { ApiError, classifyError };

const MIN_ANSWER_TOKENS = 2048;
const RETRY_ESCALATED_TOKENS = 3584;
const SHORT_TRUNCATED_WORDS = 120;
const MAX_ATTEMPTS = 6;
export const FULL_REASONING = Object.freeze({ ms: 60000, chars: 40000, maxTokens: 8192 });
export const LOW_REASONING = Object.freeze({ ms: 14000, chars: 6000 });
export const HEAVY_DEADLINE_MS = 90000;
const countWords = (text) => text.trim().split(/\s+/).filter(Boolean).length;

const modelHealth = createModelHealth();

export function getRouteCooldowns() {
    return modelHealth.excluded();
}

export function resetApiHealth() {
    modelHealth.clear();
}

const COOLDOWN_BY_TYPE = Object.freeze({
    SERVER: MODEL_COOLDOWN.server_error,
    MODEL_UNAVAILABLE: MODEL_COOLDOWN.empty_reasoning
});

function cooldownFor(apiErr) {
    if (apiErr.type === "RATE_LIMIT") return apiErr.scope === "upstream" ? MODEL_COOLDOWN.rate_limit : 0;
    return COOLDOWN_BY_TYPE[apiErr.type] || 0;
}

async function buildSystemNote(messages, lastText) {
    const timeStr = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
    let note = `[System Note: Current time is ${timeStr}]`;
    const tutorActive = isTutorQuery(lastText, messages);
    if (isChoiceQuery(lastText)) note += "\n" + CHOICE_GUIDE;
    if (tutorActive) note += "\n" + TUTOR_GUIDE;
    if (!tutorActive) {
        const logic = isLogicQuery(lastText);
        if (isHardMathQuery(lastText) || (!logic && hasMathExpression(lastText))) note += "\n" + MATH_GUIDE;
        if (logic) note += "\n" + LOGIC_GUIDE;
    }
    if (!state.jadwalData) await ensureJadwal();
    const scheduleText = getScheduleContext(lastText, state.jadwalData, messages);
    if (scheduleText) note += `\n[System Note: Berikut adalah data jadwal kuliah saat ini:\n${scheduleText}]`;
    const featureText = getFeatureContext(lastText, messages);
    if (featureText) note += `\n[System Note: Panduan fitur web Meteor:\n${featureText}]`;
    return { note, hasSchedule: Boolean(scheduleText) };
}

export async function callChatAPI(messages, onChunk, onProgress = null) {
    const lastText = getLastUserText(messages);
    const { note, hasSchedule } = await buildSystemNote(messages, lastText);
    const sysMsg = { role: "system", content: note };
    const apiMessages = trimMessages(messages);
    state.abortController = new AbortController();
    let attempts = 0;
    let lastError = null;
    let truncatedFallback = null;
    let limitReasoning = true;
    let escalateTokens = false;
    const queryType = getQueryType(lastText);
    let fullReasoning = queryType === "heavy" || isLogicOrMathQuery(lastText);
    const deadline = fullReasoning ? Date.now() + HEAVY_DEADLINE_MS : Infinity;
    const progress = (event) => {
        if (typeof onProgress === "function") onProgress(event);
    };
    const downgrade = () => {
        escalateTokens = true;
        if (fullReasoning) {
            fullReasoning = false;
            return true;
        }
        return false;
    };
    let simplified = false;

    while (attempts < MAX_ATTEMPTS) {
        const budget = fullReasoning ? FULL_REASONING : LOW_REASONING;
        if (attempts > 0) {
            if (Date.now() + budget.ms > deadline) break;
            progress({ type: "retry", simplified });
            simplified = false;
        }
        const baseTokens = Math.max(getMaxTokens(lastText), MIN_ANSWER_TOKENS);
        const maxTokens = fullReasoning
            ? FULL_REASONING.maxTokens
            : escalateTokens ? Math.max(baseTokens, RETRY_ESCALATED_TOKENS) : baseTokens;
        const payload = {
            route: fullReasoning ? "heavy" : queryType,
            avoid: modelHealth.excluded(),
            messages: [sysMsg, ...apiMessages],
            stream: true,
            max_tokens: maxTokens,
            temperature: 0.6,
            top_p: 0.9,
            stream_options: { include_usage: true }
        };
        if (limitReasoning) payload.reasoning = fullReasoning ? "deep" : "low";
        let receivedVisibleContent = false;
        let fullText = "";
        let streamRoute = null;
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
            const res = await fetch(CHAT_ENDPOINT, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
                signal
            });
            if (!res.ok) {
                clearAttempt();
                const errBody = await res.text().catch(() => "");
                const apiErr = classifyError(res.status, res.headers.get("Retry-After"), errBody);
                lastError = apiErr;
                const cooldown = cooldownFor(apiErr);
                if (cooldown > 0) modelHealth.markFailed(apiErr.avoid, cooldown);
                if (apiErr.type === "REASONING" && limitReasoning && payload.reasoning) {
                    limitReasoning = false;
                    continue;
                }
                if (apiErr.type === "FATAL" || apiErr.type === "REASONING") throw apiErr;
                if (apiErr.type === "RATE_LIMIT" || apiErr.type === "SERVER") {
                    await new Promise((r) => setTimeout(r, 1000));
                }
                continue;
            }

            hiddenReasoningTimer = setTimeout(abortStalledReasoning, budget.ms);

            const { usage, finishReason, route } = await parseStream(
                res.body,
                (chunk) => {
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
                () => resetTimeout(),
                (totalChars, stage, detectedRoute) => {
                    if (detectedRoute && !streamRoute) streamRoute = detectedRoute;
                    if (!receivedVisibleContent) progress({ type: "thinking", chars: totalChars, stage });
                    if (!receivedVisibleContent && totalChars > budget.chars) {
                        abortStalledReasoning();
                        throw new Error("ReasoningStalled");
                    }
                },
                signal
            );
            clearAttempt();
            const answeredRoute = route || streamRoute;
            const cleanText = stripThinkTags(fullText);
            if (!cleanText) {
                modelHealth.markFailed([answeredRoute], MODEL_COOLDOWN.empty_reasoning);
                simplified = downgrade();
                lastError = new ApiError(CLIENT_ERROR_TEXT.empty, 204, "EMPTY");
                continue;
            }
            if (usage) {
                state.usageLog.push({
                    timestamp: Date.now(),
                    prompt_tokens: usage.prompt_tokens,
                    completion_tokens: usage.completion_tokens,
                    total_tokens: usage.total_tokens,
                    hasSchedule,
                    route: answeredRoute,
                    finishReason,
                    reasoning_tokens: usage.completion_tokens_details?.reasoning_tokens ?? 0
                });
            }
            if (finishReason === "length" && countWords(cleanText) < SHORT_TRUNCATED_WORDS) {
                truncatedFallback = truncatedFallback || { text: cleanText, usage, finishReason, route: answeredRoute };
                lastError = new ApiError(CLIENT_ERROR_TEXT.empty, 206, "EMPTY");
                modelHealth.markFailed([answeredRoute], MODEL_COOLDOWN.server_error);
                simplified = downgrade();
                continue;
            }
            return { text: cleanText, usage, finishReason, route: answeredRoute };
        } catch (e) {
            clearAttempt();
            if (!streamRoute && typeof e?.route === "string") streamRoute = e.route;
            if (state.abortController.signal.aborted) {
                const abortErr = new Error("AbortError");
                abortErr.name = "AbortError";
                throw abortErr;
            }
            if (stalledReasoning) {
                modelHealth.markFailed([streamRoute], MODEL_COOLDOWN.empty_reasoning);
                simplified = downgrade();
                lastError = new ApiError(CLIENT_ERROR_TEXT.empty, 408, "EMPTY");
                continue;
            }
            if (e.message === "Timeout" || e.name === "TimeoutError") {
                modelHealth.markFailed([streamRoute], MODEL_COOLDOWN.server_error);
                if (streamRoute) simplified = downgrade();
                lastError = new ApiError(CLIENT_ERROR_TEXT.timeout, 408, "SERVER");
                continue;
            }
            if (e instanceof ApiError && !e.stream) throw e;
            const partial = stripThinkTags(fullText);
            if (receivedVisibleContent && partial) {
                return { text: partial, usage: null, finishReason: "interrupted", route: streamRoute };
            }
            modelHealth.markFailed([streamRoute], MODEL_COOLDOWN.server_error);
            lastError = e instanceof ApiError ? e : new ApiError(CLIENT_ERROR_TEXT.offline, 0, "NETWORK");
        }
    }
    if (truncatedFallback) return truncatedFallback;
    if (lastError) throw lastError;
    throw new ApiError(CLIENT_ERROR_TEXT.empty, 0, "EMPTY");
}
