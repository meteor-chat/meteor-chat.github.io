function parseAllowedOrigins(env) {
    const origins = new Set();
    const raw = env?.ALLOWED_ORIGINS;
    if (typeof raw === "string" && raw.trim()) {
        for (const part of raw.split(/[\n,;]+/)) {
            const clean = part.trim().replace(/\/+$/, "");
            if (clean) origins.add(clean);
        }
    }
    return origins;
}

function isLocalhostOrigin(origin) {
    try {
        const u = new URL(origin);
        return u.hostname === "localhost" || u.hostname === "127.0.0.1";
    } catch {
        return false;
    }
}

export function isAllowedOrigin(request, env) {
    const reqOrigin = new URL(request.url).origin;
    const origin = request.headers.get("Origin");
    if (origin) {
        const clean = origin.replace(/\/+$/, "");
        if (clean === reqOrigin) return { allowed: true, origin: clean, isCors: false };
        if (isLocalhostOrigin(clean) && isLocalhostOrigin(reqOrigin)) {
            return { allowed: true, origin: clean, isCors: true };
        }
        const extra = parseAllowedOrigins(env);
        if (extra.has(clean)) return { allowed: true, origin: clean, isCors: true };
        return { allowed: false, origin: clean, isCors: false };
    }
    const fetchSite = request.headers.get("Sec-Fetch-Site");
    if (fetchSite === "same-origin") {
        return { allowed: true, origin: reqOrigin, isCors: false };
    }
    return { allowed: false, origin: null, isCors: false };
}

export function corsHeaders(originCheck) {
    const h = { "Cache-Control": "no-store" };
    if (originCheck.isCors && originCheck.origin) {
        h["Access-Control-Allow-Origin"] = originCheck.origin;
        h["Access-Control-Allow-Methods"] = "POST, OPTIONS";
        h["Access-Control-Allow-Headers"] = "Content-Type";
        h["Vary"] = "Origin";
    }
    return h;
}

export function jsonResponse(data, status, originCheck, extraHeaders = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            ...corsHeaders(originCheck),
            ...extraHeaders
        }
    });
}
