const OUTCOMES = Object.freeze(["ok", "error", "rejected", "invalid_args", "unknown_tool", "nonzero_exit"]);

export function createTurnTelemetry(now = () => Date.now()) {
    const startedAt = now();
    const data = {
        steps: [],
        tools: { total: 0, byOutcome: Object.fromEntries(OUTCOMES.map((o) => [o, 0])), byName: {} },
        mutations: 0,
        writeFileOnExisting: 0,
        listFilesCalls: 0,
        commands: [],
        lengthStops: 0,
        limitReached: false,
        durationMs: 0,
        error: null
    };

    return {
        data,
        step(entry) {
            data.steps.push(entry);
            if (entry.finishReason === "length") data.lengthStops++;
        },
        tool(name, outcome) {
            const key = name || "unknown";
            data.tools.total++;
            data.tools.byOutcome[outcome] = (data.tools.byOutcome[outcome] || 0) + 1;
            const slot = data.tools.byName[key] || { total: 0, failed: 0 };
            slot.total++;
            if (outcome !== "ok") slot.failed++;
            data.tools.byName[key] = slot;
            if (key === "list_files") data.listFilesCalls++;
        },
        command(command, { exitCode = null, rejected = false, error = null } = {}) {
            data.commands.push({ command, exitCode, rejected, error });
        },
        mutation() {
            data.mutations++;
        },
        overwrite() {
            data.writeFileOnExisting++;
        },
        finish({ limitReached = false, error = null } = {}) {
            data.limitReached = limitReached;
            data.error = error ? String(error.message || error) : null;
            data.durationMs = Math.max(0, now() - startedAt);
            return data;
        }
    };
}

export function failedToolCount(telemetry) {
    if (!telemetry?.tools) return 0;
    return telemetry.tools.total - (telemetry.tools.byOutcome?.ok || 0);
}
