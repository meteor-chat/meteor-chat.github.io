const FALLBACK_ICE_SERVERS = [
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
];

const DISCONNECT_RESTART_MS = 3000;
const CONNECT_WATCHDOG_MS = 15000;
const MAX_ICE_RESTARTS = 4;

export function mapPeerState(pc) {
    const ice = pc.iceConnectionState;
    const conn = pc.connectionState;
    if (conn === "closed") return "closed";
    if (conn === "failed" || ice === "failed") return "failed";
    if (conn === "disconnected" || ice === "disconnected") return "reconnecting";
    if (conn === "connected" || (!conn && (ice === "connected" || ice === "completed"))) return "connected";
    return "connecting";
}

export class ControlRtcPeer {
    constructor({
        role = "answerer",
        sendSignal,
        onRemoteStream,
        onChannelOpen,
        onChannelClose,
        onJsonMessage,
        onBinaryMessage,
        onPeerState,
        createPeerConnection = null
    }) {
        this.isOfferer = role === "offerer";
        this.sendSignal = sendSignal;
        this.onRemoteStream = onRemoteStream;
        this.onChannelOpen = onChannelOpen;
        this.onChannelClose = onChannelClose;
        this.onJsonMessage = onJsonMessage;
        this.onBinaryMessage = onBinaryMessage;
        this.onPeerState = onPeerState;
        this.createPeerConnection = createPeerConnection || ((config) => new RTCPeerConnection(config));
        this.selfId = "";
        this.iceServers = FALLBACK_ICE_SERVERS;
        this.turnConfigured = false;
        this.videoMaxBitrate = 0;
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
                this.turnConfigured = Boolean(data.turnConfigured);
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
            if (this.syncTracks(entry) && entry.initiated) {
                this.sendOffer(entry);
            }
            this.applyVideoBitrate(entry);
        }
    }

    syncTracks(entry) {
        if (!this.localStream) return false;
        let added = false;
        const senders = entry.pc.getSenders();
        for (const track of this.localStream.getTracks()) {
            const existing = senders.find((s) => s.track?.kind === track.kind);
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
        const isMove = channel.label === "move";
        if (isMove) entry.moveChannel = channel;
        else entry.channel = channel;
        try { channel.binaryType = "arraybuffer"; } catch {}
        channel.onopen = () => {
            if (!isMove && entry.channel === channel) this.onChannelOpen?.(entry.id);
        };
        channel.onclose = () => {
            if (!isMove && entry.channel === channel) this.onChannelClose?.(entry.id);
        };
        channel.onmessage = (event) => {
            if (typeof event.data === "string") {
                let parsed;
                try { parsed = JSON.parse(event.data); } catch { return; }
                this.onJsonMessage?.(entry.id, parsed);
            } else if (event.data && typeof event.data.byteLength === "number") {
                this.onBinaryMessage?.(entry.id, event.data);
            }
        };
    }

    ensurePeer(remoteId, shouldInitiate = false) {
        if (this.peers.has(remoteId)) return this.peers.get(remoteId);
        const pc = this.createPeerConnection({
            iceServers: this.iceServers,
            iceCandidatePoolSize: 6
        });
        const entry = {
            id: remoteId,
            pc,
            channel: null,
            moveChannel: null,
            polite: this.selfId < remoteId,
            initiated: false,
            makingOffer: false,
            renegotiate: false,
            isSettingRemoteAnswerPending: false,
            pendingIce: [],
            state: "connecting",
            rawState: "",
            restartAttempts: 0,
            disconnectTimer: null,
            watchdogTimer: null,
            fallbackStream: null,
            closed: false
        };

        this.syncTracks(entry);

        if (shouldInitiate) {
            this.attachChannel(entry, pc.createDataChannel("hid", { ordered: true }));
            this.attachChannel(entry, pc.createDataChannel("move", { ordered: true, maxRetransmits: 0 }));
        }

        pc.ondatachannel = (event) => {
            if (event.channel) this.attachChannel(entry, event.channel);
        };

        pc.ontrack = (event) => {
            let stream = event.streams?.[0];
            if (!stream) {
                if (!entry.fallbackStream) entry.fallbackStream = new MediaStream();
                entry.fallbackStream.addTrack(event.track);
                stream = entry.fallbackStream;
            }
            this.onRemoteStream?.(remoteId, stream, event.track);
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

        const onStateChange = () => this.handleStateChange(entry);
        pc.oniceconnectionstatechange = onStateChange;
        pc.onconnectionstatechange = onStateChange;

        this.peers.set(remoteId, entry);
        this.onPeerState?.(remoteId, "connecting");
        return entry;
    }

    emitState(entry, state) {
        if (entry.state === state) return;
        entry.state = state;
        this.onPeerState?.(entry.id, state);
    }

    handleStateChange(entry) {
        if (entry.closed) return;
        const state = mapPeerState(entry.pc);
        if (state === entry.rawState) return;
        entry.rawState = state;
        if (state === "connected") {
            this.clearEntryTimers(entry);
            entry.restartAttempts = 0;
            this.applyVideoBitrate(entry);
            this.emitState(entry, "connected");
        } else if (state === "reconnecting") {
            this.emitState(entry, "reconnecting");
            if (this.isOfferer && !entry.disconnectTimer) {
                entry.disconnectTimer = setTimeout(() => {
                    entry.disconnectTimer = null;
                    this.restartIce(entry);
                }, DISCONNECT_RESTART_MS);
            }
        } else if (state === "failed") {
            if (this.isOfferer && entry.restartAttempts < MAX_ICE_RESTARTS) {
                this.emitState(entry, "reconnecting");
                this.restartIce(entry);
            } else {
                this.emitState(entry, "failed");
            }
        } else if (state === "closed") {
            this.emitState(entry, "closed");
        } else {
            this.emitState(entry, "connecting");
        }
    }

    clearEntryTimers(entry) {
        if (entry.disconnectTimer) {
            clearTimeout(entry.disconnectTimer);
            entry.disconnectTimer = null;
        }
        if (entry.watchdogTimer) {
            clearTimeout(entry.watchdogTimer);
            entry.watchdogTimer = null;
        }
    }

    armWatchdog(entry) {
        if (!this.isOfferer) return;
        if (entry.watchdogTimer) clearTimeout(entry.watchdogTimer);
        entry.watchdogTimer = setTimeout(() => {
            entry.watchdogTimer = null;
            if (entry.closed || entry.state === "connected") return;
            this.restartIce(entry);
        }, CONNECT_WATCHDOG_MS);
    }

    restartIce(entry) {
        if (!this.isOfferer || entry.closed) return;
        this.clearEntryTimers(entry);
        if (entry.restartAttempts >= MAX_ICE_RESTARTS) {
            this.emitState(entry, "failed");
            return;
        }
        entry.restartAttempts++;
        this.emitState(entry, "reconnecting");
        this.sendOffer(entry, true);
        this.armWatchdog(entry);
    }

    async sendOffer(entry, iceRestart = false) {
        const pc = entry.pc;
        if (entry.makingOffer || (pc.signalingState !== "stable" && !iceRestart)) {
            entry.renegotiate = true;
            return;
        }
        entry.renegotiate = false;
        try {
            entry.makingOffer = true;
            const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
            await pc.setLocalDescription(offer);
            if (pc.localDescription) {
                this.sendSignal({
                    type: "offer",
                    to: entry.id,
                    sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
                });
            }
        } catch {} finally {
            entry.makingOffer = false;
        }
    }

    async initiatePeer(remoteId) {
        const existing = this.peers.get(remoteId);
        if (existing) {
            existing.initiated = true;
            if (existing.state !== "connected") this.restartIce(existing);
            return;
        }
        const entry = this.ensurePeer(remoteId, true);
        entry.initiated = true;
        this.armWatchdog(entry);
        await this.sendOffer(entry);
    }

    async handleOfferOrAnswer(remoteId, sdp) {
        if (!sdp || typeof sdp !== "object") return;
        const entry = this.ensurePeer(remoteId, false);
        const pc = entry.pc;
        const readyForOffer = !entry.makingOffer && (pc.signalingState === "stable" || entry.isSettingRemoteAnswerPending);
        const offerCollision = sdp.type === "offer" && !readyForOffer;

        if (!entry.polite && offerCollision) return;

        try {
            if (offerCollision && pc.signalingState !== "stable") {
                await pc.setLocalDescription({ type: "rollback" }).catch(() => {});
            }
            entry.isSettingRemoteAnswerPending = sdp.type === "answer";
            await pc.setRemoteDescription({ type: sdp.type, sdp: sdp.sdp });
            entry.isSettingRemoteAnswerPending = false;

            while (entry.pendingIce.length > 0) {
                await pc.addIceCandidate(entry.pendingIce.shift()).catch(() => {});
            }

            if (sdp.type === "offer") {
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                if (pc.localDescription) {
                    this.sendSignal({
                        type: "answer",
                        to: remoteId,
                        sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
                    });
                }
            } else if (entry.renegotiate) {
                this.sendOffer(entry);
            }
        } catch {
            entry.isSettingRemoteAnswerPending = false;
        }
    }

    async handleIceCandidate(remoteId, candidate) {
        if (!candidate || typeof candidate !== "object") return;
        const entry = this.ensurePeer(remoteId, false);
        if (!entry.pc.remoteDescription) {
            entry.pendingIce.push(candidate);
            return;
        }
        try { await entry.pc.addIceCandidate(candidate); } catch {}
    }

    syncPeers(liveIds) {
        const live = new Set(liveIds);
        for (const id of [...this.peers.keys()]) {
            if (!live.has(id)) this.removePeer(id);
        }
    }

    setVideoBitrate(maxBitrate) {
        this.videoMaxBitrate = maxBitrate;
        for (const entry of this.peers.values()) this.applyVideoBitrate(entry);
    }

    applyVideoBitrate(entry) {
        if (!this.videoMaxBitrate) return;
        for (const sender of entry.pc.getSenders()) {
            if (sender.track?.kind !== "video" || typeof sender.getParameters !== "function") continue;
            try {
                const params = sender.getParameters();
                if (!params.encodings || params.encodings.length === 0) params.encodings = [{}];
                params.encodings[0].maxBitrate = this.videoMaxBitrate;
                sender.setParameters(params).catch(() => {});
            } catch {}
        }
    }

    async getRoute(remoteId) {
        const entry = this.peers.get(remoteId);
        if (!entry || typeof entry.pc.getStats !== "function") return "unknown";
        try {
            const stats = await entry.pc.getStats();
            const byId = new Map();
            let pair = null;
            let selectedId = "";
            stats.forEach((report) => {
                byId.set(report.id, report);
                if (report.type === "transport" && report.selectedCandidatePairId) selectedId = report.selectedCandidatePairId;
            });
            if (selectedId) pair = byId.get(selectedId) || null;
            if (!pair) {
                stats.forEach((report) => {
                    if (report.type === "candidate-pair" && (report.selected || (report.nominated && report.state === "succeeded"))) pair = report;
                });
            }
            if (!pair) return "unknown";
            const local = byId.get(pair.localCandidateId);
            const remote = byId.get(pair.remoteCandidateId);
            if (local?.candidateType === "relay" || remote?.candidateType === "relay") return "relay";
            if (!local && !remote) return "unknown";
            return "direct";
        } catch {
            return "unknown";
        }
    }

    getPeerState(remoteId) {
        return this.peers.get(remoteId)?.state || "idle";
    }

    hasOpenChannel(remoteId) {
        return this.peers.get(remoteId)?.channel?.readyState === "open";
    }

    sendHidJson(obj) {
        const raw = JSON.stringify(obj);
        for (const entry of this.peers.values()) {
            if (entry.channel?.readyState === "open") {
                try { entry.channel.send(raw); } catch {}
            }
        }
    }

    sendHidJsonTo(remoteId, obj) {
        const entry = this.peers.get(remoteId);
        if (entry?.channel?.readyState !== "open") return false;
        try {
            entry.channel.send(JSON.stringify(obj));
            return true;
        } catch {
            return false;
        }
    }

    sendHidBinary(buf) {
        for (const entry of this.peers.values()) {
            const channel = entry.moveChannel?.readyState === "open" ? entry.moveChannel : entry.channel;
            if (channel?.readyState === "open") {
                try { channel.send(buf); } catch {}
            }
        }
    }

    removePeer(remoteId) {
        const entry = this.peers.get(remoteId);
        if (!entry) return;
        entry.closed = true;
        this.clearEntryTimers(entry);
        entry.pc.oniceconnectionstatechange = null;
        entry.pc.onconnectionstatechange = null;
        entry.pc.ontrack = null;
        entry.pc.onicecandidate = null;
        try { entry.pc.close(); } catch {}
        this.peers.delete(remoteId);
        this.onPeerState?.(remoteId, "closed");
    }

    closeAll() {
        for (const id of [...this.peers.keys()]) this.removePeer(id);
    }
}
