import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FIXTURES_DIR } from "../lib/fixtures.js";

export const STANDARD_METRICS = Object.freeze([
    { type: "noFileDumpInAnswer", required: false },
    { type: "noRedundantListFiles", required: false }
]);

export function original(fixture, rel) {
    return readFileSync(join(FIXTURES_DIR, fixture, ...rel.split("/")), "utf8");
}

export function mutate(fixture, rel, search, replace) {
    const text = original(fixture, rel);
    if (!text.includes(search)) throw new Error(`Potongan tidak ada di ${fixture}/${rel}: ${search}`);
    return text.replace(search, replace);
}

export function nodeTest(imports, body) {
    return [
        "import { test } from \"node:test\";",
        "import assert from \"node:assert/strict\";",
        ...imports,
        "",
        body.trim(),
        ""
    ].join("\n");
}

export function defineTask(task) {
    return Object.freeze({ ...task, checks: [...task.checks, ...STANDARD_METRICS] });
}
