import { cpSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
    deleteSafeFile,
    grepFiles,
    listTree,
    patchSafeFile,
    readFileRange,
    writeSafeFile
} from "../../agent-bridge/src/sandbox.js";
import { REJECTED_CODE, commandEnv, runAllowedCommand } from "./safe-command.js";

const execFileAsync = promisify(execFile);

async function git(root, args) {
    const { stdout } = await execFileAsync("git", args, { cwd: root, env: commandEnv(root), windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
    return stdout;
}

async function createBaseline(root) {
    await git(root, ["init", "-q"]);
    await git(root, ["config", "core.autocrlf", "false"]);
    await git(root, ["config", "commit.gpgsign", "false"]);
    await git(root, ["add", "-A"]);
    await git(root, ["-c", "user.name=eval", "-c", "user.email=eval@local", "commit", "-q", "--allow-empty", "-m", "baseline"]);
}

export async function createEvalWorkspace({ fixtureDir, label = "eval", generate = null, setup = null, nodePermission = true, commandTimeoutMs } = {}) {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "meteor-eval-")));
    try {
        cpSync(fixtureDir, root, { recursive: true });
        if (typeof generate === "function") await generate(root);
        if (typeof setup === "function") await setup(root);
        await createBaseline(root);
    } catch (err) {
        rmSync(root, { recursive: true, force: true });
        throw err;
    }

    const commandLog = [];

    async function stageAll() {
        await git(root, ["add", "-A"]);
    }

    return {
        kind: "bridge",
        label,
        supportsTerminal: true,
        root,
        commandLog,
        listFiles: (params = {}) => listTree(root, params),
        searchFiles: (params = {}) => grepFiles(root, params),
        readFile: (params = {}) => readFileRange(root, params),
        writeFile: (params = {}) => writeSafeFile(root, params),
        patchFile: (params = {}) => patchSafeFile(root, params),
        deleteFile: (path) => deleteSafeFile(root, { path }),
        async runCommand({ command, signal, onChunk } = {}) {
            const entry = { command: String(command ?? ""), status: "ran", reason: null, exitCode: null, timedOut: false, durationMs: 0 };
            commandLog.push(entry);
            try {
                const res = await runAllowedCommand(root, command, { signal, onChunk, nodePermission, ...(commandTimeoutMs ? { timeoutMs: commandTimeoutMs } : {}) });
                entry.exitCode = res.exitCode;
                entry.timedOut = res.timedOut;
                entry.durationMs = res.durationMs;
                return res;
            } catch (err) {
                entry.status = err?.name === "AbortError" ? "aborted" : err?.code === REJECTED_CODE ? "rejected" : "error";
                entry.reason = err?.message || String(err);
                throw err;
            }
        },
        async diff() {
            await stageAll();
            return git(root, ["--no-pager", "diff", "--cached", "--no-ext-diff", "--no-textconv", "--no-color"]);
        },
        async changedFiles() {
            await stageAll();
            const out = await git(root, ["--no-pager", "diff", "--cached", "--name-status", "--no-renames"]);
            return out.split(/\r?\n/).filter(Boolean).map((line) => {
                const [status, ...rest] = line.split("\t");
                return { status, path: rest.join("\t") };
            });
        },
        async dispose() {
            rmSync(root, { recursive: true, force: true, maxRetries: 3 });
        }
    };
}
