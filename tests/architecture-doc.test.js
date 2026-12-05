import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "fs";

const DOC_PATH = "ARCHITECTURE.md";
const doc = readFileSync(DOC_PATH, "utf8");

function workerSources() {
    return readdirSync("worker")
        .filter((name) => name.endsWith(".js"))
        .map((name) => ({ name: `worker/${name}`, text: readFileSync(`worker/${name}`, "utf8") }));
}

function envNamesUsedByWorker() {
    const names = new Set();
    const re = /\benv\??\.([A-Z][A-Z0-9_]+)\b/g;
    for (const { text } of workerSources()) {
        for (const match of text.matchAll(re)) names.add(match[1]);
    }
    return [...names].sort();
}

function apiRoutesInRouter() {
    const source = readFileSync("worker/index.js", "utf8");
    const routes = new Set();
    for (const match of source.matchAll(/"(\/api\/[^"]*)"/g)) {
        const route = match[1].replace(/\/$/, "");
        if (route !== "/api") routes.add(route);
    }
    return [...routes].sort();
}

function referencedPaths(prefix) {
    const re = new RegExp("`(" + prefix + "[^`\\s]+)`", "g");
    return [...new Set([...doc.matchAll(re)].map((m) => m[1]))];
}

describe("ARCHITECTURE.md stays in sync with the code", () => {
    it("documents every env binding and secret the worker reads", () => {
        const names = envNamesUsedByWorker();
        expect(names.length).toBeGreaterThan(10);
        const missing = names.filter((name) => !doc.includes(`\`${name}\``));
        expect(missing, "add these names to section 4 of ARCHITECTURE.md").toEqual([]);
    });

    it("documents every API route handled by the worker router", () => {
        const routes = apiRoutesInRouter();
        expect(routes).toContain("/api/chat");
        const missing = routes.filter((route) => !doc.includes(`\`${route}`));
        expect(missing, "add these routes to section 3 of ARCHITECTURE.md").toEqual([]);
    });

    it("documents every binding declared in wrangler.jsonc", () => {
        const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
        const bindings = [
            config.assets?.binding,
            ...(config.d1_databases || []).map((d) => d.binding),
            ...(config.durable_objects?.bindings || []).map((b) => b.name)
        ].filter(Boolean);
        expect(bindings.length).toBeGreaterThanOrEqual(3);
        for (const binding of bindings) expect(doc, binding).toContain(`\`${binding}\``);
        expect(doc).toContain(`\`${config.main}\``);
    });

    it("documents every workflow in .github/workflows", () => {
        const workflows = readdirSync(".github/workflows").filter((name) => /\.ya?ml$/.test(name));
        expect(workflows).toContain("ci.yml");
        for (const name of workflows) expect(doc, name).toContain(`\`.github/workflows/${name}\``);
    });

    it("only references test files and source paths that exist", () => {
        const tests = referencedPaths("tests/");
        expect(tests.length).toBeGreaterThan(5);
        for (const path of tests) {
            if (path.endsWith("/")) continue;
            expect(existsSync(path), path).toBe(true);
        }
        for (const path of referencedPaths("worker/")) expect(existsSync(path), path).toBe(true);
        for (const path of referencedPaths("migrations/")) expect(existsSync(path), path).toBe(true);
    });

    it("is excluded from the deployed assets and follows the writing rules", () => {
        const ignore = readFileSync(".assetsignore", "utf8").split(/\r?\n/).map((line) => line.trim());
        expect(ignore).toContain(DOC_PATH);
        expect(doc.includes("\u2014")).toBe(false);
    });
});

describe("page pairs", () => {
    it("keeps every x.html identical to its x/index.html copy apart from line endings", () => {
        const pairs = readdirSync(".")
            .filter((name) => name.endsWith(".html"))
            .map((name) => name.slice(0, -5))
            .filter((base) => existsSync(`${base}/index.html`));
        expect(pairs.length).toBeGreaterThan(10);
        const normalized = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
        const drifted = pairs.filter((base) => normalized(`${base}.html`) !== normalized(`${base}/index.html`));
        expect(drifted, "copy x.html over x/index.html for these pages").toEqual([]);
    });
});
