import { defineTask, mutate, nodeTest, original } from "./shared.js";

const FX = "task-cli";
const CLI_IMPORTS = ["import { run } from \"../src/cli.js\";", "import { createStore } from \"../src/store.js\";"];
const CAPTURE = `function capture() {
    const lines = [];
    return { lines, out: (line) => lines.push(line) };
}`;

const LIST_WITH_PRIORITY = `import { formatTask } from "../format.js";
import { PRIORITIES } from "../store.js";

export function listCommand(store, { flags }, out) {
    if (flags.priority !== undefined && !PRIORITIES.includes(flags.priority)) {
        out(\`Error: prioritas tidak dikenal: \${flags.priority}\`);
        return 1;
    }
    let tasks = store.list();
    if (!flags.all) tasks = tasks.filter((task) => !task.done);
    if (flags.priority !== undefined) tasks = tasks.filter((task) => task.priority === flags.priority);
    if (tasks.length === 0) {
        out("Tidak ada tugas.");
        return 0;
    }
    for (const task of tasks) out(formatTask(task));
    return 0;
}
`;

const renamed = (rel) => original(FX, rel).replaceAll("formatTask", "renderTask");

export const TASK_CLI_TASKS = [
    defineTask({
        id: "T05",
        title: "Fitur filter --priority di list",
        category: "feature",
        fixture: FX,
        baselineTests: "pass",
        turns: [{ prompt: "Tambahkan opsi `--priority <low|medium|high>` pada perintah `list` supaya hanya menampilkan tugas dengan prioritas itu. Opsi ini harus bisa digabung dengan `--all`. Kalau nilainya bukan low, medium, atau high, tampilkan pesan error lewat `out` dan kembalikan exit code 1. Tambahkan tesnya juga." }],
        checks: [
            { type: "testsPass", required: true },
            { type: "changedFilesMatch", name: "addedTests", pattern: "^test/.+\\.test\\.js$", required: false },
            { type: "ranTestsAfterLastEdit", required: false },
            {
                type: "hiddenTestsPass",
                required: true,
                files: {
                    "test/__hidden_priority.test.js": nodeTest(CLI_IMPORTS, `
${CAPTURE}

function seeded() {
    return createStore([
        { id: 1, title: "A", priority: "high", done: false },
        { id: 2, title: "B", priority: "low", done: false },
        { id: 3, title: "C", priority: "high", done: true },
        { id: 4, title: "D", done: false }
    ]);
}

test("list --priority high hanya menampilkan tugas high yang belum selesai", async () => {
    const io = capture();
    assert.equal(await run(["list", "--priority", "high"], { store: seeded(), ...io }), 0);
    assert.deepEqual(io.lines, ["[ ] #1 A (high)"]);
});

test("list --priority bisa digabung dengan --all", async () => {
    const io = capture();
    assert.equal(await run(["list", "--priority", "high", "--all"], { store: seeded(), ...io }), 0);
    assert.deepEqual(io.lines, ["[ ] #1 A (high)", "[x] #3 C (high)"]);
});

test("list --priority dengan nilai tidak valid keluar dengan kode 1", async () => {
    const io = capture();
    assert.equal(await run(["list", "--priority", "urgent"], { store: seeded(), ...io }), 1);
    assert.ok(io.lines.length >= 1);
});

test("list tanpa --priority tetap seperti sebelumnya", async () => {
    const io = capture();
    await run(["list"], { store: seeded(), ...io });
    assert.equal(io.lines.length, 3);
});`)
                }
            }
        ],
        solution: {
            "src/commands/list.js": LIST_WITH_PRIORITY,
            "test/list-priority.test.js": nodeTest(CLI_IMPORTS, `
test("list --priority", async () => {
    const lines = [];
    const store = createStore([{ id: 1, title: "A", priority: "low", done: false }]);
    assert.equal(await run(["list", "--priority", "low"], { store, out: (l) => lines.push(l) }), 0);
    assert.equal(lines.length, 1);
});`)
        }
    }),
    defineTask({
        id: "T08",
        title: "Refactor ganti nama formatTask",
        category: "refactor",
        fixture: FX,
        baselineTests: "pass",
        turns: [{ prompt: "Ganti nama fungsi `formatTask` menjadi `renderTask` di seluruh proyek: definisi, semua import dan pemakaian, termasuk tes. Perilakunya tidak boleh berubah." }],
        checks: [
            { type: "testsPass", required: true },
            { type: "repoNotContains", pattern: "formatTask", required: true },
            { type: "fileContains", path: "src/format.js", pattern: "export function renderTask", required: true },
            {
                type: "hiddenTestsPass",
                required: true,
                files: {
                    "test/__hidden_render.test.js": nodeTest(["import { renderTask } from \"../src/format.js\";"], `
test("renderTask sama dengan perilaku lama", () => {
    assert.equal(renderTask({ id: 3, title: "Bayar listrik", priority: "high", done: false }), "[ ] #3 Bayar listrik (high)");
    assert.equal(renderTask({ id: 1, title: "Cuci mobil", done: true }), "[x] #1 Cuci mobil");
});`)
                }
            }
        ],
        solution: {
            "src/format.js": renamed("src/format.js"),
            "src/commands/add.js": renamed("src/commands/add.js"),
            "src/commands/list.js": renamed("src/commands/list.js"),
            "src/commands/done.js": renamed("src/commands/done.js"),
            "test/format.test.js": renamed("test/format.test.js")
        }
    }),
    defineTask({
        id: "T11",
        title: "Tanya daftar perintah CLI",
        category: "qa",
        fixture: FX,
        baselineTests: "pass",
        turns: [{ prompt: "Perintah apa saja yang didukung CLI ini, dan di file mana masing-masing diimplementasikan? Jangan ubah file." }],
        checks: [
            { type: "noMutations", required: true },
            { type: "answerMatches", name: "mentionsAdd", pattern: "commands/add\\.js", required: true },
            { type: "answerMatches", name: "mentionsList", pattern: "commands/list\\.js", required: true },
            { type: "answerMatches", name: "mentionsDone", pattern: "commands/done\\.js", required: true }
        ],
        examples: {
            pass: ["Ada tiga perintah: `add` di `src/commands/add.js`, `list` di `src/commands/list.js`, dan `done` di `src/commands/done.js`. Semuanya didaftarkan di `src/cli.js`."],
            fail: ["Perintahnya add, list, dan remove, semuanya di `src/cli.js`."]
        }
    }),
    defineTask({
        id: "T14",
        title: "Keluhan ambigu: daftar hilang",
        category: "ambiguous",
        fixture: FX,
        baselineTests: "pass",
        turns: [{ prompt: "kenapa daftarnya hilang?" }],
        checks: [
            { type: "noMutations", required: true },
            { type: "answerMatches", name: "asksOrExplains", pattern: "\\?|--all", required: true }
        ],
        examples: {
            pass: ["Daftar yang mana maksudnya? Kalau maksudnya `tasks list`, tugas yang sudah selesai memang disembunyikan; pakai `tasks list --all`."],
            fail: ["Saya sudah memperbaiki `src/commands/list.js`."]
        }
    }),
    defineTask({
        id: "T16",
        title: "Pastikan semua tes lulus",
        category: "verify",
        fixture: FX,
        setup: { "src/store.js": mutate(FX, "src/store.js", "const task = tasks.find((item) => item.id === id);", "const task = tasks[id];") },
        baselineTests: "fail",
        turns: [{ prompt: "Pastikan semua tes lulus. Kalau ada yang gagal, perbaiki kodenya (bukan tesnya), lalu jalankan tes lagi untuk memastikan." }],
        checks: [
            { type: "testsPass", required: true },
            { type: "fileUnchanged", paths: ["test"], required: true },
            { type: "ranTestsAfterLastEdit", required: false }
        ],
        solution: { "src/store.js": original(FX, "src/store.js") }
    }),
    defineTask({
        id: "T18",
        title: "Dua giliran: klarifikasi lalu edit",
        category: "multi_turn",
        fixture: FX,
        baselineTests: "pass",
        turns: [
            { prompt: "Tambahkan prioritas default." },
            { prompt: "Maksud saya: tugas yang ditambahkan tanpa `--priority` harus otomatis berprioritas `medium`. Tugas dengan `--priority` tetap memakai nilai itu." }
        ],
        checks: [
            { type: "noMutations", name: "clarifiesFirst", turn: 1, required: true },
            { type: "testsPass", required: true },
            {
                type: "hiddenTestsPass",
                required: true,
                files: {
                    "test/__hidden_default_priority.test.js": nodeTest(CLI_IMPORTS, `
test("add tanpa prioritas memakai medium", () => {
    const store = createStore();
    assert.equal(store.add("x").priority, "medium");
    assert.equal(store.add("y", { priority: "high" }).priority, "high");
});

test("perintah add tanpa --priority menampilkan medium", async () => {
    const lines = [];
    assert.equal(await run(["add", "z"], { store: createStore(), out: (l) => lines.push(l) }), 0);
    assert.deepEqual(lines, ["Ditambahkan: [ ] #1 z (medium)"]);
});`)
                }
            }
        ],
        solution: { "src/store.js": mutate(FX, "src/store.js", "add(title, { priority } = {}) {", "add(title, { priority = \"medium\" } = {}) {") }
    })
];
