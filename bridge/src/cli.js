import { readFileSync } from "node:fs";
import { DEFAULT_PORT } from "./protocol.js";
import { buildOriginSet, normalizeOrigin } from "./origin.js";
import { createBridgeServer } from "./server.js";
import { createDryRunDriver, createRobotDriver } from "./driver-robot.js";
import { formatSelfTest, runSelfTest } from "./selftest.js";

const HELP = [
    "Meteor Control Bridge",
    "",
    "Pemakaian: npx meteor-control-bridge@1 [opsi]",
    "",
    "Opsi:",
    "  --port <angka>        Port lokal (bawaan 47890)",
    "  --origin <url>        Izinkan origin situs Meteor tambahan (boleh diulang)",
    "  --allow-localhost     Izinkan halaman dari localhost atau 127.0.0.1 (untuk pengembangan)",
    "  --dry-run             Cetak perintah tanpa menggerakkan mouse atau keyboard",
    "  --move-scale <angka>  Pengali gerak mouse (hasil --selftest bila skala layar meleset)",
    "  --selftest            Uji kemampuan lokal lalu keluar",
    "  --clipboard           Dengan --selftest: uji clipboard Unicode",
    "  --media               Dengan --selftest: uji volume naik lalu turun",
    "  --verbose             Tampilkan log koneksi",
    "  --version             Tampilkan versi",
    "  --help                Tampilkan bantuan",
    "",
    "Variabel lingkungan: METEOR_BRIDGE_ORIGINS (daftar origin dipisah koma)"
];

export function readVersion() {
    try {
        const raw = readFileSync(new URL("../package.json", import.meta.url), "utf8");
        return JSON.parse(raw).version || "0.0.0";
    } catch {
        return "0.0.0";
    }
}

export function parseArgs(argv, env = process.env) {
    const options = {
        help: false,
        version: false,
        port: DEFAULT_PORT,
        origins: [],
        allowLocalhost: false,
        dryRun: false,
        selftest: false,
        clipboard: false,
        media: false,
        verbose: false,
        moveScale: 1,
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
        else if (arg === "--dry-run") options.dryRun = true;
        else if (arg === "--selftest") options.selftest = true;
        else if (arg === "--clipboard") options.clipboard = true;
        else if (arg === "--media") options.media = true;
        else if (arg === "--verbose") options.verbose = true;
        else if (arg === "--port") {
            const value = Number(argv[++i]);
            if (Number.isInteger(value) && value >= 1 && value <= 65535) options.port = value;
            else options.errors.push("--port harus berupa angka 1 sampai 65535");
        } else if (arg === "--origin") {
            const clean = normalizeOrigin(argv[++i]);
            if (clean) options.origins.push(clean);
            else options.errors.push("--origin harus berupa URL http atau https yang valid");
        } else if (arg === "--move-scale") {
            const value = Number(argv[++i]);
            if (Number.isFinite(value) && value >= 0.1 && value <= 5) options.moveScale = value;
            else options.errors.push("--move-scale harus berupa angka 0.1 sampai 5");
        } else {
            options.errors.push(`opsi tidak dikenal: ${arg}`);
        }
    }
    return options;
}

export async function runCli(argv, io = {}) {
    const out = io.out || ((line) => console.log(line));
    const err = io.err || ((line) => console.error(line));
    const env = io.env || process.env;
    const options = parseArgs(argv, env);
    const version = readVersion();

    if (options.errors.length > 0) {
        for (const message of options.errors) err(`Kesalahan: ${message}`);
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

    const createRobot = io.createRobotDriver || createRobotDriver;
    const makeServer = io.createBridgeServer || createBridgeServer;
    const log = options.verbose ? (line) => out(line) : () => {};

    let driver;
    if (options.dryRun) {
        driver = createDryRunDriver((line) => out(line));
    } else {
        try {
            driver = await createRobot({ moveScale: options.selftest ? 1 : options.moveScale });
        } catch (error) {
            err(`Kesalahan: ${error?.message || error}`);
            return { code: 1 };
        }
    }

    if (options.selftest) {
        out(`Meteor Control Bridge v${version}: uji kemampuan (${driver.name}, ${driver.platform})`);
        const results = await runSelfTest(driver, { clipboard: options.clipboard, media: options.media });
        for (const line of formatSelfTest(results)) out(line);
        return { code: results.every((r) => r.ok) ? 0 : 1 };
    }

    const policy = buildOriginSet(options.origins, { allowLocalhost: options.allowLocalhost });
    const server = makeServer({ port: options.port, policy, driver, version, log });
    try {
        await server.ready;
    } catch (error) {
        if (error?.code === "EADDRINUSE") {
            err(`Port ${options.port} sudah dipakai. Mungkin bridge lain sudah berjalan, atau pakai --port.`);
        } else {
            err(`Kesalahan: ${error?.message || error}`);
        }
        return { code: 1 };
    }

    out(`Meteor Control Bridge v${version}${options.dryRun ? " (dry-run)" : ""}`);
    out(`Mendengarkan di ws://127.0.0.1:${server.port}`);
    out(`Origin yang diizinkan: ${[...policy.origins].join(", ") || "(tidak ada)"}${policy.allowLocalhost ? " dan localhost" : ""}`);
    out("Biarkan jendela ini terbuka. Tekan Ctrl+C untuk berhenti.");
    return { code: null, server };
}
