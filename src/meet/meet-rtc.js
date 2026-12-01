import { getAdaptiveVideoPreset } from "./meet-utils.js";

const FALLBACK_ICE_SERVERS = [
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
];

export class MeetRtcMesh {
    constructor({ sendSignal, getLocalTracks, onRemoteStream, onPeerConnectionState }) {
        this.sendSignal = sendSignal;
        this.getLocalTracks = getLocalTracks;
        this.onRemoteStream = onRemoteStream;
        this.onPeerConnectionState = onPeerConnectionState;
        this.selfId = "";
        this.iceServers = FALLBACK_ICE_SERVERS;
        this.peers = new Map();
    }

    async loadIceConfig() {
        try {
            const res = await fetch("/api/meet/ice", { cache: "no-store" });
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

    ensurePeer(remoteId) {
        if (this.peers.has(remoteId)) return this.peers.get(remoteId);
        const pc = new RTCPeerConnection({ iceServers: this.iceServers });
        const remoteStream = new MediaStream();
        const entry = {
            id: remoteId,
            pc,
            remoteStream,
            polite: this.selfId < remoteId,
            makingOffer: false,
            ignoreOffer: false,
            isSettingRemoteAnswerPending: false,
            pendingIce: [],
            audioSender: null,
            videoSender: null
        };

        const tracks = this.getLocalTracks();
        if (tracks.audioTrack) {
            entry.audioSender = pc.addTrack(tracks.audioTrack, tracks.audioStream || new MediaStream([tracks.audioTrack]));
        }
        if (tracks.videoTrack) {
            entry.videoSender = pc.addTrack(tracks.videoTrack, tracks.videoStream || new MediaStream([tracks.videoTrack]));
        }

        pc.ontrack = (event) => {
            if (event.streams && event.streams[0]) {
                for (const track of event.streams[0].getTracks()) {
                    if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
                        remoteStream.addTrack(track);
                    }
                }
            } else if (event.track && !remoteStream.getTracks().some((t) => t.id === event.track.id)) {
                remoteStream.addTrack(event.track);
            }
            this.onRemoteStream?.(remoteId, remoteStream);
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
            try {
                entry.makingOffer = true;
                await pc.setLocalDescription();
                if (pc.localDescription) {
                    this.sendSignal({
                        type: "offer",
                        to: remoteId,
                        sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
                    });
                }
            } catch {
                // ignore transient negotiation errors
            } finally {
                entry.makingOffer = false;
            }
        };

        pc.oniceconnectionstatechange = () => {
            this.onPeerConnectionState?.(remoteId, pc.iceConnectionState);
            if (pc.iceConnectionState === "failed" && typeof pc.restartIce === "function") {
                pc.restartIce();
            }
        };

        this.peers.set(remoteId, entry);
        this.applyAdaptiveBitrate();
        return entry;
    }

    async initiatePeer(remoteId) {
        const entry = this.ensurePeer(remoteId);
        if (entry.pc.getSenders().length === 0) {
            try {
                entry.pc.addTransceiver("audio", { direction: "recvonly" });
                entry.pc.addTransceiver("video", { direction: "recvonly" });
            } catch {
                // ignore if transceiver unavailable
            }
        }
    }

    async handleOfferOrAnswer(remoteId, sdp) {
        const entry = this.ensurePeer(remoteId);
        const pc = entry.pc;
        const description = new RTCSessionDescription(sdp);
        const readyForOffer = !entry.makingOffer && (pc.signalingState === "stable" || entry.isSettingRemoteAnswerPending);
        const offerCollision = description.type === "offer" && !readyForOffer;

        entry.ignoreOffer = !entry.polite && offerCollision;
        if (entry.ignoreOffer) return;

        try {
            entry.isSettingRemoteAnswerPending = description.type === "answer";
            await pc.setRemoteDescription(description);
            entry.isSettingRemoteAnswerPending = false;

            while (entry.pendingIce.length > 0) {
                const candidate = entry.pendingIce.shift();
                await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
            }

            if (description.type === "offer") {
                await pc.setLocalDescription();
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
        const entry = this.ensurePeer(remoteId);
        if (!entry.pc.remoteDescription) {
            entry.pendingIce.push(candidate);
            return;
        }
        try {
            await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
            if (!entry.ignoreOffer) {
                // ignore stale candidate
            }
        }
    }

    async replaceVideoTrack(newTrack, stream) {
        for (const entry of this.peers.values()) {
            const videoSender = entry.videoSender || entry.pc.getSenders().find((s) => s.track?.kind === "video");
            if (videoSender) {
                entry.videoSender = videoSender;
                await videoSender.replaceTrack(newTrack || null).catch(() => {});
            } else if (newTrack) {
                entry.videoSender = entry.pc.addTrack(newTrack, stream || new MediaStream([newTrack]));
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
                entry.audioSender = entry.pc.addTrack(newTrack, stream || new MediaStream([newTrack]));
            }
        }
    }

    applyAdaptiveBitrate() {
        const total = this.peers.size + 1;
        const preset = getAdaptiveVideoPreset(total);
        for (const entry of this.peers.values()) {
            const sender = entry.videoSender || entry.pc.getSenders().find((s) => s.track?.kind === "video");
            if (!sender || typeof sender.getParameters !== "function") continue;
            try {
                const params = sender.getParameters();
                if (!params.encodings || params.encodings.length === 0) params.encodings = [{}];
                params.encodings[0].maxBitrate = preset.maxBitrate;
                sender.setParameters(params).catch(() => {});
            } catch {
                // ignore unsupported browser parameter updates
            }
        }
    }

    removePeer(remoteId) {
        const entry = this.peers.get(remoteId);
        if (!entry) return;
        try {
            entry.pc.close();
        } catch {
            // ignore
        }
        this.peers.delete(remoteId);
        this.applyAdaptiveBitrate();
    }

    closeAll() {
        for (const id of [...this.peers.keys()]) {
            this.removePeer(id);
        }
    }
}
