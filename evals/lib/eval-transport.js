import { handleChatRequest, resetWorkerState } from "../../worker/chat-proxy.js";

const LOCAL_ORIGIN = "http://127.0.0.1";
const INFRA_CODES = new Set(["rate_limited", "daily_limit", "busy", "not_configured", "budget", "unavailable"]);
const STOP_CODES = new Set(["daily_limit", "budget", "not_configured"]);
const MODEL_SCAN_LIMIT = 65536;
const PROVIDER_HOSTS = Object.freeze({
    "api.groq.com": "groq",
    "openrouter.ai": "openrouter",
    "generativelanguage.googleapis.com": "gemini",
    "api.z.ai": "zai"
});

function requestedModelOf(url, init) {
    try {
        const body = JSON.parse(String(init?.body || ""));
        if (typeof body.model === "string") return body.model;
        if (Array.isArray(body.models)) return body.models.join(",");
    } catch {}
    const m = /\/models\/([^/:?]+)/.exec(url.pathname);
    return m ? m[1] : null;
}

async function scanServedModel(stream, entry) {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let text = "";
    try {
        while (text.length < MODEL_SCAN_LIMIT) {
            const { done, value } = await reader.read();
            if (done) break;
            text += decoder.decode(value, { stream: true });
            const m = /"model(?:Version)?"\s*:\s*"([^"]+)"/.exec(text);
            if (m) {
                entry.servedModel = m[1];
                break;
            }
        }
    } catch {}
    reader.cancel().catch(() => {});
}

function wrapUpstream(upstreamFetch, stats, now) {
    return async (input, init = {}) => {
        const url = new URL(String(input));
        const entry = {
            provider: PROVIDER_HOSTS[url.hostname] || url.hostname,
            host: url.hostname,
            path: url.pathname,
            requestedModel: requestedModelOf(url, init),
            servedModel: null,
            status: null,
            latencyMs: null
        };
        stats.upstream.push(entry);
        const started = now();
        try {
            const res = await upstreamFetch(input, init);
            entry.status = res.status;
            entry.latencyMs = now() - started;
            if (!res.ok || !res.body) return res;
            const [forWorker, forScan] = res.body.tee();
            scanServedModel(forScan, entry);
            return new Response(forWorker, { status: res.status, statusText: res.statusText, headers: res.headers });
        } catch (err) {
            entry.status = "network_error";
            entry.latencyMs = now() - started;
            throw err;
        }
    };
}

function budgetError(max) {
    const err = new Error(`Anggaran request eval habis (${max}).`);
    err.code = "budget";
    return err;
}

export function createEvalTransport({
    env,
    upstreamFetch = fetch,
    minIntervalMs = 2500,
    maxRequests = 150,
    now = () => Date.now(),
    sleep = (ms) => new Promise((r) => setTimeout(r, ms))
} = {}) {
    resetWorkerState();
    const stats = { requests: 0, maxRequests, upstream: [], budgetExhausted: false };
    const upstream = wrapUpstream(upstreamFetch, stats, now);
    let lastAt = null;

    async function fetchImpl(_url, init = {}) {
        if (stats.requests >= maxRequests) {
            stats.budgetExhausted = true;
            throw budgetError(maxRequests);
        }
        if (lastAt !== null && minIntervalMs > 0) {
            const wait = lastAt + minIntervalMs - now();
            if (wait > 0) await sleep(wait);
        }
        lastAt = now();
        stats.requests++;
        const request = new Request(`${LOCAL_ORIGIN}/api/chat`, {
            method: init.method || "POST",
            headers: { "Content-Type": "application/json", ...(init.headers || {}), Origin: LOCAL_ORIGIN },
            body: init.body,
            signal: init.signal || undefined
        });
        return handleChatRequest(request, env, upstream);
    }

    return { fetchImpl, stats };
}

export function classifyAttemptError(err) {
    if (err?.name === "AbortError") return { kind: "aborted", code: "aborted", stop: true };
    const code = typeof err?.code === "string" ? err.code : null;
    if (code && INFRA_CODES.has(code)) return { kind: "infra", code, stop: STOP_CODES.has(code) };
    return { kind: "agent", code, stop: false };
}
