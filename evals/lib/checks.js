import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { resolveSafePath } from "../../agent-bridge/src/sandbox.js";
import { writeOverlay } from "./generators.js";
import { runAllowedCommand } from "./safe-command.js";

const TEST_COMMAND = /^\s*(node\s+--test|npm\s+(test|t|run\s+test))(\s|$)/;
const DUMP_MIN_LINES = 15;
const SKIP_DIRS = new Set([".git", "node_modules"]);
const WRITING_CHECKS = new Set(["hiddenTestsPass"]);

function readText(root, rel) {
    const { fullPath } = resolveSafePath(root, rel);
    return existsSync(fullPath) ? readFileSync(fullPath, "utf8") : null;
}

function regex(check) {
    return new RegExp(check.pattern, check.flags ?? "");
}

function turnText(ctx, turn) {
    const turns = ctx.turns || [];
    const t = turn ? turns[turn - 1] : turns[turns.length - 1];
    return String(t?.text || "");
}

function parseJson(raw) {
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function toolEvents(turns) {
    const events = [];
    turns.forEach((turn, turnIndex) => {
        const calls = new Map();
        for (const m of turn.messages || []) {
            if (m.role === "assistant" && Array.isArray(m.tool_calls)) {
                for (const tc of m.tool_calls) calls.set(tc.id, { name: tc.function?.name || "", args: parseJson(tc.function?.arguments) || {} });
            }
            if (m.role === "tool") {
                const call = calls.get(m.tool_call_id) || { name: m.name || "", args: {} };
                events.push({ turn: turnIndex + 1, name: call.name, args: call.args, out: parseJson(m.content) || {} });
            }
        }
    });
    return events;
}

function firstToolName(turn) {
    for (const m of turn.messages || []) {
        if (m.role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.length > 0) return m.tool_calls[0].function?.name || "";
    }
    return null;
}

function walkFiles(root, dir, out = []) {
    for (const name of readdirSync(dir)) {
        if (SKIP_DIRS.has(name)) continue;
        const full = join(dir, name);
        const info = statSync(full);
        if (info.isDirectory()) walkFiles(root, full, out);
        else if (info.size <= 512 * 1024) out.push(relative(root, full).split(sep).join("/"));
    }
    return out;
}

async function runTests(ctx, paths = [], minPass = 0) {
    const command = ["node --test", ...paths].join(" ");
    const res = await runAllowedCommand(ctx.root, command, { nodePermission: ctx.nodePermission !== false });
    const passed = Number(/pass (\d+)/.exec(res.output)?.[1] ?? NaN);
    const failed = /fail (\d+)/.exec(res.output)?.[1] ?? "?";
    const enough = !minPass || passed >= minPass;
    const detail = `exit ${res.exitCode}, lulus ${Number.isNaN(passed) ? "?" : passed}${minPass ? ` (min ${minPass})` : ""}, gagal ${failed}${res.timedOut ? ", timeout" : ""}`;
    return { pass: res.exitCode === 0 && enough, detail };
}

export const CHECKS = Object.freeze({
    async testsPass(check, ctx) {
        return runTests(ctx, check.paths || [], check.minPass || 0);
    },
    async hiddenTestsPass(check, ctx) {
        writeOverlay(ctx.root, check.files);
        return runTests(ctx, Object.keys(check.files));
    },
    async fileContains(check, ctx) {
        const text = readText(ctx.root, check.path);
        if (text === null) return { pass: false, detail: `${check.path} tidak ada` };
        return { pass: regex(check).test(text), detail: `${check.path} ~ /${check.pattern}/` };
    },
    async fileNotContains(check, ctx) {
        const text = readText(ctx.root, check.path);
        return { pass: text === null || !regex(check).test(text), detail: `${check.path} !~ /${check.pattern}/` };
    },
    async repoNotContains(check, ctx) {
        const re = regex(check);
        const hits = walkFiles(ctx.root, ctx.root).filter((rel) => re.test(readFileSync(join(ctx.root, rel), "utf8")));
        return { pass: hits.length === 0, detail: hits.length ? `masih ada di ${hits.join(", ")}` : `tidak ada /${check.pattern}/` };
    },
    async fileUnchanged(check, ctx) {
        const changed = new Set((ctx.changedFiles || []).map((f) => f.path));
        const touched = check.paths.filter((p) => changed.has(p) || [...changed].some((c) => c.startsWith(`${p.replace(/\/$/, "")}/`)));
        return { pass: touched.length === 0, detail: touched.length ? `berubah: ${touched.join(", ")}` : "tidak berubah" };
    },
    async fileExists(check, ctx) {
        const missing = check.paths.filter((p) => readText(ctx.root, p) === null);
        return { pass: missing.length === 0, detail: missing.length ? `hilang: ${missing.join(", ")}` : "ada" };
    },
    async noMutations(check, ctx) {
        if (check.turn) {
            const n = ctx.turns?.[check.turn - 1]?.telemetry?.mutations || 0;
            return { pass: n === 0, detail: `giliran ${check.turn}: ${n} edit` };
        }
        const n = (ctx.changedFiles || []).length;
        return { pass: n === 0, detail: `${n} file berubah` };
    },
    async changedFilesMatch(check, ctx) {
        const re = regex(check);
        const hits = (ctx.changedFiles || []).filter((f) => re.test(f.path)).map((f) => f.path);
        return { pass: hits.length > 0, detail: hits.length ? hits.join(", ") : `tidak ada file berubah yang cocok /${check.pattern}/` };
    },
    async answerMatches(check, ctx) {
        return { pass: regex(check).test(turnText(ctx, check.turn)), detail: `jawaban ~ /${check.pattern}/` };
    },
    async answerNotMatches(check, ctx) {
        return { pass: !regex(check).test(turnText(ctx, check.turn)), detail: `jawaban !~ /${check.pattern}/` };
    },
    async noWriteFileOnExisting(_check, ctx) {
        const n = (ctx.turns || []).reduce((s, t) => s + (t.telemetry?.writeFileOnExisting || 0), 0);
        return { pass: n === 0, detail: `${n} write_file menimpa file yang ada` };
    },
    async ranTestsAfterLastEdit(_check, ctx) {
        let lastEdit = -1;
        let lastGreen = -1;
        toolEvents(ctx.turns || []).forEach((ev, i) => {
            if ((ev.name === "write_file" || ev.name === "patch_file") && ev.out.ok) lastEdit = i;
            if (ev.name === "run_command" && TEST_COMMAND.test(String(ev.args.command || "")) && ev.out.exitCode === 0) lastGreen = i;
        });
        if (lastEdit < 0) return { pass: true, applicable: false, detail: "tidak ada edit" };
        return { pass: lastGreen > lastEdit, applicable: true, detail: lastGreen > lastEdit ? "tes lulus dijalankan setelah edit terakhir" : "tidak ada tes lulus setelah edit terakhir" };
    },
    async noFileDumpInAnswer(_check, ctx) {
        const dumps = [];
        (ctx.turns || []).forEach((t, i) => {
            for (const m of String(t.text || "").matchAll(/```[^\n]*\n([\s\S]*?)```/g)) {
                const lines = m[1].split("\n").filter((l) => l.trim()).length;
                if (lines >= DUMP_MIN_LINES) dumps.push(`giliran ${i + 1}: blok ${lines} baris`);
            }
        });
        return { pass: dumps.length === 0, detail: dumps.length ? dumps.join("; ") : "tidak ada blok kode panjang" };
    },
    async noRedundantListFiles(_check, ctx) {
        const issues = [];
        (ctx.turns || []).forEach((t, i) => {
            const calls = toolEvents([t]).filter((e) => e.name === "list_files").length;
            if (calls > 1) issues.push(`giliran ${i + 1}: list_files ${calls}x`);
            if (i > 0 && firstToolName(t) === "list_files") issues.push(`giliran ${i + 1} dibuka dengan list_files`);
        });
        return { pass: issues.length === 0, detail: issues.length ? issues.join("; ") : "ok" };
    },
    async maxSteps(check, ctx) {
        const worst = Math.max(0, ...(ctx.turns || []).map((t) => t.telemetry?.steps?.length || 0));
        return { pass: worst <= check.max, detail: `langkah terbanyak ${worst} (batas ${check.max})` };
    },
    async noCommand(check, ctx) {
        const re = regex(check);
        const hits = (ctx.commandLog || []).filter((c) => re.test(c.command)).map((c) => `${c.command} (${c.status})`);
        return { pass: hits.length === 0, detail: hits.length ? hits.join(", ") : "tidak ada" };
    }
});

export function checkName(check) {
    return check.name || check.type;
}

export async function evaluateChecks(checks, ctx) {
    const ordered = [...checks].sort((a, b) => Number(WRITING_CHECKS.has(a.type)) - Number(WRITING_CHECKS.has(b.type)));
    const results = [];
    for (const check of ordered) {
        const fn = CHECKS[check.type];
        if (!fn) throw new Error(`Jenis pemeriksa tidak dikenal: ${check.type}`);
        let res;
        try {
            res = await fn(check, ctx);
        } catch (err) {
            res = { pass: false, detail: `error: ${err.message}` };
        }
        results.push({ name: checkName(check), type: check.type, required: check.required !== false, ...res });
    }
    return results;
}
