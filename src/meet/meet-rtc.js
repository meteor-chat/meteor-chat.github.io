import { getAdaptiveVideoPreset } from "./meet-utils.js";

const FALLBACK_ICE_SERVERS = [
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:openrelay.metered.ca:80" },
    {
        urls: "turn:staticauth.openrelay.metered.ca:80",
        username: "openrelayproject",
        credential: "openrelayprojectsecret"
    },
    {
        urls: "turn:staticauth.openrelay.metered.ca:443",
        username: "openrelayproject",
        credential: "openrelayprojectsecret"
    },
    {
        urls: "turn:staticauth.openrelay.metered.ca:443?transport=tcp",
        username: "openrelayproject",
        credential: "openrelayprojectsecret"
    }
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

    ensurePeer(remoteId, shouldInitiate = false) {
        if (this.peers.has(remoteId)) return this.peers.get(remoteId);
        const pc = new RTCPeerConnection({
            iceServers: this.iceServers,
            iceCandidatePoolSize: 4
        });
        const remoteStream = new MediaStream();
        const entry = {
            id: remoteId,
            pc,
            remoteStream,
            polite: this.selfId < remoteId,
            initiated: shouldInitiate,
            makingOffer: false,
            ignoreOffer: false,
            isSettingRemoteAnswerPending: false,
            pendingIce: [],
            audioSender: null,
            videoSender: null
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
        }

        pc.ontrack = (event) => {
            const incoming = event.streams && event.streams[0]
                ? event.streams[0].getTracks()
                : (event.track ? [event.track] : []);
            let changed = false;
            for (const track of incoming) {
                const existingSameKind = remoteStream.getTracks().filter((t) => t.kind === track.kind && t.id !== track.id);
                for (const old of existingSameKind) {
                    if (old.readyState === "ended") {
                        remoteStream.removeTrack(old);
                        changed = true;
                    }
                }
                if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
                    remoteStream.addTrack(track);
                    changed = true;
                }
            }
            if (changed || remoteStream.getTracks().length > 0) {
                const snapshot = new MediaStream(remoteStream.getTracks());
                this.onRemoteStream?.(remoteId, snapshot);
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

        pc.onnegotiationneeded = async () => {
            if (!entry.initiated) return;
            await this.sendOffer(entry);
        };

        pc.oniceconnectionstatechange = () => {
            this.onPeerConnectionState?.(remoteId, pc.iceConnectionState);
            if (pc.iceConnectionState === "failed") {
                entry.initiated = true;
                this.sendOffer(entry, true);
            }
        };

        pc.onconnectionstatechange = () => {
            if (pc.connectionState === "connected") {
                this.onPeerConnectionState?.(remoteId, "connected");
            } else if (pc.connectionState === "failed") {
                this.onPeerConnectionState?.(remoteId, "failed");
            }
        };

        this.peers.set(remoteId, entry);
        this.applyAdaptiveBitrate();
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

    async initiatePeer(remoteId) {
        const entry = this.ensurePeer(remoteId, true);
        entry.initiated = true;
        await this.sendOffer(entry);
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
            } catch {}
        }
    }

    removePeer(remoteId) {
        const entry = this.peers.get(remoteId);
        if (!entry) return;
        try {
            entry.pc.close();
        } catch {}
        this.peers.delete(remoteId);
        this.applyAdaptiveBitrate();
    }

    closeAll() {
        for (const id of [...this.peers.keys()]) {
            this.removePeer(id);
        }
    }
}
