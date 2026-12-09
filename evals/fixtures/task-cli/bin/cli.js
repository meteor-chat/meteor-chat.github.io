import { existsSync, readFileSync, writeFileSync } from "node:fs";
import process from "node:process";
import { run } from "../src/cli.js";
import { createStore } from "../src/store.js";

const DATA_FILE = ".tasks.json";
const initial = existsSync(DATA_FILE) ? JSON.parse(readFileSync(DATA_FILE, "utf8")) : [];
const store = createStore(initial);
const code = await run(process.argv.slice(2), { store, out: (line) => process.stdout.write(`${line}\n`) });
writeFileSync(DATA_FILE, JSON.stringify(store.toJSON(), null, 2));
process.exitCode = code;
