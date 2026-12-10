const ACTIVITY_MARKER = "[Aktivitas tool]";
const CLAIM_LINE = /^([a-z_]+)\s+(.+?):\s/;
const SUMMARY_LINE = /^(?:\.\.\. dan \d+ aksi lain|Dibatalkan lewat Undo)/;
const WRITE_TOOLS = new Set(["write_file", "patch_file"]);
const DONE_WORDS = /\b(?:dibuat|dibuatkan|ditambahkan|diubah|diperbarui|disimpan|baru|created|added|updated|saved)\b/i;
const MODAL_WORDS = /\b(?:akan|bisa|dapat|perlu|sebaiknya|mau|ingin|silakan|will|could|should)\b/i;
const FILE_MENTION = /(?:^|[\s`'"(|/\\*])((?:[\w-]+\/)*[\w-]+\.(?:php|html?|css|m?js|tsx?|jsx|sql|py|json))\b/gi;
const NOT_FILES = new Set(["node.js", "next.js", "vue.js", "nuxt.js", "three.js", "chart.js", "react.js", "express.js", "socket.js"]);
const CODE_BLOCK = /```([\w+-]*)[^\n]*\n([\s\S]*?)```/g;
const CODE_LANGS = new Set(["php", "html", "css", "js", "javascript", "mjs", "jsx", "ts", "typescript", "tsx", "sql", "py", "python", "json"]);
const SHOW_WORDS = /\b(?:tampilkan|tunjukkan|perlihatkan|lihatkan|show|display)\b|di chat/i;
const LONG_CODE_LINES = 15;

export function stripFakeActivity(text) {
    const lines = String(text ?? "").split("\n");
    const kept = [];
    const claims = [];
    let inBlock = false;
    for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith(ACTIVITY_MARKER)) {
            inBlock = true;
            const rest = trimmed.slice(ACTIVITY_MARKER.length).trim();
            const m = CLAIM_LINE.exec(rest);
            if (m) claims.push({ name: m[1], path: m[2] });
            continue;
        }
        if (inBlock) {
            const m = CLAIM_LINE.exec(trimmed);
            if (m) {
                claims.push({ name: m[1], path: m[2] });
                continue;
            }
            if (SUMMARY_LINE.test(trimmed)) continue;
            inBlock = false;
        }
        kept.push(line);
    }
    if (claims.length === 0 && kept.length === lines.length) return { text: String(text ?? ""), claims };
    return { text: kept.join("\n").replace(/\n{3,}/g, "\n\n").trim(), claims };
}

function baseName(path) {
    return String(path).split("/").pop().toLowerCase();
}

function knownFile(path, files) {
    const lower = String(path).toLowerCase();
    const base = baseName(path);
    return files.some((f) => {
        const file = String(f).toLowerCase();
        return file === lower || baseName(file) === base;
    });
}

function claimedNewFiles(text) {
    const out = [];
    for (const line of String(text).split("\n")) {
        if (!DONE_WORDS.test(line) || MODAL_WORDS.test(line) || line.includes("?")) continue;
        for (const m of line.matchAll(FILE_MENTION)) {
            const path = m[1];
            if (NOT_FILES.has(path.toLowerCase())) continue;
            if (!out.includes(path)) out.push(path);
        }
    }
    return out;
}

function hasLongCode(text) {
    for (const m of String(text).matchAll(CODE_BLOCK)) {
        if (!CODE_LANGS.has(m[1].toLowerCase())) continue;
        if (m[2].split("\n").filter((l) => l.trim()).length >= LONG_CODE_LINES) return true;
    }
    return false;
}

export function reviewTurn({ text = "", prompt = "", editedPaths = [], existingFiles = [] } = {}) {
    const edited = [...editedPaths];
    const { text: clean, claims } = stripFakeActivity(text);
    const issues = [];
    const seen = new Set();
    for (const claim of claims) {
        if (!WRITE_TOOLS.has(claim.name) || knownFile(claim.path, edited)) continue;
        const key = `${claim.name} ${claim.path}`;
        if (seen.has(key)) continue;
        seen.add(key);
        issues.push(`Kamu menulis ${key} sudah dijalankan, padahal di giliran ini tidak ada tool untuk file itu. Jalankan tool-nya atau koreksi jawabanmu.`);
    }
    const missing = claimedNewFiles(clean).filter((p) => !knownFile(p, edited) && !knownFile(p, existingFiles));
    if (missing.length > 0) issues.push(`File ${missing.join(", ")} tidak ada di workspace. Tulis dengan write_file, lalu jawab ringkas.`);
    if (edited.length === 0 && !SHOW_WORDS.test(String(prompt)) && hasLongCode(clean)) {
        issues.push("Jangan menempel kode panjang di chat. Simpan kode itu ke file di workspace (misalnya setup.sql) dengan write_file, lalu jawab ringkas tanpa menempel isinya.");
    }
    return { text: clean, issues };
}
