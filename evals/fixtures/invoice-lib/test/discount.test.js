import { test } from "node:test";
import assert from "node:assert/strict";
import { discountAmount } from "../src/discount.js";

test("tanpa diskon hasilnya 0", () => {
    assert.equal(discountAmount(50000, null), 0);
});

test("diskon persen dibulatkan", () => {
    assert.equal(discountAmount(50000, { type: "percent", value: 10 }), 5000);
    assert.equal(discountAmount(999, { type: "percent", value: 15 }), 150);
});

test("diskon nominal tidak melebihi subtotal", () => {
    assert.equal(discountAmount(50000, { type: "fixed", value: 7000 }), 7000);
    assert.equal(discountAmount(5000, { type: "fixed", value: 7000 }), 5000);
});

test("diskon tidak valid ditolak", () => {
    assert.throws(() => discountAmount(1000, { type: "percent", value: 120 }), RangeError);
    assert.throws(() => discountAmount(1000, { type: "voucher", value: 1 }), TypeError);
});
