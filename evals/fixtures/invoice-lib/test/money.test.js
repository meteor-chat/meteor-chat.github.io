import { test } from "node:test";
import assert from "node:assert/strict";
import { assertAmount, roundRupiah, sum } from "../src/money.js";

test("sum menjumlahkan semua nilai", () => {
    assert.equal(sum([1000, 2500, 500]), 4000);
    assert.equal(sum([]), 0);
});

test("roundRupiah membulatkan ke rupiah terdekat", () => {
    assert.equal(roundRupiah(110.5), 111);
    assert.equal(roundRupiah(110.4), 110);
});

test("assertAmount menolak pecahan dan nilai negatif", () => {
    assert.equal(assertAmount(500), 500);
    assert.throws(() => assertAmount(1.5), TypeError);
    assert.throws(() => assertAmount(-1), TypeError);
});
