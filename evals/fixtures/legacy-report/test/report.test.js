import { test } from "node:test";
import assert from "node:assert/strict";
import { REPORT_VERSION, metric001, metric180, movingAverage, percentChange, weightedAverage } from "../src/report.js";

test("versi laporan", () => {
    assert.equal(REPORT_VERSION, "3.8.1");
});

test("metrik turunan", () => {
    assert.equal(metric001([{ value: 3 }, { value: 5 }]), 8);
    assert.equal(metric180([{ amount: 2 }]), 12);
});

test("weightedAverage memakai jumlah bobot", () => {
    assert.equal(weightedAverage([10, 20], [1, 3]), 17.5);
    assert.equal(weightedAverage([], []), 0);
    assert.throws(() => weightedAverage([1], []), RangeError);
});

test("percentChange", () => {
    assert.equal(percentChange(200, 250), 25);
    assert.equal(percentChange(0, 0), 0);
    assert.equal(percentChange(0, 5), null);
    assert.equal(percentChange(-100, -50), 50);
});

test("movingAverage", () => {
    assert.deepEqual(movingAverage([1, 2, 3, 4], 2), [1.5, 2.5, 3.5]);
    assert.throws(() => movingAverage([1], 0), RangeError);
});
