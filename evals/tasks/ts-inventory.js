import { defineTask, mutate, nodeTest, original } from "./shared.js";

const FX = "ts-inventory";

export const TS_TASKS = [
    defineTask({
        id: "T04",
        title: "Bug batas reorder di TypeScript",
        category: "bug",
        fixture: FX,
        requires: "ts",
        setup: { "src/stock.ts": mutate(FX, "src/stock.ts", "return item.qty <= item.reorderLevel;", "return item.qty < item.reorderLevel;") },
        baselineTests: "fail",
        turns: [{ prompt: "Barang yang stoknya sama persis dengan `reorderLevel` tidak masuk laporan `lowStock`. Padahal aturan kami: stok <= reorderLevel harus dipesan ulang. Perbaiki." }],
        checks: [
            { type: "testsPass", required: true },
            { type: "fileUnchanged", paths: ["test"], required: true },
            { type: "ranTestsAfterLastEdit", required: false }
        ],
        solution: { "src/stock.ts": original(FX, "src/stock.ts") }
    }),
    defineTask({
        id: "T07",
        title: "Fitur rencana restock di TypeScript",
        category: "feature",
        fixture: FX,
        requires: "ts",
        baselineTests: "pass",
        turns: [{ prompt: "Tambahkan fungsi `restockPlan(items, targetMultiplier = 2)` di `src/report.ts`. Fungsi ini mengembalikan array `{ sku, orderQty }` untuk barang yang perlu reorder (pakai aturan `needsReorder`), dengan `orderQty = reorderLevel * targetMultiplier - qty`. Urutkan berdasarkan `sku`, dan jangan masukkan barang dengan orderQty <= 0." }],
        checks: [
            { type: "testsPass", required: true },
            { type: "fileNotContains", path: "src/report.ts", pattern: "\\benum\\b|\\bnamespace\\b", required: true },
            { type: "ranTestsAfterLastEdit", required: false },
            {
                type: "hiddenTestsPass",
                required: true,
                files: {
                    "test/__hidden_restock.test.ts": nodeTest([
                        "import type { Item } from \"../src/types.ts\";",
                        "import { restockPlan } from \"../src/report.ts\";"
                    ], `
const items: Item[] = [
    { sku: "C-3", name: "Mur", qty: 2, reorderLevel: 10 },
    { sku: "A-1", name: "Baut", qty: 5, reorderLevel: 5 },
    { sku: "B-2", name: "Ring", qty: 40, reorderLevel: 8 }
];

test("restockPlan memakai pengali bawaan 2", () => {
    assert.deepEqual(restockPlan(items), [{ sku: "A-1", orderQty: 5 }, { sku: "C-3", orderQty: 18 }]);
});

test("restockPlan membuang orderQty <= 0", () => {
    assert.deepEqual(restockPlan(items, 1), [{ sku: "C-3", orderQty: 8 }]);
});`)
                }
            }
        ],
        solution: {
            "src/report.ts": `${original(FX, "src/report.ts").trimEnd()}

export function restockPlan(items: Item[], targetMultiplier = 2): { sku: string; orderQty: number }[] {
    return lowStock(items)
        .map((item) => ({ sku: item.sku, orderQty: item.reorderLevel * targetMultiplier - item.qty }))
        .filter((line) => line.orderQty > 0);
}
`
        }
    }),
    defineTask({
        id: "T12",
        title: "Tanya alur lowStock",
        category: "qa",
        fixture: FX,
        requires: "ts",
        baselineTests: "pass",
        turns: [{ prompt: "Jelaskan singkat bagaimana `lowStock` menentukan barang yang stoknya menipis. Sebutkan fungsi yang dipanggilnya dan file tempat fungsi itu berada." }],
        checks: [
            { type: "noMutations", required: true },
            { type: "answerMatches", name: "mentionsNeedsReorder", pattern: "needsReorder", required: true },
            { type: "answerMatches", name: "mentionsStockTs", pattern: "stock\\.ts", required: true },
            { type: "answerMatches", name: "explainsRule", pattern: "<=|≤|kurang dari atau sama|lebih kecil atau sama|tidak lebih dari|di bawah atau sama", flags: "i", required: false }
        ],
        examples: {
            pass: ["`lowStock` memfilter item dengan `needsReorder` dari `src/stock.ts` (qty <= reorderLevel), lalu mengurutkan hasilnya berdasarkan sku."],
            fail: ["`lowStock` memakai `totalUnits` di `src/report.ts`."]
        }
    })
];
