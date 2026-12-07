import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import process from "node:process";

if (!process.env.CI && existsSync(".git")) {
    try {
        execFileSync("git", ["config", "core.hooksPath", ".githooks"], { stdio: "ignore" });
    } catch {}
}
