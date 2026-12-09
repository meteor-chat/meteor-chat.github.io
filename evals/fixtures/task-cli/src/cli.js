import { parseArgs } from "./args.js";
import { addCommand } from "./commands/add.js";
import { doneCommand } from "./commands/done.js";
import { listCommand } from "./commands/list.js";

const COMMANDS = Object.freeze({ add: addCommand, list: listCommand, done: doneCommand });

export const HELP = Object.freeze([
    "Pakai: tasks <perintah>",
    "  add <judul> [--priority low|medium|high]",
    "  list [--all]",
    "  done <id>"
]);

export async function run(argv, { store, out }) {
    const args = parseArgs(argv);
    const command = COMMANDS[args.command];
    if (!command) {
        for (const line of HELP) out(line);
        return args.command === "help" ? 0 : 1;
    }
    try {
        return await command(store, args, out);
    } catch (err) {
        out(`Error: ${err.message}`);
        return 1;
    }
}
