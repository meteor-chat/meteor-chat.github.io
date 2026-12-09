import process from "node:process";
import { main } from "./lib/cli.js";

const controller = new AbortController();
process.once("SIGINT", () => {
    console.error("\nMenghentikan setelah langkah saat ini...");
    controller.abort();
});

const code = await main(process.argv.slice(2), { signal: controller.signal });
process.exitCode = code;
