import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import process from "node:process";
import { runAgentTurn } from "../../src/agent/agent-loop.js";
import { createMemoryWorkspace } from "../../src/agent/workspace-idb.js";
import { ALL_TASKS, selectTasks } from "../tasks/index.js";
import { PROFILES, PROVIDERS, checkRuntime, loadEvalEnv, maskKey } from "./eval-env.js";
import { classifyAttemptError, createEvalTransport } from "./eval-transport.js";
import { createEvalWorkspace } from "./eval-workspace.js";
import { FIXTURES, getFixture, requirementMissing } from "./fixtures.js";
import { defaultOutDir, runSuite, stampNow } from "./runner.js";
import { runAllowedCommand } from "./safe-command.js";
import { validateTask } from "./validate.js";

export const CLI_OPTIONS = Object.freeze({
    help: { type: "boolean", short: "h" },
    "check-env": { type: "boolean" },
    "check-fixtures": { type: "boolean" },
    ping: { type: "boolean" },
    list: { type: "boolean" },
    validate: { type: "boolean" },
    run: { type: "boolean" },
    task: { type: "string" },
    tasks: { type: "string" },
    repeat: { type: "string" },
    profile: { type: "string" },
    "max-requests": { type: "string" },
    "min-interval-ms": { type: "string" },
    out: { type: "string" },
    resume: { type: "string" },
    "dry-run": { type: "boolean" },
    "env-file": { type: "string" },
    "no-node-permission": { type: "boolean" }
});

const HELP = [
    "Pemakaian: npm run eval:agent -- <mode> [opsi]",
    "",
    "Mode tanpa model:",
    "  --check-env              Periksa kredensial dan runtime",
    "  --check-fixtures         Jalankan tes baseline setiap fixture",
    "  --list                   Daftar tugas",
    "  --validate               Uji validitas tugas secara offline (bisa dengan --tasks)",
    "",
    "Mode dengan model (memakai kuota):",
    "  --ping                   Satu giliran kecil untuk cek koneksi",
    "  --task <id>              Jalankan satu tugas, tampilkan detail pemeriksa",
    "  --run                    Jalankan semua tugas (atau yang dipilih dengan --tasks)",
    "  --tasks <id,id|category:x>  Pilih tugas, juga menjalankan run",
    "  --resume <folder>        Lanjutkan run yang terputus",
    "",
    "Opsi:",
    "  --repeat <n>             Ulangan per tugas (bawaan 2, --task bawaan 1)",
    `  --profile <nama>         ${PROFILES.join(" | ")} (bawaan all)`,
    "  --max-requests <n>       Batas request ke worker per run (bawaan 150)",
    "  --min-interval-ms <n>    Jeda minimal antar request (bawaan 2500)",
    "  --out <folder>           Folder hasil (bawaan evals/results/<waktu>)",
    "  --env-file <path>        File kredensial (bawaan .dev.vars)",
    "  --dry-run                Pakai model tiruan offline, tanpa kuota",
    "  --no-node-permission     Jalankan tes tanpa izin Node (tidak disarankan)",
    "  -h, --help               Tampilkan bantuan"
];

class UsageError extends Error {}

function intFlag(values, name, fallback, min, max) {
    const raw = values[name];
    if (raw === undefined) return fallback;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min || n > max) throw new UsageError(`--${name} harus bilangan bulat ${min} sampai ${max}.`);
    return n;
}

function runtimeLines(rt) {
    const yes = (v) => (v ? "ya" : "tidak");
    return [
        "Runtime:",
        `  Node ${rt.node} (${rt.nodeOk ? "ok" : "butuh >= 22.13"})`,
        `  Permission model: ${yes(rt.permission)}`,
        `  Test isolation none: ${yes(rt.testIsolation)}`,
        `  TypeScript (.ts): ${yes(rt.typescript)}`,
        `  git: ${rt.git || "tidak ditemukan"}`
    ];
}

function credentialLines(file, loaded) {
    const lines = [`Kredensial: ${file}`];
    for (const p of loaded.providers) {
        const provider = PROVIDERS.find((x) => x.name === p.name);
        lines.push(`  ${p.name}: ${p.keys} key (${provider.parse(loaded.env).map(maskKey).join(", ")})`);
    }
    return lines;
}

export async function checkEnv({ file, profile, out, deps = {} }) {
    const rt = (deps.checkRuntime || checkRuntime)();
    let ok = rt.nodeOk && Boolean(rt.git);
    try {
        for (const line of credentialLines(file, (deps.loadEvalEnv || loadEvalEnv)({ file, profile }))) out(line);
    } catch (err) {
        out(`Kredensial: ${err.message}`);
        ok = false;
    }
    for (const line of runtimeLines(rt)) out(line);
    return ok ? 0 : 1;
}

export async function checkFixtures({ out, nodePermission = true, runtime = checkRuntime() }) {
    let ok = true;
    for (const name of Object.keys(FIXTURES)) {
        const fixture = getFixture(name);
        const missing = requirementMissing(fixture.requires, runtime);
        if (missing) {
            out(`  ${name}: dilewati (${missing})`);
            continue;
        }
        const ws = await createEvalWorkspace({ fixtureDir: fixture.dir, label: name, generate: fixture.generate, nodePermission });
        try {
            const files = (await ws.changedFiles()).length;
            const res = await runAllowedCommand(ws.root, "node --test", { nodePermission });
            const count = /pass (\d+)/.exec(res.output)?.[1] ?? "?";
            const failed = /fail (\d+)/.exec(res.output)?.[1] ?? "?";
            const good = res.exitCode === 0 && files === 0;
            if (!good) ok = false;
            out(`  ${name}: ${good ? "ok" : "GAGAL"} (tes lulus ${count}, gagal ${failed}, exit ${res.exitCode})`);
        } finally {
            await ws.dispose();
        }
    }
    return ok ? 0 : 1;
}

function listTasks(out) {
    out("Id  Kategori     Fixture        Judul");
    for (const t of ALL_TASKS) out(`${t.id} ${t.category.padEnd(12)} ${t.fixture.padEnd(14)} ${t.title}`);
    return 0;
}

async function validateTasks(tasks, { out, nodePermission }) {
    let bad = 0;
    for (const task of tasks) {
        const report = await validateTask(task, { nodePermission });
        if (report.skipped) out(`${task.id} dilewati (${report.skipped})`);
        else if (report.problems.length === 0) out(`${task.id} valid`);
        else {
            bad++;
            out(`${task.id} TIDAK VALID: ${report.problems.join(" | ")}`);
        }
    }
    return bad === 0 ? 0 : 1;
}

async function ping({ loaded, out }) {
    const transport = createEvalTransport({ env: loaded.env, minIntervalMs: 0, maxRequests: 2 });
    try {
        const res = await runAgentTurn({
            workspace: createMemoryWorkspace({}),
            history: [{ role: "user", content: "Balas dengan satu kata: siap" }],
            fetchImpl: transport.fetchImpl,
            requestApproval: async () => ({ approved: false })
        });
        out(`Jawaban: ${String(res.text || "").slice(0, 200)}`);
        out(`Langkah: ${res.steps}, alias rute: ${res.telemetry.steps.map((s) => s.route || "-").join(", ")}`);
        const tokens = res.telemetry.steps.reduce((s, x) => s + (x.usage?.total_tokens || 0), 0);
        out(`Token: ${tokens || "-"}`);
        return 0;
    } catch (err) {
        const cls = classifyAttemptError(err);
        out(`Gagal: ${cls.code || cls.kind}: ${err.message}`);
        return 1;
    } finally {
        await new Promise((r) => setTimeout(r, 20));
        for (const u of transport.stats.upstream) {
            out(`  ${u.provider} ${u.status} model ${u.servedModel || u.requestedModel || "?"} ${u.latencyMs ?? "?"} ms`);
        }
    }
}

function resolveDir(path) {
    return isAbsolute(path) ? path : resolve(process.cwd(), path);
}

function readMeta(dir) {
    const file = join(dir, "meta.json");
    if (!existsSync(file)) throw new UsageError(`Folder resume tidak berisi meta.json: ${dir}`);
    return JSON.parse(readFileSync(file, "utf8"));
}

export async function main(argv, { stdout = (s) => console.log(s), stderr = (s) => console.error(s), signal = null, deps = {} } = {}) {
    let values;
    try {
        ({ values } = parseArgs({ args: argv, options: CLI_OPTIONS, allowPositionals: false, strict: true }));
    } catch (err) {
        stderr(err.message);
        return 2;
    }
    const file = values["env-file"] || ".dev.vars";
    const profile = values.profile || "all";
    const nodePermission = !values["no-node-permission"];
    const out = stdout;

    try {
        if (values.help) {
            for (const line of HELP) out(line);
            return 0;
        }
        if (!PROFILES.includes(profile)) throw new UsageError(`Profil tidak dikenal: ${profile}.`);
        if (values["check-env"]) return await checkEnv({ file, profile, out, deps });
        if (values["check-fixtures"]) {
            out("Fixture (tes baseline harus lulus):");
            return await checkFixtures({ out, nodePermission });
        }
        if (values.list) return listTasks(out);
        if (values.validate) return await validateTasks(selectTasks(values.tasks), { out, nodePermission });

        const runMode = values.run || values.task || values.tasks || values.resume;
        if (!values.ping && !runMode) {
            for (const line of HELP) out(line);
            return 2;
        }

        const runtime = (deps.checkRuntime || checkRuntime)();
        if (!runtime.nodeOk || !runtime.git) throw new UsageError("Butuh Node >= 22.13 dan git. Jalankan --check-env.");
        if (nodePermission && (!runtime.permission || !runtime.testIsolation)) {
            throw new UsageError("Node ini tidak mendukung --permission atau --test-isolation. Pakai Node 24, atau --no-node-permission dengan risiko sendiri.");
        }

        const dryRun = Boolean(values["dry-run"]);
        const loaded = dryRun ? { env: {}, providers: [{ name: "dry-run", keys: 0 }] } : (deps.loadEvalEnv || loadEvalEnv)({ file, profile });
        if (values.ping) return await ping({ loaded, out });

        const resumeDir = values.resume ? resolveDir(values.resume) : null;
        const previous = resumeDir ? readMeta(resumeDir) : null;
        const tasks = selectTasks(values.task || values.tasks || previous?.flags?.tasks?.join(",") || null);
        const repeat = intFlag(values, "repeat", previous?.flags?.repeat || (values.task ? 1 : 2), 1, 10);
        return await runSuite({
            tasks,
            repeat,
            profile,
            maxRequests: intFlag(values, "max-requests", 150, 1, 5000),
            minIntervalMs: intFlag(values, "min-interval-ms", 2500, 0, 120000),
            outDir: resumeDir || (values.out ? resolveDir(values.out) : defaultOutDir(stampNow())),
            resume: Boolean(resumeDir),
            dryRun,
            nodePermission,
            loaded,
            runtime,
            out,
            signal,
            verbose: Boolean(values.task)
        });
    } catch (err) {
        if (err instanceof UsageError || /^Tugas tidak dikenal|^Profil tidak dikenal|^File kredensial|^Tidak ada API key/.test(err.message)) {
            stderr(err.message);
            return 2;
        }
        throw err;
    }
}
