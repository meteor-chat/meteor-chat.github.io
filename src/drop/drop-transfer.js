import { sanitizeFileName } from "./drop-utils.js";

const LOW_WATER_BYTES = 256 * 1024;
const HIGH_WATER_BYTES = 1024 * 1024;
const MAX_HASH_BYTES = 100 * 1024 * 1024;

function makeTransferId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    }
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

async function computeSha256Hex(buffer) {
    if (!globalThis.crypto?.subtle?.digest) return null;
    try {
        const digest = await globalThis.crypto.subtle.digest("SHA-256", buffer);
        const arr = new Uint8Array(digest);
        let hex = "";
        for (let i = 0; i < arr.length; i++) {
            hex += arr[i].toString(16).padStart(2, "0");
        }
        return hex;
    } catch {
        return null;
    }
}

function waitForBufferDrain(channel, isCancelled) {
    return new Promise((resolve, reject) => {
        if (isCancelled()) {
            reject(new Error("cancelled"));
            return;
        }
        if (channel.readyState !== "open") {
            reject(new Error("channel-closed"));
            return;
        }
        if (channel.bufferedAmount <= LOW_WATER_BYTES) {
            resolve();
            return;
        }
        try {
            channel.bufferedAmountLowThreshold = LOW_WATER_BYTES;
        } catch {}

        let settled = false;
        const cleanup = () => {
            if (typeof channel.removeEventListener === "function") {
                channel.removeEventListener("bufferedamountlow", onLow);
                channel.removeEventListener("close", onClose);
            }
            if (pollId) clearInterval(pollId);
        };
        const done = (err) => {
            if (settled) return;
            settled = true;
            cleanup();
            if (err) reject(err);
            else resolve();
        };
        const onLow = () => done(null);
        const onClose = () => done(new Error("channel-closed"));

        if (typeof channel.addEventListener === "function") {
            channel.addEventListener("bufferedamountlow", onLow);
            channel.addEventListener("close", onClose);
        }
        const pollId = setInterval(() => {
            if (isCancelled()) done(new Error("cancelled"));
            else if (channel.readyState !== "open") done(new Error("channel-closed"));
            else if (channel.bufferedAmount <= LOW_WATER_BYTES) done(null);
        }, 40);
    });
}

export class DropTransferEngine {
    constructor({ getChannel, sendJson, getChunkSize, onTransferUpdate, onIncomingOffer, onFileReady, onTextReceived }) {
        this.getChannel = getChannel;
        this.sendJson = sendJson;
        this.getChunkSize = getChunkSize || (() => 65536);
        this.onTransferUpdate = onTransferUpdate;
        this.onIncomingOffer = onIncomingOffer;
        this.onFileReady = onFileReady;
        this.onTextReceived = onTextReceived;
        this.outgoing = new Map();
        this.incomingOffers = new Map();
        this.activeIncomingByPeer = new Map();
    }

    sendText(peerId, text) {
        const clean = String(text || "").trim();
        if (!clean) return null;
        const msg = {
            type: "text-drop",
            id: makeTransferId(),
            text: clean.slice(0, 16000),
            ts: Date.now()
        };
        return this.sendJson(peerId, msg) ? msg : null;
    }

    offerFiles(peerId, fileList, peerName = "Perangkat") {
        const files = [...(fileList || [])].filter((f) => f && typeof f.size === "number");
        if (files.length === 0) return null;
        const transferId = makeTransferId();
        const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
        const metaFiles = files.map((f) => ({
            name: sanitizeFileName(f.name),
            size: f.size,
            mime: f.type || "application/octet-stream"
        }));

        const session = {
            id: transferId,
            direction: "send",
            peerId,
            peerName,
            files,
            metaFiles,
            totalBytes,
            transferredBytes: 0,
            currentFileIndex: 0,
            currentFileName: metaFiles[0].name,
            status: "waiting",
            speedBps: 0,
            etaSec: Infinity,
            verified: null,
            cancelled: false,
            startedAt: 0
        };
        this.outgoing.set(transferId, session);

        const ok = this.sendJson(peerId, {
            type: "file-offer",
            transferId,
            files: metaFiles,
            totalBytes
        });
        if (!ok) {
            session.status = "error";
            session.error = "Koneksi P2P belum siap.";
        }
        this.emitUpdate(session);
        return session;
    }

    handleJsonMessage(peerId, msg, peerName = "Perangkat") {
        if (!msg || typeof msg !== "object") return;

        if (msg.type === "text-drop" && typeof msg.text === "string") {
            this.onTextReceived?.({
                id: msg.id || makeTransferId(),
                peerId,
                peerName,
                text: msg.text,
                ts: msg.ts || Date.now()
            });
            return;
        }

        if (msg.type === "file-offer" && msg.transferId && Array.isArray(msg.files)) {
            const offer = {
                id: msg.transferId,
                direction: "receive",
                peerId,
                peerName,
                metaFiles: msg.files.map((f) => ({
                    name: sanitizeFileName(f.name),
                    size: Math.max(0, Number(f.size) || 0),
                    mime: f.mime || "application/octet-stream"
                })),
                totalBytes: Math.max(0, Number(msg.totalBytes) || 0),
                transferredBytes: 0,
                currentFileIndex: 0,
                currentFileName: sanitizeFileName(msg.files[0]?.name),
                status: "pending",
                speedBps: 0,
                etaSec: Infinity,
                verified: null,
                cancelled: false,
                startedAt: 0,
                activeFile: null,
                writableHandle: null,
                writeChain: Promise.resolve()
            };
            this.incomingOffers.set(offer.id, offer);
            this.onIncomingOffer?.(offer);
            this.emitUpdate(offer);
            return;
        }

        if (msg.type === "file-accept" && msg.transferId) {
            const session = this.outgoing.get(msg.transferId);
            if (session && session.peerId === peerId && session.status === "waiting") {
                this.streamOutgoingSession(session);
            }
            return;
        }

        if (msg.type === "file-decline" && msg.transferId) {
            const session = this.outgoing.get(msg.transferId);
            if (session && session.peerId === peerId) {
                session.status = "declined";
                session.cancelled = true;
                this.emitUpdate(session);
            }
            return;
        }

        if (msg.type === "file-start" && msg.transferId) {
            const session = this.activeIncomingByPeer.get(peerId);
            if (!session || session.id !== msg.transferId || session.cancelled) return;
            session.currentFileIndex = Number(msg.fileIndex) || 0;
            session.currentFileName = sanitizeFileName(msg.name);
            session.activeFile = {
                index: session.currentFileIndex,
                name: session.currentFileName,
                size: Math.max(0, Number(msg.size) || 0),
                mime: msg.mime || "application/octet-stream",
                expectedHash: typeof msg.sha256 === "string" ? msg.sha256 : null,
                receivedBytes: 0,
                chunks: [],
                writable: null
            };
            if (session.writableHandle && session.metaFiles.length === 1) {
                const targetFile = session.activeFile;
                session.writeChain = session.writeChain.then(async () => {
                    targetFile.writable = await session.writableHandle.createWritable();
                }).catch(() => {});
            }
            this.emitUpdate(session);
            return;
        }

        if (msg.type === "file-end" && msg.transferId) {
            const session = this.activeIncomingByPeer.get(peerId);
            if (!session || session.id !== msg.transferId || !session.activeFile) return;
            this.finalizeIncomingFile(session, session.activeFile);
            return;
        }

        if (msg.type === "transfer-cancel" && msg.transferId) {
            const out = this.outgoing.get(msg.transferId);
            if (out && out.peerId === peerId) {
                out.cancelled = true;
                out.status = "cancelled";
                this.emitUpdate(out);
            }
            const inc = this.incomingOffers.get(msg.transferId);
            if (inc && inc.peerId === peerId) {
                inc.cancelled = true;
                inc.status = "cancelled";
                this.abortIncomingWritable(inc);
                if (this.activeIncomingByPeer.get(peerId)?.id === inc.id) {
                    this.activeIncomingByPeer.delete(peerId);
                }
                this.emitUpdate(inc);
            }
        }
    }

    handleBinaryChunk(peerId, arrayBuffer) {
        const session = this.activeIncomingByPeer.get(peerId);
        if (!session || session.cancelled || !session.activeFile) return;
        const fileState = session.activeFile;
        const byteLen = arrayBuffer.byteLength;
        fileState.receivedBytes += byteLen;
        session.transferredBytes += byteLen;

        if (session.writableHandle && session.metaFiles.length === 1) {
            const copy = arrayBuffer.slice(0);
            session.writeChain = session.writeChain.then(async () => {
                if (fileState.writable && !session.cancelled) {
                    await fileState.writable.write(copy);
                }
            }).catch(() => {});
        } else {
            fileState.chunks.push(new Uint8Array(arrayBuffer));
        }

        this.updateTelemetry(session);
    }

    async acceptOffer(transferId, { writableHandle = null } = {}) {
        const offer = this.incomingOffers.get(transferId);
        if (!offer || offer.status !== "pending") return false;
        offer.writableHandle = writableHandle;
        offer.status = "transferring";
        offer.startedAt = Date.now();
        this.activeIncomingByPeer.set(offer.peerId, offer);
        this.emitUpdate(offer);
        return this.sendJson(offer.peerId, { type: "file-accept", transferId });
    }

    declineOffer(transferId) {
        const offer = this.incomingOffers.get(transferId);
        if (!offer) return;
        offer.status = "declined";
        offer.cancelled = true;
        this.sendJson(offer.peerId, { type: "file-decline", transferId });
        this.emitUpdate(offer);
    }

    cancelTransfer(transferId) {
        const out = this.outgoing.get(transferId);
        if (out) {
            out.cancelled = true;
            out.status = "cancelled";
            this.sendJson(out.peerId, { type: "transfer-cancel", transferId });
            this.emitUpdate(out);
            return;
        }
        const inc = this.incomingOffers.get(transferId);
        if (inc) {
            inc.cancelled = true;
            inc.status = "cancelled";
            this.abortIncomingWritable(inc);
            if (this.activeIncomingByPeer.get(inc.peerId)?.id === inc.id) {
                this.activeIncomingByPeer.delete(inc.peerId);
            }
            this.sendJson(inc.peerId, { type: "transfer-cancel", transferId });
            this.emitUpdate(inc);
        }
    }

    abortIncomingWritable(session) {
        const f = session.activeFile;
        if (f?.writable) {
            session.writeChain = session.writeChain.then(async () => {
                try {
                    await f.writable.abort();
                } catch {}
                f.writable = null;
            });
        }
    }

    async finalizeIncomingFile(session, fileState) {
        await session.writeChain;
        if (session.cancelled) return;

        let blob = null;
        let verified = null;
        if (fileState.writable) {
            try {
                await fileState.writable.close();
            } catch {}
            fileState.writable = null;
        } else {
            blob = new Blob(fileState.chunks, { type: fileState.mime });
            fileState.chunks = [];
            if (fileState.expectedHash && blob.size <= MAX_HASH_BYTES) {
                const buf = await blob.arrayBuffer();
                const actual = await computeSha256Hex(buf);
                verified = actual ? actual === fileState.expectedHash : null;
            }
        }

        if (verified !== null) {
            session.verified = session.verified === false ? false : verified;
        }

        this.onFileReady?.({
            transferId: session.id,
            name: fileState.name,
            size: fileState.size,
            mime: fileState.mime,
            blob,
            streamedToDisk: Boolean(session.writableHandle && session.metaFiles.length === 1),
            verified
        });

        session.activeFile = null;
        const isLast = fileState.index >= session.metaFiles.length - 1;
        if (isLast) {
            session.status = "done";
            session.etaSec = 0;
            this.activeIncomingByPeer.delete(session.peerId);
            this.emitUpdate(session);
        }
    }

    async streamOutgoingSession(session) {
        const channel = this.getChannel(session.peerId);
        if (!channel || channel.readyState !== "open") {
            session.status = "error";
            session.error = "DataChannel tertutup.";
            this.emitUpdate(session);
            return;
        }

        session.status = "transferring";
        session.startedAt = Date.now();
        this.emitUpdate(session);

        const chunkSize = this.getChunkSize(session.peerId);

        try {
            for (let idx = 0; idx < session.files.length; idx++) {
                if (session.cancelled) return;
                const file = session.files[idx];
                const meta = session.metaFiles[idx];
                session.currentFileIndex = idx;
                session.currentFileName = meta.name;

                let sha256 = null;
                if (file.size > 0 && file.size <= MAX_HASH_BYTES) {
                    const fullBuf = await file.arrayBuffer();
                    sha256 = await computeSha256Hex(fullBuf);
                }

                if (session.cancelled) return;
                const started = this.sendJson(session.peerId, {
                    type: "file-start",
                    transferId: session.id,
                    fileIndex: idx,
                    name: meta.name,
                    size: file.size,
                    mime: meta.mime,
                    sha256
                });
                if (!started) throw new Error("channel-closed");

                let offset = 0;
                while (offset < file.size) {
                    if (session.cancelled) return;
                    if (channel.bufferedAmount > HIGH_WATER_BYTES) {
                        await waitForBufferDrain(channel, () => session.cancelled);
                    }
                    if (session.cancelled) return;
                    const end = Math.min(offset + chunkSize, file.size);
                    const sliceBuf = await file.slice(offset, end).arrayBuffer();
                    if (session.cancelled) return;
                    if (channel.readyState !== "open") throw new Error("channel-closed");
                    channel.send(sliceBuf);
                    offset = end;
                    session.transferredBytes += sliceBuf.byteLength;
                    this.updateTelemetry(session);
                }

                this.sendJson(session.peerId, {
                    type: "file-end",
                    transferId: session.id,
                    fileIndex: idx
                });
            }

            if (!session.cancelled) {
                session.status = "done";
                session.etaSec = 0;
                this.emitUpdate(session);
            }
        } catch (err) {
            if (!session.cancelled) {
                session.status = "error";
                session.error = err?.message === "channel-closed"
                    ? "Koneksi P2P terputus saat transfer."
                    : "Transfer gagal.";
                this.emitUpdate(session);
            }
        }
    }

    updateTelemetry(session) {
        const now = Date.now();
        const elapsedSec = Math.max(0.05, (now - session.startedAt) / 1000);
        session.speedBps = session.transferredBytes / elapsedSec;
        const remaining = Math.max(0, session.totalBytes - session.transferredBytes);
        session.etaSec = session.speedBps > 0 ? remaining / session.speedBps : Infinity;
        if (!session._lastEmit || now - session._lastEmit >= 120 || session.transferredBytes >= session.totalBytes) {
            session._lastEmit = now;
            this.emitUpdate(session);
        }
    }

    emitUpdate(session) {
        const pct = session.totalBytes > 0
            ? Math.min(100, Math.round((session.transferredBytes / session.totalBytes) * 100))
            : (session.status === "done" ? 100 : 0);
        this.onTransferUpdate?.({
            id: session.id,
            direction: session.direction,
            peerId: session.peerId,
            peerName: session.peerName,
            fileCount: session.metaFiles.length,
            currentFileIndex: session.currentFileIndex,
            currentFileName: session.currentFileName,
            totalBytes: session.totalBytes,
            transferredBytes: session.transferredBytes,
            percent: pct,
            speedBps: session.speedBps,
            etaSec: session.etaSec,
            status: session.status,
            verified: session.verified,
            error: session.error || ""
        });
    }
}
