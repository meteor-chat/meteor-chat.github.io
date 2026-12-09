import { test } from "node:test";
import assert from "node:assert/strict";
import { formatRupiah } from "../src/format/currency.js";

test("formatRupiah memakai titik sebagai pemisah ribuan", () => {
    assert.equal(formatRupiah(1250000), "Rp 1.250.000");
    assert.equal(formatRupiah(500), "Rp 500");
});

test("formatRupiah menangani nilai negatif", () => {
    assert.equal(formatRupiah(-7500), "-Rp 7.500");
});
