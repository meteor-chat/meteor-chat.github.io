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

export function computeLineDiff(beforeText = "", afterText = "") {
    const a = String(beforeText).split(/\r?\n/);
    const b = String(afterText).split(/\r?\n/);
    if (a.length * b.length > 250000) {
        const rows = [];
        for (const line of a.slice(0, 120)) rows.push({ type: "del", text: line });
        for (const line of b.slice(0, 120)) rows.push({ type: "add", text: line });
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

export function formatNumberedLines(raw, startLine = 1, endLine = 250) {
    const lines = String(raw || "").split(/\r?\n/);
    const start = Math.max(1, Math.floor(Number(startLine) || 1));
    const end = Math.min(lines.length, Math.max(start, Math.floor(Number(endLine) || start + 249)));
    const content = lines.slice(start - 1, end).map((line, i) => `${start + i}: ${line}`).join("\n");
    return { startLine: start, endLine: end, totalLines: lines.length, content };
}
