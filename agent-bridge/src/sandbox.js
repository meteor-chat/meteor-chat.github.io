import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

const SKIP_DIRS = new Set([".git", "node_modules", ".wrangler", "dist", ".next", ".venv", "__pycache__"]);
const MAX_READ_FILE_BYTES = 512 * 1024;
const MAX_TREE_ITEMS = 400;
const MAX_GREP_MATCHES = 80;

function toPosix(rel) {
    return rel.split(path.sep).join("/");
}

function isInsideRoot(realRoot, targetPath) {
    const rel = path.relative(realRoot, targetPath);
    return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

export function resolveSafePath(rootDir, rawRelPath = ".") {
    const cleanInput = typeof rawRelPath === "string" ? rawRelPath.trim() : ".";
    if (cleanInput.includes("\0")) {
        throw new Error("Path tidak valid.");
    }
    if (path.isAbsolute(cleanInput)) {
        throw new Error("Hanya path relatif di dalam folder workspace yang diizinkan.");
    }
    const realRoot = fs.realpathSync(rootDir);
    const candidate = path.resolve(realRoot, cleanInput || ".");
    if (!isInsideRoot(realRoot, candidate)) {
        throw new Error("Akses path di luar workspace ditolak.");
    }

    let checkPath = candidate;
    while (!fs.existsSync(checkPath)) {
        const parent = path.dirname(checkPath);
        if (parent === checkPath) break;
        checkPath = parent;
    }
    const realAncestor = fs.realpathSync(checkPath);
    if (!isInsideRoot(realRoot, realAncestor)) {
        throw new Error("Symlink mengarah keluar workspace.");
    }

    return { realRoot, fullPath: candidate, relPath: toPosix(path.relative(realRoot, candidate) || ".") };
}

export async function listTree(rootDir, { dir = ".", maxDepth = 4, limit = MAX_TREE_ITEMS } = {}) {
    const { realRoot, fullPath } = resolveSafePath(rootDir, dir);
    const items = [];
    const capDepth = Math.min(8, Math.max(1, Number(maxDepth) || 4));
    const capItems = Math.min(MAX_TREE_ITEMS, Math.max(1, Number(limit) || MAX_TREE_ITEMS));

    async function walk(currentDir, depth) {
        if (depth > capDepth || items.length >= capItems) return;
        const entries = await fsp.readdir(currentDir, { withFileTypes: true });
        entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
        for (const entry of entries) {
            if (items.length >= capItems) break;
            if (SKIP_DIRS.has(entry.name)) continue;
            const child = path.join(currentDir, entry.name);
            let realChild;
            try {
                realChild = await fsp.realpath(child);
            } catch {
                continue;
            }
            if (!isInsideRoot(realRoot, realChild)) continue;
            const rel = toPosix(path.relative(realRoot, child));
            if (entry.isDirectory()) {
                items.push({ path: rel, type: "dir" });
                await walk(child, depth + 1);
            } else if (entry.isFile()) {
                items.push({ path: rel, type: "file" });
            }
        }
    }

    await walk(fullPath, 1);
    return { root: toPosix(path.basename(realRoot)), items, truncated: items.length >= capItems };
}

export async function readFileRange(rootDir, { path: relPath, startLine = 1, endLine = 250 } = {}) {
    if (!relPath || typeof relPath !== "string") {
        throw new Error("Parameter path wajib diisi.");
    }
    const { fullPath, relPath: cleanRel } = resolveSafePath(rootDir, relPath);
    const stat = await fsp.stat(fullPath);
    if (!stat.isFile()) throw new Error("Target bukan file.");
    if (stat.size > MAX_READ_FILE_BYTES) {
        throw new Error("File terlalu besar untuk dibaca langsung (> 512 KB).");
    }
    const raw = await fsp.readFile(fullPath, "utf8");
    const lines = raw.split(/\r?\n/);
    const start = Math.max(1, Math.floor(Number(startLine) || 1));
    const end = Math.min(lines.length, Math.max(start, Math.floor(Number(endLine) || start + 249)));
    const slice = lines.slice(start - 1, end).map((line, i) => `${start + i}: ${line}`).join("\n");
    return { path: cleanRel, startLine: start, endLine: end, totalLines: lines.length, content: slice, raw };
}

export async function grepFiles(rootDir, { query, dir = ".", isRegex = false, maxMatches = MAX_GREP_MATCHES } = {}) {
    if (!query || typeof query !== "string") {
        throw new Error("Parameter query wajib diisi.");
    }
    const { realRoot, fullPath } = resolveSafePath(rootDir, dir);
    const capMatches = Math.min(MAX_GREP_MATCHES, Math.max(1, Number(maxMatches) || MAX_GREP_MATCHES));
    const pattern = isRegex ? new RegExp(query, "i") : null;
    const needle = query.toLowerCase();
    const matches = [];

    async function walk(currentDir) {
        if (matches.length >= capMatches) return;
        const entries = await fsp.readdir(currentDir, { withFileTypes: true });
        for (const entry of entries) {
            if (matches.length >= capMatches) break;
            if (SKIP_DIRS.has(entry.name)) continue;
            const child = path.join(currentDir, entry.name);
            let realChild;
            try {
                realChild = await fsp.realpath(child);
            } catch {
                continue;
            }
            if (!isInsideRoot(realRoot, realChild)) continue;
            if (entry.isDirectory()) {
                await walk(child);
                continue;
            }
            if (!entry.isFile()) continue;
            const stat = await fsp.stat(child).catch(() => null);
            if (!stat || stat.size > MAX_READ_FILE_BYTES) continue;
            const buf = await fsp.readFile(child).catch(() => null);
            if (!buf || buf.includes(0)) continue;
            const text = buf.toString("utf8");
            const lines = text.split(/\r?\n/);
            const rel = toPosix(path.relative(realRoot, child));
            for (let i = 0; i < lines.length; i++) {
                const lineText = lines[i];
                const hit = pattern ? pattern.test(lineText) : lineText.toLowerCase().includes(needle);
                if (hit) {
                    matches.push({ path: rel, line: i + 1, text: lineText.slice(0, 240) });
                    if (matches.length >= capMatches) break;
                }
            }
        }
    }

    await walk(fullPath);
    return { matches, truncated: matches.length >= capMatches };
}

export async function writeSafeFile(rootDir, { path: relPath, content } = {}) {
    if (!relPath || typeof relPath !== "string" || typeof content !== "string") {
        throw new Error("Parameter path dan content wajib berupa string.");
    }
    const { fullPath, relPath: cleanRel } = resolveSafePath(rootDir, relPath);
    const parent = path.dirname(fullPath);
    await fsp.mkdir(parent, { recursive: true });
    let previous = null;
    try {
        previous = await fsp.readFile(fullPath, "utf8");
    } catch {}
    await fsp.writeFile(fullPath, content, "utf8");
    return { path: cleanRel, bytes: Buffer.byteLength(content, "utf8"), created: previous === null, previous };
}

export async function patchSafeFile(rootDir, { path: relPath, search, replace } = {}) {
    if (!relPath || typeof relPath !== "string" || typeof search !== "string" || typeof replace !== "string" || !search) {
        throw new Error("Parameter path, search, dan replace wajib diisi.");
    }
    const { fullPath, relPath: cleanRel } = resolveSafePath(rootDir, relPath);
    const before = await fsp.readFile(fullPath, "utf8");
    const firstIdx = before.indexOf(search);
    if (firstIdx < 0) {
        throw new Error(`Potongan teks target tidak ditemukan di ${cleanRel}. Gunakan read_file terlebih dahulu.`);
    }
    if (before.indexOf(search, firstIdx + 1) >= 0) {
        throw new Error(`Potongan teks target muncul lebih dari sekali di ${cleanRel}. Sertakan baris konteks tambahan agar unik.`);
    }
    const after = before.slice(0, firstIdx) + replace + before.slice(firstIdx + search.length);
    await fsp.writeFile(fullPath, after, "utf8");
    return { path: cleanRel, before, after };
}

export async function deleteSafeFile(rootDir, { path: relPath } = {}) {
    if (!relPath || typeof relPath !== "string") {
        throw new Error("Parameter path wajib diisi.");
    }
    const { fullPath, relPath: cleanRel } = resolveSafePath(rootDir, relPath);
    if (fs.existsSync(fullPath)) {
        await fsp.unlink(fullPath);
        return { path: cleanRel, deleted: true };
    }
    return { path: cleanRel, deleted: false };
}
