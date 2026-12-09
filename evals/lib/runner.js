import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { METEOR_AGENT_PROMPT } from "../../worker/meteor-prompt.js";
import { AGENT_TOOL_DEFINITIONS } from "../../src/agent/agent-tools.js";
import { createDryRunUpstream, DRY_RUN_ENV } from "./dry-run.js";
import { createEvalTransport } from "./eval-transport.js";
import { latestAttempts, renderSummaryMarkdown, summarize } from "./report.js";
import { runTask } from "./run-task.js";

export const EVALS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const DONE = new Set(["pass", "fail", "skipped"]);

function hash(text) {
    return createHash("sha256").update(text).digest("hex").slice(0, 12);
}

function gitInfo() {
    const run = (args) => execFileSync("git", args, { cwd: EVALS_DIR, encoding: "utf8", windowsHide: true }).trim();
    try {
        return { commit: run(["rev-parse", "--short=12", "HEAD"]), dirty: run(["status", "--porcelain"]).length > 0 };
    } catch {
        return { commit: null, dirty: null };
    }
}

export function stampNow(date = new Date()) {
    return date.toISOString().replace(/\.\d+Z$/, "Z").replace(/:/g, "-");
}

export function defaultOutDir(stamp) {
    return join(EVALS_DIR, "results", stamp);
}

function readResults(dir) {
    const file = join(dir, "results.jsonl");
    if (!existsSync(file)) return [];
    return readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
}

const HEAVY_FIELDS = new Set(["transcript", "diff", "commandLog", "turns"]);

function compactResult(res) {
    const rest = Object.fromEntries(Object.entries(res).filter(([key]) => !HEAVY_FIELDS.has(key)));
    return { ...rest, turns: (res.turns || []).map((t) => ({ prompt: t.prompt, text: t.text })), finishedAt: new Date().toISOString() };
}

function writeAttempt(dir, res) {
    const attemptDir = join(dir, "attempts", `${res.taskId}-${res.repeat}`);
    mkdirSync(attemptDir, { recursive: true });
    writeFileSync(join(attemptDir, "transcript.json"), JSON.stringify({ turns: res.turns, transcript: res.transcript || [] }, null, 2));
    writeFileSync(join(attemptDir, "diff.patch"), res.diff || "");
    writeFileSync(join(attemptDir, "commands.json"), JSON.stringify(res.commandLog || [], null, 2));
}

function writeSummary(dir, meta) {
    const summary = summarize(readResults(dir));
    writeFileSync(join(dir, "summary.json"), JSON.stringify(summary, null, 2));
    writeFileSync(join(dir, "summary.md"), renderSummaryMarkdown(summary, meta));
    return summary;
}

function describeAttempt(res) {
    const secs = ((res.durationMs || 0) / 1000).toFixed(1);
    if (res.status === "skipped") return `${res.taskId} #${res.repeat} skipped (${res.skipReason})`;
    const steps = res.metrics ? `${res.metrics.steps} langkah, ${res.metrics.requests} request` : "-";
    const extra = res.status === "fail" ? ` gagal: ${res.failedChecks.join(", ") || res.error?.message || "-"}` : res.error ? ` ${res.error.code || ""} ${res.error.message}` : "";
    return `${res.taskId} #${res.repeat} ${res.status} (${steps}, ${secs} dtk)${extra}`;
}

export async function runSuite({
    tasks,
    repeat,
    profile,
    maxRequests,
    minIntervalMs,
    outDir,
    resume = false,
    dryRun = false,
    nodePermission = true,
    loaded,
    runtime,
    out,
    signal = null,
    verbose = false
}) {
    mkdirSync(join(outDir, "attempts"), { recursive: true });
    const metaFile = join(outDir, "meta.json");
    const stamp = stampNow();
    let meta;
    if (resume && existsSync(metaFile)) {
        meta = JSON.parse(readFileSync(metaFile, "utf8"));
        meta.resumes = [...(meta.resumes || []), { at: stamp, tasks: tasks.map((t) => t.id), maxRequests }];
    } else {
        meta = {
            stamp,
            startedAt: new Date().toISOString(),
            git: gitInfo(),
            node: process.version,
            runtime,
            promptHash: hash(METEOR_AGENT_PROMPT),
            toolsHash: hash(JSON.stringify(AGENT_TOOL_DEFINITIONS)),
            dryRun,
            flags: { tasks: tasks.map((t) => t.id), repeat, profile, maxRequests, minIntervalMs, nodePermission },
            providers: loaded.providers,
            resumes: []
        };
    }
    writeFileSync(metaFile, JSON.stringify(meta, null, 2));

    const done = new Set(latestAttempts(readResults(outDir)).filter((r) => DONE.has(r.status)).map((r) => `${r.taskId}#${r.repeat}`));
    const transport = createEvalTransport({
        env: dryRun ? { ...DRY_RUN_ENV } : loaded.env,
        upstreamFetch: dryRun ? createDryRunUpstream() : fetch,
        minIntervalMs: dryRun ? 0 : minIntervalMs,
        maxRequests
    });

    let stopReason = null;
    outer: for (const task of tasks) {
        for (let r = 1; r <= repeat; r++) {
            if (done.has(`${task.id}#${r}`)) {
                out(`lewati ${task.id} #${r} (sudah selesai)`);
                continue;
            }
            if (signal?.aborted) {
                stopReason = "dihentikan pengguna";
                break outer;
            }
            if (transport.stats.requests >= maxRequests) {
                stopReason = `anggaran request habis (${maxRequests})`;
                break outer;
            }
            const res = await runTask(task, { transport, repeat: r, nodePermission, runtime, signal });
            if (res.status === "aborted") {
                stopReason = "dihentikan pengguna";
                break outer;
            }
            writeAttempt(outDir, res);
            appendFileSync(join(outDir, "results.jsonl"), `${JSON.stringify(compactResult(res))}\n`);
            out(describeAttempt(res));
            if (verbose) for (const c of res.checks) out(`    ${c.pass ? "ok  " : "GAGAL"} ${c.required ? "wajib " : "metrik"} ${c.name}: ${c.detail}`);
            if (res.error?.stop) {
                stopReason = res.error.code === "budget" ? `anggaran request habis (${maxRequests})` : `${res.error.code}: ${res.error.message}`;
                break outer;
            }
        }
    }

    const summary = writeSummary(outDir, meta);
    out("");
    out(`Lulus ${summary.passed}/${summary.counted}, infra_error ${summary.infraErrors}, dilewati ${summary.skipped}, request ${summary.requests}.`);
    out(`Ringkasan: ${join(outDir, "summary.md")}`);
    if (stopReason) {
        out(`Berhenti: ${stopReason}. Lanjutkan dengan: npm run eval:agent -- --resume "${outDir}"`);
        return 3;
    }
    return 0;
}
