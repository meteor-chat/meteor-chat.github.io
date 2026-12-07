import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { ControlRtcPeer, mapPeerState } from "../src/control/control-rtc.js";
import { FakePeerConnection, fakeStream } from "./helpers/rtc-mocks.js";

function makeRtc(role) {
    const log = { signals: [], states: [], opens: [], closes: [], json: [], binary: [], streams: [] };
    const rtc = new ControlRtcPeer({
        role,
        sendSignal: (payload) => log.signals.push(payload),
        onPeerState: (id, state) => log.states.push([id, state]),
        onChannelOpen: (id) => log.opens.push(id),
        onChannelClose: (id) => log.closes.push(id),
        onJsonMessage: (id, msg) => log.json.push([id, msg]),
        onBinaryMessage: (id, buf) => log.binary.push([id, buf]),
        onRemoteStream: (id, stream, track) => log.streams.push([id, stream, track]),
        createPeerConnection: (config) => new FakePeerConnection(config)
    });
    rtc.setSelfId("self");
    return { rtc, log };
}

const flush = async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
};

const pcOf = (index = 0) => FakePeerConnection.instances[index];
const offers = (log) => log.signals.filter((s) => s.type === "offer");

describe("mapPeerState", () => {
    it("maps browser connection states to Control states", () => {
        expect(mapPeerState({ iceConnectionState: "new", connectionState: "new" })).toBe("connecting");
        expect(mapPeerState({ iceConnectionState: "checking", connectionState: "connecting" })).toBe("connecting");
        expect(mapPeerState({ iceConnectionState: "connected", connectionState: "connected" })).toBe("connected");
        expect(mapPeerState({ iceConnectionState: "connected", connectionState: "connecting" })).toBe("connecting");
        expect(mapPeerState({ iceConnectionState: "completed" })).toBe("connected");
        expect(mapPeerState({ iceConnectionState: "disconnected", connectionState: "disconnected" })).toBe("reconnecting");
        expect(mapPeerState({ iceConnectionState: "failed", connectionState: "failed" })).toBe("failed");
        expect(mapPeerState({ iceConnectionState: "closed", connectionState: "closed" })).toBe("closed");
    });
});

describe("ControlRtcPeer as the phone (offerer)", () => {
    beforeEach(() => {
        FakePeerConnection.reset();
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("creates a reliable hid channel and an unreliable move channel, then offers", async () => {
        const { rtc, log } = makeRtc("offerer");
        await rtc.initiatePeer("laptop");
        const labels = pcOf().channels.map((c) => [c.label, c.options]);
        expect(labels).toEqual([
            ["hid", { ordered: true }],
            ["move", { ordered: true, maxRetransmits: 0 }]
        ]);
        expect(offers(log)).toHaveLength(1);
        expect(offers(log)[0].to).toBe("laptop");
        expect(log.states[0]).toEqual(["laptop", "connecting"]);
    });

    it("does not offer again to a peer that is already connected", async () => {
        const { rtc, log } = makeRtc("offerer");
        await rtc.initiatePeer("laptop");
        pcOf().setState({ ice: "connected", conn: "connected" });
        await rtc.initiatePeer("laptop");
        await flush();
        expect(offers(log)).toHaveLength(1);
        expect(log.states.at(-1)).toEqual(["laptop", "connected"]);
    });

    it("restarts ICE after the connection stays disconnected for a few seconds", async () => {
        const { rtc, log } = makeRtc("offerer");
        await rtc.initiatePeer("laptop");
        pcOf().setState({ ice: "connected", conn: "connected" });
        pcOf().setState({ ice: "disconnected", conn: "disconnected" });
        expect(log.states.at(-1)).toEqual(["laptop", "reconnecting"]);
        vi.advanceTimersByTime(3100);
        await flush();
        expect(pcOf().offerOptions.at(-1)).toEqual({ iceRestart: true });
        expect(offers(log)).toHaveLength(2);
    });

    it("does not restart when the connection recovers by itself", async () => {
        const { rtc, log } = makeRtc("offerer");
        await rtc.initiatePeer("laptop");
        pcOf().setState({ ice: "connected", conn: "connected" });
        pcOf().setState({ ice: "disconnected", conn: "disconnected" });
        vi.advanceTimersByTime(1500);
        pcOf().setState({ ice: "connected", conn: "connected" });
        vi.advanceTimersByTime(10000);
        await flush();
        expect(offers(log)).toHaveLength(1);
        expect(log.states.at(-1)).toEqual(["laptop", "connected"]);
    });

    it("restarts ICE immediately on failure and gives up after four attempts", async () => {
        const { rtc, log } = makeRtc("offerer");
        await rtc.initiatePeer("laptop");
        for (let i = 0; i < 4; i++) {
            pcOf().setState({ ice: "failed", conn: "failed" });
            await flush();
            pcOf().signalingState = "stable";
            pcOf().setState({ ice: "checking", conn: "connecting" });
        }
        expect(pcOf().offerOptions.filter((o) => o?.iceRestart)).toHaveLength(4);
        pcOf().setState({ ice: "failed", conn: "failed" });
        await flush();
        expect(log.states.at(-1)).toEqual(["laptop", "failed"]);
        expect(pcOf().offerOptions.filter((o) => o?.iceRestart)).toHaveLength(4);
    });

    it("restarts ICE when the first connection takes too long", async () => {
        const { rtc } = makeRtc("offerer");
        await rtc.initiatePeer("laptop");
        vi.advanceTimersByTime(15100);
        await flush();
        expect(pcOf().offerOptions.at(-1)).toEqual({ iceRestart: true });
    });

    it("adds tracks to existing peers and renegotiates, but only swaps tracks afterwards", async () => {
        const { rtc, log } = makeRtc("offerer");
        await rtc.initiatePeer("laptop");
        pcOf().signalingState = "stable";
        rtc.setLocalStream(fakeStream());
        await flush();
        expect(pcOf().senders).toHaveLength(2);
        expect(offers(log)).toHaveLength(2);

        pcOf().signalingState = "stable";
        rtc.setLocalStream(fakeStream());
        await flush();
        expect(pcOf().senders).toHaveLength(2);
        expect(pcOf().senders[0].replaced).toHaveLength(1);
        expect(offers(log)).toHaveLength(2);
    });

    it("queues a renegotiation while an offer is waiting for its answer", async () => {
        const { rtc, log } = makeRtc("offerer");
        await rtc.initiatePeer("laptop");
        expect(pcOf().signalingState).toBe("have-local-offer");
        rtc.setLocalStream(fakeStream());
        await flush();
        expect(offers(log)).toHaveLength(1);
        await rtc.handleOfferOrAnswer("laptop", { type: "answer", sdp: "a" });
        await flush();
        expect(offers(log)).toHaveLength(2);
    });

    it("adds tracks before the first offer for a peer that joins later", async () => {
        const { rtc } = makeRtc("offerer");
        rtc.setLocalStream(fakeStream());
        await rtc.initiatePeer("obs");
        expect(pcOf().senders).toHaveLength(2);
    });

    it("sends mouse packets on the move channel and clicks on the reliable channel", async () => {
        const { rtc } = makeRtc("offerer");
        await rtc.initiatePeer("laptop");
        const [hid, move] = pcOf().channels;
        hid.open();
        move.open();
        rtc.sendHidBinary(new ArrayBuffer(6));
        rtc.sendHidJson({ type: "click", button: "left" });
        expect(move.sent).toHaveLength(1);
        expect(hid.sent).toEqual([JSON.stringify({ type: "click", button: "left" })]);
    });

    it("falls back to the reliable channel when the move channel is not open", async () => {
        const { rtc } = makeRtc("offerer");
        await rtc.initiatePeer("laptop");
        const [hid] = pcOf().channels;
        hid.open();
        rtc.sendHidBinary(new ArrayBuffer(6));
        expect(hid.sent).toHaveLength(1);
    });

    it("reports channel open and close for the reliable channel only", async () => {
        const { rtc, log } = makeRtc("offerer");
        await rtc.initiatePeer("laptop");
        const [hid, move] = pcOf().channels;
        move.open();
        expect(log.opens).toEqual([]);
        hid.open();
        expect(log.opens).toEqual(["laptop"]);
        hid.close();
        move.close();
        expect(log.closes).toEqual(["laptop"]);
    });

    it("closes peers that are missing from a fresh welcome", async () => {
        const { rtc, log } = makeRtc("offerer");
        await rtc.initiatePeer("old-laptop");
        await rtc.initiatePeer("obs");
        rtc.syncPeers(["obs"]);
        expect(pcOf(0).closed).toBe(true);
        expect(pcOf(1).closed).toBe(false);
        expect(log.states).toContainEqual(["old-laptop", "closed"]);
        expect(rtc.peers.has("old-laptop")).toBe(false);
    });

    it("never restarts a peer after it was removed", async () => {
        const { rtc, log } = makeRtc("offerer");
        await rtc.initiatePeer("laptop");
        pcOf().setState({ ice: "disconnected", conn: "disconnected" });
        rtc.removePeer("laptop");
        vi.advanceTimersByTime(60000);
        await flush();
        expect(offers(log)).toHaveLength(1);
    });

    it("restarts ICE for an existing peer that is not connected when the phone re-joins", async () => {
        const { rtc } = makeRtc("offerer");
        await rtc.initiatePeer("laptop");
        pcOf().signalingState = "stable";
        await rtc.initiatePeer("laptop");
        await flush();
        expect(pcOf().offerOptions.at(-1)).toEqual({ iceRestart: true });
    });
});

describe("ControlRtcPeer as the laptop (answerer)", () => {
    beforeEach(() => {
        FakePeerConnection.reset();
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("answers an offer and applies ICE candidates that arrived early", async () => {
        const { rtc, log } = makeRtc("answerer");
        await rtc.handleIceCandidate("phone", { candidate: "early" });
        expect(pcOf().addedCandidates).toEqual([]);
        await rtc.handleOfferOrAnswer("phone", { type: "offer", sdp: "o" });
        await flush();
        expect(pcOf().addedCandidates).toEqual([{ candidate: "early" }]);
        expect(log.signals.find((s) => s.type === "answer")).toMatchObject({ to: "phone" });
        await rtc.handleIceCandidate("phone", { candidate: "late" });
        expect(pcOf().addedCandidates).toHaveLength(2);
    });

    it("never creates offers or restarts ICE on its own", async () => {
        const { rtc, log } = makeRtc("answerer");
        await rtc.handleOfferOrAnswer("phone", { type: "offer", sdp: "o" });
        pcOf().setState({ ice: "disconnected", conn: "disconnected" });
        vi.advanceTimersByTime(60000);
        pcOf().setState({ ice: "failed", conn: "failed" });
        await flush();
        expect(offers(log)).toHaveLength(0);
        expect(log.states.at(-1)).toEqual(["phone", "failed"]);
    });

    it("attaches incoming channels and forwards json and binary messages", async () => {
        const { rtc, log } = makeRtc("answerer");
        await rtc.handleOfferOrAnswer("phone", { type: "offer", sdp: "o" });
        const hid = new (pcOf().createDataChannel("x").constructor)("hid");
        const move = new (pcOf().createDataChannel("y").constructor)("move");
        pcOf().ondatachannel({ channel: hid });
        pcOf().ondatachannel({ channel: move });
        hid.open();
        expect(log.opens).toEqual(["phone"]);
        hid.receive(JSON.stringify({ type: "click" }));
        hid.receive("not json");
        move.receive(new ArrayBuffer(6));
        expect(log.json).toEqual([["phone", { type: "click" }]]);
        expect(log.binary).toHaveLength(1);
        expect(rtc.sendHidJsonTo("phone", { type: "bridge", online: true })).toBe(true);
        expect(hid.sent).toEqual([JSON.stringify({ type: "bridge", online: true })]);
        expect(rtc.sendHidJsonTo("nobody", {})).toBe(false);
    });

    it("reports the remote stream and track", async () => {
        const { rtc, log } = makeRtc("answerer");
        await rtc.handleOfferOrAnswer("phone", { type: "offer", sdp: "o" });
        const stream = fakeStream();
        pcOf().ontrack({ streams: [stream], track: stream.getTracks()[0] });
        expect(log.streams[0][0]).toBe("phone");
        expect(log.streams[0][1]).toBe(stream);
        expect(log.streams[0][2].kind).toBe("video");
    });

    it("builds a stream when the browser does not attach one to the track", async () => {
        const added = [];
        globalThis.MediaStream = class {
            addTrack(track) {
                added.push(track);
            }
        };
        const { rtc, log } = makeRtc("answerer");
        await rtc.handleOfferOrAnswer("phone", { type: "offer", sdp: "o" });
        pcOf().ontrack({ streams: [], track: { kind: "audio" } });
        pcOf().ontrack({ streams: [], track: { kind: "video" } });
        expect(added).toHaveLength(2);
        expect(log.streams[0][1]).toBe(log.streams[1][1]);
        delete globalThis.MediaStream;
    });

    it("reports whether the selected route is direct or relayed", async () => {
        const { rtc } = makeRtc("answerer");
        await rtc.handleOfferOrAnswer("phone", { type: "offer", sdp: "o" });
        const pc = pcOf();
        const statsFor = (localType, remoteType) => new Map([
            ["t", { id: "t", type: "transport", selectedCandidatePairId: "p" }],
            ["p", { id: "p", type: "candidate-pair", localCandidateId: "l", remoteCandidateId: "r" }],
            ["l", { id: "l", type: "local-candidate", candidateType: localType }],
            ["r", { id: "r", type: "remote-candidate", candidateType: remoteType }]
        ]);
        pc.getStats = async () => statsFor("srflx", "host");
        expect(await rtc.getRoute("phone")).toBe("direct");
        pc.getStats = async () => statsFor("host", "relay");
        expect(await rtc.getRoute("phone")).toBe("relay");
        pc.getStats = async () => statsFor("relay", "srflx");
        expect(await rtc.getRoute("phone")).toBe("relay");
    });

    it("falls back to nominated pairs and reports unknown when stats are missing or fail", async () => {
        const { rtc } = makeRtc("answerer");
        await rtc.handleOfferOrAnswer("phone", { type: "offer", sdp: "o" });
        const pc = pcOf();
        pc.getStats = async () => new Map([
            ["p", { id: "p", type: "candidate-pair", nominated: true, state: "succeeded", localCandidateId: "l", remoteCandidateId: "r" }],
            ["l", { id: "l", type: "local-candidate", candidateType: "host" }],
            ["r", { id: "r", type: "remote-candidate", candidateType: "host" }]
        ]);
        expect(await rtc.getRoute("phone")).toBe("direct");
        pc.getStats = async () => new Map();
        expect(await rtc.getRoute("phone")).toBe("unknown");
        pc.getStats = async () => {
            throw new Error("gagal");
        };
        expect(await rtc.getRoute("phone")).toBe("unknown");
        expect(await rtc.getRoute("nobody")).toBe("unknown");
    });

    it("ignores malformed signaling payloads", async () => {
        const { rtc } = makeRtc("answerer");
        await rtc.handleOfferOrAnswer("phone", null);
        await rtc.handleIceCandidate("phone", null);
        expect(FakePeerConnection.instances).toHaveLength(0);
    });
});
