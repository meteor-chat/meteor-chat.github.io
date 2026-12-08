#!/usr/bin/env node
import { runCli } from "../src/cli.js";

const result = await runCli(process.argv.slice(2));
if (result && typeof result.code === "number") {
    process.exitCode = result.code;
}
