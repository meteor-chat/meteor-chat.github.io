import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { generateLegacyReport, generateWideRepo } from "./generators.js";

export const FIXTURES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");

export const FIXTURES = Object.freeze({
    "invoice-lib": { requires: null, generate: null },
    "task-cli": { requires: null, generate: null },
    "ts-inventory": { requires: "ts", generate: null },
    "legacy-report": { requires: null, generate: generateLegacyReport },
    "wide-repo": { requires: null, generate: generateWideRepo }
});

export function getFixture(name) {
    const meta = FIXTURES[name];
    if (!meta) throw new Error(`Fixture tidak dikenal: ${name}`);
    const dir = join(FIXTURES_DIR, name);
    if (!existsSync(dir)) throw new Error(`Folder fixture tidak ada: ${dir}`);
    return { name, dir, ...meta };
}

export function requirementMissing(requires, runtime) {
    if (requires === "ts" && !runtime.typescript) return "Node ini tidak mendukung file .ts";
    return null;
}
