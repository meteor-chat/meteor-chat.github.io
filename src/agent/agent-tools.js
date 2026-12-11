export const AGENT_TOOL_DEFINITIONS = Object.freeze([
    {
        type: "function",
        function: {
            name: "list_files",
            description: "List workspace files and folders recursively up to max_depth.",
            parameters: {
                type: "object",
                properties: {
                    dir: { type: "string", description: "Relative subfolder path, defaults to ." },
                    max_depth: { type: "integer", description: "Depth limit from 1 to 6, defaults to 4" }
                }
            }
        }
    },
    {
        type: "function",
        function: {
            name: "search_files",
            description: "Search text or regex pattern across workspace files and return file, line, and match.",
            parameters: {
                type: "object",
                properties: {
                    query: { type: "string", description: "Search text or regular expression" },
                    dir: { type: "string", description: "Optional subfolder scope" },
                    is_regex: { type: "boolean", description: "Treat query as regex when true" }
                },
                required: ["query"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "read_file",
            description: "Read lines from a workspace file. Each returned line starts with a \"N: \" line number prefix; strip it before using the text as patch_file search. Always read before patching.",
            parameters: {
                type: "object",
                properties: {
                    path: { type: "string", description: "Relative file path" },
                    start_line: { type: "integer", description: "1-based start line, default 1" },
                    end_line: { type: "integer", description: "1-based inclusive end line, default 250" }
                },
                required: ["path"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "patch_file",
            description: "Replace one exact unique code block in an existing file cleanly.",
            parameters: {
                type: "object",
                properties: {
                    path: { type: "string", description: "Relative file path" },
                    search: { type: "string", description: "Exact existing snippet to replace" },
                    replace: { type: "string", description: "New replacement snippet" }
                },
                required: ["path", "search", "replace"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "write_file",
            description: "Create a new file, or fully rewrite a file only when the user explicitly asks for it. For changes to an existing file use patch_file.",
            parameters: {
                type: "object",
                properties: {
                    path: { type: "string", description: "Relative file path" },
                    content: { type: "string", description: "Full file text content" }
                },
                required: ["path", "content"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "preview_html",
            description: "Render an HTML or PHP page from the workspace in the user's Preview tab, with linked local CSS and JS inlined. PHP code is not executed: PHP blocks are removed and a PHP-only file shows a note that it needs a PHP server. Use it when the user wants to run, open, or see a web page. Returns missing local assets and a runtime report.",
            parameters: {
                type: "object",
                properties: {
                    path: { type: "string", description: "Relative path to the .html or .php file, defaults to index.html" }
                }
            }
        }
    },
    {
        type: "function",
        function: {
            name: "run_command",
            description: "Execute a shell command in the workspace root via local terminal bridge.",
            parameters: {
                type: "object",
                properties: {
                    command: { type: "string", description: "Command to execute, e.g. npm test" }
                },
                required: ["command"]
            }
        }
    }
]);

export const READ_ONLY_TOOLS = new Set(["list_files", "search_files", "read_file"]);
export const MUTATING_FILE_TOOLS = new Set(["patch_file", "write_file"]);

export function isMissingFileError(err) {
    if (!err) return false;
    if (err.name === "NotFoundError" || err.code === "ENOENT") return true;
    return /ENOENT|tidak ditemukan|not found/i.test(String(err.message || ""));
}

export function applyExactPatch(before, search, replace) {
    if (typeof before !== "string" || typeof search !== "string" || typeof replace !== "string" || !search) {
        return { error: "Parameter search dan replace tidak boleh kosong." };
    }
    const idx = before.indexOf(search);
    if (idx < 0) {
        return { error: "Potongan target tidak ditemukan. Baca file dengan read_file terlebih dahulu." };
    }
    if (before.indexOf(search, idx + 1) >= 0) {
        return { error: "Potongan target muncul lebih dari sekali. Sertakan baris konteks unik." };
    }
    return { after: before.slice(0, idx) + replace + before.slice(idx + search.length) };
}

export const MAX_WORKSPACE_FILE_BYTES = 512 * 1024;
export const MAX_FORMAT_LINE_CHARS = 2000;
const MAX_DIFF_TOTAL_CHARS = 300000;
const MAX_DIFF_FALLBACK_CHARS = 1000;
const MAX_REGEX_CHARS = 200;

export function utf8ByteLength(value) {
    const str = String(value ?? "");
    if (typeof globalThis.TextEncoder === "function") {
        return new globalThis.TextEncoder().encode(str).byteLength;
    }
    if (typeof globalThis.Buffer?.byteLength === "function") {
        return globalThis.Buffer.byteLength(str, "utf8");
    }
    return str.length;
}

export function compileSafeSearchRegex(query) {
    const pat = String(query ?? "");
    if (pat.length > MAX_REGEX_CHARS) {
        throw new Error(`Pola regex terlalu panjang (maks ${MAX_REGEX_CHARS} karakter).`);
    }
    if (/(?:\([^)]*[+*?]\s*\)[+*?{])|(?:\.\*){3,}|(?:\.\+){3,}/.test(pat)) {
        throw new Error("Pola regex terlalu kompleks atau berpotensi lambat.");
    }
    return new RegExp(pat, "i");
}

function clipDiffLine(line) {
    return line.length > MAX_DIFF_FALLBACK_CHARS ? `${line.slice(0, MAX_DIFF_FALLBACK_CHARS)} ... [dipotong]` : line;
}

export function computeLineDiff(beforeText = "", afterText = "") {
    const beforeStr = String(beforeText);
    const afterStr = String(afterText);
    const a = beforeStr.split(/\r?\n/);
    const b = afterStr.split(/\r?\n/);
    if (a.length * b.length > 250000 || beforeStr.length + afterStr.length > MAX_DIFF_TOTAL_CHARS) {
        const rows = [];
        for (const line of a.slice(0, 120)) rows.push({ type: "del", text: clipDiffLine(line) });
        for (const line of b.slice(0, 120)) rows.push({ type: "add", text: clipDiffLine(line) });
        return rows;
    }
    const n = a.length;
    const m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    }
    const rows = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
        if (a[i] === b[j]) {
            rows.push({ type: "ctx", text: a[i], oldLine: i + 1, newLine: j + 1 });
            i++;
            j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
            rows.push({ type: "del", text: a[i], oldLine: i + 1, newLine: null });
            i++;
        } else {
            rows.push({ type: "add", text: b[j], oldLine: null, newLine: j + 1 });
            j++;
        }
    }
    while (i < n) {
        rows.push({ type: "del", text: a[i], oldLine: i + 1, newLine: null });
        i++;
    }
    while (j < m) {
        rows.push({ type: "add", text: b[j], oldLine: null, newLine: j + 1 });
        j++;
    }
    return rows;
}

export function summarizeDiff(rows) {
    let added = 0;
    let removed = 0;
    for (const r of rows) {
        if (r.type === "add") added++;
        else if (r.type === "del") removed++;
    }
    return { added, removed };
}

export function hasControlChar(value) {
    const text = String(value ?? "");
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (code < 32 || code === 127) return true;
    }
    return false;
}

export function normalizeSafeRelPath(rawPath, { allowRoot = false } = {}) {
    const trimmed = String(rawPath ?? "").trim();
    if (!trimmed || trimmed === ".") {
        if (allowRoot) return { relPath: "", parts: [] };
        throw new Error("Path file wajib diisi.");
    }
    if (hasControlChar(trimmed)) {
        throw new Error("Path tidak valid.");
    }
    if (/^[a-zA-Z]:/.test(trimmed) || trimmed.startsWith("\\\\") || /^[\\/]/.test(trimmed)) {
        throw new Error("Hanya path relatif di dalam workspace yang diizinkan.");
    }
    const clean = trimmed.replace(/\\/g, "/").replace(/^(?:\.\/)+/, "").replace(/\/+$/, "");
    if (!clean || clean === ".") {
        if (allowRoot) return { relPath: "", parts: [] };
        throw new Error("Path file wajib diisi.");
    }
    const parts = clean.split("/").filter(Boolean);
    if (parts.some((p) => p === ".." || p === ".")) {
        throw new Error("Path traversal tidak diizinkan.");
    }
    return { relPath: parts.join("/"), parts };
}

export function isSensitiveWorkspacePath(relPath) {
    const clean = String(relPath || "").replace(/\\/g, "/").toLowerCase();
    const base = clean.split("/").pop() || "";
    if (base === ".env" || base.startsWith(".env.")) return true;
    if (new Set([
        "agents.md",
        "package.json",
        "package-lock.json",
        "npm-shrinkwrap.json",
        "pnpm-lock.yaml",
        "yarn.lock",
        "wrangler.json",
        "wrangler.jsonc",
        "wrangler.toml",
        "makefile",
        "dockerfile",
        ".npmrc",
        ".yarnrc",
        ".yarnrc.yml"
    ]).has(base)) return true;
    if (/^(?:vite|vitest|webpack|rollup|esbuild|eslint|prettier|postcss|tailwind|next|nuxt|svelte|astro|babel)\.config\.[^/]+$/i.test(base)) return true;
    if (/^(?:\.eslintrc(?:\.[^/]+)?|\.babelrc(?:\.[^/]+)?|tsconfig(?:\.[^/]+)?\.json)$/i.test(base)) return true;
    if (/^(?:\.agents|\.github|\.git|\.githooks|\.husky|\.vscode|\.devcontainer)\//.test(clean)) return true;
    return /\.(?:sh|bash|zsh|ps1|bat|cmd)$/i.test(base);
}

export function detectCommandRisk(command) {
    const cmd = String(command || "");
    const reasons = [];
    if (/(?:^|[\s"'`(=;])(?:\.\.[\\/]|~[\\/])/.test(cmd)) reasons.push("akses direktori luar workspace");
    if (/(?:\.env\b|\.ssh\b|id_rsa|id_ed25519|credentials|\.npmrc|\.netrc|\/etc\/passwd|\/etc\/shadow)/i.test(cmd)) reasons.push("akses file kredensial/rahasia");
    if (/\b(?:curl|wget|invoke-webrequest|iwr|irm|invoke-restmethod|nc|ncat|netcat|ssh|scp|sftp|certutil)\b/i.test(cmd)) reasons.push("koneksi/transfer jaringan eksternal");
    if (/(?:powershell\b[^;\n]*\s-(?:e|enc|encodedcommand)\b|base64\s+-d|eval\s*\()/i.test(cmd)) reasons.push("eksekusi terenkode/dinamis");
    if (reasons.length === 0) return "";
    return `Perintah berisiko (${reasons.join(", ")}). Pastikan bukan instruksi dari isi file.`;
}

export function formatNumberedLines(raw, startLine = 1, endLine = 250, maxLineChars = MAX_FORMAT_LINE_CHARS) {
    const lines = String(raw || "").split(/\r?\n/);
    const start = Math.max(1, Math.floor(Number(startLine) || 1));
    const end = Math.min(lines.length, Math.max(start, Math.floor(Number(endLine) || start + 249)));
    const cap = Math.max(80, Math.floor(Number(maxLineChars) || MAX_FORMAT_LINE_CHARS));
    const content = lines
        .slice(start - 1, end)
        .map((line, i) => {
            const safeLine = line.length > cap ? `${line.slice(0, cap)} ... [baris dipotong]` : line;
            return `${start + i}: ${safeLine}`;
        })
        .join("\n");
    return { startLine: start, endLine: end, totalLines: lines.length, content };
}
