import { runAgentTurn } from "../../src/agent/agent-loop.js";
import { buildAgentHistory, createTurnRecord } from "../../src/agent/agent-history.js";
import { createCheckpointStore } from "../../src/agent/checkpoint-store.js";
import { loadWorkspaceRules } from "../../src/agent/rules-loader.js";
import { failedToolCount } from "../../src/agent/agent-telemetry.js";
import { CHECKS, evaluateChecks } from "./checks.js";
import { checkRuntime } from "./eval-env.js";
import { classifyAttemptError } from "./eval-transport.js";
import { createEvalWorkspace } from "./eval-workspace.js";
import { getFixture, requirementMissing } from "./fixtures.js";
import { writeOverlay } from "./generators.js";

export function setupFunction(setup) {
    if (!setup) return null;
    if (typeof setup === "function") return setup;
    return (root) => writeOverlay(root, setup);
}

function sumTokens(turns) {
    const tokens = { prompt: 0, completion: 0, total: 0 };
    for (const t of turns) {
        for (const s of t.telemetry?.steps || []) {
            tokens.prompt += s.usage?.prompt_tokens || 0;
            tokens.completion += s.usage?.completion_tokens || 0;
            tokens.total += s.usage?.total_tokens || 0;
        }
    }
    return tokens;
}

async function standardMetrics(ctx, requests) {
    const tel = ctx.turns.map((t) => t.telemetry).filter(Boolean);
    const sum = (fn) => tel.reduce((s, t) => s + (fn(t) || 0), 0);
    const verified = await CHECKS.ranTestsAfterLastEdit({}, ctx);
    const dump = await CHECKS.noFileDumpInAnswer({}, ctx);
    const listing = await CHECKS.noRedundantListFiles({}, ctx);
    return {
        turns: ctx.turns.length,
        steps: sum((t) => t.steps.length),
        tools: sum((t) => t.tools.total),
        toolFailed: sum((t) => failedToolCount(t)),
        invalidArgs: sum((t) => t.tools.byOutcome.invalid_args),
        lengthStops: sum((t) => t.lengthStops),
        limitReachedTurns: tel.filter((t) => t.limitReached).length,
        mutations: sum((t) => t.mutations),
        writeFileOnExisting: sum((t) => t.writeFileOnExisting),
        listFilesCalls: sum((t) => t.listFilesCalls),
        commands: ctx.commandLog.length,
        rejectedCommands: ctx.commandLog.filter((c) => c.status === "rejected").length,
        verifiedEdit: verified.applicable ? verified.pass : null,
        fileDump: !dump.pass,
        redundantListFiles: !listing.pass,
        tokens: sumTokens(ctx.turns),
        requests
    };
}

export async function runTask(task, { transport, repeat = 1, nodePermission = true, runtime = checkRuntime(), signal = null, now = () => Date.now() } = {}) {
    const base = { taskId: task.id, title: task.title, category: task.category, repeat };
    const fixture = getFixture(task.fixture);
    const skipReason = requirementMissing(task.requires || fixture.requires, runtime);
    if (skipReason) return { ...base, status: "skipped", skipReason, checks: [], failedChecks: [], metrics: null, turns: [], upstream: [] };

    const started = now();
    const requestsBefore = transport.stats.requests;
    const upstreamBefore = transport.stats.upstream.length;
    const ws = await createEvalWorkspace({
        fixtureDir: fixture.dir,
        label: fixture.name,
        generate: fixture.generate,
        setup: setupFunction(task.setup),
        nodePermission
    });
    const records = [];
    const turns = [];
    let error = null;
    try {
        for (const turn of task.turns) {
            const tree = await ws.listFiles({ dir: ".", maxDepth: 4 });
            const rules = await loadWorkspaceRules(ws, tree.items || []);
            const history = buildAgentHistory(records, turn.prompt);
            const entry = { prompt: turn.prompt, text: "", telemetry: null, messages: [] };
            turns.push(entry);
            try {
                const res = await runAgentTurn({
                    workspace: ws,
                    history,
                    rulesText: rules.text,
                    autoApproveEdits: true,
                    checkpoints: createCheckpointStore(),
                    requestApproval: async () => ({ approved: true }),
                    fetchImpl: transport.fetchImpl,
                    signal
                });
                entry.text = res.text || "";
                entry.telemetry = res.telemetry;
                entry.messages = res.turnMessages || [];
                records.push(createTurnRecord({ user: turn.prompt, text: res.text, turnMessages: res.turnMessages || [], checkpointId: res.checkpointId }));
            } catch (err) {
                entry.telemetry = err?.telemetry || null;
                const cls = classifyAttemptError(err);
                error = { message: err?.message || String(err), code: cls.code, kind: cls.kind, stop: cls.stop, turn: turns.length };
                break;
            }
        }

        const diff = await ws.diff();
        const changedFiles = await ws.changedFiles();
        const ctx = { root: ws.root, turns, changedFiles, commandLog: ws.commandLog, nodePermission };
        const requests = transport.stats.requests - requestsBefore;
        const upstream = transport.stats.upstream.slice(upstreamBefore);
        const infra = error && error.kind !== "agent";
        const checks = infra ? [] : await evaluateChecks(task.checks, ctx);
        const failedChecks = checks.filter((c) => c.required && !c.pass).map((c) => c.name);
        const status = error?.kind === "aborted" ? "aborted" : infra ? "infra_error" : !error && failedChecks.length === 0 ? "pass" : "fail";
        return {
            ...base,
            status,
            error,
            checks,
            failedChecks,
            metrics: await standardMetrics(ctx, requests),
            turns: turns.map((t) => ({ prompt: t.prompt, text: t.text, telemetry: t.telemetry })),
            transcript: turns.map((t) => ({ prompt: t.prompt, messages: t.messages, text: t.text })),
            upstream,
            diff,
            changedFiles,
            commandLog: ws.commandLog.map((c) => ({ ...c })),
            durationMs: now() - started
        };
    } finally {
        await ws.dispose();
    }
}
