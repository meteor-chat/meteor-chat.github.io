const SUMMARY_MAX_LINES = 20;
const SUMMARY_MAX_CHARS = 800;
const OLD_TEXT_MAX_CHARS = 1500;

function parseJson(raw) {
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function toolTarget(args) {
    return String(args?.path || args?.command || args?.query || args?.dir || ".").slice(0, 80);
}

function describeOutcome(name, out) {
    if (!out || typeof out !== "object") return "ok";
    if (out.rejected) return "ditolak pengguna";
    if (out.error) return `gagal (${String(out.error).slice(0, 120)})`;
    if (name === "run_command") return `exit ${out.exitCode ?? "?"}`;
    if (typeof out.added === "number") return `ok +${out.added} -${out.removed ?? 0}`;
    if (Array.isArray(out.items)) return `ok, ${out.items.length} item`;
    if (Array.isArray(out.matches)) return `ok, ${out.matches.length} hasil`;
    if (typeof out.totalLines === "number") return `ok, baris ${out.startLine}-${out.endLine} dari ${out.totalLines}`;
    return "ok";
}

export function summarizeToolActivity(turnMessages = []) {
    const calls = new Map();
    for (const m of turnMessages) {
        if (m?.role !== "assistant" || !Array.isArray(m.tool_calls)) continue;
        for (const tc of m.tool_calls) {
            calls.set(tc.id, { name: tc.function?.name || "tool", args: parseJson(tc.function?.arguments) || {} });
        }
    }
    const lines = [];
    for (const m of turnMessages) {
        if (m?.role !== "tool") continue;
        const info = calls.get(m.tool_call_id) || { name: m.name || "tool", args: {} };
        lines.push(`${info.name} ${toolTarget(info.args)}: ${describeOutcome(info.name, parseJson(m.content))}`);
    }
    const kept = [];
    let used = 0;
    for (const line of lines) {
        if (kept.length >= SUMMARY_MAX_LINES || used + line.length + 1 > SUMMARY_MAX_CHARS - 40) break;
        kept.push(line);
        used += line.length + 1;
    }
    const rest = lines.length - kept.length;
    if (rest > 0) kept.push(`... dan ${rest} aksi lain`);
    return kept.join("\n");
}

export function createTurnRecord({ user = "", text = "", turnMessages = [], checkpointId = null } = {}) {
    return {
        user: String(user),
        text: String(text),
        transcript: turnMessages.map((m) => ({ ...m })),
        summary: summarizeToolActivity(turnMessages),
        checkpointId,
        compactOnly: false
    };
}

export function markTurnUndone(turns, checkpointId, restored = []) {
    const turn = turns.find((t) => checkpointId && t.checkpointId === checkpointId);
    if (!turn) return false;
    const parts = restored.map((r) => (r.action === "deleted" ? `${r.path} dihapus` : `${r.path} dikembalikan ke isi sebelumnya`));
    const line = `Dibatalkan lewat Undo: ${parts.join(", ") || "tidak ada file"}.`;
    turn.summary = turn.summary ? `${turn.summary}\n${line}` : line;
    turn.compactOnly = true;
    return true;
}

export function markAllTurnsCompact(turns) {
    for (const turn of turns) turn.compactOnly = true;
}

export function countMessageChars(messages) {
    let total = 0;
    for (const m of messages) {
        if (typeof m.content === "string") total += m.content.length;
        if (Array.isArray(m.tool_calls)) total += JSON.stringify(m.tool_calls).length;
    }
    return total;
}

function compactMessages(turn) {
    const text = turn.text.length > OLD_TEXT_MAX_CHARS ? `${turn.text.slice(0, OLD_TEXT_MAX_CHARS)} [dipotong]` : turn.text;
    const parts = [];
    if (text) parts.push(text);
    if (turn.summary) parts.push(`[Aktivitas tool]\n${turn.summary}`);
    return [
        { role: "user", content: turn.user },
        { role: "assistant", content: parts.join("\n\n") || "(tanpa jawaban)" }
    ];
}

function fullMessages(turn) {
    return [
        { role: "user", content: turn.user },
        ...turn.transcript.map((m) => ({ ...m })),
        { role: "assistant", content: turn.text || "(tanpa jawaban)" }
    ];
}

export function buildAgentHistory(turns = [], prompt = "", { maxChars = 60000, maxMessages = 30, notes = [] } = {}) {
    const noteText = notes.length > 0 ? `[Catatan sistem]\n${notes.map((n) => `- ${n}`).join("\n")}\n\n` : "";
    const current = { role: "user", content: `${noteText}${prompt}` };
    const fits = (blocks) => {
        const flat = [...blocks.flat(), current];
        return flat.length <= maxMessages && countMessageChars(flat) <= maxChars;
    };
    const last = turns.length - 1;
    const blocks = turns.map((turn, i) => (i === last && !turn.compactOnly ? fullMessages(turn) : compactMessages(turn)));
    if (last >= 0 && !turns[last].compactOnly && !fits([blocks[last]])) {
        blocks[last] = compactMessages(turns[last]);
    }
    while (blocks.length > 0 && !fits(blocks)) blocks.shift();
    return [...blocks.flat(), current];
}
