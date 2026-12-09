import { test } from "node:test";
import assert from "node:assert/strict";
import type { Item } from "../src/types.ts";
import { lowStock, totalUnits } from "../src/report.ts";

const items: Item[] = [
    { sku: "C-3", name: "Mur", qty: 2, reorderLevel: 10 },
    { sku: "A-1", name: "Baut", qty: 5, reorderLevel: 5 },
    { sku: "B-2", name: "Ring", qty: 40, reorderLevel: 8 }
];

test("lowStock mengembalikan barang yang perlu reorder, urut sku", () => {
    assert.deepEqual(lowStock(items).map((i) => i.sku), ["A-1", "C-3"]);
});

test("totalUnits menjumlahkan qty", () => {
    assert.equal(totalUnits(items), 47);
});
