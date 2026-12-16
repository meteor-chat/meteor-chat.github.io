const FALLBACK_ICE_SERVERS = [
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:stun.l.google.com:19302" }
];

const SFU_CHUNK_SIZE = 16384;

function bytesToBase64(buf) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
    }
    return globalThis.btoa(bin);
}

function base64ToArrayBuffer(b64) {
    const bin = globalThis.atob(String(b64 || ""));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
        out[i] = bin.charCodeAt(i);
    }
    return out.buffer;
}

export class MeetSfuClient {
    constructor({
        sendSignal,
        getLocalTracks,
        onRemoteStream,
        onPeerConnectionState,
        onNetworkStats,
        onDataChannelOpen,
        onBoardSyncJson,
        onBoardEphemeralBinary,
        onBoardFileBinary,
        fetchImpl = (...args) => globalThis.fetch(...args)
    }) {
        this.mode = "sfu";
        this.sendSignal = sendSignal;
        this.getLocalTracks = getLocalTracks;
        this.onRemoteStream = onRemoteStream;
        this.onPeerConnectionState = onPeerConnectionState;
        this.onNetworkStats = onNetworkStats;
        this.onDataChannelOpen = onDataChannelOpen;
        this.onBoardSyncJson = onBoardSyncJson;
        this.onBoardEphemeralBinary = onBoardEphemeralBinary;
        this.onBoardFileBinary = onBoardFileBinary;
        this.fetchImpl = fetchImpl;

        this.selfId = "";
        this.sessionId = "";
        this.pc = null;
        this.iceServers = FALLBACK_ICE_SERVERS;
        this.turnConfigured = false;
        this.sfuEnabled = false;
        this.stageMode = true;
        this.maxParticipants = 50;
        this.maxCameras = 6;
        this.dataSaver = false;
        this.screenShareActive = false;

        this.peers = new Map();
        this.midMap = new Map();
        this.localAudioSender = null;
        this.localVideoSender = null;
        this.localAudioMid = "";
        this.localVideoMid = "";
        this.opQueue = Promise.resolve();
    }

    enqueueOp(fn) {
        this.opQueue = this.opQueue.then(fn, fn).catch(() => {});
        return this.opQueue;
    }

    async loadIceConfig() {
        try {
            const res = await this.fetchImpl("/api/meet/ice?mode=stage", { cache: "no-store" });
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
                    this.iceServers = data.iceServers;
                }
                this.turnConfigured = Boolean(data.turnConfigured);
                this.sfuEnabled = Boolean(data.sfuEnabled);
                this.stageMode = Boolean(data.stageMode);
                if (typeof data.maxParticipants === "number") {
                    this.maxParticipants = data.maxParticipants;
                }
                if (typeof data.maxCameras === "number") {
                    this.maxCameras = data.maxCameras;
                }
                return data;
            }
        } catch {
            this.iceServers = FALLBACK_ICE_SERVERS;
            this.turnConfigured = false;
        }
        return { iceServers: this.iceServers, turnConfigured: this.turnConfigured, sfuEnabled: false, stageMode: true, maxParticipants: 25, maxCameras: 6 };
    }

    setSelfId(id) {
        this.selfId = id;
    }

    setDataSaver(enabled) {
        this.dataSaver = Boolean(enabled);
    }

    setScreenShareActive(active) {
        this.screenShareActive = Boolean(active);
    }

    async sfuPost(path, body = {}) {
        const res = await this.fetchImpl(`/api/meet/sfu/${path}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
        if (!res.ok) throw new Error(`SFU ${path} failed: ${res.status}`);
        return await res.json();
    }

    async sfuPut(path, body = {}) {
        const res = await this.fetchImpl(`/api/meet/sfu/${path}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
        if (!res.ok) throw new Error(`SFU ${path} failed: ${res.status}`);
        return await res.json();
    }

    ensurePeerConnection() {
        if (this.pc) return this.pc;
        const pc = new RTCPeerConnection({
            iceServers: this.iceServers,
            bundlePolicy: "max-bundle"
        });
        pc.ontrack = (event) => {
            const mid = event.transceiver?.mid || "";
            const info = this.midMap.get(mid);
            if (!info || !event.track) return;
            let entry = this.peers.get(info.peerId);
            if (!entry) {
                entry = {
                    id: info.peerId,
                    audioMid: "",
                    videoMid: "",
                    audioTrackName: "",
                    videoTrackName: "",
                    audioStream: new MediaStream(),
                    videoStream: new MediaStream()
                };
                this.peers.set(info.peerId, entry);
            }
            const target = info.kind === "audio" ? entry.audioStream : entry.videoStream;
            for (const old of target.getTracks()) {
                if (old.id !== event.track.id) target.removeTrack(old);
            }
            target.addTrack(event.track);
            const emit = () => {
                this.onRemoteStream?.(info.peerId, {
                    audioStream: entry.audioStream,
                    videoStream: entry.videoStream
                });
            };
            event.track.onunmute = emit;
            event.track.onended = emit;
            emit();
        };

        pc.oniceconnectionstatechange = () => {
            const st = pc.iceConnectionState;
            for (const id of this.peers.keys()) {
                this.onPeerConnectionState?.(id, st);
            }
        };

        this.pc = pc;
        return pc;
    }

    async connectSession() {
        return this.enqueueOp(async () => {
            this.ensurePeerConnection();
            const created = await this.sfuPost("sessions/new", {});
            this.sessionId = created.sessionId || "";
            if (!this.sessionId) return;
            await this.publishLocalTracksInternal();
        });
    }

    async publishLocalTracksInternal() {
        if (!this.sessionId || !this.selfId) return;
        const pc = this.ensurePeerConnection();
        const tracks = this.getLocalTracks() || {};
        const reqTracks = [];

        if (tracks.audioTrack && !this.localAudioSender) {
            const tr = pc.addTransceiver(tracks.audioTrack, { direction: "sendonly" });
            this.localAudioSender = tr.sender;
        }
        if (tracks.videoTrack && !this.localVideoSender) {
            const tr = pc.addTransceiver(tracks.videoTrack, { direction: "sendonly" });
            this.localVideoSender = tr.sender;
        }

        if (!this.localAudioSender && !this.localVideoSender) return;

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const transceivers = pc.getTransceivers();
        let publishedAudioName = "";
        let publishedVideoName = "";

        for (const tr of transceivers) {
            if (tr.sender === this.localAudioSender && tr.mid) {
                publishedAudioName = `audio-${this.selfId}`;
                this.localAudioMid = tr.mid;
                reqTracks.push({ location: "local", mid: tr.mid, trackName: publishedAudioName });
            } else if (tr.sender === this.localVideoSender && tr.mid) {
                publishedVideoName = `video-${this.selfId}`;
                this.localVideoMid = tr.mid;
                reqTracks.push({ location: "local", mid: tr.mid, trackName: publishedVideoName });
            }
        }

        if (reqTracks.length === 0) return;

        const res = await this.sfuPost(`sessions/${encodeURIComponent(this.sessionId)}/tracks/new`, {
            sessionDescription: { type: pc.localDescription.type, sdp: pc.localDescription.sdp },
            tracks: reqTracks
        });
        if (res.sessionDescription) {
            await pc.setRemoteDescription(new RTCSessionDescription(res.sessionDescription));
        }

        this.sendSignal({
            type: "sfu-publish",
            sfuSessionId: this.sessionId,
            tracks: {
                audio: publishedAudioName,
                video: publishedVideoName
            }
        });
    }

    syncSubscriptions({ visibleVideoPeerIds = new Set(), peers = new Map() } = {}) {
        return this.enqueueOp(async () => {
            if (!this.sessionId) return;
            const pc = this.ensurePeerConnection();
            const toAdd = [];
            const toClose = [];

            for (const [peerId, peerMeta] of peers.entries()) {
                if (peerId === this.selfId) continue;
                let entry = this.peers.get(peerId);
                if (!entry) {
                    entry = {
                        id: peerId,
                        audioMid: "",
                        videoMid: "",
                        audioTrackName: "",
                        videoTrackName: "",
                        audioStream: new MediaStream(),
                        videoStream: new MediaStream()
                    };
                    this.peers.set(peerId, entry);
                }

                const remoteSess = peerMeta?.sfuSessionId || "";
                const remoteTracks = peerMeta?.sfuTracks || {};

                if (remoteSess && remoteTracks.audio && !entry.audioTrackName) {
                    entry.audioTrackName = remoteTracks.audio;
                    toAdd.push({
                        peerId,
                        kind: "audio",
                        entry,
                        spec: { location: "remote", sessionId: remoteSess, trackName: remoteTracks.audio }
                    });
                }

                const wantsVideo = Boolean(remoteSess && remoteTracks.video && visibleVideoPeerIds.has(peerId));
                if (wantsVideo && !entry.videoTrackName) {
                    entry.videoTrackName = remoteTracks.video;
                    toAdd.push({
                        peerId,
                        kind: "video",
                        entry,
                        spec: { location: "remote", sessionId: remoteSess, trackName: remoteTracks.video }
                    });
                } else if (!wantsVideo && entry.videoMid) {
                    toClose.push({ mid: entry.videoMid, peerId, entry });
                }
            }

            if (toAdd.length > 0) {
                const res = await this.sfuPost(`sessions/${encodeURIComponent(this.sessionId)}/tracks/new`, {
                    tracks: toAdd.map((item) => item.spec)
                });
                const tracksMeta = Array.isArray(res.tracks) ? res.tracks : [];
                tracksMeta.forEach((tr, idx) => {
                    const item = toAdd[idx];
                    if (item && tr?.mid) {
                        this.midMap.set(tr.mid, { peerId: item.peerId, kind: item.kind });
                        if (item.kind === "audio") item.entry.audioMid = tr.mid;
                        else item.entry.videoMid = tr.mid;
                    }
                });
                if (res.requiresImmediateRenegotiation && res.sessionDescription) {
                    await pc.setRemoteDescription(new RTCSessionDescription(res.sessionDescription));
                    const answer = await pc.createAnswer();
                    await pc.setLocalDescription(answer);
                    await this.sfuPut(`sessions/${encodeURIComponent(this.sessionId)}/renegotiate`, {
                        sessionDescription: { type: "answer", sdp: pc.localDescription.sdp }
                    });
                }
                for (const item of toAdd) {
                    this.onDataChannelOpen?.(item.peerId);
                }
            }

            if (toClose.length > 0) {
                for (const item of toClose) {
                    this.midMap.delete(item.mid);
                    item.entry.videoMid = "";
                    item.entry.videoTrackName = "";
                    for (const t of item.entry.videoStream.getTracks()) {
                        item.entry.videoStream.removeTrack(t);
                    }
                    const tr = pc.getTransceivers?.().find((x) => x.mid === item.mid);
                    if (tr && typeof tr.stop === "function") {
                        try { tr.stop(); } catch {}
                    }
                }
                await this.sfuPut(`sessions/${encodeURIComponent(this.sessionId)}/tracks/close`, {
                    tracks: toClose.map((item) => ({ mid: item.mid })),
                    force: true
                });
            }
        });
    }

    async replaceVideoTrack(newTrack) {
        return this.enqueueOp(async () => {
            if (this.localVideoSender) {
                await this.localVideoSender.replaceTrack(newTrack || null).catch(() => {});
            } else if (newTrack && this.sessionId) {
                await this.publishLocalTracksInternal();
            }
        });
    }

    async replaceAudioTrack(newTrack) {
        return this.enqueueOp(async () => {
            if (this.localAudioSender) {
                await this.localAudioSender.replaceTrack(newTrack || null).catch(() => {});
            } else if (newTrack && this.sessionId) {
                await this.publishLocalTracksInternal();
            }
        });
    }

    async restartUnhealthyPeers() {}

    async reconnectPeer() {}

    sendBoardSync(peerId, obj) {
        return this.sendSignal({ type: "board-relay", to: peerId, channel: "sync", payload: obj });
    }

    broadcastBoardSync(obj) {
        return this.sendSignal({ type: "board-relay", channel: "sync", payload: obj });
    }

    broadcastBoardEphemeral(buf) {
        return this.sendSignal({ type: "board-relay", channel: "ephemeral", payload: bytesToBase64(buf) });
    }

    async streamBoardFile(peerId, bytes, encodeChunkFn, isCancelled = () => false) {
        const totalChunks = Math.max(1, Math.ceil(bytes.byteLength / SFU_CHUNK_SIZE));
        for (let i = 0; i < totalChunks; i++) {
            if (isCancelled()) return false;
            const start = i * SFU_CHUNK_SIZE;
            const end = Math.min(bytes.byteLength, start + SFU_CHUNK_SIZE);
            const slice = bytes.subarray(start, end);
            const chunkBuf = encodeChunkFn(i, totalChunks, slice);
            this.sendSignal({
                type: "board-relay",
                to: peerId,
                channel: "files",
                payload: bytesToBase64(chunkBuf)
            });
        }
        return true;
    }

    handleBoardRelay(msg) {
        if (!msg || msg.type !== "board-relay") return;
        const from = msg.from || "";
        if (msg.channel === "sync") {
            this.onBoardSyncJson?.(from, msg.payload);
        } else if (msg.channel === "ephemeral") {
            this.onBoardEphemeralBinary?.(from, base64ToArrayBuffer(msg.payload));
        } else if (msg.channel === "files") {
            this.onBoardFileBinary?.(from, base64ToArrayBuffer(msg.payload));
        }
    }

    removePeer(remoteId) {
        const entry = this.peers.get(remoteId);
        if (!entry) return;
        if (entry.audioMid) this.midMap.delete(entry.audioMid);
        if (entry.videoMid) this.midMap.delete(entry.videoMid);
        this.peers.delete(remoteId);
    }

    closeAll() {
        this.peers.clear();
        this.midMap.clear();
        this.localAudioSender = null;
        this.localVideoSender = null;
        this.localAudioMid = "";
        this.localVideoMid = "";
        this.sessionId = "";
        if (this.pc) {
            try { this.pc.close(); } catch {}
            this.pc = null;
        }
    }
}
