import { test } from "node:test";
import assert from "node:assert/strict";
import { invoiceTotals, lineTotal, subtotal } from "../src/invoice.js";

const items = [
    { name: "Kopi", qty: 2, unitPrice: 25000 },
    { name: "Roti", qty: 3, unitPrice: 12000 }
];

test("lineTotal mengalikan qty dan harga", () => {
    assert.equal(lineTotal(items[0]), 50000);
});

test("lineTotal menolak qty tidak valid", () => {
    assert.throws(() => lineTotal({ qty: 0, unitPrice: 1000 }), RangeError);
    assert.throws(() => lineTotal({ qty: 1.5, unitPrice: 1000 }), RangeError);
});

test("subtotal menjumlahkan semua baris", () => {
    assert.equal(subtotal(items), 86000);
});

test("invoiceTotals menghitung diskon lalu PPN", () => {
    assert.deepEqual(invoiceTotals(items, { discount: { type: "percent", value: 10 } }), {
        subtotal: 86000,
        discount: 8600,
        taxable: 77400,
        tax: 8514,
        total: 85914
    });
});
