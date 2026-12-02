import { getAdaptiveChunkSize } from "./drop-utils.js";

const FALLBACK_ICE_SERVERS = [
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
];

const DISCONNECT_RESTART_MS = 3000;
const ICE_WATCHDOG_MS = 9000;

export class DropRtcMesh {
    constructor({ sendSignal, onChannelState, onJsonMessage, onBinaryMessage }) {
        this.sendSignal = sendSignal;
        this.onChannelState = onChannelState;
        this.onJsonMessage = onJsonMessage;
        this.onBinaryMessage = onBinaryMessage;
        this.selfId = "";
        this.iceServers = FALLBACK_ICE_SERVERS;
        this.turnConfigured = false;
        this.peers = new Map();
    }

    async loadIceConfig() {
        try {
            const res = await fetch("/api/drop/ice", { cache: "no-store" });
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
                    this.iceServers = data.iceServers;
                }
                this.turnConfigured = Boolean(data.turnConfigured);
            }
        } catch {
            this.iceServers = FALLBACK_ICE_SERVERS;
            this.turnConfigured = false;
        }
    }

    setSelfId(id) {
        this.selfId = id;
    }

    clearTimers(entry) {
        if (entry.watchdogTimer) {
            clearTimeout(entry.watchdogTimer);
            entry.watchdogTimer = null;
        }
        if (entry.disconnectTimer) {
            clearTimeout(entry.disconnectTimer);
            entry.disconnectTimer = null;
        }
    }

    armWatchdog(entry) {
        this.clearTimers(entry);
        entry.watchdogTimer = setTimeout(() => {
            if (!this.peers.has(entry.id)) return;
            const st = entry.pc.iceConnectionState;
            if (st === "connected" || st === "completed") return;
            if (!entry.restartedOnce) {
                entry.restartedOnce = true;
                entry.initiated = true;
                this.sendOffer(entry, true);
            } else {
                this.onChannelState?.(entry.id, "failed");
            }
        }, ICE_WATCHDOG_MS);
    }

    attachChannel(entry, channel) {
        entry.channel = channel;
        try {
            channel.binaryType = "arraybuffer";
        } catch {}

        channel.onopen = () => {
            if (entry.channel !== channel) return;
            this.clearTimers(entry);
            this.onChannelState?.(entry.id, "open");
        };

        channel.onclose = () => {
            if (entry.channel !== channel) return;
            this.onChannelState?.(entry.id, "closed");
        };

        channel.onerror = () => {
            if (entry.channel !== channel) return;
            this.onChannelState?.(entry.id, "failed");
        };

        channel.onmessage = (event) => {
            if (entry.channel !== channel) return;
            if (typeof event.data === "string") {
                try {
                    const parsed = JSON.parse(event.data);
                    this.onJsonMessage?.(entry.id, parsed);
                } catch {}
            } else if (event.data instanceof ArrayBuffer) {
                this.onBinaryMessage?.(entry.id, event.data);
            } else if (event.data && typeof event.data.arrayBuffer === "function") {
                event.data.arrayBuffer().then((buf) => {
                    this.onBinaryMessage?.(entry.id, buf);
                }).catch(() => {});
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
            initiated: shouldInitiate,
            restartedOnce: false,
            makingOffer: false,
            ignoreOffer: false,
            isSettingRemoteAnswerPending: false,
            pendingIce: [],
            watchdogTimer: null,
            disconnectTimer: null
        };

        if (shouldInitiate) {
            const dc = pc.createDataChannel("meteor-drop", { ordered: true });
            this.attachChannel(entry, dc);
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

        pc.oniceconnectionstatechange = () => {
            const st = pc.iceConnectionState;
            if (st === "connected" || st === "completed") {
                this.clearTimers(entry);
                entry.restartedOnce = false;
                if (entry.channel?.readyState === "open") {
                    this.onChannelState?.(remoteId, "open");
                }
            } else if (st === "disconnected") {
                this.onChannelState?.(remoteId, "reconnecting");
                if (entry.disconnectTimer) clearTimeout(entry.disconnectTimer);
                entry.disconnectTimer = setTimeout(() => {
                    if (!this.peers.has(remoteId)) return;
                    const cur = pc.iceConnectionState;
                    if (cur !== "connected" && cur !== "completed") {
                        entry.initiated = true;
                        this.sendOffer(entry, true);
                    }
                }, DISCONNECT_RESTART_MS);
            } else if (st === "failed") {
                this.onChannelState?.(remoteId, "failed");
                entry.initiated = true;
                this.sendOffer(entry, true);
            }
        };

        this.peers.set(remoteId, entry);
        this.onChannelState?.(remoteId, "connecting");
        this.armWatchdog(entry);
        return entry;
    }

    async sendOffer(entry, iceRestart = false) {
        if (entry.makingOffer) return;
        const pc = entry.pc;
        try {
            entry.makingOffer = true;
            const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
            if (pc.signalingState !== "stable" && !iceRestart) return;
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

    async initiatePeer(remoteId, forceIceRestart = false) {
        const existed = this.peers.has(remoteId);
        const entry = this.ensurePeer(remoteId, true);
        entry.initiated = true;
        if (!entry.channel) {
            const dc = entry.pc.createDataChannel("meteor-drop", { ordered: true });
            this.attachChannel(entry, dc);
        }
        const st = entry.pc.iceConnectionState;
        const restart = forceIceRestart || (existed && st !== "connected" && st !== "completed");
        await this.sendOffer(entry, restart);
    }

    async reconnectPeer(remoteId) {
        this.removePeer(remoteId);
        await this.initiatePeer(remoteId, false);
    }

    async restartUnhealthyPeers() {
        for (const entry of this.peers.values()) {
            const st = entry.pc.iceConnectionState;
            if (st !== "connected" && st !== "completed") {
                entry.initiated = true;
                await this.sendOffer(entry, true);
            }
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
            entry.initiated = true;

            while (entry.pendingIce.length > 0) {
                const candidate = entry.pendingIce.shift();
                await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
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

    getChannel(remoteId) {
        return this.peers.get(remoteId)?.channel || null;
    }

    isReady(remoteId) {
        return this.peers.get(remoteId)?.channel?.readyState === "open";
    }

    getChunkSize(remoteId) {
        const pc = this.peers.get(remoteId)?.pc;
        return getAdaptiveChunkSize(pc?.sctp?.maxMessageSize);
    }

    sendJson(remoteId, payload) {
        const ch = this.getChannel(remoteId);
        if (!ch || ch.readyState !== "open") return false;
        try {
            ch.send(JSON.stringify(payload));
            return true;
        } catch {
            return false;
        }
    }

    removePeer(remoteId) {
        const entry = this.peers.get(remoteId);
        if (!entry) return;
        this.clearTimers(entry);
        try {
            entry.channel?.close();
        } catch {}
        try {
            entry.pc.close();
        } catch {}
        this.peers.delete(remoteId);
    }

    closeAll() {
        for (const id of [...this.peers.keys()]) {
            this.removePeer(id);
        }
    }
}
