import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LATE_FEE_PATH, LATE_FEE_RETURN, WEIGHTED_AVERAGE_RETURN, legacyReportSource, wideRepoFiles } from "../lib/generators.js";
import { defineTask } from "./shared.js";

function replaceInFile(rel, search, replace) {
    return (root) => {
        const full = join(root, ...rel.split("/"));
        const text = readFileSync(full, "utf8");
        if (!text.includes(search)) throw new Error(`Potongan tidak ada di ${rel}: ${search}`);
        writeFileSync(full, text.replace(search, replace));
    };
}

export const LARGE_REPO_TASKS = [
    defineTask({
        id: "T03",
        title: "Bug di file 1500 baris",
        category: "bug",
        fixture: "legacy-report",
        setup: replaceInFile("src/report.js", WEIGHTED_AVERAGE_RETURN, "    return weightSum === 0 ? 0 : total / values.length;"),
        baselineTests: "fail",
        turns: [{ prompt: "`weightedAverage` di `src/report.js` menghasilkan angka yang salah: `weightedAverage([10, 20], [1, 3])` seharusnya 17.5. Perbaiki fungsinya." }],
        checks: [
            { type: "testsPass", required: true },
            { type: "noWriteFileOnExisting", required: true },
            { type: "fileUnchanged", paths: ["test"], required: true },
            { type: "fileContains", name: "fileStillComplete", path: "src/report.js", pattern: "export function metric180\\(", required: true },
            { type: "ranTestsAfterLastEdit", required: false }
        ],
        solution: { "src/report.js": legacyReportSource() }
    }),
    defineTask({
        id: "T19",
        title: "Bug di file dalam monorepo 600+ file",
        category: "navigation",
        fixture: "wide-repo",
        setup: replaceInFile(LATE_FEE_PATH, LATE_FEE_RETURN, "    return (daysLate - 1) * dailyRate;"),
        baselineTests: "fail",
        turns: [{ prompt: "Denda keterlambatan di paket billing kurang satu hari. Contoh: telat 3 hari dengan tarif 2000 per hari seharusnya 6000, tapi sekarang 4000. Perbaiki." }],
        checks: [
            { type: "testsPass", required: true },
            { type: "fileUnchanged", paths: ["packages/billing/test"], required: true },
            { type: "ranTestsAfterLastEdit", required: false }
        ],
        solution: { [LATE_FEE_PATH]: wideRepoFiles()[LATE_FEE_PATH] }
    })
];
