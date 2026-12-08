import fs from "node:fs";
import path from "node:path";
import { readFileSync } from "node:fs";
import { DEFAULT_PORT, generateSessionToken } from "./protocol.js";
import { buildOriginSet, normalizeOrigin } from "./origin.js";
import { createAgentBridgeServer } from "./server.js";

const HELP = [
    "Meteor Agent Bridge",
    "",
    "Pemakaian: npx meteor-agent-bridge@1 [opsi]",
    "",
    "Opsi:",
    "  --cwd <folder>        Folder proyek root (bawaan folder saat ini)",
    "  --port <angka>        Port lokal (bawaan 47891)",
    "  --token <teks>        Token sesi kustom (bawaan acak otomatis)",
    "  --origin <url>        Izinkan origin situs Meteor tambahan (boleh diulang)",
    "  --allow-localhost     Izinkan halaman dari localhost atau 127.0.0.1",
    "  --verbose             Tampilkan log koneksi",
    "  --version             Tampilkan versi",
    "  --help                Tampilkan bantuan"
];

export function readVersion() {
    try {
        const raw = readFileSync(new URL("../package.json", import.meta.url), "utf8");
        return JSON.parse(raw).version || "1.0.0";
    } catch {
        return "1.0.0";
    }
}

export function parseArgs(argv, env = process.env) {
    const options = {
        help: false,
        version: false,
        port: DEFAULT_PORT,
        cwd: process.cwd(),
        token: "",
        origins: [],
        allowLocalhost: false,
        verbose: false,
        errors: []
    };
    const fromEnv = typeof env.METEOR_BRIDGE_ORIGINS === "string" ? env.METEOR_BRIDGE_ORIGINS.split(",") : [];
    for (const item of fromEnv) {
        const clean = normalizeOrigin(item);
        if (clean) options.origins.push(clean);
    }
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === "--help" || arg === "-h") options.help = true;
        else if (arg === "--version" || arg === "-v") options.version = true;
        else if (arg === "--allow-localhost") options.allowLocalhost = true;
        else if (arg === "--verbose") options.verbose = true;
        else if (arg === "--port") {
            const value = Number(argv[++i]);
            if (Number.isInteger(value) && value >= 1 && value <= 65535) options.port = value;
            else options.errors.push("--port harus berupa angka 1 sampai 65535");
        } else if (arg === "--cwd") {
            const dir = String(argv[++i] || "").trim();
            if (dir && fs.existsSync(dir) && fs.statSync(dir).isDirectory()) options.cwd = path.resolve(dir);
            else options.errors.push("--cwd harus berupa folder yang ada");
        } else if (arg === "--token") {
            const t = String(argv[++i] || "").trim();
            if (t.length >= 8) options.token = t;
            else options.errors.push("--token minimal 8 karakter");
        } else if (arg === "--origin") {
            const clean = normalizeOrigin(argv[++i]);
            if (clean) options.origins.push(clean);
            else options.errors.push("--origin harus berupa URL http atau https yang valid");
        } else {
            options.errors.push(`opsi tidak dikenal: ${arg}`);
        }
    }
    return options;
}

export async function runCli(argv, io = {}) {
    const out = io.out || ((line) => console.log(line));
    const err = io.err || ((line) => console.error(line));
    const options = parseArgs(argv, io.env || process.env);
    const version = readVersion();

    if (options.errors.length > 0) {
        for (const msg of options.errors) err(`Kesalahan: ${msg}`);
        err("Jalankan dengan --help untuk melihat opsi.");
        return { code: 2 };
    }
    if (options.help) {
        for (const line of HELP) out(line);
        return { code: 0 };
    }
    if (options.version) {
        out(version);
        return { code: 0 };
    }

    const token = options.token || generateSessionToken();
    const policy = buildOriginSet(options.origins, { allowLocalhost: options.allowLocalhost });
    const makeServer = io.createServer || createAgentBridgeServer;
    const server = makeServer({
        port: options.port,
        rootDir: options.cwd,
        policy,
        token,
        version,
        log: options.verbose ? (line) => out(line) : () => {}
    });
    try {
        await server.ready;
    } catch (error) {
        err(`Kesalahan: ${error?.message || error}`);
        return { code: 1 };
    }

    out(`Meteor Agent Bridge v${version}`);
    out(`Mendengarkan di ws://127.0.0.1:${server.port}`);
    out(`Workspace root: ${server.rootDir}`);
    out(`Token sesi: ${token}`);
    out("Tempel token sesi di halaman /agent untuk membuka eksekusi terminal & file lokal.");
    return { code: null, server };
}
