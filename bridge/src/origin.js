export const DEFAULT_ORIGINS = Object.freeze(["https://meteor.fqh.workers.dev"]);

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function normalizeOrigin(value) {
    if (typeof value !== "string") return null;
    try {
        const url = new URL(value.trim());
        if (url.protocol !== "http:" && url.protocol !== "https:") return null;
        return url.origin;
    } catch {
        return null;
    }
}

export function buildOriginSet(extra = [], { includeDefaults = true, allowLocalhost = false } = {}) {
    const origins = new Set();
    if (includeDefaults) for (const origin of DEFAULT_ORIGINS) origins.add(origin);
    for (const item of extra) {
        const clean = normalizeOrigin(item);
        if (clean) origins.add(clean);
    }
    return { origins, allowLocalhost };
}

export function isOriginAllowed(origin, policy) {
    const clean = normalizeOrigin(origin);
    if (!clean) return false;
    if (policy.origins.has(clean)) return true;
    if (!policy.allowLocalhost) return false;
    return LOOPBACK_HOSTS.has(new URL(clean).hostname);
}

export function isHostAllowed(hostHeader, port) {
    if (typeof hostHeader !== "string") return false;
    const host = hostHeader.trim().toLowerCase();
    return host === `127.0.0.1:${port}` || host === `localhost:${port}` || host === `[::1]:${port}`;
}
