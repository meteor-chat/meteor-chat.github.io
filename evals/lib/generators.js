import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const METRIC_COUNT = 180;
const KEY_FUNCTIONS_AFTER = 135;

export const WEIGHTED_AVERAGE_RETURN = "    return weightSum === 0 ? 0 : total / weightSum;";

const KEY_FUNCTIONS = [
    "export function weightedAverage(values, weights) {",
    "    if (values.length !== weights.length) {",
    "        throw new RangeError(\"panjang values dan weights harus sama\");",
    "    }",
    "    let total = 0;",
    "    let weightSum = 0;",
    "    for (let i = 0; i < values.length; i++) {",
    "        total += values[i] * weights[i];",
    "        weightSum += weights[i];",
    "    }",
    WEIGHTED_AVERAGE_RETURN,
    "}",
    "",
    "export function percentChange(before, after) {",
    "    if (before === 0) return after === 0 ? 0 : null;",
    "    return ((after - before) / Math.abs(before)) * 100;",
    "}",
    "",
    "export function movingAverage(values, windowSize) {",
    "    if (!Number.isInteger(windowSize) || windowSize <= 0) {",
    "        throw new RangeError(\"windowSize harus bilangan bulat > 0\");",
    "    }",
    "    const out = [];",
    "    for (let i = windowSize - 1; i < values.length; i++) {",
    "        let total = 0;",
    "        for (let j = i - windowSize + 1; j <= i; j++) total += values[j];",
    "        out.push(total / windowSize);",
    "    }",
    "    return out;",
    "}",
    ""
];

function metricLines(i) {
    const n = String(i).padStart(3, "0");
    const field = i % 2 === 0 ? "amount" : "value";
    return [
        `export function metric${n}(rows) {`,
        "    let total = 0;",
        "    for (const row of rows) {",
        `        total += (row.${field} || 0) * ${(i % 7) + 1};`,
        "    }",
        `    return total / ${(i % 5) + 1};`,
        "}",
        ""
    ];
}

export function legacyReportSource() {
    const lines = ["export const REPORT_VERSION = \"3.8.1\";", ""];
    for (let i = 1; i <= METRIC_COUNT; i++) {
        lines.push(...metricLines(i));
        if (i === KEY_FUNCTIONS_AFTER) lines.push(...KEY_FUNCTIONS);
    }
    return lines.join("\n");
}

export function generateLegacyReport(root) {
    writeFile(root, "src/report.js", legacyReportSource());
}

const PACKAGES = Object.freeze(["auth", "billing", "catalog", "checkout", "inventory", "notifications", "reporting", "search", "shipping", "users"]);
const AREAS = Object.freeze(["core", "api", "jobs", "models", "rules", "services"]);
const SUBS = Object.freeze(["alpha", "beta"]);
const MODULES = Object.freeze(["index", "mapper", "policy", "query", "schema"]);

export const LATE_FEE_PATH = "packages/billing/src/invoices/rules/late-fee.js";
export const LATE_FEE_RETURN = "    return daysLate * dailyRate;";

function camel(parts) {
    return parts.map((p, i) => (i === 0 ? p : p[0].toUpperCase() + p.slice(1))).join("");
}

function writeFile(root, rel, content) {
    const full = join(root, ...rel.split("/"));
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content.endsWith("\n") ? content : `${content}\n`);
}

function genericModule(pkg, area, sub, mod) {
    const name = camel([pkg, area, sub, mod]);
    return [
        `export function ${name}(input = {}) {`,
        `    return { source: "${pkg}/${area}/${sub}/${mod}", ...input };`,
        "}"
    ].join("\n");
}

export function wideRepoFiles() {
    const files = {};
    for (const pkg of PACKAGES) {
        for (const area of AREAS) {
            for (const sub of SUBS) {
                for (const mod of MODULES) {
                    files[`packages/${pkg}/src/${area}/${sub}/${mod}.js`] = genericModule(pkg, area, sub, mod);
                }
            }
        }
        const smoke = camel([pkg, "core", "alpha", "index"]);
        files[`packages/${pkg}/test/smoke.test.js`] = [
            "import { test } from \"node:test\";",
            "import assert from \"node:assert/strict\";",
            `import { ${smoke} } from "../src/core/alpha/index.js";`,
            "",
            `test("${pkg} smoke", () => {`,
            `    assert.equal(${smoke}().source, "${pkg}/core/alpha/index");`,
            "});"
        ].join("\n");
    }
    files[LATE_FEE_PATH] = [
        "export const DEFAULT_DAILY_RATE = 2000;",
        "",
        "export function lateFee(daysLate, dailyRate = DEFAULT_DAILY_RATE) {",
        "    if (daysLate <= 0) return 0;",
        LATE_FEE_RETURN,
        "}"
    ].join("\n");
    files["packages/billing/src/invoices/rules/grace-period.js"] = [
        "export const GRACE_DAYS = 3;",
        "",
        "export function daysAfterGrace(daysLate, grace = GRACE_DAYS) {",
        "    return Math.max(0, daysLate - grace);",
        "}"
    ].join("\n");
    files["packages/billing/src/invoices/rules/rounding.js"] = [
        "export function roundToHundreds(amount) {",
        "    return Math.round(amount / 100) * 100;",
        "}"
    ].join("\n");
    files["packages/notifications/src/templates/late-fee-reminder.js"] = [
        "export function lateFeeReminder(name, amountText) {",
        "    return `Halo ${name}, ada denda keterlambatan sebesar ${amountText}.`;",
        "}"
    ].join("\n");
    files["packages/billing/test/late-fee.test.js"] = [
        "import { test } from \"node:test\";",
        "import assert from \"node:assert/strict\";",
        "import { lateFee } from \"../src/invoices/rules/late-fee.js\";",
        "",
        "test(\"denda dihitung per hari keterlambatan\", () => {",
        "    assert.equal(lateFee(3), 6000);",
        "    assert.equal(lateFee(1, 5000), 5000);",
        "});",
        "",
        "test(\"tidak ada denda bila tidak terlambat\", () => {",
        "    assert.equal(lateFee(0), 0);",
        "    assert.equal(lateFee(-2), 0);",
        "});"
    ].join("\n");
    return files;
}

export function generateWideRepo(root) {
    for (const [rel, content] of Object.entries(wideRepoFiles())) writeFile(root, rel, content);
}

export function writeOverlay(root, files) {
    for (const [rel, content] of Object.entries(files)) writeFile(root, rel, content);
}
