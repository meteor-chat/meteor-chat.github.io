import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { parseEnv } from "node:util";
import process from "node:process";
import { parseApiKeys, parseGeminiKeys, parseGroqKeys, parseZaiKeys } from "../../worker/proxy-keys.js";

export const PROVIDERS = Object.freeze([
    { name: "groq", names: ["GROQ_API_KEYS", "GROQ_API_KEY"], parse: parseGroqKeys },
    { name: "openrouter", names: ["OPENROUTER_API_KEYS", "OPENROUTER_API_KEY"], parse: parseApiKeys },
    { name: "gemini", names: ["GEMINI_API_KEYS", "GEMINI_API_KEY"], parse: parseGeminiKeys },
    { name: "zai", names: ["ZAI_API_KEYS", "ZAI_API_KEY"], parse: parseZaiKeys }
]);

export const PROFILES = Object.freeze(["all", ...PROVIDERS.map((p) => p.name)]);

function defaultRead(file) {
    return readFileSync(file, "utf8");
}

export function loadEvalEnv({ file = ".dev.vars", readFile = defaultRead, profile = "all" } = {}) {
    if (!PROFILES.includes(profile)) {
        throw new Error(`Profil tidak dikenal: ${profile}. Pilih salah satu: ${PROFILES.join(", ")}.`);
    }
    let text;
    try {
        text = readFile(file);
    } catch (err) {
        if (err?.code === "ENOENT") {
            throw new Error(`File kredensial tidak ditemukan: ${file}. Buat file itu dengan API key penyedia AI (lihat evals/README.md).`);
        }
        throw new Error(`File kredensial tidak bisa dibaca: ${file} (${err?.code || "error"}).`);
    }
    const parsed = parseEnv(String(text || ""));
    const env = {};
    const providers = [];
    for (const provider of PROVIDERS) {
        if (profile !== "all" && profile !== provider.name) continue;
        const subset = {};
        for (const name of provider.names) {
            if (typeof parsed[name] === "string" && parsed[name].trim()) subset[name] = parsed[name];
        }
        const keys = provider.parse(subset);
        if (keys.length === 0) continue;
        Object.assign(env, subset);
        providers.push({ name: provider.name, keys: keys.length });
    }
    if (providers.length === 0) {
        const scope = profile === "all" ? "penyedia mana pun" : profile;
        throw new Error(`Tidak ada API key untuk ${scope} di ${file}. Nama yang dibaca: ${PROVIDERS.flatMap((p) => p.names).join(", ")}.`);
    }
    return { env, providers };
}

export function maskKey(key) {
    const value = String(key || "");
    const prefix = value.length >= 12 ? value.slice(0, 4) : "";
    return `${prefix}***(${value.length})`;
}

function nodeVersionOk(version) {
    const [major, minor] = version.replace(/^v/, "").split(".").map(Number);
    return major > 22 || (major === 22 && minor >= 13);
}

function defaultGitVersion() {
    return execFileSync("git", ["--version"], { encoding: "utf8", windowsHide: true }).trim();
}

export function checkRuntime({ gitVersion = defaultGitVersion } = {}) {
    const flags = process.allowedNodeEnvironmentFlags;
    let git = null;
    try {
        git = gitVersion();
    } catch {
        git = null;
    }
    return {
        node: process.version,
        nodeOk: nodeVersionOk(process.version),
        permission: flags.has("--permission"),
        testIsolation: flags.has("--test-isolation"),
        typescript: typeof process.features?.typescript === "string" && process.features.typescript !== "",
        git
    };
}
