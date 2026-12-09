import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../src/store.js";

test("add memberi id berurutan", () => {
    const store = createStore();
    assert.equal(store.add("A").id, 1);
    assert.equal(store.add("B", { priority: "high" }).id, 2);
    assert.equal(store.list()[1].priority, "high");
});

test("add menolak judul kosong dan prioritas asing", () => {
    const store = createStore();
    assert.throws(() => store.add("  "), /judul/);
    assert.throws(() => store.add("A", { priority: "urgent" }), /prioritas/);
});

test("complete menandai tugas yang benar", () => {
    const store = createStore();
    store.add("A");
    store.add("B");
    store.add("C");
    assert.equal(store.complete(1).title, "A");
    assert.deepEqual(store.list().map((t) => t.done), [true, false, false]);
});

test("complete menolak id yang tidak ada", () => {
    assert.throws(() => createStore().complete(9), /tidak ditemukan/);
});

test("id melanjutkan data awal", () => {
    const store = createStore([{ id: 7, title: "lama", done: true }]);
    assert.equal(store.add("baru").id, 8);
});
