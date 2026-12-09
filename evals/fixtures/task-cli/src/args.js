export function parseArgs(argv) {
    const [command = "help", ...rest] = argv;
    const positionals = [];
    const flags = {};
    for (let i = 0; i < rest.length; i++) {
        const token = rest[i];
        if (!token.startsWith("--")) {
            positionals.push(token);
            continue;
        }
        const name = token.slice(2);
        const next = rest[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
            flags[name] = next;
            i++;
        } else {
            flags[name] = true;
        }
    }
    return { command, positionals, flags };
}
