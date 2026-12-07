export class FakeChannel {
    constructor(label, options = {}) {
        this.label = label;
        this.options = options;
        this.readyState = "connecting";
        this.sent = [];
        this.onopen = null;
        this.onclose = null;
        this.onmessage = null;
    }

    open() {
        this.readyState = "open";
        this.onopen?.();
    }

    close() {
        this.readyState = "closed";
        this.onclose?.();
    }

    send(data) {
        this.sent.push(data);
    }

    receive(data) {
        this.onmessage?.({ data });
    }
}

export class FakePeerConnection {
    static instances = [];

    static reset() {
        FakePeerConnection.instances = [];
    }

    constructor(config) {
        this.config = config;
        this.signalingState = "stable";
        this.iceConnectionState = "new";
        this.connectionState = "new";
        this.localDescription = null;
        this.remoteDescription = null;
        this.senders = [];
        this.channels = [];
        this.offerOptions = [];
        this.addedCandidates = [];
        this.closed = false;
        FakePeerConnection.instances.push(this);
    }

    getSenders() {
        return this.senders;
    }

    addTrack(track) {
        const sender = {
            track,
            replaced: [],
            async replaceTrack(next) {
                this.replaced.push(next);
                this.track = next;
            }
        };
        this.senders.push(sender);
        return sender;
    }

    createDataChannel(label, options) {
        const channel = new FakeChannel(label, options);
        this.channels.push(channel);
        return channel;
    }

    async createOffer(options) {
        this.offerOptions.push(options || null);
        return { type: "offer", sdp: `offer-${this.offerOptions.length}${options?.iceRestart ? "-restart" : ""}` };
    }

    async createAnswer() {
        return { type: "answer", sdp: "answer" };
    }

    async setLocalDescription(description) {
        if (description.type === "rollback") {
            this.signalingState = "stable";
            return;
        }
        this.localDescription = description;
        this.signalingState = description.type === "offer" ? "have-local-offer" : "stable";
    }

    async setRemoteDescription(description) {
        this.remoteDescription = description;
        this.signalingState = description.type === "offer" ? "have-remote-offer" : "stable";
    }

    async addIceCandidate(candidate) {
        this.addedCandidates.push(candidate);
    }

    close() {
        this.closed = true;
        this.connectionState = "closed";
    }

    setState({ ice = this.iceConnectionState, conn = this.connectionState }) {
        this.iceConnectionState = ice;
        this.connectionState = conn;
        this.oniceconnectionstatechange?.();
        this.onconnectionstatechange?.();
    }
}

export function fakeTrack(kind) {
    return { kind, id: `${kind}-track`, stop() {} };
}

export function fakeStream(kinds = ["video", "audio"]) {
    const tracks = kinds.map(fakeTrack);
    return {
        getTracks: () => tracks,
        getAudioTracks: () => tracks.filter((t) => t.kind === "audio"),
        getVideoTracks: () => tracks.filter((t) => t.kind === "video")
    };
}
