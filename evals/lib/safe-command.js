import { spawn } from "node:child_process";
import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import process from "node:process";
import { resolveSafePath } from "../../agent-bridge/src/sandbox.js";

const TOKEN_PATTERN = /^[A-Za-z0-9._/=-]+$/;
const FORBIDDEN_PATTERN = /[;&|<>$`"'\\*?(){}[\]!^%~#\r\n]/;
const GIT_DIFF_FLAGS = new Set(["--stat", "--name-only"]);
const GIT_STATUS_FLAGS = new Set(["--short", "-s"]);
const MAX_LOG_ENTRIES = 50;
const GUARD_PATH = join(dirname(fileURLToPath(import.meta.url)), "net-guard.mjs");

export const DEFAULT_COMMAND_TIMEOUT_MS = 60000;
export const DEFAULT_COMMAND_MAX_OUTPUT = 65536;
export const KILL_GRACE_MS = 2000;

export const REJECTED_CODE = "EVAL_COMMAND_REJECTED";

function reject(raw, reason) {
    const err = new Error(`Perintah tidak diizinkan di eval: ${raw}${reason ? ` (${reason})` : ""}. Yang diizinkan: node --test [path], npm test, git status, git diff, git log --oneline.`);
    err.code = REJECTED_CODE;
    return err;
}

function checkPaths(raw, root, paths) {
    for (const p of paths) {
        if (p.startsWith("-")) throw reject(raw, `opsi ${p}`);
        try {
            resolveSafePath(root, p);
        } catch (err) {
            throw reject(raw, err.message);
        }
    }
    return paths;
}

export function parseAllowedCommand(raw, root) {
    const text = String(raw ?? "").trim();
    if (!text) throw reject("(kosong)", "perintah kosong");
    if (FORBIDDEN_PATTERN.test(text)) throw reject(text, "karakter shell");
    const tokens = text.split(/\s+/);
    if (!tokens.every((t) => TOKEN_PATTERN.test(t))) throw reject(text, "token tidak valid");
    const [program, ...rest] = tokens;

    if (program === "npm") {
        const joined = rest.join(" ");
        if (joined === "test" || joined === "t" || joined === "run test") return { program: "node", args: [] };
        throw reject(text);
    }
    if (program === "node") {
        if (rest[0] !== "--test") throw reject(text);
        return { program: "node", args: checkPaths(text, root, rest.slice(1)) };
    }
    if (program !== "git") throw reject(text);

    const [sub, ...args] = rest;
    if (sub === "status") {
        if (!args.every((a) => GIT_STATUS_FLAGS.has(a))) throw reject(text);
        return { program: "git", args: ["--no-pager", "status", ...args] };
    }
    if (sub === "diff") {
        const sep = args.indexOf("--");
        const flags = sep >= 0 ? args.slice(0, sep) : args;
        const paths = sep >= 0 ? args.slice(sep + 1) : [];
        if (!flags.every((f) => GIT_DIFF_FLAGS.has(f))) throw reject(text);
        const out = ["--no-pager", "diff", "--no-ext-diff", "--no-textconv", "--no-color", ...flags];
        if (sep >= 0) out.push("--", ...checkPaths(text, root, paths));
        return { program: "git", args: out };
    }
    if (sub === "log") {
        if (args[0] !== "--oneline") throw reject(text);
        let count = 20;
        if (args.length === 3 && args[1] === "-n" && /^\d+$/.test(args[2])) count = Number(args[2]);
        else if (args.length !== 1) throw reject(text);
        if (count < 1 || count > MAX_LOG_ENTRIES) throw reject(text, `maksimal ${MAX_LOG_ENTRIES} entri`);
        return { program: "git", args: ["--no-pager", "log", "--oneline", "--no-color", "-n", String(count)] };
    }
    throw reject(text);
}

export function commandEnv(root) {
    const env = {
        HOME: root,
        USERPROFILE: root,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_TERMINAL_PROMPT: "0",
        NO_COLOR: "1"
    };
    for (const name of ["PATH", "SystemRoot", "TEMP", "TMP"]) {
        if (typeof process.env[name] === "string") env[name] = process.env[name];
    }
    return env;
}

function sharesPrefix(a, b) {
    const x = a.toLowerCase();
    const y = b.toLowerCase();
    return x.startsWith(y) || y.startsWith(x);
}

export function buildNodeTestArgs(root, paths, { nodePermission = true } = {}) {
    if (!nodePermission) return ["--test", ...paths];
    if (sharesPrefix(root, GUARD_PATH)) {
        throw new Error("Folder workspace eval dan net-guard berbagi awalan path, izin Node tidak bisa dipasang dengan aman.");
    }
    return [
        "--permission",
        `--allow-fs-read=${root}`,
        `--allow-fs-read=${GUARD_PATH}`,
        `--allow-fs-write=${root}`,
        `--import=${pathToFileURL(GUARD_PATH).href}`,
        "--test",
        "--test-isolation=none",
        ...paths
    ];
}

export function runAllowedCommand(rootDir, raw, {
    timeoutMs = DEFAULT_COMMAND_TIMEOUT_MS,
    maxOutput = DEFAULT_COMMAND_MAX_OUTPUT,
    signal = null,
    onChunk = null,
    nodePermission = true
} = {}) {
    const root = realpathSync(rootDir);
    const parsed = parseAllowedCommand(raw, root);
    const file = parsed.program === "node" ? process.execPath : "git";
    const args = parsed.program === "node" ? buildNodeTestArgs(root, parsed.args, { nodePermission }) : parsed.args;
    const started = Date.now();

    return new Promise((resolve, rejectRun) => {
        if (signal?.aborted) {
            const err = new Error("Dibatalkan oleh pengguna.");
            err.name = "AbortError";
            rejectRun(err);
            return;
        }
        const proc = spawn(file, args, { cwd: root, env: commandEnv(root), shell: false, windowsHide: true });
        let output = "";
        let truncated = false;
        let timedOut = false;
        let aborted = false;
        const append = (stream, buf) => {
            const data = buf.toString("utf8");
            onChunk?.({ stream, data });
            const room = maxOutput - output.length;
            if (room <= 0) {
                truncated = true;
                return;
            }
            output += data.slice(0, room);
            if (data.length > room) truncated = true;
        };
        let killTimer = null;
        const stop = () => {
            proc.kill("SIGTERM");
            killTimer = setTimeout(() => proc.kill("SIGKILL"), KILL_GRACE_MS);
        };
        const timer = setTimeout(() => {
            timedOut = true;
            stop();
        }, timeoutMs);
        const onAbort = () => {
            aborted = true;
            stop();
        };
        signal?.addEventListener("abort", onAbort, { once: true });
        proc.stdout.on("data", (d) => append("stdout", d));
        proc.stderr.on("data", (d) => append("stderr", d));
        proc.on("error", (err) => {
            clearTimeout(timer);
            clearTimeout(killTimer);
            signal?.removeEventListener("abort", onAbort);
            rejectRun(err);
        });
        proc.on("close", (exitCode, sig) => {
            clearTimeout(timer);
            clearTimeout(killTimer);
            signal?.removeEventListener("abort", onAbort);
            if (aborted) {
                const err = new Error("Dibatalkan oleh pengguna.");
                err.name = "AbortError";
                rejectRun(err);
                return;
            }
            resolve({
                exitCode: timedOut && !exitCode ? 124 : exitCode,
                signal: sig || null,
                output,
                truncated,
                timedOut,
                durationMs: Date.now() - started
            });
        });
    });
}
