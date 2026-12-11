import { renderAssistantText } from "./agent-markdown.js";

export function renderFileTree(container, items, { filter = "", activePath = "", modifiedSet = new Set(), onSelect, onCite }) {
    container.textContent = "";
    const q = String(filter || "").trim().toLowerCase();
    const visible = items.filter((item) => !q || item.path.toLowerCase().includes(q));
    if (visible.length === 0) {
        const empty = document.createElement("div");
        empty.className = "ag-hint";
        empty.style.padding = "10px";
        empty.textContent = "Tidak ada file yang cocok.";
        container.appendChild(empty);
        return;
    }
    for (const item of visible) {
        const row = document.createElement("button");
        row.type = "button";
        row.className = `ag-tree-item${item.type === "dir" ? " dir" : ""}${item.path === activePath ? " active" : ""}`;
        const label = document.createElement("span");
        label.textContent = item.type === "dir" ? `${item.path}/` : item.path;
        row.appendChild(label);
        if (modifiedSet.has(item.path)) {
            const mod = document.createElement("span");
            mod.className = "ag-mod-badge";
            mod.textContent = "M";
            row.appendChild(mod);
        }
        row.addEventListener("click", () => {
            if (item.type === "file") onSelect?.(item.path);
            else onCite?.(item.path);
        });
        container.appendChild(row);
    }
}

export const MAX_VIEW_LINES = 2000;
export const MAX_VIEW_LINE_CHARS = 1000;

export function clipDisplayLine(line, maxChars = MAX_VIEW_LINE_CHARS) {
    const str = String(line ?? "");
    return str.length > maxChars ? `${str.slice(0, maxChars)} ... [dipotong]` : str;
}

export function renderCodeLines(container, text) {
    container.textContent = "";
    if (typeof text !== "string") {
        const empty = document.createElement("div");
        empty.className = "ag-hint";
        empty.style.padding = "14px";
        empty.textContent = "Pilih file di panel kiri untuk melihat isinya.";
        container.appendChild(empty);
        return;
    }
    const lines = text.split(/\r?\n/);
    const limit = Math.min(lines.length, MAX_VIEW_LINES);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < limit; i++) {
        const row = document.createElement("div");
        row.className = "ag-code-row";
        const ln = document.createElement("span");
        ln.className = "ag-ln";
        ln.textContent = String(i + 1);
        const lc = document.createElement("span");
        lc.className = "ag-lc";
        lc.textContent = clipDisplayLine(lines[i]);
        row.append(ln, lc);
        frag.appendChild(row);
    }
    if (lines.length > MAX_VIEW_LINES) {
        const note = document.createElement("div");
        note.className = "ag-hint";
        note.style.padding = "10px 14px";
        note.textContent = `... +${lines.length - MAX_VIEW_LINES} baris lainnya dipotong agar editor tetap responsif.`;
        frag.appendChild(note);
    }
    container.appendChild(frag);
}

export function renderDiffRows(container, rows) {
    container.textContent = "";
    if (!Array.isArray(rows) || rows.length === 0) {
        const empty = document.createElement("div");
        empty.className = "ag-hint";
        empty.style.padding = "14px";
        empty.textContent = "Belum ada perubahan diff untuk file ini.";
        container.appendChild(empty);
        return;
    }
    const limit = Math.min(rows.length, MAX_VIEW_LINES);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < limit; i++) {
        const r = rows[i];
        const row = document.createElement("div");
        row.className = `ag-code-row${r.type === "add" ? " add" : r.type === "del" ? " del" : ""}`;
        const ln = document.createElement("span");
        ln.className = "ag-ln";
        ln.textContent = r.type === "add" ? `+${r.newLine || ""}` : r.type === "del" ? `-${r.oldLine || ""}` : String(r.newLine || r.oldLine || "");
        const lc = document.createElement("span");
        lc.className = "ag-lc";
        lc.textContent = clipDisplayLine(r.text);
        row.append(ln, lc);
        frag.appendChild(row);
    }
    if (rows.length > MAX_VIEW_LINES) {
        const note = document.createElement("div");
        note.className = "ag-hint";
        note.style.padding = "10px 14px";
        note.textContent = `... +${rows.length - MAX_VIEW_LINES} baris diff lainnya dipotong agar editor tetap responsif.`;
        frag.appendChild(note);
    }
    container.appendChild(frag);
}

export function toolTarget(args) {
    return String(args?.path || args?.command || args?.query || args?.dir || ".");
}

export function createToolCard(name, args, onInspect) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ag-tool-card";
    const left = document.createElement("span");
    left.textContent = `${name} -> ${toolTarget(args).slice(0, 60)}`;
    const right = document.createElement("span");
    right.textContent = "running";
    btn.append(left, right);
    btn.addEventListener("click", () => onInspect?.());
    return {
        el: btn,
        finish(ok, meta = "") {
            btn.classList.add(ok ? "ok" : "err");
            right.textContent = meta || (ok ? "ok" : "gagal");
        }
    };
}

function failedTools(telemetry) {
    const total = telemetry?.tools?.total || 0;
    return total - (telemetry?.tools?.byOutcome?.ok || 0);
}

function formatSeconds(ms) {
    return `${(Math.max(0, Number(ms) || 0) / 1000).toFixed(1).replace(".", ",")} dtk`;
}

function describeStep(s) {
    if (s.httpStatus) return `Langkah ${s.step} · HTTP ${s.httpStatus}`;
    return `Langkah ${s.step} · ${s.route || "-"} · ${s.finishReason || "-"} · ${s.toolCalls || 0} tool`;
}

function describeCommand(c) {
    const outcome = c.rejected ? "ditolak" : c.error ? c.error : `exit ${c.exitCode ?? "?"}`;
    return `$ ${c.command}: ${outcome}`;
}

export function describeTurnStatus(steps, telemetry) {
    const head = telemetry?.limitReached ? `Batas langkah tercapai (${steps} langkah)` : `Selesai (${steps} langkah)`;
    const parts = [head];
    const failed = failedTools(telemetry);
    if (failed > 0) parts.push(`${failed} tool gagal`);
    if (telemetry?.lengthStops > 0) parts.push("jawaban terpotong batas token");
    return parts.join(" · ");
}

export function createTurnMeta(telemetry) {
    if (!telemetry || !Array.isArray(telemetry.steps)) return null;
    const details = document.createElement("details");
    details.className = "ag-turn-meta";
    const failed = failedTools(telemetry);
    const parts = [`${telemetry.steps.length} langkah`, failed > 0 ? `${failed} tool gagal` : `${telemetry.tools?.total || 0} tool`];
    if (telemetry.lengthStops > 0) parts.push(`${telemetry.lengthStops}x terpotong`);
    if (telemetry.limitReached) parts.push("batas langkah");
    parts.push(formatSeconds(telemetry.durationMs));
    const summary = document.createElement("summary");
    summary.textContent = parts.join(" · ");
    details.appendChild(summary);
    const lines = [
        ...telemetry.steps.map(describeStep),
        ...(telemetry.commands || []).map(describeCommand)
    ];
    if (telemetry.error) lines.push(`Error: ${telemetry.error}`);
    for (const line of lines) {
        const row = document.createElement("div");
        row.className = "ag-turn-meta-row";
        row.textContent = line;
        details.appendChild(row);
    }
    return details;
}

function messageEl(role, text) {
    const msg = document.createElement("div");
    msg.className = `ag-msg ${role}`;
    msg.textContent = String(text ?? "");
    return msg;
}

export function renderStoredFeed(container, entries = []) {
    for (const entry of entries) {
        if (entry?.type === "note") {
            container.appendChild(messageEl("assistant", entry.text));
            continue;
        }
        if (entry?.type !== "turn") continue;
        container.appendChild(messageEl("user", entry.prompt));
        for (const tool of entry.tools || []) {
            const card = createToolCard(String(tool.name || "tool"), { path: String(tool.target || ".") });
            card.finish(tool.ok === true, String(tool.meta || (tool.ok === null ? "dihentikan" : "")));
            container.appendChild(card.el);
        }
        const answer = messageEl("assistant", "");
        if (entry.error) answer.textContent = String(entry.error);
        else renderAssistantText(answer, String(entry.answer || ""));
        container.appendChild(answer);
        const meta = createTurnMeta(entry.telemetry);
        if (meta) container.appendChild(meta);
    }
}
