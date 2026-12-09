export function formatTask(task) {
    const box = task.done ? "[x]" : "[ ]";
    const priority = task.priority ? ` (${task.priority})` : "";
    return `${box} #${task.id} ${task.title}${priority}`;
}
