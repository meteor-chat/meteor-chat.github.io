import { describe, it, expect, afterEach } from "vitest";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../evals/lib/cli.js";

const dirs = [];

afterEach(() => {
    while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});

function outDir() {
    const dir = mkdtempSync(join(tmpdir(), "zcli-"));
    dirs.push(dir);
    return join(dir, "run");
}

async function cli(args) {
    const lines = [];
    const code = await main(args, { stdout: (s) => lines.push(s), stderr: (s) => lines.push(s) });
    return { code, text: lines.join("\n") };
}

function readJsonl(dir) {
    return readFileSync(join(dir, "results.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
}

describe("eval CLI", () => {
    it("prints help without running anything when no mode is given", async () => {
        const res = await cli([]);
        expect(res.code).toBe(2);
        expect(res.text).toMatch(/--run/);
    });

    it("lists tasks and rejects unknown task ids", async () => {
        const list = await cli(["--list"]);
        expect(list.code).toBe(0);
        expect(list.text).toMatch(/T01\s+bug\s+invoice-lib/);
        expect(list.text.split("\n").filter((l) => /^T\d\d /.test(l))).toHaveLength(20);
        const bad = await cli(["--dry-run", "--tasks", "T99"]);
        expect(bad.code).toBe(2);
        expect(bad.text).toMatch(/Tugas tidak dikenal: T99/);
    });

    it("runs a dry run end to end and writes meta, results, attempts, and summaries without keys", async () => {
        const dir = outDir();
        const res = await cli(["--dry-run", "--tasks", "T10,T13", "--repeat", "1", "--out", dir]);
        expect(res.code).toBe(0);
        const rows = readJsonl(dir);
        expect(rows.map((r) => [r.taskId, r.repeat])).toEqual([["T10", 1], ["T13", 1]]);
        expect(rows.every((r) => r.status === "pass" || r.status === "fail")).toBe(true);
        expect(rows[0].transcript).toBeUndefined();
        const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
        expect(meta.dryRun).toBe(true);
        expect(meta.flags.tasks).toEqual(["T10", "T13"]);
        expect(meta.promptHash).toMatch(/^[0-9a-f]{12}$/);
        expect(readdirSync(join(dir, "attempts")).sort()).toEqual(["T10-1", "T13-1"]);
        expect(existsSync(join(dir, "attempts", "T10-1", "transcript.json"))).toBe(true);
        expect(existsSync(join(dir, "attempts", "T10-1", "diff.patch"))).toBe(true);
        expect(existsSync(join(dir, "attempts", "T10-1", "commands.json"))).toBe(true);
        const md = readFileSync(join(dir, "summary.md"), "utf8");
        expect(md).toContain("dry run");
        expect(md).toContain("| T13 | ambiguous |");
        const summary = JSON.parse(readFileSync(join(dir, "summary.json"), "utf8"));
        expect(summary.attempts).toBe(2);
        const everything = readdirSync(dir, { recursive: true }).filter((f) => /\.(json|jsonl|md|patch)$/.test(f)).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
        expect(everything).not.toMatch(/dry-run-key|Bearer/);
    }, 120000);

    it("resumes a run and skips attempts that already finished", async () => {
        const dir = outDir();
        expect((await cli(["--dry-run", "--tasks", "T10", "--repeat", "1", "--out", dir])).code).toBe(0);
        const res = await cli(["--dry-run", "--resume", dir, "--tasks", "T10,T13"]);
        expect(res.code).toBe(0);
        expect(res.text).toMatch(/lewati T10 #1/);
        expect(readJsonl(dir).map((r) => r.taskId)).toEqual(["T10", "T13"]);
        const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
        expect(meta.resumes).toHaveLength(1);
    }, 120000);

    it("stops when the request budget runs out, keeps a partial summary, and prints the resume command", async () => {
        const dir = outDir();
        const res = await cli(["--dry-run", "--tasks", "T10,T13", "--repeat", "1", "--max-requests", "2", "--out", dir]);
        expect(res.code).toBe(3);
        expect(res.text).toMatch(/--resume/);
        expect(readJsonl(dir).map((r) => r.taskId)).toEqual(["T10"]);
        expect(readFileSync(join(dir, "summary.md"), "utf8")).toContain("| T10 |");
    }, 120000);

    it("refuses invalid numeric flags", async () => {
        const res = await cli(["--dry-run", "--tasks", "T10", "--repeat", "0"]);
        expect(res.code).toBe(2);
        expect(res.text).toMatch(/--repeat/);
    });
});
