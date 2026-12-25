import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync } from "fs";
import { DatabaseSync } from "node:sqlite";
import { MODEL_TIERS } from "../worker/model-pool.js";
const { Request } = globalThis;
const SALES_TRACES = /\/api\/billing|meteor pro|midtrans|xendit|stripe api|api\.stripe\.com|js\.stripe\.com|gumroad|lemon ?squeezy|adsense|adsbygoogle/i;
const TEXT_FILE = /\.(html|js|mjs|css|json|jsonc|yml|yaml|webmanifest)$/;
const SKIPPED_DIRS = new Set(["node_modules", "vendor", "tests", "evals", "bridge", "agent-bridge", "proofs", "migrations", "scripts", "assets", "fonts"]);
function shippedFiles(dir = ".") {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = dir === "." ? entry.name : `${dir}/${entry.name}`;
        if (entry.isDirectory()) {
            if (path === ".github") return shippedFiles(path);
            if (entry.name.startsWith(".") || SKIPPED_DIRS.has(path) || path === "src/think/content") return [];
            return shippedFiles(path);
        }
        return TEXT_FILE.test(entry.name) || entry.name === "_headers" ? [path] : [];
    });
}
describe("no sales page", () => {
    it("has no Pro page, script, or stylesheet", () => {
        for (const path of ["pro.html", "pro/index.html", "src/pro/pro-app.js", "styles/pro.css"]) {
            expect(existsSync(path), path).toBe(false);
        }
    });
    it("has no /pro link on the home page and no /pro redirect", () => {
        expect(readFileSync("index.html", "utf8")).not.toMatch(/href="\/pro["/?]/);
        expect(readFileSync("src/core/not-found-boot.js", "utf8")).not.toMatch(/\/pro(\.html)?["/]/);
    });
});
describe("no paid AI path", () => {
    it("only uses free models in every tier", () => {
        const models = Object.values(MODEL_TIERS).flat();
        expect(models.length).toBeGreaterThan(0);
        for (const model of models) expect(model).toMatch(/:free$/);
    });
});
describe("no payment API", () => {
    it("answers 404 on /api/billing/me", async () => {
        const { default: worker } = await import("../worker/index.js");
        const res = await worker.fetch(new Request("https://meteor.example/api/billing/me", { headers: { "Sec-Fetch-Site": "same-origin" } }), {});
        expect(res.status).toBe(404);
    });
    it("keeps pages, client code, worker, and CI free of sales and ad traces", () => {
        const files = shippedFiles();
        expect(files).toContain("index.html");
        expect(files).toContain("worker/index.js");
        expect(files).toContain(".github/workflows/ci.yml");
        const hits = files.filter((path) => SALES_TRACES.test(readFileSync(path, "utf8")));
        expect(hits).toEqual([]);
    });
});
describe("database and rule", () => {
    it("drops the payment tables and keeps the others after all migrations", () => {
        const db = new DatabaseSync(":memory:");
        for (const name of readdirSync("migrations").sort()) db.exec(readFileSync(`migrations/${name}`, "utf8"));
        const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name);
        db.close();
        for (const table of ["payments", "licenses", "usage_daily"]) expect(tables).not.toContain(table);
        expect(tables).toContain("rate_limits");
        expect(tables).toContain("meet_health");
    });
    it("states the free product rule and keeps it out of the deploy", () => {
        const rule = readFileSync("AGENTS.md", "utf8");
        expect(rule).toMatch(/all Meteor features are free/i);
        expect(rule).toMatch(/donations are allowed/i);
        const ignore = readFileSync(".assetsignore", "utf8").split(/\r?\n/).map((line) => line.trim());
        expect(ignore).toContain("AGENTS.md");
    });
});
