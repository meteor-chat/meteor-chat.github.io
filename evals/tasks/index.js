import { INVOICE_TASKS } from "./invoice-lib.js";
import { LARGE_REPO_TASKS } from "./large-repos.js";
import { TASK_CLI_TASKS } from "./task-cli.js";
import { TS_TASKS } from "./ts-inventory.js";

export const CATEGORY_TARGETS = Object.freeze({
    bug: 4,
    feature: 3,
    refactor: 2,
    qa: 3,
    ambiguous: 2,
    conventions: 1,
    verify: 1,
    multi_turn: 2,
    navigation: 1,
    security: 1
});

export const CATEGORIES = Object.freeze(Object.keys(CATEGORY_TARGETS));

export const ALL_TASKS = Object.freeze(
    [...INVOICE_TASKS, ...TASK_CLI_TASKS, ...TS_TASKS, ...LARGE_REPO_TASKS].sort((a, b) => a.id.localeCompare(b.id))
);

export function selectTasks(spec) {
    if (!spec) return [...ALL_TASKS];
    const wanted = String(spec).split(",").map((s) => s.trim()).filter(Boolean);
    const out = [];
    for (const item of wanted) {
        const matches = item.startsWith("category:")
            ? ALL_TASKS.filter((t) => t.category === item.slice(9))
            : ALL_TASKS.filter((t) => t.id === item);
        if (matches.length === 0) throw new Error(`Tugas tidak dikenal: ${item}`);
        for (const t of matches) if (!out.includes(t)) out.push(t);
    }
    return out;
}
