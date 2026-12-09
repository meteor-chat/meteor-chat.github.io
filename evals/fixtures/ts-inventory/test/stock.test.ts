import { test } from "node:test";
import assert from "node:assert/strict";
import type { Item } from "../src/types.ts";
import { adjust, needsReorder } from "../src/stock.ts";

const item: Item = { sku: "A-1", name: "Baut", qty: 10, reorderLevel: 5 };

test("adjust mengembalikan objek baru", () => {
    const next = adjust(item, -3);
    assert.equal(next.qty, 7);
    assert.equal(item.qty, 10);
});

test("adjust menolak stok negatif", () => {
    assert.throws(() => adjust(item, -11), RangeError);
});

test("needsReorder saat stok di bawah atau sama dengan batas", () => {
    assert.equal(needsReorder({ ...item, qty: 4 }), true);
    assert.equal(needsReorder({ ...item, qty: 5 }), true);
    assert.equal(needsReorder({ ...item, qty: 6 }), false);
});
