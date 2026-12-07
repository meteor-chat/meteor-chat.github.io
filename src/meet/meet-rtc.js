import {
    getNetworkQualityProfile,
    evaluateNetworkTier,
    tuneOpusSdp
} from "./meet-utils.js";

const FALLBACK_ICE_SERVERS = [
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
];

const ICE_WATCHDOG_MS = 9000;
const ICE_STALL_MS = 7000;
const DISCONNECT_RESTART_MS = 3000;
const DISCONNECT_REBUILD_MS = 6000;
const STATS_POLL_MS = 2500;
const LOW_WATER_BYTES = 65535;
const HIGH_WATER_BYTES = 262144;
export const BOARD_CHUNK_SIZE = 16384;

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
        let pollId = null;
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
        pollId = setInterval(() => {
            if (isCancelled()) done(new Error("cancelled"));
            else if (channel.readyState !== "open") done(new Error("channel-closed"));
            else if (channel.bufferedAmount <= LOW_WATER_BYTES) done(null);
        }, 40);
    });
}

function preferHardwareVideoCodecs(pc) {
    try {
        const Receiver = globalThis.RTCRtpReceiver;
        if (typeof Receiver?.getCapabilities !== "function") return;
        const caps = Receiver.getCapabilities("video");
        if (!caps || !Array.isArray(caps.codecs) || caps.codecs.length === 0) return;
        const rank = (mime) => {
            const m = String(mime || "").toLowerCase();
            if (m === "video/h264") return 0;
            if (m === "video/vp8") return 1;
            if (m === "video/vp9") return 2;
            if (m === "video/av1") return 3;
            return 4;
        };
        const ordered = [...caps.codecs].sort((a, b) => rank(a.mimeType) - rank(b.mimeType));
        for (const transceiver of pc.getTransceivers()) {
            const kind = transceiver.receiver?.track?.kind || transceiver.sender?.track?.kind;
            if (kind === "video" && typeof transceiver.setCodecPreferences === "function") {
                try {
                    transceiver.setCodecPreferences(ordered);
                } catch {}
            }
        }
    } catch {}
}

export class MeetRtcMesh {
    constructor({
        sendSignal,
        getLocalTracks,
        onRemoteStream,
        onPeerConnectionState,
        onNetworkStats,
        onDataChannelOpen,
        onBoardSyncJson,
        onBoardEphemeralBinary,
        onBoardFileBinary
    }) {
        this.sendSignal = sendSignal;
        this.getLocalTracks = getLocalTracks;
        this.onRemoteStream = onRemoteStream;
        this.onPeerConnectionState = onPeerConnectionState;
        this.onNetworkStats = onNetworkStats;
        this.onDataChannelOpen = onDataChannelOpen;
        this.onBoardSyncJson = onBoardSyncJson;
        this.onBoardEphemeralBinary = onBoardEphemeralBinary;
        this.onBoardFileBinary = onBoardFileBinary;
        this.selfId = "";
        this.iceServers = FALLBACK_ICE_SERVERS;
        this.turnConfigured = false;
        this.peers = new Map();
        this.dataSaver = false;
        this.screenShareActive = false;
        this.statsTimer = null;
    }

    async loadIceConfig() {
        try {
            const res = await fetch("/api/meet/ice", { cache: "no-store" });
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

    setDataSaver(enabled) {
        this.dataSaver = Boolean(enabled);
        for (const entry of this.peers.values()) {
            if (this.dataSaver) {
                entry.qualityTier = "ultralow";
            }
            this.applyPeerQuality(entry);
        }
        this.emitAggregateNetworkStats();
    }

    setScreenShareActive(active) {
        this.screenShareActive = Boolean(active);
        this.applyAdaptiveBitrate();
    }

    clearWatchdog(entry) {
        if (entry.watchdogTimer) {
            clearTimeout(entry.watchdogTimer);
            entry.watchdogTimer = null;
        }
    }

    clearDisconnectTimers(entry) {
        if (entry.disconnectTimer) {
            clearTimeout(entry.disconnectTimer);
            entry.disconnectTimer = null;
        }
        if (entry.rebuildTimer) {
            clearTimeout(entry.rebuildTimer);
            entry.rebuildTimer = null;
        }
    }

    armWatchdog(entry) {
        this.clearWatchdog(entry);
        entry.watchdogTimer = setTimeout(() => {
            const st = entry.pc.iceConnectionState;
            if (st === "connected" || st === "completed") return;
            if (!entry.restartedOnce) {
                entry.restartedOnce = true;
                entry.initiated = true;
                this.sendOffer(entry, true);
                entry.watchdogTimer = setTimeout(() => {
                    const st2 = entry.pc.iceConnectionState;
                    if (st2 !== "connected" && st2 !== "completed") {
                        this.onPeerConnectionState?.(entry.id, "stalled");
                    }
                }, ICE_STALL_MS);
            } else {
                this.onPeerConnectionState?.(entry.id, "stalled");
            }
        }, ICE_WATCHDOG_MS);
    }

    armFastRecovery(entry) {
        this.clearDisconnectTimers(entry);
        entry.disconnectTimer = setTimeout(() => {
            if (!this.peers.has(entry.id)) return;
            const st = entry.pc.iceConnectionState;
            if (st === "connected" || st === "completed") return;
            entry.initiated = true;
            this.sendOffer(entry, true);
            entry.rebuildTimer = setTimeout(() => {
                if (!this.peers.has(entry.id)) return;
                const st2 = entry.pc.iceConnectionState;
                if (st2 !== "connected" && st2 !== "completed") {
                    this.reconnectPeer(entry.id);
                }
            }, DISCONNECT_REBUILD_MS);
        }, DISCONNECT_RESTART_MS);
    }

    ensureStatsLoop() {
        if (this.statsTimer || this.peers.size === 0) return;
        this.statsTimer = setInterval(() => {
            this.pollNetworkStats();
        }, STATS_POLL_MS);
    }

    stopStatsLoopIfIdle() {
        if (this.peers.size === 0 && this.statsTimer) {
            clearInterval(this.statsTimer);
            this.statsTimer = null;
        }
    }

    async pollNetworkStats() {
        if (this.peers.size === 0) {
            this.stopStatsLoopIfIdle();
            return;
        }
        for (const entry of this.peers.values()) {
            const pc = entry.pc;
            if (!pc || typeof pc.getStats !== "function") continue;
            if (pc.iceConnectionState !== "connected" && pc.iceConnectionState !== "completed") continue;
            try {
                const report = await pc.getStats();
                let rttMs = null;
                let packetsLost = 0;
                let packetsSent = 0;
                let qualityLimitationReason = "none";

                report.forEach((stat) => {
                    if (stat.type === "candidate-pair" && (stat.nominated || stat.state === "succeeded")) {
                        if (typeof stat.currentRoundTripTime === "number") {
                            rttMs = Math.round(stat.currentRoundTripTime * 1000);
                        }
                    } else if (stat.type === "remote-inbound-rtp" && stat.kind === "video") {
                        if (typeof stat.roundTripTime === "number" && rttMs === null) {
                            rttMs = Math.round(stat.roundTripTime * 1000);
                        }
                        if (typeof stat.packetsLost === "number") {
                            packetsLost = stat.packetsLost;
                        }
                    } else if (stat.type === "outbound-rtp" && stat.kind === "video") {
                        if (typeof stat.packetsSent === "number") {
                            packetsSent = stat.packetsSent;
                        }
                        if (typeof stat.qualityLimitationReason === "string") {
                            qualityLimitationReason = stat.qualityLimitationReason;
                        }
                    }
                });

                const deltaSent = Math.max(0, packetsSent - entry.lastPacketsSent);
                const deltaLost = Math.max(0, packetsLost - entry.lastPacketsLost);
                entry.lastPacketsSent = packetsSent;
                entry.lastPacketsLost = packetsLost;
                const total = deltaSent + deltaLost;
                const lossPct = total > 0 ? Math.min(100, (deltaLost / total) * 100) : 0;

                entry.lastRttMs = rttMs ?? entry.lastRttMs;
                entry.lastLossPct = Math.round(lossPct * 10) / 10;

                if (this.dataSaver) {
                    if (entry.qualityTier !== "ultralow") {
                        entry.qualityTier = "ultralow";
                        this.applyPeerQuality(entry);
                    }
                } else {
                    const next = evaluateNetworkTier(
                        entry.qualityTier,
                        { rttMs: entry.lastRttMs || 0, lossPct, qualityLimitationReason },
                        { badStreak: entry.badStreak, goodStreak: entry.goodStreak }
                    );
                    entry.badStreak = next.badStreak;
                    entry.goodStreak = next.goodStreak;
                    if (next.tier !== entry.qualityTier) {
                        entry.qualityTier = next.tier;
                        this.applyPeerQuality(entry);
                    }
                }
            } catch {}
        }
        this.emitAggregateNetworkStats();
    }

    emitAggregateNetworkStats() {
        if (typeof this.onNetworkStats !== "function") return;
        const connected = [...this.peers.values()].filter(
            (e) => e.pc.iceConnectionState === "connected" || e.pc.iceConnectionState === "completed"
        );
        if (connected.length === 0) {
            this.onNetworkStats({ tier: this.dataSaver ? "ultralow" : "idle", rttMs: null, lossPct: 0, dataSaver: this.dataSaver });
            return;
        }
        const order = ["ultralow", "low", "medium", "high"];
        let worstIdx = order.length - 1;
        let maxRtt = 0;
        let maxLoss = 0;
        for (const e of connected) {
            const idx = order.indexOf(e.qualityTier);
            if (idx >= 0 && idx < worstIdx) worstIdx = idx;
            if (typeof e.lastRttMs === "number" && e.lastRttMs > maxRtt) maxRtt = e.lastRttMs;
            if (typeof e.lastLossPct === "number" && e.lastLossPct > maxLoss) maxLoss = e.lastLossPct;
        }
        this.onNetworkStats({
            tier: this.dataSaver ? "ultralow" : order[worstIdx],
            rttMs: maxRtt > 0 ? maxRtt : null,
            lossPct: maxLoss,
            dataSaver: this.dataSaver
        });
    }

    ensurePeer(remoteId, shouldInitiate = false) {
        if (this.peers.has(remoteId)) return this.peers.get(remoteId);
        const pc = new RTCPeerConnection({
            iceServers: this.iceServers,
            iceCandidatePoolSize: 6
        });
        const audioStream = new MediaStream();
        const videoStream = new MediaStream();
        const entry = {
            id: remoteId,
            pc,
            audioStream,
            videoStream,
            polite: this.selfId < remoteId,
            initiated: shouldInitiate,
            restartedOnce: false,
            watchdogTimer: null,
            disconnectTimer: null,
            rebuildTimer: null,
            makingOffer: false,
            ignoreOffer: false,
            isSettingRemoteAnswerPending: false,
            pendingIce: [],
            audioSender: null,
            videoSender: null,
            qualityTier: this.dataSaver ? "ultralow" : "high",
            badStreak: 0,
            goodStreak: 0,
            lastPacketsSent: 0,
            lastPacketsLost: 0,
            lastRttMs: null,
            lastLossPct: 0,
            channels: {},
            boardNotified: false
        };

        const tracks = this.getLocalTracks();
        const baseStream = new MediaStream();
        if (tracks.audioTrack) {
            baseStream.addTrack(tracks.audioTrack);
            entry.audioSender = pc.addTrack(tracks.audioTrack, baseStream);
        }
        if (tracks.videoTrack) {
            baseStream.addTrack(tracks.videoTrack);
            entry.videoSender = pc.addTrack(tracks.videoTrack, baseStream);
        }

        if (shouldInitiate) {
            if (!tracks.audioTrack) {
                try {
                    pc.addTransceiver("audio", { direction: "recvonly" });
                } catch {}
            }
            if (!tracks.videoTrack) {
                try {
                    pc.addTransceiver("video", { direction: "recvonly" });
                } catch {}
            }
            this.ensureBoardChannels(entry);
        }

        pc.ondatachannel = (event) => {
            if (event.channel) {
                this.attachDataChannel(entry, event.channel);
            }
        };

        preferHardwareVideoCodecs(pc);

        const emitStreams = () => {
            this.onRemoteStream?.(remoteId, {
                audioStream: entry.audioStream,
                videoStream: entry.videoStream
            });
        };

        pc.ontrack = (event) => {
            const incoming = event.streams && event.streams[0]
                ? event.streams[0].getTracks()
                : (event.track ? [event.track] : []);
            for (const track of incoming) {
                const target = track.kind === "audio" ? entry.audioStream : entry.videoStream;
                for (const old of target.getTracks()) {
                    if (old.id !== track.id && old.readyState === "ended") {
                        target.removeTrack(old);
                    }
                }
                if (!target.getTracks().some((t) => t.id === track.id)) {
                    target.addTrack(track);
                }
                track.onunmute = () => emitStreams();
                track.onended = () => emitStreams();
            }
            emitStreams();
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

        pc.onnegotiationneeded = async () => {
            if (!entry.initiated) return;
            await this.sendOffer(entry);
        };

        pc.oniceconnectionstatechange = () => {
            const st = pc.iceConnectionState;
            if (st === "connected" || st === "completed") {
                this.clearWatchdog(entry);
                this.clearDisconnectTimers(entry);
                entry.restartedOnce = false;
                this.applyPeerQuality(entry);
                this.onPeerConnectionState?.(remoteId, st);
                this.emitAggregateNetworkStats();
            } else if (st === "disconnected") {
                this.onPeerConnectionState?.(remoteId, "reconnecting");
                this.armFastRecovery(entry);
            } else if (st === "failed") {
                this.clearDisconnectTimers(entry);
                this.onPeerConnectionState?.(remoteId, "failed");
                entry.initiated = true;
                this.sendOffer(entry, true);
            } else {
                this.onPeerConnectionState?.(remoteId, st);
            }
        };

        pc.onconnectionstatechange = () => {
            if (pc.connectionState === "connected") {
                this.clearWatchdog(entry);
                this.clearDisconnectTimers(entry);
                this.onPeerConnectionState?.(remoteId, "connected");
            } else if (pc.connectionState === "failed") {
                this.onPeerConnectionState?.(remoteId, "failed");
            }
        };

        this.peers.set(remoteId, entry);
        this.armWatchdog(entry);
        this.applyAdaptiveBitrate();
        this.ensureStatsLoop();
        return entry;
    }

    async sendOffer(entry, iceRestart = false) {
        if (entry.makingOffer) return;
        const pc = entry.pc;
        try {
            entry.makingOffer = true;
            const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
            if (pc.signalingState !== "stable" && !iceRestart) return;
            const tunedOffer = { type: offer.type, sdp: tuneOpusSdp(offer.sdp) };
            try {
                await pc.setLocalDescription(tunedOffer);
            } catch {
                await pc.setLocalDescription(offer);
            }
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

    ensureBoardChannels(entry) {
        if (typeof entry?.pc?.createDataChannel !== "function") return;
        if (!entry.channels["board-sync"]) {
            this.attachDataChannel(entry, entry.pc.createDataChannel("board-sync", { ordered: true }));
        }
        if (!entry.channels["board-ephemeral"]) {
            this.attachDataChannel(entry, entry.pc.createDataChannel("board-ephemeral", { ordered: false, maxRetransmits: 0 }));
        }
        if (!entry.channels["board-files"]) {
            this.attachDataChannel(entry, entry.pc.createDataChannel("board-files", { ordered: true }));
        }
    }

    attachDataChannel(entry, channel) {
        const label = channel.label;
        entry.channels[label] = channel;
        try {
            channel.binaryType = "arraybuffer";
        } catch {}

        channel.onopen = () => {
            if (entry.channels["board-sync"]?.readyState === "open" && !entry.boardNotified) {
                entry.boardNotified = true;
                this.onDataChannelOpen?.(entry.id);
            }
        };

        channel.onclose = () => {
            if (label === "board-sync") {
                entry.boardNotified = false;
            }
        };

        channel.onmessage = (event) => {
            if (label === "board-sync" && typeof event.data === "string") {
                try {
                    this.onBoardSyncJson?.(entry.id, JSON.parse(event.data));
                } catch {}
            } else if (label === "board-ephemeral" && event.data instanceof ArrayBuffer) {
                this.onBoardEphemeralBinary?.(entry.id, event.data);
            } else if (label === "board-files" && event.data instanceof ArrayBuffer) {
                this.onBoardFileBinary?.(entry.id, event.data);
            } else if (label === "board-files" && event.data && typeof event.data.arrayBuffer === "function") {
                event.data.arrayBuffer().then((buf) => {
                    this.onBoardFileBinary?.(entry.id, buf);
                }).catch(() => {});
            }
        };
    }

    sendBoardSync(peerId, obj) {
        const ch = this.peers.get(peerId)?.channels?.["board-sync"];
        if (!ch || ch.readyState !== "open") return false;
        try {
            ch.send(JSON.stringify(obj));
            return true;
        } catch {
            return false;
        }
    }

    broadcastBoardSync(obj) {
        const raw = JSON.stringify(obj);
        for (const entry of this.peers.values()) {
            const ch = entry.channels?.["board-sync"];
            if (ch && ch.readyState === "open") {
                try { ch.send(raw); } catch {}
            }
        }
    }

    broadcastBoardEphemeral(buf) {
        for (const entry of this.peers.values()) {
            const ch = entry.channels?.["board-ephemeral"];
            if (ch && ch.readyState === "open") {
                try { ch.send(buf); } catch {}
            }
        }
    }

    async streamBoardFile(peerId, bytes, encodeChunkFn, isCancelled = () => false) {
        const ch = this.peers.get(peerId)?.channels?.["board-files"];
        if (!ch || ch.readyState !== "open") return false;
        const totalChunks = Math.max(1, Math.ceil(bytes.byteLength / BOARD_CHUNK_SIZE));
        for (let i = 0; i < totalChunks; i++) {
            if (isCancelled() || ch.readyState !== "open") return false;
            if (ch.bufferedAmount > HIGH_WATER_BYTES) {
                await waitForBufferDrain(ch, () => isCancelled() || ch.readyState !== "open");
            }
            const start = i * BOARD_CHUNK_SIZE;
            const end = Math.min(bytes.byteLength, start + BOARD_CHUNK_SIZE);
            const slice = bytes.subarray(start, end);
            ch.send(encodeChunkFn(i, totalChunks, slice));
        }
        return true;
    }

    async initiatePeer(remoteId, opts = {}) {
        const existed = this.peers.has(remoteId);
        const entry = this.ensurePeer(remoteId, true);
        this.ensureBoardChannels(entry);
        entry.initiated = true;
        const st = entry.pc.iceConnectionState;
        const shouldRestart = Boolean(opts.forceIceRestart) || (existed && st !== "connected" && st !== "completed");
        await this.sendOffer(entry, shouldRestart);
    }

    async reconnectPeer(remoteId) {
        this.removePeer(remoteId);
        this.onPeerConnectionState?.(remoteId, "checking");
        await this.initiatePeer(remoteId);
    }

    async restartUnhealthyPeers(forceAll = false) {
        for (const entry of this.peers.values()) {
            const st = entry.pc.iceConnectionState;
            if (forceAll || (st !== "connected" && st !== "completed")) {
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
                const tunedAnswer = { type: answer.type, sdp: tuneOpusSdp(answer.sdp) };
                try {
                    await pc.setLocalDescription(tunedAnswer);
                } catch {
                    await pc.setLocalDescription(answer);
                }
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

    async replaceVideoTrack(newTrack, stream) {
        for (const entry of this.peers.values()) {
            const videoSender = entry.videoSender || entry.pc.getSenders().find((s) => s.track?.kind === "video");
            if (videoSender) {
                entry.videoSender = videoSender;
                await videoSender.replaceTrack(newTrack || null).catch(() => {});
            } else if (newTrack) {
                entry.initiated = true;
                entry.videoSender = entry.pc.addTrack(newTrack, stream || new MediaStream([newTrack]));
                await this.sendOffer(entry);
            }
        }
        this.applyAdaptiveBitrate();
    }

    async replaceAudioTrack(newTrack, stream) {
        for (const entry of this.peers.values()) {
            const audioSender = entry.audioSender || entry.pc.getSenders().find((s) => s.track?.kind === "audio");
            if (audioSender) {
                entry.audioSender = audioSender;
                await audioSender.replaceTrack(newTrack || null).catch(() => {});
            } else if (newTrack) {
                entry.initiated = true;
                entry.audioSender = entry.pc.addTrack(newTrack, stream || new MediaStream([newTrack]));
                await this.sendOffer(entry);
            }
        }
        this.applyAdaptiveBitrate();
    }

    applyPeerQuality(entry) {
        const total = this.peers.size + 1;
        const tier = this.dataSaver ? "ultralow" : entry.qualityTier;
        const profile = getNetworkQualityProfile(tier, total, this.screenShareActive);

        const audioSender = entry.audioSender || entry.pc.getSenders().find((s) => s.track?.kind === "audio");
        if (audioSender && typeof audioSender.getParameters === "function") {
            try {
                const aParams = audioSender.getParameters();
                if (!aParams.encodings || aParams.encodings.length === 0) aParams.encodings = [{}];
                aParams.encodings[0].maxBitrate = profile.audioBitrate;
                aParams.encodings[0].priority = "high";
                aParams.encodings[0].networkPriority = "high";
                audioSender.setParameters(aParams).catch(() => {});
            } catch {}
        }

        const videoSender = entry.videoSender || entry.pc.getSenders().find((s) => s.track?.kind === "video");
        if (videoSender && typeof videoSender.getParameters === "function") {
            try {
                const vParams = videoSender.getParameters();
                if (!vParams.encodings || vParams.encodings.length === 0) vParams.encodings = [{}];
                vParams.encodings[0].maxBitrate = profile.maxBitrate;
                vParams.encodings[0].maxFramerate = profile.maxFramerate;
                vParams.encodings[0].scaleResolutionDownBy = profile.scaleResolutionDownBy;
                vParams.encodings[0].priority = profile.videoPriority;
                vParams.encodings[0].networkPriority = profile.videoPriority;
                vParams.degradationPreference = profile.degradationPreference;
                videoSender.setParameters(vParams).catch(() => {});
            } catch {}
        }
    }

    applyAdaptiveBitrate() {
        for (const entry of this.peers.values()) {
            this.applyPeerQuality(entry);
        }
    }

    removePeer(remoteId) {
        const entry = this.peers.get(remoteId);
        if (!entry) return;
        this.clearWatchdog(entry);
        this.clearDisconnectTimers(entry);
        try {
            entry.pc.close();
        } catch {}
        this.peers.delete(remoteId);
        this.applyAdaptiveBitrate();
        this.stopStatsLoopIfIdle();
        this.emitAggregateNetworkStats();
    }

    closeAll() {
        for (const id of [...this.peers.keys()]) {
            this.removePeer(id);
        }
        this.stopStatsLoopIfIdle();
    }
}
