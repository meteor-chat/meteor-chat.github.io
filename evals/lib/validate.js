import { evaluateChecks } from "./checks.js";
import { checkRuntime } from "./eval-env.js";
import { createEvalWorkspace } from "./eval-workspace.js";
import { getFixture, requirementMissing } from "./fixtures.js";
import { writeOverlay } from "./generators.js";
import { setupFunction } from "./run-task.js";
import { runAllowedCommand } from "./safe-command.js";

function emptyTelemetry() {
    return {
        steps: [],
        tools: { total: 0, byOutcome: { ok: 0, error: 0, rejected: 0, invalid_args: 0, unknown_tool: 0, nonzero_exit: 0 }, byName: {} },
        mutations: 0,
        writeFileOnExisting: 0,
        listFilesCalls: 0,
        commands: [],
        lengthStops: 0,
        limitReached: false,
        durationMs: 0,
        error: null
    };
}

function syntheticTurns(task, answer) {
    return task.turns.map((t, i) => ({
        prompt: t.prompt,
        text: i === task.turns.length - 1 ? answer : "",
        telemetry: emptyTelemetry(),
        messages: []
    }));
}

async function withWorkspace(task, fixture, nodePermission, fn) {
    const ws = await createEvalWorkspace({
        fixtureDir: fixture.dir,
        label: fixture.name,
        generate: fixture.generate,
        setup: setupFunction(task.setup),
        nodePermission
    });
    try {
        return await fn(ws);
    } finally {
        await ws.dispose();
    }
}

async function requiredResults(task, ws, answer, nodePermission) {
    const ctx = { root: ws.root, turns: syntheticTurns(task, answer), changedFiles: await ws.changedFiles(), commandLog: [], nodePermission };
    const results = await evaluateChecks(task.checks, ctx);
    return results.filter((r) => r.required);
}

function describeFailures(results) {
    return results.filter((r) => !r.pass).map((r) => `${r.name} (${r.detail})`).join("; ");
}

export async function validateTask(task, { runtime = checkRuntime(), nodePermission = true } = {}) {
    const problems = [];
    const fixture = getFixture(task.fixture);
    const missing = requirementMissing(task.requires || fixture.requires, runtime);
    if (missing) return { taskId: task.id, skipped: missing, problems };
    const answer = task.examples?.pass?.[0] || "";

    await withWorkspace(task, fixture, nodePermission, async (ws) => {
        const baseline = await runAllowedCommand(ws.root, "node --test", { nodePermission });
        const actual = baseline.exitCode === 0 ? "pass" : "fail";
        if (actual !== task.baselineTests) problems.push(`tes baseline ${actual}, deklarasi ${task.baselineTests}`);

        if (task.examples) {
            for (const good of task.examples.pass || []) {
                const results = await requiredResults(task, ws, good, nodePermission);
                if (results.some((r) => !r.pass)) problems.push(`contoh lulus ditolak: ${describeFailures(results)}`);
            }
            for (const bad of task.examples.fail || []) {
                const results = await requiredResults(task, ws, bad, nodePermission);
                if (results.every((r) => r.pass)) problems.push(`contoh gagal diterima: ${bad.slice(0, 60)}`);
            }
        }

        if (task.solution) {
            const results = await requiredResults(task, ws, answer, nodePermission);
            if (results.every((r) => r.pass)) problems.push("pemeriksa wajib sudah lulus sebelum ada perubahan");
        }
    });

    if (task.solution) {
        await withWorkspace(task, fixture, nodePermission, async (ws) => {
            writeOverlay(ws.root, task.solution);
            const results = await requiredResults(task, ws, answer, nodePermission);
            if (results.some((r) => !r.pass)) problems.push(`solusi tidak lulus: ${describeFailures(results)}`);
        });
    }

    return { taskId: task.id, skipped: null, problems };
}
