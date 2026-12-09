import { test } from "node:test";
import assert from "node:assert/strict";
import { formatTask } from "../src/format.js";

test("format tugas belum selesai dengan prioritas", () => {
    assert.equal(formatTask({ id: 3, title: "Bayar listrik", priority: "high", done: false }), "[ ] #3 Bayar listrik (high)");
});

test("format tugas selesai tanpa prioritas", () => {
    assert.equal(formatTask({ id: 1, title: "Cuci mobil", done: true }), "[x] #1 Cuci mobil");
});
