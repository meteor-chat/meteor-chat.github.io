#!/usr/bin/env node
import { runCli } from "../src/cli.js";

const result = await runCli(process.argv.slice(2));

if (result.code !== null) {
    process.exit(result.code);
}

const shutdown = async () => {
    await result.server.close();
    process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
