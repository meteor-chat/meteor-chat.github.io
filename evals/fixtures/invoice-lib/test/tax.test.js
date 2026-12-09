import { test } from "node:test";
import assert from "node:assert/strict";
import { PPN_RATE, taxFor } from "../src/tax.js";

test("PPN memakai tarif 11 persen", () => {
    assert.equal(PPN_RATE, 0.11);
    assert.equal(taxFor(100000), 11000);
});

test("PPN dibulatkan ke rupiah terdekat", () => {
    assert.equal(taxFor(1005), 111);
    assert.equal(taxFor(1003), 110);
});

test("tarif PPN bisa diganti", () => {
    assert.equal(taxFor(10000, 0.12), 1200);
});
