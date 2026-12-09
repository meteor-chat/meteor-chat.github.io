import { formatTask } from "../format.js";

export function listCommand(store, { flags }, out) {
    let tasks = store.list();
    if (!flags.all) tasks = tasks.filter((task) => !task.done);
    if (tasks.length === 0) {
        out("Tidak ada tugas.");
        return 0;
    }
    for (const task of tasks) out(formatTask(task));
    return 0;
}
