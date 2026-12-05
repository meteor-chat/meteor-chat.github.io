import { mountMeteorShell } from "../core/meteor-shell.js";
import { renderQrSvg } from "../drop/drop-qr.js";
import {
    EPHEMERAL_TYPE,
    makeGuestIdentity,
    encodeEphemeralPacket,
    decodeEphemeralPacket,
    encodeFileChunk,
    decodeFileChunk,
    fitViewportToContainer
} from "./tablesync-protocol.js";
import { TableSyncSignalClient, TableSyncRtcMesh } from "./tablesync-rtc.js";
import { TableSyncDocEngine } from "./tablesync-doc.js";
import { TableSyncOverlay } from "./tablesync-overlay.js";

mountMeteorShell(document, { activeNav: "tools" });

const IDENTITY_KEY = "meteor_tablesync_identity";

function loadIdentity() {
    try {
        const raw = localStorage.getItem(IDENTITY_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.name && parsed?.color) return parsed;
        }
    } catch {}
    const fresh = makeGuestIdentity();
    try { localStorage.setItem(IDENTITY_KEY, JSON.stringify(fresh)); } catch {}
    return fresh;
}

function saveIdentity(id) {
    try { localStorage.setItem(IDENTITY_KEY, JSON.stringify(id)); } catch {}
}

function makeRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = "";
    for (let i = 0; i < 6; i++) {
        out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
}

const params = new URLSearchParams(window.location.search);
const urlRoom = (params.get("room") || "").trim().toUpperCase();
const isHost = !urlRoom;
const roomCode = urlRoom || makeRoomCode();
const identity = loadIdentity();

const el = {
    fileInput: document.getElementById("ts-file-input"),
    qrBtn: document.getElementById("ts-qr-btn"),
    peersBtn: document.getElementById("ts-peers-btn"),
    connDot: document.getElementById("ts-conn-dot"),
    peerCount: document.getElementById("ts-peer-count"),
    prevPage: document.getElementById("ts-prev-page"),
    nextPage: document.getElementById("ts-next-page"),
    pageLabel: document.getElementById("ts-page-label"),
    spotlightBtn: document.getElementById("ts-spotlight-btn"),
    requestFollowBtn: document.getElementById("ts-request-follow-btn"),
    exportBtn: document.getElementById("ts-export-btn"),
    stage: document.getElementById("ts-stage"),
    followBanner: document.getElementById("ts-follow-banner"),
    followText: document.getElementById("ts-follow-text"),
    rejoinFollowBtn: document.getElementById("ts-rejoin-follow-btn"),
    canvasWrap: document.getElementById("ts-canvas-wrap"),
    docCanvas: document.getElementById("ts-doc-canvas"),
    overlayCanvas: document.getElementById("ts-overlay-canvas"),
    undoBtn: document.getElementById("ts-undo-btn"),
    clearBtn: document.getElementById("ts-clear-btn"),
    nameBtn: document.getElementById("ts-name-btn"),
    qrModal: document.getElementById("ts-qr-modal"),
    qrClose: document.getElementById("ts-qr-close"),
    qrBox: document.getElementById("ts-qr-box"),
    roomCode: document.getElementById("ts-room-code"),
    copyLink: document.getElementById("ts-copy-link"),
    peersModal: document.getElementById("ts-peers-modal"),
    peersClose: document.getElementById("ts-peers-close"),
    peerList: document.getElementById("ts-peer-list"),
    toast: document.getElementById("ts-toast")
};

const state = {
    peers: new Map(),
    spectators: new Set(),
    canDraw: true,
    followingHost: !isHost,
    camera: { scale: 1, panX: 0, panY: 0 },
    strokesByPage: new Map(),
    fileRev: 0,
    incomingFile: null,
    seq: 0
};

let toastTimer = null;
function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add("hidden"), 2800);
}

const docEngine = new TableSyncDocEngine(el.docCanvas);
const overlay = new TableSyncOverlay(el.overlayCanvas, {
    onStrokeProgress: (stroke) => {
        if (!state.canDraw) return;
        broadcastSyncAll({ type: "STROKE_PROGRESS", page: docEngine.currentPage, stroke });
    },
    onStrokeCommit: (stroke) => {
        if (!state.canDraw) return;
        const page = docEngine.currentPage;
        const list = state.strokesByPage.get(page) || [];
        const fullStroke = { ...stroke, author: identity.name };
        list.push(fullStroke);
        state.strokesByPage.set(page, list);
        overlay.setStrokes(list);
        broadcastSyncAll({ type: "STROKE_COMMIT", page, stroke: fullStroke });
    },
    onLaserPoint: (nx, ny) => {
        state.seq = (state.seq + 1) & 0xffff;
        const buf = encodeEphemeralPacket({ msgType: EPHEMERAL_TYPE.LASER, peerIdx: 0, seq: state.seq, nx, ny });
        rtc.broadcastEphemeral(buf);
        bc?.postMessage({ kind: "ephemeral", from: signalId, buf });
    },
    onLaserEnd: () => {
        state.seq = (state.seq + 1) & 0xffff;
        const buf = encodeEphemeralPacket({ msgType: EPHEMERAL_TYPE.LASER_END, peerIdx: 0, seq: state.seq, nx: 0, ny: 0 });
        rtc.broadcastEphemeral(buf);
    },
    onCursorMove: (nx, ny) => {
        state.seq = (state.seq + 1) & 0xffff;
        const buf = encodeEphemeralPacket({ msgType: EPHEMERAL_TYPE.CURSOR, peerIdx: 0, seq: state.seq, nx, ny });
        rtc.broadcastEphemeral(buf);
        bc?.postMessage({ kind: "ephemeral", from: signalId, buf });
    },
    onManualCamera: ({ zoomDelta, panDx, panDy }) => {
        if (state.followingHost) {
            state.followingHost = false;
            updateFollowBanner();
        }
        if (zoomDelta) {
            state.camera.scale = Math.max(0.5, Math.min(4, state.camera.scale * zoomDelta));
        }
        if (panDx || panDy) {
            state.camera.panX += panDx || 0;
            state.camera.panY += panDy || 0;
        }
        applyCameraTransform();
    }
});

let signalId = `local-${Math.random().toString(36).slice(2, 8)}`;
const bc = typeof globalThis.BroadcastChannel !== "undefined" ? new globalThis.BroadcastChannel(`tablesync-${roomCode}`) : null;

function applyCameraTransform() {
    el.canvasWrap.style.transform = `translate(${state.camera.panX}px, ${state.camera.panY}px) scale(${state.camera.scale})`;
}

function updateFollowBanner() {
    if (isHost) {
        el.followBanner.classList.add("hidden");
        return;
    }
    el.followBanner.classList.remove("hidden");
    if (state.followingHost) {
        el.followText.textContent = "Mengikuti Host";
        el.rejoinFollowBtn.classList.add("hidden");
    } else {
        el.followText.textContent = "Mode Bebas";
        el.rejoinFollowBtn.classList.remove("hidden");
    }
}

function computeFittedPageSize() {
    const sw = Math.max(240, el.stage.clientWidth - 32);
    const sh = Math.max(240, el.stage.clientHeight - 32);
    const ratio = docEngine.baseWidth / Math.max(1, docEngine.baseHeight);
    let w = sw;
    let h = w / ratio;
    if (h > sh) {
        h = sh;
        w = h * ratio;
    }
    return { w: Math.floor(w), h: Math.floor(h) };
}

async function renderCurrentPage() {
    const { w, h } = computeFittedPageSize();
    await docEngine.renderPage(docEngine.currentPage, w, h);
    overlay.setPageRect({ left: 0, top: 0, width: w, height: h });
    overlay.setStrokes(state.strokesByPage.get(docEngine.currentPage) || []);
    el.pageLabel.textContent = `Hal ${docEngine.currentPage} / ${docEngine.pageCount}`;
}

function updatePermissionUi() {
    overlay.setCanDraw(state.canDraw);
    for (const btn of document.querySelectorAll('.ts-tool-btn[data-tool="pen"], .ts-tool-btn[data-tool="highlight"]')) {
        btn.disabled = !state.canDraw;
    }
}

function renderPeerList() {
    const total = 1 + state.peers.size;
    el.peerCount.textContent = `${total} Perangkat`;
    el.peerList.innerHTML = "";

    const selfRow = document.createElement("div");
    selfRow.className = "ts-peer-row";
    selfRow.innerHTML = `<span class="ts-peer-name"><span class="ts-dot online" style="background:${identity.color}"></span>${identity.name} (Anda${isHost ? " • Host" : ""})</span>`;
    el.peerList.appendChild(selfRow);

    for (const [peerId, peer] of state.peers.entries()) {
        const row = document.createElement("div");
        row.className = "ts-peer-row";
        const nameSpan = document.createElement("span");
        nameSpan.className = "ts-peer-name";
        nameSpan.innerHTML = `<span class="ts-dot online" style="background:${peer.color || "#38bdf8"}"></span>${peer.name || "Tamu"}`;
        row.appendChild(nameSpan);

        if (isHost) {
            const isSpec = state.spectators.has(peerId);
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "ts-pill";
            btn.textContent = isSpec ? "Izinkan Coret" : "Jadikan Spectator";
            btn.addEventListener("click", () => {
                if (state.spectators.has(peerId)) {
                    state.spectators.delete(peerId);
                } else {
                    state.spectators.add(peerId);
                }
                rtc.sendSync(peerId, { type: "PERM_SET", canDraw: !state.spectators.has(peerId) });
                renderPeerList();
            });
            row.appendChild(btn);
        }
        el.peerList.appendChild(row);
    }
}

function broadcastSyncAll(msg, excludePeerId = null) {
    rtc.broadcastSync(msg, excludePeerId);
    bc?.postMessage({ kind: "sync", from: signalId, msg });
}

function handleSyncMessage(peerId, msg) {
    if (!msg || typeof msg.type !== "string") return;

    if (msg.type === "HELLO") {
        state.peers.set(peerId, { name: msg.name || "Tamu", color: msg.color || "#38bdf8" });
        renderPeerList();
        return;
    }

    if (msg.type === "SNAPSHOT") {
        docEngine.currentPage = msg.page || 1;
        state.strokesByPage.clear();
        for (const [p, list] of Object.entries(msg.strokes || {})) {
            state.strokesByPage.set(Number(p), list);
        }
        state.canDraw = msg.canDraw !== false;
        updatePermissionUi();
        renderCurrentPage();
        return;
    }

    if (msg.type === "FILE_META") {
        state.incomingFile = {
            rev: msg.rev,
            name: msg.name,
            mime: msg.mime,
            size: msg.size,
            totalChunks: msg.totalChunks,
            chunks: new Array(msg.totalChunks),
            received: 0
        };
        showToast(`Menerima ${msg.name}...`);
        return;
    }

    if (msg.type === "PAGE_SET") {
        if (state.followingHost || isHost) {
            docEngine.currentPage = msg.page;
            renderCurrentPage();
        }
        return;
    }

    if (msg.type === "STROKE_PROGRESS") {
        if ((msg.page || 1) === docEngine.currentPage) {
            overlay.applyRemoteStrokeProgress(msg.stroke);
        }
        if (isHost) rtc.broadcastSync(msg, peerId);
        return;
    }

    if (msg.type === "STROKE_COMMIT") {
        const page = msg.page || 1;
        overlay.clearRemoteActiveStroke(msg.stroke?.id);
        const list = state.strokesByPage.get(page) || [];
        list.push(msg.stroke);
        state.strokesByPage.set(page, list);
        if (page === docEngine.currentPage) overlay.setStrokes(list);
        if (isHost) rtc.broadcastSync(msg, peerId);
        return;
    }

    if (msg.type === "CLEAR_PAGE") {
        state.strokesByPage.set(msg.page || 1, []);
        if ((msg.page || 1) === docEngine.currentPage) overlay.setStrokes([]);
        if (isHost) rtc.broadcastSync(msg, peerId);
        return;
    }

    if (msg.type === "PERM_SET") {
        state.canDraw = Boolean(msg.canDraw);
        updatePermissionUi();
        showToast(state.canDraw ? "Host mengizinkan Anda mencoret" : "Mode Spectator (hanya lihat & laser)");
        return;
    }

    if (msg.type === "SPOTLIGHT") {
        state.followingHost = true;
        docEngine.currentPage = msg.page || 1;
        const fit = fitViewportToContainer(
            { vx: 0, vy: 0, vw: 1, vh: 1 },
            { width: docEngine.baseWidth, height: docEngine.baseHeight },
            { width: el.stage.clientWidth, height: el.stage.clientHeight }
        );
        state.camera = { scale: 1, panX: 0, panY: 0 };
        if (fit.scale > 0) applyCameraTransform();
        updateFollowBanner();
        renderCurrentPage();
        showToast("Host memfokuskan layar Anda");
        return;
    }

    if (msg.type === "REQUEST_FOLLOW" && isHost) {
        const requester = state.peers.get(peerId)?.name || msg.name || "Tamu";
        docEngine.currentPage = msg.page || docEngine.currentPage;
        renderCurrentPage();
        showToast(`${requester} meminta Anda melihat Hal ${docEngine.currentPage}`);
    }
}

const signal = new TableSyncSignalClient({
    onStatus: (status) => {
        el.connDot.classList.toggle("online", status === "online");
    },
    onFatalError: (msg) => showToast(msg),
    onMessage: async (msg) => {
        if (msg.type === "welcome") {
            signalId = msg.selfId;
            rtc.setSelfId(msg.selfId);
            for (const p of msg.peers || []) {
                state.peers.set(p.id, { name: p.name, color: "#38bdf8" });
                if (isHost) await rtc.initiatePeer(p.id);
            }
            renderPeerList();
        } else if (msg.type === "peer-joined") {
            state.peers.set(msg.peer.id, { name: msg.peer.name, color: "#38bdf8" });
            renderPeerList();
            if (isHost) await rtc.initiatePeer(msg.peer.id);
        } else if (msg.type === "peer-left") {
            state.peers.delete(msg.peerId);
            rtc.removePeer(msg.peerId);
            overlay.removeRemotePeer(msg.peerId);
            renderPeerList();
        } else if (msg.type === "offer" || msg.type === "answer") {
            await rtc.handleOfferOrAnswer(msg.from, msg.sdp);
        } else if (msg.type === "ice") {
            await rtc.handleIceCandidate(msg.from, msg.candidate);
        }
    }
});

const rtc = new TableSyncRtcMesh({
    sendSignal: (payload) => signal.send(payload),
    onPeerReady: async (peerId) => {
        rtc.sendSync(peerId, { type: "HELLO", name: identity.name, color: identity.color });
        if (isHost) {
            const strokesObj = {};
            for (const [k, v] of state.strokesByPage.entries()) strokesObj[k] = v;
            rtc.sendSync(peerId, {
                type: "SNAPSHOT",
                page: docEngine.currentPage,
                strokes: strokesObj,
                canDraw: !state.spectators.has(peerId)
            });
            if (docEngine.rawBytes) {
                const rev = ++state.fileRev;
                const totalChunks = Math.max(1, Math.ceil(docEngine.rawBytes.byteLength / 16384));
                rtc.sendSync(peerId, {
                    type: "FILE_META",
                    rev,
                    name: docEngine.fileName,
                    mime: docEngine.mime,
                    size: docEngine.rawBytes.byteLength,
                    totalChunks
                });
                await rtc.streamFileToPeer(peerId, docEngine.rawBytes, (chunkIndex, total, payload) =>
                    encodeFileChunk({ fileRev: rev, chunkIndex, totalChunks: total, payload })
                );
            }
        }
    },
    onPeerClosed: (peerId) => {
        overlay.removeRemotePeer(peerId);
    },
    onSyncJson: (peerId, msg) => handleSyncMessage(peerId, msg),
    onEphemeralBinary: (peerId, buf) => {
        const pkt = decodeEphemeralPacket(buf);
        if (!pkt) return;
        const peer = state.peers.get(peerId) || { name: "Tamu", color: "#38bdf8" };
        if (pkt.msgType === EPHEMERAL_TYPE.LASER) {
            overlay.pushRemoteLaser(peerId, peer.color, pkt.nx, pkt.ny);
        } else if (pkt.msgType === EPHEMERAL_TYPE.CURSOR) {
            overlay.updateRemoteCursor(peerId, { name: peer.name, color: peer.color, nx: pkt.nx, ny: pkt.ny });
        }
        if (isHost) rtc.broadcastEphemeral(buf, peerId);
    },
    onFileBinary: async (_peerId, buf) => {
        const chunk = decodeFileChunk(buf);
        if (!chunk || !state.incomingFile || chunk.fileRev !== state.incomingFile.rev) return;
        const inc = state.incomingFile;
        if (!inc.chunks[chunk.chunkIndex]) {
            inc.chunks[chunk.chunkIndex] = chunk.payload;
            inc.received++;
        }
        if (inc.received === inc.totalChunks) {
            const full = new Uint8Array(inc.size);
            let offset = 0;
            for (const c of inc.chunks) {
                full.set(c, offset);
                offset += c.byteLength;
            }
            state.incomingFile = null;
            await docEngine.loadBytes(full, { name: inc.name, mime: inc.mime });
            await renderCurrentPage();
            showToast(`${inc.name} siap!`);
        }
    }
});

if (bc) {
    bc.onmessage = (event) => {
        const d = event.data;
        if (!d || d.from === signalId) return;
        if (d.kind === "sync") handleSyncMessage(d.from, d.msg);
        if (d.kind === "ephemeral") {
            const pkt = decodeEphemeralPacket(d.buf);
            if (!pkt) return;
            if (pkt.msgType === EPHEMERAL_TYPE.LASER) overlay.pushRemoteLaser(d.from, "#f472b6", pkt.nx, pkt.ny);
            if (pkt.msgType === EPHEMERAL_TYPE.CURSOR) overlay.updateRemoteCursor(d.from, { name: "Tab Lokal", color: "#f472b6", nx: pkt.nx, ny: pkt.ny });
        }
    };
}

el.fileInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    await docEngine.loadBytes(bytes, { name: file.name, mime: file.type });
    state.strokesByPage.clear();
    await renderCurrentPage();
    const rev = ++state.fileRev;
    const totalChunks = Math.max(1, Math.ceil(bytes.byteLength / 16384));
    broadcastSyncAll({ type: "FILE_META", rev, name: file.name, mime: file.type, size: bytes.byteLength, totalChunks });
    for (const peerId of rtc.peers.keys()) {
        rtc.streamFileToPeer(peerId, bytes, (chunkIndex, total, payload) =>
            encodeFileChunk({ fileRev: rev, chunkIndex, totalChunks: total, payload })
        );
    }
    showToast(`Membagikan ${file.name}`);
});

el.prevPage.addEventListener("click", () => {
    if (docEngine.currentPage <= 1) return;
    docEngine.currentPage--;
    renderCurrentPage();
    broadcastSyncAll({ type: "PAGE_SET", page: docEngine.currentPage });
});

el.nextPage.addEventListener("click", () => {
    if (docEngine.currentPage >= docEngine.pageCount) return;
    docEngine.currentPage++;
    renderCurrentPage();
    broadcastSyncAll({ type: "PAGE_SET", page: docEngine.currentPage });
});

el.spotlightBtn.classList.toggle("hidden", !isHost);
el.requestFollowBtn.classList.toggle("hidden", isHost);

el.spotlightBtn.addEventListener("click", () => {
    broadcastSyncAll({ type: "SPOTLIGHT", page: docEngine.currentPage });
    showToast("Semua layar difokuskan ke tampilan Anda");
});

el.requestFollowBtn.addEventListener("click", () => {
    broadcastSyncAll({ type: "REQUEST_FOLLOW", name: identity.name, page: docEngine.currentPage });
    showToast("Permintaan dikirim ke Host");
});

el.rejoinFollowBtn.addEventListener("click", () => {
    state.followingHost = true;
    state.camera = { scale: 1, panX: 0, panY: 0 };
    applyCameraTransform();
    updateFollowBanner();
});

for (const btn of document.querySelectorAll(".ts-tool-btn[data-tool]")) {
    btn.addEventListener("click", () => {
        for (const b of document.querySelectorAll(".ts-tool-btn[data-tool]")) b.classList.remove("active");
        btn.classList.add("active");
        overlay.setTool(btn.dataset.tool);
    });
}

el.undoBtn.addEventListener("click", () => {
    const page = docEngine.currentPage;
    const list = state.strokesByPage.get(page) || [];
    if (list.length === 0) return;
    list.pop();
    state.strokesByPage.set(page, list);
    overlay.setStrokes(list);
});

el.clearBtn.addEventListener("click", () => {
    const page = docEngine.currentPage;
    state.strokesByPage.set(page, []);
    overlay.setStrokes([]);
    broadcastSyncAll({ type: "CLEAR_PAGE", page });
});

el.nameBtn.addEventListener("click", () => {
    const next = window.prompt("Nama tampilan Anda di meja:", identity.name);
    if (next && next.trim()) {
        identity.name = next.trim().slice(0, 32);
        saveIdentity(identity);
        broadcastSyncAll({ type: "HELLO", name: identity.name, color: identity.color });
        renderPeerList();
    }
});

el.exportBtn.addEventListener("click", async () => {
    const { bytes, mime, ext } = await docEngine.exportAnnotatedBytes(state.strokesByPage);
    const blob = new Blob([bytes], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tablesync-${roomCode}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
});

function buildJoinUrl() {
    return `${window.location.origin}/tablesync?room=${roomCode}`;
}

el.qrBtn.addEventListener("click", () => {
    const joinUrl = buildJoinUrl();
    el.qrBox.innerHTML = renderQrSvg(joinUrl, 3);
    el.roomCode.textContent = roomCode;
    el.qrModal.classList.remove("hidden");
});

el.qrClose.addEventListener("click", () => el.qrModal.classList.add("hidden"));
el.copyLink.addEventListener("click", async () => {
    await navigator.clipboard?.writeText(buildJoinUrl());
    showToast("Link ruang disalin");
});

el.peersBtn.addEventListener("click", () => {
    renderPeerList();
    el.peersModal.classList.remove("hidden");
});
el.peersClose.addEventListener("click", () => el.peersModal.classList.add("hidden"));

if (isHost && navigator.wakeLock?.request) {
    navigator.wakeLock.request("screen").catch(() => {});
}

window.addEventListener("resize", () => renderCurrentPage());

(async function init() {
    await rtc.loadIceConfig();
    await docEngine.loadBlank();
    await renderCurrentPage();
    updateFollowBanner();
    renderPeerList();
    signal.connect({
        roomCode,
        name: identity.name,
        device: window.innerWidth < 768 ? "mobile" : "desktop"
    });
})();
