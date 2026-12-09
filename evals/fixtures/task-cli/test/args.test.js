import { test } from "node:test";
import assert from "node:assert/strict";
import { parseArgs } from "../src/args.js";

test("memisahkan perintah, posisi, dan flag", () => {
    assert.deepEqual(parseArgs(["add", "Beli", "susu", "--priority", "high"]), {
        command: "add",
        positionals: ["Beli", "susu"],
        flags: { priority: "high" }
    });
});

test("flag tanpa nilai menjadi true", () => {
    assert.deepEqual(parseArgs(["list", "--all"]).flags, { all: true });
});

test("tanpa argumen menjadi help", () => {
    assert.equal(parseArgs([]).command, "help");
});
