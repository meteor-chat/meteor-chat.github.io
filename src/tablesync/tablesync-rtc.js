const FALLBACK_ICE_SERVERS = [
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
];

const HEARTBEAT_MS = 12000;
const PONG_TIMEOUT_MS = 6000;
const LOW_WATER_BYTES = 65535;
const HIGH_WATER_BYTES = 262144;
export const FILE_CHUNK_SIZE = 16384;

function getTabSid() {
    try {
        let sid = sessionStorage.getItem("meteor_tablesync_sid");
        if (!sid) {
            sid = typeof crypto?.randomUUID === "function"
                ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
                : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
            sessionStorage.setItem("meteor_tablesync_sid", sid);
        }
        return sid;
    } catch {
        return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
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
            channel.removeEventListener?.("bufferedamountlow", onLow);
            channel.removeEventListener?.("close", onClose);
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

        channel.addEventListener?.("bufferedamountlow", onLow);
        channel.addEventListener?.("close", onClose);
        const pollId = setInterval(() => {
            if (isCancelled()) done(new Error("cancelled"));
            else if (channel.readyState !== "open") done(new Error("channel-closed"));
            else if (channel.bufferedAmount <= LOW_WATER_BYTES) done(null);
        }, 40);
    });
}

export class TableSyncSignalClient {
    constructor({ onMessage, onStatus, onFatalError }) {
        this.onMessage = onMessage;
        this.onStatus = onStatus;
        this.onFatalError = onFatalError;
        this.ws = null;
        this.url = "";
        this.closedByUser = false;
        this.heartbeatTimer = null;
        this.pongTimer = null;
    }

    connect({ roomCode, name, device }) {
        this.disconnect();
        this.closedByUser = false;
        const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
        const qs = new URLSearchParams({
            name: name || "Tamu",
            device: device || "desktop",
            mic: "0",
            cam: "0",
            sid: getTabSid()
        });
        this.url = `${proto}//${window.location.host}/api/tablesync/room/${encodeURIComponent(roomCode)}?${qs.toString()}`;
        this.onStatus?.("connecting");
        let ws;
        try {
            ws = new WebSocket(this.url);
        } catch {
            this.onFatalError?.("Gagal membuka WebSocket TableSync.");
            return;
        }
        this.ws = ws;

        ws.addEventListener("open", () => {
            if (this.ws !== ws) return;
            this.onStatus?.("online");
            this.heartbeatTimer = setInterval(() => {
                if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
                try {
                    ws.send(JSON.stringify({ type: "hb" }));
                    if (this.pongTimer) clearTimeout(this.pongTimer);
                    this.pongTimer = setTimeout(() => {
                        if (this.ws === ws && !this.closedByUser) {
                            try { ws.close(4002, "Timeout"); } catch {}
                        }
                    }, PONG_TIMEOUT_MS);
                } catch {}
            }, HEARTBEAT_MS);
        });

        ws.addEventListener("message", (event) => {
            if (this.ws !== ws) return;
            if (this.pongTimer) {
                clearTimeout(this.pongTimer);
                this.pongTimer = null;
            }
            if (event.data === "pong") return;
            let parsed;
            try {
                parsed = JSON.parse(event.data);
            } catch {
                return;
            }
            if (parsed.type === "pong") return;
            if (parsed.type === "error" && parsed.code === "ROOM_FULL") {
                this.closedByUser = true;
                this.onFatalError?.(parsed.message || "Ruang penuh (maksimal 8 perangkat).");
                return;
            }
            this.onMessage?.(parsed);
        });

        ws.addEventListener("close", () => {
            if (this.ws !== ws) return;
            this.clearTimers();
            this.onStatus?.("closed");
        });

        ws.addEventListener("error", () => {
            if (this.ws !== ws) return;
            this.onStatus?.("offline");
        });
    }

    send(payload) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
        try {
            this.ws.send(JSON.stringify(payload));
            return true;
        } catch {
            return false;
        }
    }

    clearTimers() {
        if (this.heartbeatTimer) {
            clearInterval(this.heartbeatTimer);
            this.heartbeatTimer = null;
        }
        if (this.pongTimer) {
            clearTimeout(this.pongTimer);
            this.pongTimer = null;
        }
    }

    disconnect() {
        this.closedByUser = true;
        this.clearTimers();
        if (this.ws) {
            try { this.ws.close(1000, "Leave"); } catch {}
            this.ws = null;
        }
    }
}

export class TableSyncRtcMesh {
    constructor({ sendSignal, onPeerReady, onPeerClosed, onSyncJson, onEphemeralBinary, onFileBinary }) {
        this.sendSignal = sendSignal;
        this.onPeerReady = onPeerReady;
        this.onPeerClosed = onPeerClosed;
        this.onSyncJson = onSyncJson;
        this.onEphemeralBinary = onEphemeralBinary;
        this.onFileBinary = onFileBinary;
        this.selfId = "";
        this.iceServers = FALLBACK_ICE_SERVERS;
        this.peers = new Map();
    }

    async loadIceConfig() {
        try {
            const res = await fetch("/api/tablesync/ice", { cache: "no-store" });
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
                    this.iceServers = data.iceServers;
                }
            }
        } catch {
            this.iceServers = FALLBACK_ICE_SERVERS;
        }
    }

    setSelfId(id) {
        this.selfId = id;
    }

    attachChannel(entry, channel) {
        const label = channel.label;
        entry.channels[label] = channel;
        try {
            channel.binaryType = "arraybuffer";
        } catch {}

        channel.onopen = () => {
            if (entry.channels.sync?.readyState === "open" && !entry.notifiedReady) {
                entry.notifiedReady = true;
                this.onPeerReady?.(entry.id);
            }
        };

        channel.onclose = () => {
            if (label === "sync") {
                entry.notifiedReady = false;
                this.onPeerClosed?.(entry.id);
            }
        };

        channel.onmessage = (event) => {
            if (label === "sync" && typeof event.data === "string") {
                try {
                    this.onSyncJson?.(entry.id, JSON.parse(event.data));
                } catch {}
            } else if (label === "ephemeral" && event.data instanceof ArrayBuffer) {
                this.onEphemeralBinary?.(entry.id, event.data);
            } else if (label === "files" && event.data instanceof ArrayBuffer) {
                this.onFileBinary?.(entry.id, event.data);
            }
        };
    }

    ensurePeer(remoteId, shouldInitiate = false) {
        if (this.peers.has(remoteId)) return this.peers.get(remoteId);
        const pc = new RTCPeerConnection({
            iceServers: this.iceServers,
            iceCandidatePoolSize: 6
        });
        const entry = {
            id: remoteId,
            pc,
            channels: {},
            polite: this.selfId < remoteId,
            makingOffer: false,
            ignoreOffer: false,
            isSettingRemoteAnswerPending: false,
            pendingIce: [],
            notifiedReady: false
        };

        if (shouldInitiate) {
            this.attachChannel(entry, pc.createDataChannel("sync", { ordered: true }));
            this.attachChannel(entry, pc.createDataChannel("ephemeral", { ordered: false, maxRetransmits: 0 }));
            this.attachChannel(entry, pc.createDataChannel("files", { ordered: true }));
        }

        pc.ondatachannel = (event) => {
            if (event.channel) {
                this.attachChannel(entry, event.channel);
            }
        };

        pc.onicecandidate = (event) => {
            if (event.candidate) {
                this.sendSignal({
                    type: "ice",
                    to: remoteId,
                    candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate
                });
            }
        };

        this.peers.set(remoteId, entry);
        return entry;
    }

    async initiatePeer(remoteId) {
        const entry = this.ensurePeer(remoteId, true);
        if (entry.makingOffer) return;
        try {
            entry.makingOffer = true;
            const offer = await entry.pc.createOffer();
            if (entry.pc.signalingState !== "stable") return;
            await entry.pc.setLocalDescription(offer);
            if (entry.pc.localDescription) {
                this.sendSignal({
                    type: "offer",
                    to: remoteId,
                    sdp: { type: entry.pc.localDescription.type, sdp: entry.pc.localDescription.sdp }
                });
            }
        } catch {} finally {
            entry.makingOffer = false;
        }
    }

    async handleOfferOrAnswer(remoteId, sdp) {
        const entry = this.ensurePeer(remoteId, false);
        const pc = entry.pc;
        const description = new RTCSessionDescription(sdp);
        const readyForOffer = !entry.makingOffer && (pc.signalingState === "stable" || entry.isSettingRemoteAnswerPending);
        const offerCollision = description.type === "offer" && !readyForOffer;

        entry.ignoreOffer = !entry.polite && offerCollision;
        if (entry.ignoreOffer) return;

        try {
            if (offerCollision && pc.signalingState !== "stable") {
                await pc.setLocalDescription({ type: "rollback" }).catch(() => {});
            }
            entry.isSettingRemoteAnswerPending = description.type === "answer";
            await pc.setRemoteDescription(description);
            entry.isSettingRemoteAnswerPending = false;

            while (entry.pendingIce.length > 0) {
                const c = entry.pendingIce.shift();
                await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }

            if (description.type === "offer") {
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                if (pc.localDescription) {
                    this.sendSignal({
                        type: "answer",
                        to: remoteId,
                        sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
                    });
                }
            }
        } catch {
            entry.isSettingRemoteAnswerPending = false;
        }
    }

    async handleIceCandidate(remoteId, candidate) {
        const entry = this.ensurePeer(remoteId, false);
        if (!entry.pc.remoteDescription) {
            entry.pendingIce.push(candidate);
            return;
        }
        try {
            await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {}
    }

    sendSync(peerId, obj) {
        const ch = this.peers.get(peerId)?.channels?.sync;
        if (!ch || ch.readyState !== "open") return false;
        try {
            ch.send(JSON.stringify(obj));
            return true;
        } catch {
            return false;
        }
    }

    broadcastSync(obj, excludePeerId = null) {
        const raw = JSON.stringify(obj);
        for (const [id, entry] of this.peers.entries()) {
            if (id === excludePeerId) continue;
            const ch = entry.channels?.sync;
            if (ch && ch.readyState === "open") {
                try { ch.send(raw); } catch {}
            }
        }
    }

    sendEphemeral(peerId, buf) {
        const ch = this.peers.get(peerId)?.channels?.ephemeral;
        if (!ch || ch.readyState !== "open") return false;
        try {
            ch.send(buf);
            return true;
        } catch {
            return false;
        }
    }

    broadcastEphemeral(buf, excludePeerId = null) {
        for (const [id, entry] of this.peers.entries()) {
            if (id === excludePeerId) continue;
            const ch = entry.channels?.ephemeral;
            if (ch && ch.readyState === "open") {
                try { ch.send(buf); } catch {}
            }
        }
    }

    async streamFileToPeer(peerId, bytes, encodeChunkFn, isCancelled = () => false) {
        const ch = this.peers.get(peerId)?.channels?.files;
        if (!ch || ch.readyState !== "open") return false;
        const totalChunks = Math.max(1, Math.ceil(bytes.byteLength / FILE_CHUNK_SIZE));
        for (let i = 0; i < totalChunks; i++) {
            if (isCancelled() || ch.readyState !== "open") return false;
            if (ch.bufferedAmount > HIGH_WATER_BYTES) {
                await waitForBufferDrain(ch, () => isCancelled() || ch.readyState !== "open");
            }
            const start = i * FILE_CHUNK_SIZE;
            const end = Math.min(bytes.byteLength, start + FILE_CHUNK_SIZE);
            const slice = bytes.subarray(start, end);
            ch.send(encodeChunkFn(i, totalChunks, slice));
        }
        return true;
    }

    removePeer(remoteId) {
        const entry = this.peers.get(remoteId);
        if (!entry) return;
        try { entry.pc.close(); } catch {}
        this.peers.delete(remoteId);
    }

    closeAll() {
        for (const id of [...this.peers.keys()]) {
            this.removePeer(id);
        }
    }
}
