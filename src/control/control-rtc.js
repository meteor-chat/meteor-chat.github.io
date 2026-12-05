const FALLBACK_ICE_SERVERS = [
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
];

const HEARTBEAT_MS = 12000;
const PONG_TIMEOUT_MS = 6000;

function getTabSid() {
    try {
        let sid = sessionStorage.getItem("meteor_control_sid");
        if (!sid) {
            sid = typeof crypto?.randomUUID === "function"
                ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
                : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
            sessionStorage.setItem("meteor_control_sid", sid);
        }
        return sid;
    } catch {
        return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    }
}

export class ControlSignalClient {
    constructor({ onMessage, onStatus, onFatalError }) {
        this.onMessage = onMessage;
        this.onStatus = onStatus;
        this.onFatalError = onFatalError;
        this.ws = null;
        this.closedByUser = false;
        this.heartbeatTimer = null;
        this.pongTimer = null;
    }

    connect({ roomCode, name, device }) {
        this.disconnect();
        this.closedByUser = false;
        const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
        const qs = new URLSearchParams({
            name: name || "Meteor",
            device: device || "desktop",
            mic: "1",
            cam: "1",
            sid: getTabSid()
        });
        const url = `${proto}//${window.location.host}/api/control/room/${encodeURIComponent(roomCode)}?${qs.toString()}`;
        this.onStatus?.("connecting");
        let ws;
        try {
            ws = new WebSocket(url);
        } catch {
            this.onFatalError?.("Gagal membuka WebSocket Meteor Control.");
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
                this.onFatalError?.(parsed.message || "Ruang penuh.");
                return;
            }
            this.onMessage?.(parsed);
        });

        ws.addEventListener("close", () => {
            if (this.ws !== ws) return;
            this.clearTimers();
            this.onStatus?.("closed");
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

export class ControlRtcPeer {
    constructor({ sendSignal, onRemoteStream, onChannelOpen, onJsonMessage, onBinaryMessage }) {
        this.sendSignal = sendSignal;
        this.onRemoteStream = onRemoteStream;
        this.onChannelOpen = onChannelOpen;
        this.onJsonMessage = onJsonMessage;
        this.onBinaryMessage = onBinaryMessage;
        this.selfId = "";
        this.iceServers = FALLBACK_ICE_SERVERS;
        this.peers = new Map();
        this.localStream = null;
    }

    async loadIceConfig() {
        try {
            const res = await fetch("/api/control/ice", { cache: "no-store" });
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

    setLocalStream(stream) {
        this.localStream = stream;
        for (const entry of this.peers.values()) {
            const added = this.syncTracks(entry);
            if (added) {
                this.initiatePeer(entry.id);
            }
        }
    }

    syncTracks(entry) {
        if (!this.localStream) return false;
        let added = false;
        const senders = entry.pc.getSenders();
        for (const track of this.localStream.getTracks()) {
            const existing = senders.find((s) => s.track && s.track.kind === track.kind);
            if (existing) {
                existing.replaceTrack(track).catch(() => {});
            } else {
                entry.pc.addTrack(track, this.localStream);
                added = true;
            }
        }
        return added;
    }

    attachChannel(entry, channel) {
        entry.channel = channel;
        try { channel.binaryType = "arraybuffer"; } catch {}
        channel.onopen = () => {
            if (entry.channel === channel) this.onChannelOpen?.(entry.id);
        };
        channel.onmessage = (event) => {
            if (typeof event.data === "string") {
                try { this.onJsonMessage?.(entry.id, JSON.parse(event.data)); } catch {}
            } else if (event.data instanceof ArrayBuffer) {
                this.onBinaryMessage?.(entry.id, event.data);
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
            channel: null,
            polite: this.selfId < remoteId,
            makingOffer: false,
            isSettingRemoteAnswerPending: false,
            pendingIce: []
        };

        this.syncTracks(entry);

        if (shouldInitiate) {
            this.attachChannel(entry, pc.createDataChannel("hid", { ordered: true }));
        }

        pc.ondatachannel = (event) => {
            if (event.channel) this.attachChannel(entry, event.channel);
        };

        pc.ontrack = (event) => {
            const stream = event.streams?.[0] || new MediaStream([event.track]);
            this.onRemoteStream?.(remoteId, stream);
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

        if (!entry.polite && offerCollision) return;

        try {
            if (offerCollision && pc.signalingState !== "stable") {
                await pc.setLocalDescription({ type: "rollback" }).catch(() => {});
            }
            entry.isSettingRemoteAnswerPending = description.type === "answer";
            await pc.setRemoteDescription(description);
            entry.isSettingRemoteAnswerPending = false;

            while (entry.pendingIce.length > 0) {
                await pc.addIceCandidate(new RTCIceCandidate(entry.pendingIce.shift())).catch(() => {});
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
        try { await entry.pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch {}
    }

    sendHidJson(obj) {
        const raw = JSON.stringify(obj);
        for (const entry of this.peers.values()) {
            if (entry.channel?.readyState === "open") {
                try { entry.channel.send(raw); } catch {}
            }
        }
    }

    sendHidBinary(buf) {
        for (const entry of this.peers.values()) {
            if (entry.channel?.readyState === "open") {
                try { entry.channel.send(buf); } catch {}
            }
        }
    }

    removePeer(remoteId) {
        const entry = this.peers.get(remoteId);
        if (!entry) return;
        try { entry.pc.close(); } catch {}
        this.peers.delete(remoteId);
    }
}
