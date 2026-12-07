import { spawn } from "node:child_process";

function utf8(text) {
    return Buffer.from(text, "utf8");
}

function utf16WithBom(text) {
    return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
}

export function clipboardCandidates(platform, env = process.env) {
    if (platform === "win32") {
        return [{ command: "clip.exe", args: [], encode: utf16WithBom }];
    }
    if (platform === "darwin") {
        return [{ command: "pbcopy", args: [], encode: utf8 }];
    }
    const list = [];
    if (env.WAYLAND_DISPLAY) list.push({ command: "wl-copy", args: [], encode: utf8 });
    list.push({ command: "xclip", args: ["-selection", "clipboard", "-in"], encode: utf8 });
    list.push({ command: "xsel", args: ["--clipboard", "--input"], encode: utf8 });
    return list;
}

function runCandidate(candidate, text, spawnImpl) {
    return new Promise((resolve, reject) => {
        let child;
        try {
            child = spawnImpl(candidate.command, candidate.args, { stdio: ["pipe", "ignore", "ignore"], windowsHide: true });
        } catch (err) {
            reject(err);
            return;
        }
        child.once("error", reject);
        child.once("close", (code) => {
            if (code === 0) resolve();
            else reject(new Error(`${candidate.command} berakhir dengan kode ${code}`));
        });
        child.stdin.on("error", () => {});
        child.stdin.end(candidate.encode(text));
    });
}

export async function writeClipboard(text, { platform = process.platform, env = process.env, spawnImpl = spawn } = {}) {
    let lastError = null;
    for (const candidate of clipboardCandidates(platform, env)) {
        try {
            await runCandidate(candidate, text, spawnImpl);
            return candidate.command;
        } catch (err) {
            lastError = err;
        }
    }
    throw new Error(`Clipboard tidak bisa ditulis: ${lastError?.message || "perintah tidak tersedia"}`);
}

export function readClipboardCandidates(platform, env = process.env) {
    if (platform === "win32") {
        return [{
            command: "powershell.exe",
            args: ["-NoProfile", "-NonInteractive", "-Command", "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-Clipboard -Raw"]
        }];
    }
    if (platform === "darwin") return [{ command: "pbpaste", args: [] }];
    const list = [];
    if (env.WAYLAND_DISPLAY) list.push({ command: "wl-paste", args: ["--no-newline"] });
    list.push({ command: "xclip", args: ["-selection", "clipboard", "-out"] });
    list.push({ command: "xsel", args: ["--clipboard", "--output"] });
    return list;
}

function runRead(candidate, spawnImpl) {
    return new Promise((resolve, reject) => {
        let child;
        try {
            child = spawnImpl(candidate.command, candidate.args, { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
        } catch (err) {
            reject(err);
            return;
        }
        const chunks = [];
        child.stdout.on("data", (chunk) => chunks.push(chunk));
        child.once("error", reject);
        child.once("close", (code) => {
            if (code === 0) resolve(Buffer.concat(chunks).toString("utf8"));
            else reject(new Error(`${candidate.command} berakhir dengan kode ${code}`));
        });
    });
}

export async function readClipboard({ platform = process.platform, env = process.env, spawnImpl = spawn } = {}) {
    let lastError = null;
    for (const candidate of readClipboardCandidates(platform, env)) {
        try {
            return await runRead(candidate, spawnImpl);
        } catch (err) {
            lastError = err;
        }
    }
    throw new Error(`Clipboard tidak bisa dibaca: ${lastError?.message || "perintah tidak tersedia"}`);
}
