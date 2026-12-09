export const PRIORITIES = Object.freeze(["low", "medium", "high"]);

export function createStore(initial = []) {
    const tasks = initial.map((task) => ({ ...task }));
    let nextId = tasks.reduce((max, task) => Math.max(max, task.id), 0) + 1;

    return {
        list() {
            return tasks.map((task) => ({ ...task }));
        },
        add(title, { priority } = {}) {
            const clean = String(title || "").trim();
            if (!clean) throw new Error("judul tugas wajib diisi");
            if (priority !== undefined && !PRIORITIES.includes(priority)) {
                throw new Error(`prioritas tidak dikenal: ${priority}`);
            }
            const task = { id: nextId++, title: clean, priority, done: false };
            tasks.push(task);
            return { ...task };
        },
        complete(id) {
            const task = tasks.find((item) => item.id === id);
            if (!task) throw new Error(`tugas #${id} tidak ditemukan`);
            task.done = true;
            return { ...task };
        },
        toJSON() {
            return tasks.map((task) => ({ ...task }));
        }
    };
}
