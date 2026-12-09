import { formatTask } from "../format.js";

export function addCommand(store, { positionals, flags }, out) {
    const task = store.add(positionals.join(" "), { priority: flags.priority });
    out(`Ditambahkan: ${formatTask(task)}`);
    return 0;
}
