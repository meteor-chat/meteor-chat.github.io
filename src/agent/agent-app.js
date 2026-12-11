import { mountMeteorShell } from "../core/meteor-shell.js";
import { createMemoryWorkspace } from "./workspace-idb.js";
import { createFsaWorkspace, isFsaSupported } from "./workspace-fsa.js";
import { AgentBridgeClient, buildAgentBridgeCommand } from "./workspace-bridge.js";
import { loadWorkspaceRules } from "./rules-loader.js";
import { createCheckpointStore } from "./checkpoint-store.js";
import { runAgentTurn } from "./agent-loop.js";
import { buildAgentHistory, createTurnRecord, markAllTurnsCompact, markTurnUndone } from "./agent-history.js";
import { renderAssistantText } from "./agent-markdown.js";
import { buildPreviewDocument, isPreviewable, previewTargetFor, resolveRef } from "./agent-preview.js";
import { createPreviewHost, formNotice, previewSummary } from "./preview-host.js";
import { createChatStore } from "./chat-store.js";
import { isMissingFileError } from "./agent-tools.js";
import { ensureMarkdownLibs } from "../core/lazy-assets.js";
import { createToolCard, createTurnMeta, describeTurnStatus, renderCodeLines, renderDiffRows, renderFileTree, renderStoredFeed, toolTarget } from "./agent-view.js";

mountMeteorShell(document, { activeNav: "tools" });
ensureMarkdownLibs().catch(() => {});

const el = {
    wsPill: document.getElementById("ag-ws-pill"),
    rulesPill: document.getElementById("ag-rules-pill"),
    openFolder: document.getElementById("ag-open-folder"),
    forgetFolder: document.getElementById("ag-forget-folder"),
    useScratch: document.getElementById("ag-use-scratch"),
    reopen: document.getElementById("ag-reopen"),
    reopenLabel: document.getElementById("ag-reopen-label"),
    reopenBtn: document.getElementById("ag-reopen-btn"),
    bridgeBtn: document.getElementById("ag-bridge-btn"),
    bridgeDot: document.getElementById("ag-bridge-dot"),
    undoBtn: document.getElementById("ag-undo-btn"),
    autoEdit: document.getElementById("ag-auto-edit"),
    fileFilter: document.getElementById("ag-file-filter"),
    refreshTree: document.getElementById("ag-refresh-tree"),
    fileTree: document.getElementById("ag-file-tree"),
    tabCode: document.getElementById("ag-tab-code"),
    tabDiff: document.getElementById("ag-tab-diff"),
    tabPreview: document.getElementById("ag-tab-preview"),
    previewFrame: document.getElementById("ag-preview-frame"),
    diffBadge: document.getElementById("ag-diff-badge"),
    activePath: document.getElementById("ag-active-path"),
    previewStop: document.getElementById("ag-preview-stop"),
    citeBtn: document.getElementById("ag-cite-btn"),
    codeView: document.getElementById("ag-code-view"),
    diffView: document.getElementById("ag-diff-view"),
    termStatus: document.getElementById("ag-term-status"),
    termForm: document.getElementById("ag-term-form"),
    termInput: document.getElementById("ag-term-input"),
    termRun: document.getElementById("ag-term-run"),
    termOutput: document.getElementById("ag-term-output"),
    feed: document.getElementById("ag-feed"),
    emptyChat: document.getElementById("ag-empty-chat"),
    approvalCard: document.getElementById("ag-approval-card"),
    approvalTitle: document.getElementById("ag-approval-title"),
    approvalMeta: document.getElementById("ag-approval-meta"),
    approvalPreview: document.getElementById("ag-approval-preview"),
    approveOnce: document.getElementById("ag-approve-once"),
    approveAuto: document.getElementById("ag-approve-auto"),
    denyBtn: document.getElementById("ag-deny-btn"),
    mentionMenu: document.getElementById("ag-mention-menu"),
    prompt: document.getElementById("ag-prompt"),
    runStatus: document.getElementById("ag-run-status"),
    stopBtn: document.getElementById("ag-stop-btn"),
    newChat: document.getElementById("ag-new-chat"),
    sendBtn: document.getElementById("ag-send-btn"),
    bridgeModal: document.getElementById("ag-bridge-modal"),
    bridgeClose: document.getElementById("ag-bridge-close"),
    bridgeCmd: document.getElementById("ag-bridge-cmd"),
    bridgeCopy: document.getElementById("ag-bridge-copy"),
    bridgeToken: document.getElementById("ag-bridge-token"),
    bridgeMsg: document.getElementById("ag-bridge-msg"),
    bridgeDisconnect: document.getElementById("ag-bridge-disconnect"),
    bridgeConnect: document.getElementById("ag-bridge-connect")
};

const MAX_TERMINAL_CHARS = 64000;
const scratchWs = createMemoryWorkspace();
let checkpoints = createCheckpointStore();
const modifiedFiles = new Map();
let activeWs = null;
let treeItems = [];
let activeFilePath = "";
let rulesText = "";
const turns = [];
const chatStore = createChatStore();
const RESTORED_NOTE = "Percakapan ini dipulihkan dari sesi sebelumnya. File bisa sudah berubah, jadi baca ulang file sebelum mengubahnya. Undo dari sesi sebelumnya tidak tersedia.";
let chatKey = "";
let chatLabel = "";
let feedEntries = [];
let restoredNote = "";
let runningAbort = null;
let undoInProgress = false;
let pendingApproval = null;
let lastPreviewDoc = null;
let viewedRaw = null;
let checking = false;
let refreshing = 0;
let reopenHandle = null;
const externalChanges = new Set();

const bridgeClient = new AgentBridgeClient({
    onState({ state, error }) {
        el.bridgeDot.classList.toggle("online", state === "online");
        el.bridgeDot.classList.toggle("error", state === "auth_error" || state === "blocked");
        if (state === "online") {
            el.termStatus.textContent = "Bridge aktif";
            el.termRun.disabled = false;
            el.bridgeMsg.textContent = `Tersambung ke ${bridgeClient.info?.cwd || "lokal"}`;
            el.bridgeModal.classList.add("hidden");
            switchWorkspace(bridgeClient.asWorkspace());
        } else {
            el.termStatus.textContent = state === "connecting" ? "Menghubungkan..." : "Bridge offline";
            el.termRun.disabled = true;
            if (error) el.bridgeMsg.textContent = error;
            if (activeWs?.kind === "bridge") switchWorkspace(scratchWs);
        }
    }
});

if (el.bridgeCmd) {
    el.bridgeCmd.textContent = buildAgentBridgeCommand(window.location.origin);
}

function updateUndoBtn() {
    const n = checkpoints.count();
    el.undoBtn.disabled = n === 0 || Boolean(runningAbort) || undoInProgress;
    el.undoBtn.textContent = `Undo Turn (${n})`;
}

function previewFrame() {
    return document.getElementById("ag-preview-frame") || el.previewFrame;
}

function setEditorTab(view) {
    const views = { code: [el.tabCode, el.codeView], diff: [el.tabDiff, el.diffView], preview: [el.tabPreview, previewFrame()] };
    for (const [name, [tab, pane]] of Object.entries(views)) {
        const on = name === view;
        tab.classList.toggle("active", on);
        tab.setAttribute("aria-selected", String(on));
        pane.classList.toggle("hidden", !on);
    }
    el.previewStop?.classList.toggle("hidden", view !== "preview");
}

const isHtmlPath = (p) => /\.html?$/i.test(String(p || ""));
const workspaceFiles = () => treeItems.filter((i) => i.type === "file").map((i) => i.path);
const isBrowserRuntime = typeof navigator !== "undefined" && !/jsdom/i.test(navigator.userAgent || "");

const previewHost = createPreviewHost({
    frame: el.previewFrame,
    useShell: isBrowserRuntime,
    onNavigate: (href, fromPath) => navigatePreview(href, fromPath),
    onReport(report) {
        if (el.tabPreview.classList.contains("active")) el.activePath.textContent = `${report.path} (${previewSummary(report, report.missing)})`;
    },
    onFormBlocked(action, path) {
        if (el.tabPreview.classList.contains("active")) el.activePath.textContent = `${path} (preview · ${formNotice(action)})`;
    }
});

function showPreview(doc, options) {
    lastPreviewDoc = doc;
    el.activePath.textContent = `${doc.path} (preview)`;
    setEditorTab("preview");
    return previewHost.render(doc, options);
}

async function navigatePreview(href, fromPath) {
    const hashAt = href.indexOf("#");
    const rawPath = hashAt >= 0 ? href.slice(0, hashAt) : href;
    if (!rawPath) return;
    const baseDir = fromPath && fromPath.includes("/") ? fromPath.slice(0, fromPath.lastIndexOf("/")) : "";
    const rel = resolveRef(baseDir, rawPath);
    if (!rel || !isPreviewable(rel) || !workspaceFiles().includes(rel)) return;
    try {
        await showPreview(await buildPreviewDocument(activeWs, rel), { initialHash: hashAt >= 0 ? href.slice(hashAt + 1) : "" });
    } catch {}
}

async function refreshAfterEdit(path) {
    refreshing++;
    try {
        await loadWorkspaceTree();
        const target = previewTargetFor(path, { lastPreviewPath: previewHost.currentPath(), files: workspaceFiles() });
        await openFileInViewer(path, true, Boolean(target) && !runningAbort);
        if (!target || runningAbort) return;
        try {
            showPreview(await buildPreviewDocument(activeWs, target));
        } catch {}
    } finally {
        refreshing--;
    }
}

function previewMessage(text) {
    setEditorTab("preview");
    previewHost.stop(text);
}

el.previewStop?.addEventListener("click", () => {
    previewHost.stop("Preview dihentikan.");
    el.activePath.textContent = "Preview dihentikan.";
});

async function openPreviewTab() {
    const files = workspaceFiles();
    const last = previewHost.currentPath();
    const target = isPreviewable(activeFilePath)
        ? activeFilePath
        : (last && files.includes(last) ? last : null) || files.find((p) => /(^|\/)index\.html?$/i.test(p)) || files.find(isHtmlPath);
    if (!target) {
        previewMessage("Tidak ada file HTML untuk dipreview.");
        return;
    }
    try {
        showPreview(await buildPreviewDocument(activeWs, target));
    } catch (err) {
        previewMessage(`Preview gagal: ${err.message}`);
    }
}

async function openFileInViewer(path, preferDiff = false, keepTab = false) {
    activeFilePath = path;
    el.activePath.textContent = path;
    el.citeBtn.disabled = false;
    viewedRaw = null;
    try {
        const res = await activeWs.readFile({ path, startLine: 1, endLine: 2000 });
        viewedRaw = res.raw ?? res.content;
        renderCodeLines(el.codeView, viewedRaw);
    } catch (err) {
        renderCodeLines(el.codeView, `Gagal membaca ${path}: ${err.message}`);
    }
    const diff = modifiedFiles.get(path);
    renderDiffRows(el.diffView, diff?.diffRows || []);
    el.diffBadge.textContent = diff ? `+${diff.stats.added} -${diff.stats.removed}` : "";
    if (!keepTab) setEditorTab(preferDiff && diff ? "diff" : "code");
    refreshTreeView();
}

function refreshTreeView() {
    renderFileTree(el.fileTree, treeItems, {
        filter: el.fileFilter.value,
        activePath: activeFilePath,
        modifiedSet: new Set(modifiedFiles.keys()),
        onSelect: (p) => openFileInViewer(p, false),
        onCite: (p) => insertMention(p)
    });
}

async function loadWorkspaceTree() {
    el.wsPill.textContent = activeWs.label;
    try {
        const res = await activeWs.listFiles({ dir: ".", maxDepth: 4 });
        treeItems = res.items || [];
        const rules = await loadWorkspaceRules(activeWs, treeItems);
        rulesText = rules.text;
        const ruleParts = [];
        if (rules.hasAgentsMd) ruleParts.push("AGENTS.md");
        if (rules.skillsCount > 0) ruleParts.push(`${rules.skillsCount} skills`);
        if (ruleParts.length > 0) {
            el.rulesPill.textContent = ruleParts.join(" + ");
            el.rulesPill.classList.remove("hidden");
        } else {
            el.rulesPill.classList.add("hidden");
        }
    } catch {
        treeItems = [];
        rulesText = "";
        el.rulesPill.classList.add("hidden");
    }
    refreshTreeView();
}

async function workspaceKey(ws) {
    if (ws.kind === "scratchpad") return "scratchpad";
    if (ws.kind === "bridge") return `bridge:${ws.label}`;
    return chatStore.folderKey(ws.handle);
}

function externalChangeNote(names) {
    const sorted = [...names].sort();
    const shown = sorted.slice(0, 8).join(", ");
    const rest = sorted.length > 8 ? ` dan ${sorted.length - 8} lainnya` : "";
    return `File diubah di luar agen sejak pesan terakhir: ${shown}${rest}. Baca ulang file itu sebelum mengubahnya.`;
}

async function checkExternalChanges() {
    if (checking || refreshing > 0 || runningAbort || pendingApproval) return;
    const ws = activeWs;
    if (!ws || ws.kind === "scratchpad") return;
    checking = true;
    const stale = () => ws !== activeWs || refreshing > 0 || Boolean(runningAbort) || Boolean(pendingApproval);
    const changed = new Set();
    try {
        try {
            const listing = await ws.listFiles({ dir: ".", maxDepth: 4 });
            const keys = (items) => items.map((i) => `${i.type}:${i.path}`).sort().join("\n");
            const next = listing.items || [];
            if (stale()) return;
            if (keys(next) !== keys(treeItems)) {
                const before = new Set(workspaceFiles());
                const after = new Set(next.filter((i) => i.type === "file").map((i) => i.path));
                for (const p of after) if (!before.has(p)) changed.add(p);
                for (const p of before) if (!after.has(p)) changed.add(p);
                await loadWorkspaceTree();
            }
        } catch {}
        if (stale()) return;
        if (activeFilePath && viewedRaw !== null) {
            try {
                const res = await ws.readFile({ path: activeFilePath, startLine: 1, endLine: 2000 });
                if (stale()) return;
                if ((res.raw ?? res.content) !== viewedRaw) {
                    changed.add(activeFilePath);
                    await openFileInViewer(activeFilePath, false, true);
                }
            } catch (err) {
                if (isMissingFileError(err)) {
                    changed.add(activeFilePath);
                    viewedRaw = null;
                    renderCodeLines(el.codeView, `File dihapus di luar agen: ${activeFilePath}`);
                }
            }
        }
        if (stale()) return;
        if (lastPreviewDoc && !lastPreviewDoc.serverOnly) {
            try {
                const next = await buildPreviewDocument(ws, lastPreviewDoc.path);
                if (stale()) return;
                const prev = lastPreviewDoc.sources || {};
                const now = next.sources || {};
                const diff = [...new Set([...Object.keys(prev), ...Object.keys(now)])].filter((n) => prev[n] !== now[n]);
                if (diff.length > 0 || next.html !== lastPreviewDoc.html) {
                    for (const n of diff) changed.add(n);
                    if (el.tabPreview.classList.contains("active")) await showPreview(next);
                    else lastPreviewDoc = next;
                }
            } catch {}
        }
        for (const name of changed) externalChanges.add(name);
    } finally {
        checking = false;
    }
}

async function persistChat() {
    if (!chatKey) return { ok: true };
    if (turns.length === 0 && feedEntries.length === 0) {
        await chatStore.clear(chatKey);
        return { ok: true };
    }
    return chatStore.save(chatKey, { label: chatLabel, turns, feed: feedEntries });
}

function clearFeedView() {
    for (const child of [...el.feed.children]) {
        if (child !== el.emptyChat) child.remove();
    }
    el.emptyChat?.classList.toggle("hidden", feedEntries.length > 0);
}

async function loadChat(ws) {
    chatKey = await workspaceKey(ws).catch(() => "");
    chatLabel = ws.label;
    const record = chatKey ? await chatStore.load(chatKey) : null;
    turns.length = 0;
    feedEntries = Array.isArray(record?.feed) ? [...record.feed] : [];
    for (const t of record?.turns || []) turns.push({ ...t, compactOnly: true });
    markAllTurnsCompact(turns);
    restoredNote = turns.length > 0 ? RESTORED_NOTE : "";
    clearFeedView();
    renderStoredFeed(el.feed, feedEntries);
    el.feed.scrollTop = el.feed.scrollHeight;
}

async function switchWorkspace(ws) {
    if (ws === activeWs) {
        await loadWorkspaceTree();
        return;
    }
    if (runningAbort) {
        runningAbort.abort();
        resolveApproval(false, false);
    }
    checkpoints = createCheckpointStore();
    if (activeWs) await persistChat();
    activeWs = ws;
    lastPreviewDoc = null;
    viewedRaw = null;
    externalChanges.clear();
    if (typeof ws.init === "function") await ws.init();
    await loadChat(ws);
    modifiedFiles.clear();
    activeFilePath = "";
    renderCodeLines(el.codeView, null);
    renderDiffRows(el.diffView, []);
    el.activePath.textContent = "Pilih file untuk dilihat";
    el.citeBtn.disabled = true;
    updateUndoBtn();
    await loadWorkspaceTree();
}

function insertMention(filePath) {
    const val = el.prompt.value;
    const at = val.lastIndexOf("@");
    const next = at >= 0 && !val.slice(at).includes(" ")
        ? `${val.slice(0, at)}@${filePath} `
        : `${val}${val && !val.endsWith(" ") ? " " : ""}@${filePath} `;
    el.prompt.value = next;
    el.mentionMenu.classList.add("hidden");
    el.prompt.focus();
}

function updateMentionMenu() {
    const val = el.prompt.value;
    const match = /(?:^|\s)@([^\s]*)$/.exec(val);
    if (!match) {
        el.mentionMenu.classList.add("hidden");
        return;
    }
    const q = match[1].toLowerCase();
    const hits = treeItems.filter((i) => i.type === "file" && (!q || i.path.toLowerCase().includes(q))).slice(0, 8);
    if (hits.length === 0) {
        el.mentionMenu.classList.add("hidden");
        return;
    }
    el.mentionMenu.textContent = "";
    for (const item of hits) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ag-mention-item";
        btn.textContent = item.path;
        btn.addEventListener("click", () => insertMention(item.path));
        el.mentionMenu.appendChild(btn);
    }
    el.mentionMenu.classList.remove("hidden");
}

function appendMessage(role, text) {
    el.emptyChat?.classList.add("hidden");
    const msg = document.createElement("div");
    msg.className = `ag-msg ${role}`;
    msg.textContent = text;
    el.feed.appendChild(msg);
    el.feed.scrollTop = el.feed.scrollHeight;
    return msg;
}

function appendTurnMeta(afterEl, telemetry) {
    const meta = createTurnMeta(telemetry);
    if (!meta) return;
    afterEl.after(meta);
    el.feed.scrollTop = el.feed.scrollHeight;
}

function appendTerminal(text) {
    const next = el.termOutput.textContent + String(text ?? "");
    el.termOutput.textContent = next.length > MAX_TERMINAL_CHARS
        ? `[output lama dipotong]\n${next.slice(-MAX_TERMINAL_CHARS)}`
        : next;
    el.termOutput.scrollTop = el.termOutput.scrollHeight;
}

function requestUserApproval(req) {
    return new Promise((resolve) => {
        pendingApproval = { resolve, autoApproveEdits: false };
        if (req.kind === "command") {
            el.approvalTitle.textContent = "Jalankan Perintah Terminal?";
            el.approvalMeta.textContent = req.riskWarning ? "Terminal Bridge · Periksa risiko" : "Terminal Bridge";
        } else if (req.kind === "preview") {
            el.approvalTitle.textContent = `Buka Preview: ${req.path}`;
            el.approvalMeta.textContent = req.riskWarning ? "Preview Sandbox · Periksa risiko" : "Preview Sandbox";
        } else {
            el.approvalTitle.textContent = `Terapkan Edit: ${req.path}`;
            const diffMeta = `+${req.stats.added} -${req.stats.removed}`;
            el.approvalMeta.textContent = req.riskWarning ? `${diffMeta} · Periksa risiko` : diffMeta;
        }
        el.approveAuto.classList.toggle("hidden", req.kind === "command" || req.kind === "preview" || Boolean(req.forceManual));
        const warnPrefix = req.riskWarning ? `[PERINGATAN KEAMANAN] ${req.riskWarning}\n\n` : "";
        if (req.kind === "command") {
            el.approvalPreview.textContent = `${warnPrefix}$ ${req.command}`;
        } else if (req.kind === "preview") {
            el.approvalPreview.textContent = `${warnPrefix}File: ${req.path}`;
        } else {
            const preview = req.diffRows
                .filter((r) => r.type !== "ctx")
                .slice(0, 14)
                .map((r) => {
                    const line = r.text.length > 240 ? `${r.text.slice(0, 240)} ...` : r.text;
                    return `${r.type === "add" ? "+" : "-"} ${line}`;
                })
                .join("\n");
            el.approvalPreview.textContent = `${warnPrefix}${preview || "(perubahan file)"}`.slice(0, 4000);
            renderDiffRows(el.diffView, req.diffRows);
            el.activePath.textContent = req.path;
            el.diffBadge.textContent = `+${req.stats.added} -${req.stats.removed}`;
            setEditorTab("diff");
        }
        el.approvalCard.classList.remove("hidden");
        el.feed.scrollTop = el.feed.scrollHeight;
    });
}

function resolveApproval(approved, autoApprove = false) {
    if (!pendingApproval) return;
    const { resolve } = pendingApproval;
    pendingApproval = null;
    el.approvalCard.classList.add("hidden");
    resolve({ approved, autoApproveEdits: autoApprove });
}

el.approveOnce.addEventListener("click", () => resolveApproval(true, false));
el.approveAuto.addEventListener("click", () => {
    el.autoEdit.checked = true;
    resolveApproval(true, true);
});
el.denyBtn.addEventListener("click", () => resolveApproval(false, false));

async function handleRun(rawText) {
    const prompt = String(rawText ?? el.prompt.value).trim();
    if (!prompt || runningAbort || undoInProgress) return;
    el.prompt.value = "";
    el.mentionMenu.classList.add("hidden");

    appendMessage("user", prompt);
    const externalSnapshot = [...externalChanges];
    const notes = restoredNote ? [restoredNote] : [];
    if (turns.length > 0 && externalSnapshot.length > 0) notes.push(externalChangeNote(externalSnapshot));
    const history = buildAgentHistory(turns, prompt, { notes });
    const userContent = history[history.length - 1].content;
    const turnWs = activeWs;
    const turnKey = chatKey;
    const turnCheckpoints = checkpoints;
    const entry = { type: "turn", prompt, tools: [], answer: "", error: "", telemetry: null };
    const entryTools = new Map();

    const assistantEl = appendMessage("assistant", "");
    runningAbort = new AbortController();
    el.sendBtn.classList.add("hidden");
    el.stopBtn.classList.remove("hidden");
    if (el.newChat) el.newChat.disabled = true;
    el.runStatus.textContent = "Agen bekerja...";
    updateUndoBtn();

    const activeCards = new Map();

    try {
        const res = await runAgentTurn({
            workspace: turnWs,
            history,
            rulesText,
            autoApproveEdits: el.autoEdit.checked,
            checkpoints: turnCheckpoints,
            requestApproval: requestUserApproval,
            signal: runningAbort.signal,
            onDeltaText(t) {
                assistantEl.textContent = t;
                el.feed.scrollTop = el.feed.scrollHeight;
            },
            onThinking(t) {
                el.runStatus.textContent = `Berpikir (${t.stage || "analyze"})...`;
            },
            onToolEvent(ev) {
                if (ev.type === "step") {
                    el.runStatus.textContent = `Langkah ${ev.step}...`;
                } else if (ev.type === "tool_start") {
                    const card = createToolCard(ev.name, ev.args, () => {
                        if (ev.args?.path) openFileInViewer(ev.args.path, true);
                    });
                    activeCards.set(ev.id, card);
                    const stored = { name: ev.name, target: toolTarget(ev.args), ok: null, meta: "" };
                    entry.tools.push(stored);
                    entryTools.set(ev.id, stored);
                    el.feed.insertBefore(card.el, assistantEl);
                    el.feed.scrollTop = el.feed.scrollHeight;
                } else if (ev.type === "tool_done") {
                    const meta = ev.diff
                        ? `+${ev.diff.stats.added} -${ev.diff.stats.removed}`
                        : ev.commandResult
                            ? `exit ${ev.commandResult.exitCode}`
                            : "";
                    const failMeta = ev.name === "preview_html" ? "bermasalah" : "ditolak";
                    activeCards.get(ev.id)?.finish(ev.ok, ev.ok ? meta : failMeta);
                    const stored = entryTools.get(ev.id);
                    if (stored) {
                        stored.ok = Boolean(ev.ok);
                        stored.meta = ev.ok ? meta : failMeta;
                    }
                    if (ev.diff) {
                        modifiedFiles.set(ev.diff.path, ev.diff);
                        refreshAfterEdit(ev.diff.path);
                    }
                }
            },
            onTerminalChunk(chunk) {
                appendTerminal(chunk.data || "");
            },
            openPreview: (doc) => showPreview(doc)
        });
        renderAssistantText(assistantEl, res.text || "Tidak ada jawaban teks dari agen.");
        if (res.text || res.turnMessages?.length > 0) {
            const record = createTurnRecord({
                user: userContent,
                text: res.text,
                turnMessages: res.turnMessages || [],
                checkpointId: res.checkpointId
            });
            if (turnWs === activeWs) {
                restoredNote = "";
                for (const name of externalSnapshot) externalChanges.delete(name);
            } else {
                record.compactOnly = true;
            }
            if (turnKey === chatKey) turns.push(record);
        }
        entry.answer = res.text || "";
        entry.telemetry = res.telemetry || null;
        el.runStatus.textContent = describeTurnStatus(res.steps, res.telemetry);
        appendTurnMeta(assistantEl, res.telemetry);
    } catch (err) {
        resolveApproval(false, false);
        assistantEl.textContent = err?.name === "AbortError" ? "Eksekusi dihentikan." : `Error: ${err.message}`;
        entry.error = assistantEl.textContent;
        entry.telemetry = err?.telemetry || null;
        el.runStatus.textContent = err?.name === "AbortError" ? "Dihentikan" : "Gagal";
        appendTurnMeta(assistantEl, err?.telemetry);
    } finally {
        runningAbort = null;
        el.stopBtn.classList.add("hidden");
        el.sendBtn.classList.remove("hidden");
        if (el.newChat) el.newChat.disabled = false;
        updateUndoBtn();
    }
    if (turnKey !== chatKey) return;
    feedEntries.push(entry);
    const saved = await persistChat();
    if (!saved.ok) el.runStatus.textContent += " · riwayat chat tidak tersimpan";
}

function setRememberedFolder(on) {
    el.forgetFolder?.classList.toggle("hidden", !on);
}

el.openFolder.addEventListener("click", async () => {
    if (!isFsaSupported()) {
        el.runStatus.textContent = "Browser tidak mendukung Open Folder. Gunakan Chrome/Edge atau Terminal Bridge.";
        return;
    }
    try {
        const handle = await window.showDirectoryPicker({ mode: "readwrite" });
        await switchWorkspace(createFsaWorkspace(handle));
        await chatStore.rememberFolder(handle);
        setRememberedFolder(true);
        showReopen(null);
    } catch {}
});

el.forgetFolder?.addEventListener("click", async () => {
    await chatStore.forgetAllFolders();
    setRememberedFolder(false);
    showReopen(null);
    if (activeWs?.kind === "fsa") await switchWorkspace(scratchWs);
    el.runStatus.textContent = "Folder lokal dilupakan";
});

function showReopen(last) {
    reopenHandle = last?.handle || null;
    el.reopen.classList.toggle("hidden", !reopenHandle);
    el.reopenLabel.textContent = last ? `Terakhir: ${last.name}` : "";
}

el.reopenBtn.addEventListener("click", async () => {
    const handle = reopenHandle;
    if (!handle) return;
    try {
        const state = await handle.requestPermission({ mode: "readwrite" });
        if (state !== "granted") {
            el.runStatus.textContent = "Izin folder ditolak";
            return;
        }
        await switchWorkspace(createFsaWorkspace(handle));
        setRememberedFolder(true);
        showReopen(null);
    } catch {
        el.runStatus.textContent = "Izin folder ditolak";
    }
});

async function boot() {
    let last = null;
    try {
        last = await chatStore.lastFolder();
    } catch {}
    if (!last?.handle || typeof last.handle.queryPermission !== "function") {
        setRememberedFolder(false);
        await switchWorkspace(scratchWs);
        return;
    }
    let state = "denied";
    try {
        state = await last.handle.queryPermission({ mode: "readwrite" });
    } catch {}
    if (state === "prompt") {
        setRememberedFolder(true);
        await switchWorkspace(scratchWs);
        showReopen(last);
        return;
    }
    if (state === "granted") {
        try {
            await last.handle.entries().next();
            setRememberedFolder(true);
            await switchWorkspace(createFsaWorkspace(last.handle));
            return;
        } catch {}
    }
    await chatStore.forgetFolder();
    setRememberedFolder(false);
    await switchWorkspace(scratchWs);
}

el.useScratch.addEventListener("click", async () => {
    await chatStore.forgetFolder();
    setRememberedFolder(false);
    showReopen(null);
    await switchWorkspace(scratchWs);
});

window.addEventListener("focus", () => checkExternalChanges());
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkExternalChanges();
});
el.refreshTree.addEventListener("click", () => loadWorkspaceTree());
el.fileFilter.addEventListener("input", () => refreshTreeView());
el.tabCode.addEventListener("click", () => setEditorTab("code"));
el.tabDiff.addEventListener("click", () => setEditorTab("diff"));
el.tabPreview.addEventListener("click", () => openPreviewTab());
el.citeBtn.addEventListener("click", () => {
    if (activeFilePath) insertMention(activeFilePath);
});
el.undoBtn.addEventListener("click", async () => {
    if (runningAbort || undoInProgress) return;
    undoInProgress = true;
    el.sendBtn.disabled = true;
    updateUndoBtn();
    try {
        const res = await checkpoints.rollbackLast(activeWs);
        if (!res) return;
        markTurnUndone(turns, res.turnId, res.restored);
        for (const item of res.restored) modifiedFiles.delete(item.path);
        await loadWorkspaceTree();
        if (activeFilePath) await openFileInViewer(activeFilePath, false);
        const note = `Checkpoint dikembalikan (${res.restored.length} file).`;
        appendMessage("assistant", note);
        feedEntries.push({ type: "note", text: note });
        await persistChat();
    } catch (err) {
        el.runStatus.textContent = `Undo gagal: ${err?.message || "error tidak dikenal"}`;
    } finally {
        undoInProgress = false;
        el.sendBtn.disabled = false;
        updateUndoBtn();
    }
});

el.newChat?.addEventListener("click", async () => {
    if (runningAbort) return;
    turns.length = 0;
    feedEntries = [];
    restoredNote = "";
    clearFeedView();
    await chatStore.clear(chatKey);
});

el.sendBtn.addEventListener("click", () => handleRun());
el.stopBtn.addEventListener("click", () => runningAbort?.abort());
el.prompt.addEventListener("input", updateMentionMenu);
el.prompt.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleRun();
    }
});

document.querySelectorAll(".ag-starter").forEach((btn) => {
    btn.addEventListener("click", () => handleRun(btn.dataset.prompt || ""));
});

el.bridgeBtn.addEventListener("click", () => el.bridgeModal.classList.remove("hidden"));
el.bridgeClose.addEventListener("click", () => el.bridgeModal.classList.add("hidden"));
el.bridgeCopy.addEventListener("click", async () => {
    try {
        await navigator.clipboard?.writeText(el.bridgeCmd.textContent || "");
        el.bridgeMsg.textContent = "Perintah disalin.";
    } catch {}
});
el.bridgeConnect.addEventListener("click", () => {
    bridgeClient.connect(el.bridgeToken.value);
});
el.bridgeDisconnect.addEventListener("click", () => {
    bridgeClient.disconnect();
    el.bridgeModal.classList.add("hidden");
});

el.termForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const command = el.termInput.value.trim();
    if (!command || !activeWs.supportsTerminal) return;
    el.termInput.value = "";
    appendTerminal(`\n$ ${command}\n`);
    try {
        const res = await activeWs.runCommand({ command, onChunk: (c) => appendTerminal(c.data || "") });
        appendTerminal(`\n[exit ${res.exitCode}]\n`);
    } catch (err) {
        appendTerminal(`\n[error: ${err.message}]\n`);
    }
});

document.querySelectorAll(".ag-mob-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
        const pane = tab.dataset.agPane;
        document.querySelectorAll(".ag-mob-tab").forEach((b) => b.classList.toggle("active", b === tab));
        const filesPane = document.getElementById("ag-pane-files");
        const editorPane = document.getElementById("ag-pane-editor");
        const chatPane = document.getElementById("ag-pane-chat");
        filesPane.classList.toggle("active-mobile", pane === "files");
        chatPane.classList.toggle("active-mobile", pane === "chat");
        editorPane.classList.toggle("active-mobile", pane === "editor" || pane === "terminal");
        editorPane.classList.toggle("show-terminal-mobile", pane === "terminal");
    });
});

boot();
