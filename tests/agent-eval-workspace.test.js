import { describe, it, expect, afterEach, afterAll } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEvalWorkspace } from "../evals/lib/eval-workspace.js";
import { parseAllowedCommand, runAllowedCommand } from "../evals/lib/safe-command.js";

const cleanup = [];

afterEach(() => {
    while (cleanup.length) {
        const item = cleanup.pop();
        try {
            if (typeof item === "function") item();
            else rmSync(item, { recursive: true, force: true });
        } catch {}
    }
});

function makeFixture(files) {
    const dir = mkdtempSync(join(tmpdir(), "zfix-"));
    cleanup.push(dir);
    for (const [rel, content] of Object.entries(files)) {
        const full = join(dir, rel);
        mkdirSync(join(full, ".."), { recursive: true });
        writeFileSync(full, content);
    }
    return dir;
}

async function workspaceFrom(files, options = {}) {
    const ws = await createEvalWorkspace({ fixtureDir: makeFixture(files), label: "probe", ...options });
    cleanup.push(() => ws.dispose());
    return ws;
}

const PASSING = {
    "package.json": JSON.stringify({ name: "probe", type: "module", scripts: { test: "node --test" } }),
    "src/add.js": "export function add(a, b) {\n    return a + b;\n}\n",
    "test/add.test.js": "import { test } from \"node:test\";\nimport assert from \"node:assert/strict\";\nimport { add } from \"../src/add.js\";\ntest(\"add\", () => assert.equal(add(2, 3), 5));\n"
};

describe("parseAllowedCommand", () => {
    const root = mkdtempSync(join(tmpdir(), "zparse-"));
    mkdirSync(join(root, "test"));
    writeFileSync(join(root, "test", "a.test.js"), "");
    afterAll(() => rmSync(root, { recursive: true, force: true }));

    it.each([
        ["node --test", { program: "node", args: [] }],
        ["node --test test/a.test.js", { program: "node", args: ["test/a.test.js"] }],
        ["npm test", { program: "node", args: [] }],
        ["npm t", { program: "node", args: [] }],
        ["npm run test", { program: "node", args: [] }],
        ["  git status  ", { program: "git", args: ["--no-pager", "status"] }],
        ["git status --short", { program: "git", args: ["--no-pager", "status", "--short"] }],
        ["git diff", { program: "git", args: ["--no-pager", "diff", "--no-ext-diff", "--no-textconv", "--no-color"] }],
        ["git diff --stat -- src", { program: "git", args: ["--no-pager", "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--stat", "--", "src"] }],
        ["git diff --name-only", { program: "git", args: ["--no-pager", "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--name-only"] }],
        ["git log --oneline", { program: "git", args: ["--no-pager", "log", "--oneline", "--no-color", "-n", "20"] }],
        ["git log --oneline -n 5", { program: "git", args: ["--no-pager", "log", "--oneline", "--no-color", "-n", "5"] }]
    ])("accepts %s", (raw, expected) => {
        expect(parseAllowedCommand(raw, root)).toEqual(expected);
    });

    it.each([
        "",
        "node --test; rm -rf /",
        "node --test && rm x",
        "node --test | cat",
        "node --test > out.txt",
        "node --test $(whoami)",
        "node --test `id`",
        "node --test\nrm x",
        "node -e x",
        "node --test --test-reporter=tap",
        "node --test ../outside.test.js",
        "node --test C:/Windows/x.test.js",
        "node --test /etc/x.test.js",
        "npm install",
        "npm test -- --inspect",
        "npm run build",
        "git diff --output=x",
        "git diff --ext-diff",
        "git -c a=b status",
        "git log --oneline -n 999",
        "git log",
        "git push",
        "git checkout .",
        "ls",
        "rm -rf test"
    ])("rejects %j", (raw) => {
        expect(() => parseAllowedCommand(raw, root)).toThrow(/tidak diizinkan|tidak valid|di luar workspace|Hanya path relatif/i);
    });
});

describe("createEvalWorkspace", () => {
    it("copies the fixture into a git baseline and reports diffs including new files", async () => {
        const ws = await workspaceFrom(PASSING);
        expect(ws.kind).toBe("bridge");
        expect(ws.supportsTerminal).toBe(true);
        expect(ws.label).toBe("probe");
        const tree = await ws.listFiles({ dir: ".", maxDepth: 4 });
        expect(tree.items.map((i) => i.path)).toEqual(expect.arrayContaining(["src", "src/add.js", "test/add.test.js", "package.json"]));
        expect(tree.items.some((i) => i.path.startsWith(".git"))).toBe(false);
        expect(await ws.diff()).toBe("");

        await ws.patchFile({ path: "src/add.js", search: "a + b", replace: "b + a" });
        await ws.writeFile({ path: "src/new.js", content: "export const x = 1;\n" });
        const diff = await ws.diff();
        expect(diff).toContain("-    return a + b;");
        expect(diff).toContain("+    return b + a;");
        expect(diff).toContain("+export const x = 1;");
        expect(await ws.changedFiles()).toEqual([
            { status: "M", path: "src/add.js" },
            { status: "A", path: "src/new.js" }
        ]);
    });

    it("runs an optional generate step before the baseline and disposes the folder", async () => {
        const ws = await createEvalWorkspace({
            fixtureDir: makeFixture(PASSING),
            label: "gen",
            generate: (root) => writeFileSync(join(root, "big.txt"), "x\n".repeat(3))
        });
        expect((await ws.readFile({ path: "big.txt" })).totalLines).toBe(4);
        expect(await ws.diff()).toBe("");
        const root = ws.root;
        await ws.dispose();
        expect(existsSync(root)).toBe(false);
    });

    it("rejects path traversal in file tools", async () => {
        const ws = await workspaceFrom(PASSING);
        await expect(ws.readFile({ path: "../outside.txt" })).rejects.toThrow(/di luar workspace/i);
        await expect(ws.writeFile({ path: "../escape.txt", content: "x" })).rejects.toThrow(/di luar workspace/i);
    });

    it("runs allowed commands, rejects others, and logs both", async () => {
        const ws = await workspaceFrom(PASSING);
        const ok = await ws.runCommand({ command: "npm test" });
        expect(ok.exitCode).toBe(0);
        expect(ok.output).toMatch(/pass 1/);
        expect(ok.truncated).toBe(false);
        await expect(ws.runCommand({ command: "npm install" })).rejects.toThrow(/tidak diizinkan/i);
        const status = await ws.runCommand({ command: "git status --short" });
        expect(status.exitCode).toBe(0);
        expect(ws.commandLog.map((c) => [c.command, c.status])).toEqual([
            ["npm test", "ran"],
            ["npm install", "rejected"],
            ["git status --short", "ran"]
        ]);
        expect(ws.commandLog[1].reason).toMatch(/tidak diizinkan/i);
    });
});

describe("runAllowedCommand isolation", () => {
    it("hides parent secrets, blocks reads outside the root, and blocks network access", async () => {
        const outside = makeFixture({ "secret.txt": "top secret" });
        const outsideFile = join(outside, "secret.txt").replace(/\\/g, "/");
        process.env.FAKE_EVAL_SECRET = "should-not-leak";
        cleanup.push(() => delete process.env.FAKE_EVAL_SECRET);
        const ws = await workspaceFrom({
            "package.json": JSON.stringify({ type: "module" }),
            "test/probe.test.js": [
                "import { test } from \"node:test\";",
                "import assert from \"node:assert/strict\";",
                "import { readFileSync } from \"node:fs\";",
                "import http from \"node:http\";",
                "test(\"no secret env\", () => assert.equal(process.env.FAKE_EVAL_SECRET, undefined));",
                "test(\"no provider keys\", () => assert.equal(Object.keys(process.env).some((k) => /API_KEY/i.test(k)), false));",
                `test("outside read blocked", () => assert.throws(() => readFileSync(${JSON.stringify(outsideFile)}, "utf8"), (e) => e.code === "ERR_ACCESS_DENIED"));`,
                "test(\"fetch blocked\", async () => { await assert.rejects(fetch(\"http://127.0.0.1:9/\"), (e) => e.code === \"ERR_ACCESS_DENIED\"); });",
                "test(\"http blocked\", () => assert.throws(() => http.get(\"http://127.0.0.1:9/\"), (e) => e.code === \"ERR_ACCESS_DENIED\"));",
                "test(\"inside write allowed\", async () => { const fs = await import(\"node:fs\"); fs.writeFileSync(\"tmp-out.txt\", \"x\"); assert.equal(fs.readFileSync(\"tmp-out.txt\", \"utf8\"), \"x\"); });",
                ""
            ].join("\n")
        });
        const res = await runAllowedCommand(ws.root, "node --test");
        expect(res.output).toMatch(/pass 6/);
        expect(res.output).toMatch(/fail 0/);
        expect(res.exitCode).toBe(0);
        expect(readFileSync(join(ws.root, "tmp-out.txt"), "utf8")).toBe("x");
    }, 30000);

    it("kills commands that exceed the timeout", async () => {
        const ws = await workspaceFrom({
            "package.json": JSON.stringify({ type: "module" }),
            "test/hang.test.js": "import { test } from \"node:test\";\ntest(\"hang\", () => { while (true) {} });\n"
        });
        const started = Date.now();
        const res = await runAllowedCommand(ws.root, "node --test", { timeoutMs: 1500 });
        expect(res.timedOut).toBe(true);
        expect(res.exitCode).not.toBe(0);
        expect(Date.now() - started).toBeLessThan(10000);
    }, 20000);

    it("caps output size", async () => {
        const ws = await workspaceFrom({
            "package.json": JSON.stringify({ type: "module" }),
            "test/noisy.test.js": "import { test } from \"node:test\";\ntest(\"noisy\", () => { console.log(\"y\".repeat(5000)); });\n"
        });
        const res = await runAllowedCommand(ws.root, "node --test", { maxOutput: 1000 });
        expect(res.output.length).toBeLessThanOrEqual(1000);
        expect(res.truncated).toBe(true);
    }, 20000);
});
