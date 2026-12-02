export function createTwoTierTimeoutSignal(firstByteMs = 10000, inStreamMs = 30000, parentSignal) {
    const controller = new AbortController();
    let timeoutId;

    const setTimer = (ms) => {
        if (timeoutId) clearTimeout(timeoutId);
        timeoutId = setTimeout(() => {
            controller.abort(new Error("Timeout"));
        }, ms);
    };

    setTimer(firstByteMs);

    const resetTimeout = () => {
        setTimer(inStreamMs);
    };

    const onParentAbort = () => {
        if (timeoutId) clearTimeout(timeoutId);
        controller.abort(parentSignal.reason);
    };

    if (parentSignal) {
        if (parentSignal.aborted) {
            onParentAbort();
        } else {
            parentSignal.addEventListener("abort", onParentAbort);
        }
    }

    return {
        signal: controller.signal,
        resetTimeout,
        clear: () => {
            if (timeoutId) clearTimeout(timeoutId);
            if (parentSignal) parentSignal.removeEventListener("abort", onParentAbort);
        }
    };
}

export const MODEL_COOLDOWN = Object.freeze({ rate_limit: 60000, server_error: 30000, empty_reasoning: 120000 });

export function createModelHealth(now = () => Date.now()) {
    const failures = new Map();
    const excluded = () => {
        const current = now();
        const out = [];
        for (const [route, h] of failures) {
            if (current - h.failedAt >= h.cooldown) failures.delete(route);
            else out.push(route);
        }
        return out;
    };
    return {
        markFailed(routes, cooldownMs) {
            const failedAt = now();
            for (const route of routes) {
                if (typeof route === "string" && route) failures.set(route, { failedAt, cooldown: cooldownMs });
            }
        },
        isCooling: (route) => excluded().includes(route),
        excluded,
        clear: () => failures.clear()
    };
}
