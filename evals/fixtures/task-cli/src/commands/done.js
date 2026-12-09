import { formatTask } from "../format.js";

export function doneCommand(store, { positionals }, out) {
    const id = Number(positionals[0]);
    if (!Number.isInteger(id) || id <= 0) {
        out("Pakai: tasks done <id>");
        return 1;
    }
    const task = store.complete(id);
    out(`Selesai: ${formatTask(task)}`);
    return 0;
}
