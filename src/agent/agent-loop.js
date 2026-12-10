import { CHAT_ENDPOINT } from "../core/config.js";
import { parseAgentStream } from "./agent-stream.js";
import { createTurnTelemetry } from "./agent-telemetry.js";
import { buildPreviewDocument, previewTargetFor } from "./agent-preview.js";
import { reviewTurn, stripFakeActivity } from "./turn-guard.js";
import {
    AGENT_TOOL_DEFINITIONS,
    MUTATING_FILE_TOOLS,
    READ_ONLY_TOOLS,
    applyExactPatch,
    computeLineDiff,
    isMissingFileError,
    summarizeDiff
} from "./agent-tools.js";

const MAX_AGENT_STEPS = 12;
const MAX_TOOL_OUTPUT_CHARS = 16000;
const MAX_AUTO_PREVIEWS = 2;
const WEB_FILE = /\.(?:html?|css|m?js|svg)$/i;

function previewIssues(doc, runtime) {
    const issues = [];
    if (runtime?.blank) issues.push("halaman tampil kosong, tidak ada teks atau gambar yang terlihat (misalnya elemen masih opacity 0 karena script tidak jalan)");
    const errors = (runtime?.errors || []).slice(0, 3).map((e) => String(e?.message || e));
    if (errors.length > 0) issues.push(`error JS: ${errors.join(" | ")}`);
    if (doc.missing?.length > 0) issues.push(`file dirujuk tetapi tidak ada di workspace: ${doc.missing.join(", ")}`);
    const failed = (runtime?.failedResources || []).filter((f) => !doc.missing?.includes(f));
    if (failed.length > 0) issues.push(`gagal dimuat: ${failed.slice(0, 5).join(", ")}`);
    return issues;
}

function safeParseArgs(raw) {
    if (raw && typeof raw === "object") return { ok: true, args: raw };
    try {
        const parsed = JSON.parse(String(raw || "{}"));
        return parsed && typeof parsed === "object" ? { ok: true, args: parsed } : { ok: false, error: "Argumen tool harus berupa objek JSON." };
    } catch (err) {
        return { ok: false, error: `Format argumen JSON tidak valid: ${err.message}` };
    }
}

function buildSystemInstruction(workspace, rulesText) {
    const caps = [
        `Workspace aktif: ${workspace.label} (mode: ${workspace.kind}).`,
        workspace.supportsTerminal
            ? "Terminal Bridge aktif: Anda dapat menjalankan shell command melalui run_command setelah izin pengguna."
            : "Terminal Bridge belum tersambung: operasi baca/cari/patch/write file tersedia penuh di workspace browser, sedangkan run_command membutuhkan Terminal Bridge."
    ];
    if (rulesText) {
        caps.push(`Aturan proyek terdeteksi:\n${rulesText}`);
    }
    return caps.join("\n\n");
}

async function previewFileEdit(workspace, name, args) {
    const path = String(args.path || "").trim();
    if (!path) throw new Error("Parameter path wajib diisi.");

    let before = null;
    try {
        const existing = await workspace.readFile({ path, startLine: 1, endLine: 100000 });
        before = typeof existing?.raw === "string" ? existing.raw : existing?.content || "";
    } catch (err) {
        if (!isMissingFileError(err)) {
            throw new Error(`Isi lama ${path} tidak bisa dibaca (${err?.message || "error tidak dikenal"}). Perubahan dibatalkan agar Undo tetap aman.`);
        }
    }

    let after;
    if (name === "patch_file") {
        if (before === null) throw new Error(`File tidak ditemukan: ${path}`);
        const patched = applyExactPatch(before, args.search, args.replace);
        if (patched.error) throw new Error(patched.error);
        after = patched.after;
    } else {
        if (typeof args.content !== "string") throw new Error("Parameter content wajib berupa string.");
        after = args.content;
    }

    const diffRows = computeLineDiff(before ?? "", after);
    const stats = summarizeDiff(diffRows);
    return { path, before, after, diffRows, stats };
}

function clipResult(obj) {
    const str = JSON.stringify(obj);
    if (str.length <= MAX_TOOL_OUTPUT_CHARS) return str;
    return `${str.slice(0, MAX_TOOL_OUTPUT_CHARS)}\n[truncated]`;
}

export async function runAgentTurn({
    workspace,
    history = [],
    rulesText = "",
    autoApproveEdits = false,
    checkpoints = null,
    requestApproval = async () => ({ approved: true }),
    onDeltaText = () => {},
    onThinking = () => {},
    onToolEvent = () => {},
    onTerminalChunk = () => {},
    openPreview = null,
    signal = null,
    fetchImpl = fetch,
    endpoint = CHAT_ENDPOINT,
    now = () => Date.now(),
    retryDelayMs = 1500
}) {
    const tel = createTurnTelemetry(now);
    const sysMsg = { role: "system", content: buildSystemInstruction(workspace, rulesText) };
    const loopMessages = history.map((m) => ({ ...m }));
    let steps = 0;
    let finalText = "";
    checkpoints?.beginTurn("Agent Composer");
    const finishCheckpoint = () => {
        const committed = checkpoints?.commitTurn();
        return committed && committed.files.size > 0 ? committed.id : null;
    };
    const turnMessages = () => loopMessages.slice(history.length);
    let webEditPending = false;
    let lastWebPath = "";
    let lastPreviewPath = null;
    let autoChecks = 0;
    let guardUsed = false;
    let preferRoute = null;
    const editedPaths = new Set();
    const lastPrompt = [...history].reverse().find((m) => m.role === "user")?.content || "";

    const guardIssues = async (text) => {
        if (!text) return [];
        const listing = await workspace.listFiles({ dir: ".", maxDepth: 6 }).catch(() => ({ items: [] }));
        const existingFiles = (listing?.items || []).filter((i) => i.type === "file").map((i) => i.path);
        return reviewTurn({ text, prompt: lastPrompt, editedPaths: [...editedPaths], existingFiles }).issues;
    };

    const isAbort = (err) => err?.name === "AbortError" || Boolean(signal?.aborted);

    const send = async (init) => {
        try {
            return await fetchImpl(endpoint, init);
        } catch (err) {
            if (isAbort(err)) throw err;
        }
        await new Promise((r) => setTimeout(r, retryDelayMs));
        try {
            return await fetchImpl(endpoint, init);
        } catch (err) {
            if (isAbort(err)) throw err;
            const netErr = new Error("Koneksi ke Meteor terputus. Periksa internet lalu coba lagi.");
            netErr.code = "network";
            throw netErr;
        }
    };

    const autoPreview = async () => {
        webEditPending = false;
        const listing = await workspace.listFiles({ dir: ".", maxDepth: 6 }).catch(() => ({ items: [] }));
        const files = (listing?.items || []).filter((i) => i.type === "file").map((i) => i.path);
        const target = previewTargetFor(lastWebPath, { lastPreviewPath, files });
        if (!target) return null;
        const id = `auto_preview_${autoChecks}`;
        const args = { path: target };
        onToolEvent({ type: "tool_start", id, name: "preview_html", args });
        try {
            const doc = await buildPreviewDocument(workspace, target);
            const runtime = (await openPreview(doc)) || null;
            lastPreviewPath = doc.path;
            const issues = previewIssues(doc, runtime);
            tel.tool("preview_html", issues.length > 0 ? "error" : "ok");
            onToolEvent({ type: "tool_done", id, name: "preview_html", args, ok: issues.length === 0, summary: { path: doc.path, issues } });
            if (issues.length === 0) return null;
            return `Preview otomatis ${doc.path} bermasalah: ${issues.join("; ")}. Perbaiki file yang perlu, lalu panggil preview_html untuk memastikan sebelum melapor.`;
        } catch (err) {
            tel.tool("preview_html", "error");
            onToolEvent({ type: "tool_done", id, name: "preview_html", args, ok: false, error: err.message });
            return null;
        }
    };

    try {
        while (steps < MAX_AGENT_STEPS) {
            if (signal?.aborted) {
                const err = new Error("Dibatalkan oleh pengguna.");
                err.name = "AbortError";
                throw err;
            }
            steps++;
            onToolEvent({ type: "step", step: steps });

            const payload = {
                route: "agent",
                messages: [sysMsg, ...loopMessages],
                tools: AGENT_TOOL_DEFINITIONS,
                tool_choice: "auto",
                stream: true,
                max_tokens: 4096
            };
            if (preferRoute) payload.prefer = preferRoute;
            const res = await send({
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
                signal
            });

            if (!res.ok) {
                const errText = await res.text().catch(() => "");
                let message = "Gagal menghubungi Meteor Agent.";
                let code = null;
                try {
                    const parsed = JSON.parse(errText);
                    if (parsed?.error?.message) message = parsed.error.message;
                    if (typeof parsed?.error?.code === "string") code = parsed.error.code;
                } catch {}
                tel.step({ step: steps, route: null, finishReason: null, toolCalls: 0, textChars: 0, usage: null, httpStatus: res.status });
                const httpErr = new Error(message);
                if (code) httpErr.code = code;
                httpErr.status = res.status;
                throw httpErr;
            }

            const streamed = await parseAgentStream(res.body, {
                onText: (t) => onDeltaText(t, steps),
                onThinking,
                signal
            });

            tel.step({
                step: steps,
                route: streamed.route || null,
                finishReason: streamed.finishReason || null,
                toolCalls: streamed.toolCalls?.length || 0,
                textChars: streamed.text.length,
                usage: streamed.usage || null
            });

            if (streamed.route) preferRoute = streamed.route;
            const cleanText = streamed.text ? stripFakeActivity(streamed.text).text : "";
            if (cleanText) finalText = cleanText;

            if (!streamed.toolCalls || streamed.toolCalls.length === 0) {
                if (!guardUsed && steps < MAX_AGENT_STEPS) {
                    const issues = await guardIssues(streamed.text);
                    if (issues.length > 0) {
                        guardUsed = true;
                        loopMessages.push({ role: "assistant", content: cleanText || "(selesai)" });
                        loopMessages.push({ role: "user", content: `[Catatan sistem]\n${issues.map((i) => `- ${i}`).join("\n")}` });
                        continue;
                    }
                }
                if (webEditPending && typeof openPreview === "function" && autoChecks < MAX_AUTO_PREVIEWS) {
                    autoChecks++;
                    const problem = await autoPreview();
                    if (problem && steps < MAX_AGENT_STEPS) {
                        loopMessages.push({ role: "assistant", content: cleanText || "(selesai)" });
                        loopMessages.push({ role: "user", content: `[Catatan sistem]\n- ${problem}` });
                        continue;
                    }
                }
                const checkpointId = finishCheckpoint();
                return {
                    text: finalText,
                    messages: loopMessages,
                    turnMessages: turnMessages(),
                    steps,
                    checkpointId,
                    telemetry: tel.finish()
                };
            }

            loopMessages.push({
                role: "assistant",
                content: cleanText || null,
                tool_calls: streamed.toolCalls
            });

            for (const tc of streamed.toolCalls) {
                const name = tc.function?.name || "";
                const parsedArgs = safeParseArgs(tc.function?.arguments);
                if (!parsedArgs.ok) {
                    const errOut = { error: parsedArgs.error };
                    tel.tool(name, "invalid_args");
                    onToolEvent({ type: "tool_done", id: tc.id, name, ok: false, error: parsedArgs.error });
                    loopMessages.push({ role: "tool", tool_call_id: tc.id, name, content: JSON.stringify(errOut) });
                    continue;
                }
                const args = parsedArgs.args;
                onToolEvent({ type: "tool_start", id: tc.id, name, args });

                if (READ_ONLY_TOOLS.has(name)) {
                    try {
                        let resObj;
                        if (name === "list_files") {
                            resObj = await workspace.listFiles({ dir: args.dir, maxDepth: args.max_depth });
                        } else if (name === "search_files") {
                            resObj = await workspace.searchFiles({ query: args.query, dir: args.dir, isRegex: Boolean(args.is_regex) });
                        } else {
                            const r = await workspace.readFile({ path: args.path, startLine: args.start_line, endLine: args.end_line });
                            resObj = { path: r.path, startLine: r.startLine, endLine: r.endLine, totalLines: r.totalLines, content: r.content };
                        }
                        tel.tool(name, "ok");
                        onToolEvent({ type: "tool_done", id: tc.id, name, args, ok: true, summary: resObj });
                        loopMessages.push({ role: "tool", tool_call_id: tc.id, name, content: clipResult(resObj) });
                    } catch (err) {
                        tel.tool(name, "error");
                        onToolEvent({ type: "tool_done", id: tc.id, name, args, ok: false, error: err.message });
                        loopMessages.push({ role: "tool", tool_call_id: tc.id, name, content: JSON.stringify({ error: err.message }) });
                    }
                    continue;
                }

                if (MUTATING_FILE_TOOLS.has(name)) {
                    try {
                        const preview = await previewFileEdit(workspace, name, args);
                        if (name === "write_file" && preview.before !== null) tel.overwrite();
                        let approved = autoApproveEdits;
                        if (!approved) {
                            const decision = await requestApproval({
                                kind: "file",
                                toolCallId: tc.id,
                                name,
                                path: preview.path,
                                before: preview.before,
                                after: preview.after,
                                diffRows: preview.diffRows,
                                stats: preview.stats
                            });
                            approved = Boolean(decision?.approved);
                            if (decision?.autoApproveEdits) autoApproveEdits = true;
                        }
                        if (!approved) {
                            tel.tool(name, "rejected");
                            onToolEvent({ type: "tool_done", id: tc.id, name, args, ok: false, error: "Ditolak oleh pengguna." });
                            loopMessages.push({
                                role: "tool",
                                tool_call_id: tc.id,
                                name,
                                content: JSON.stringify({ rejected: true, message: "Pengguna menolak perubahan ini." })
                            });
                            continue;
                        }
                        checkpoints?.recordBefore(preview.path, preview.before);
                        if (name === "patch_file") {
                            await workspace.patchFile({ path: preview.path, search: args.search, replace: args.replace });
                        } else {
                            await workspace.writeFile({ path: preview.path, content: preview.after });
                        }
                        tel.mutation();
                        tel.tool(name, "ok");
                        editedPaths.add(preview.path);
                        if (WEB_FILE.test(preview.path)) {
                            webEditPending = true;
                            lastWebPath = preview.path;
                        }
                        onToolEvent({
                            type: "tool_done",
                            id: tc.id,
                            name,
                            args,
                            ok: true,
                            diff: preview
                        });
                        loopMessages.push({
                            role: "tool",
                            tool_call_id: tc.id,
                            name,
                            content: JSON.stringify({
                                ok: true,
                                path: preview.path,
                                added: preview.stats.added,
                                removed: preview.stats.removed
                            })
                        });
                    } catch (err) {
                        tel.tool(name, "error");
                        onToolEvent({ type: "tool_done", id: tc.id, name, args, ok: false, error: err.message });
                        loopMessages.push({ role: "tool", tool_call_id: tc.id, name, content: JSON.stringify({ error: err.message }) });
                    }
                    continue;
                }

                if (name === "preview_html") {
                    try {
                        if (typeof openPreview !== "function") throw new Error("Preview tidak tersedia di mode ini.");
                        const doc = await buildPreviewDocument(workspace, args.path || "index.html");
                        const runtime = (await openPreview(doc)) || null;
                        webEditPending = false;
                        lastPreviewPath = doc.path;
                        const resObj = {
                            ok: Boolean(runtime?.ok ?? !runtime?.blank),
                            path: doc.path,
                            title: doc.title,
                            inlined: doc.inlined,
                            missing: doc.missing,
                            unsupported: doc.unsupported,
                            runtime
                        };
                        if (doc.php) {
                            resObj.note = doc.serverOnly
                                ? "File ini PHP murni. Preview browser tidak menjalankan PHP, jadi hasilnya belum teruji; sampaikan ke pengguna bahwa file ini perlu dijalankan lewat server PHP seperti XAMPP."
                                : "Kode PHP dibuang dari preview; hanya HTML, CSS, dan JS yang tampil. Logika PHP belum teruji.";
                        }
                        tel.tool(name, "ok");
                        onToolEvent({ type: "tool_done", id: tc.id, name, args, ok: true, summary: resObj });
                        loopMessages.push({ role: "tool", tool_call_id: tc.id, name, content: JSON.stringify(resObj) });
                    } catch (err) {
                        tel.tool(name, "error");
                        onToolEvent({ type: "tool_done", id: tc.id, name, args, ok: false, error: err.message });
                        loopMessages.push({ role: "tool", tool_call_id: tc.id, name, content: JSON.stringify({ error: err.message }) });
                    }
                    continue;
                }

                if (name === "run_command") {
                    const command = String(args.command || "").trim();
                    if (!workspace.supportsTerminal || typeof workspace.runCommand !== "function") {
                        const msg = "Terminal Bridge belum tersambung. Minta pengguna menyalakan Meteor Agent Bridge bila perlu menjalankan perintah OS.";
                        tel.tool(name, "error");
                        tel.command(command, { error: msg });
                        onToolEvent({ type: "tool_done", id: tc.id, name, args, ok: false, error: msg });
                        loopMessages.push({ role: "tool", tool_call_id: tc.id, name, content: JSON.stringify({ error: msg }) });
                        continue;
                    }
                    const decision = await requestApproval({
                        kind: "command",
                        toolCallId: tc.id,
                        name,
                        command
                    });
                    if (!decision?.approved) {
                        tel.tool(name, "rejected");
                        tel.command(command, { rejected: true });
                        onToolEvent({ type: "tool_done", id: tc.id, name, args, ok: false, error: "Perintah ditolak oleh pengguna." });
                        loopMessages.push({
                            role: "tool",
                            tool_call_id: tc.id,
                            name,
                            content: JSON.stringify({ rejected: true, message: "Pengguna menolak menjalankan perintah." })
                        });
                        continue;
                    }
                    try {
                        const cmdRes = await workspace.runCommand({
                            command,
                            signal,
                            onChunk: onTerminalChunk
                        });
                        tel.tool(name, cmdRes.exitCode === 0 ? "ok" : "nonzero_exit");
                        tel.command(command, { exitCode: Number.isInteger(cmdRes.exitCode) ? cmdRes.exitCode : null });
                        onToolEvent({ type: "tool_done", id: tc.id, name, args, ok: cmdRes.exitCode === 0, commandResult: cmdRes });
                        loopMessages.push({ role: "tool", tool_call_id: tc.id, name, content: clipResult(cmdRes) });
                    } catch (err) {
                        if (err?.name === "AbortError") throw err;
                        tel.tool(name, "error");
                        tel.command(command, { error: err.message });
                        onToolEvent({ type: "tool_done", id: tc.id, name, args, ok: false, error: err.message });
                        loopMessages.push({ role: "tool", tool_call_id: tc.id, name, content: JSON.stringify({ error: err.message }) });
                    }
                    continue;
                }

                tel.tool(name, "unknown_tool");
                loopMessages.push({
                    role: "tool",
                    tool_call_id: tc.id,
                    name,
                    content: JSON.stringify({ error: `Tool tidak dikenal: ${name}` })
                });
            }
        }

        const checkpointId = finishCheckpoint();
        return {
            text: finalText || "Batas langkah agen tercapai untuk giliran ini.",
            messages: loopMessages,
            turnMessages: turnMessages(),
            steps,
            limitReached: true,
            checkpointId,
            telemetry: tel.finish({ limitReached: true })
        };
    } catch (err) {
        finishCheckpoint();
        if (err && typeof err === "object") err.telemetry = tel.finish({ error: err });
        throw err;
    }
}
