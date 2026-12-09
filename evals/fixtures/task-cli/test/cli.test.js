import { test } from "node:test";
import assert from "node:assert/strict";
import { run } from "../src/cli.js";
import { createStore } from "../src/store.js";

function capture() {
    const lines = [];
    return { lines, out: (line) => lines.push(line) };
}

test("add lalu list", async () => {
    const store = createStore();
    const io = capture();
    assert.equal(await run(["add", "Beli", "susu", "--priority", "low"], { store, ...io }), 0);
    assert.equal(await run(["list"], { store, ...io }), 0);
    assert.deepEqual(io.lines, ["Ditambahkan: [ ] #1 Beli susu (low)", "[ ] #1 Beli susu (low)"]);
});

test("list menyembunyikan tugas selesai kecuali --all", async () => {
    const store = createStore([
        { id: 1, title: "A", done: true },
        { id: 2, title: "B", done: false }
    ]);
    const plain = capture();
    await run(["list"], { store, ...plain });
    assert.deepEqual(plain.lines, ["[ ] #2 B"]);
    const all = capture();
    await run(["list", "--all"], { store, ...all });
    assert.equal(all.lines.length, 2);
});

test("done menandai tugas", async () => {
    const store = createStore([{ id: 1, title: "A", done: false }]);
    const io = capture();
    assert.equal(await run(["done", "1"], { store, ...io }), 0);
    assert.deepEqual(io.lines, ["Selesai: [x] #1 A"]);
});

test("perintah tidak dikenal menampilkan bantuan dengan exit 1", async () => {
    const io = capture();
    assert.equal(await run(["hapus"], { store: createStore(), ...io }), 1);
    assert.match(io.lines[0], /Pakai/);
});

test("error dari store ditampilkan dengan exit 1", async () => {
    const io = capture();
    assert.equal(await run(["done", "5"], { store: createStore(), ...io }), 1);
    assert.match(io.lines[0], /^Error: tugas #5 tidak ditemukan/);
});
