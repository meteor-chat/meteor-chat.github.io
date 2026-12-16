import { describe, it, expect, vi, afterEach } from "vitest";
import { probeRelay } from "../src/meet/meet-netcheck.js";

const { queueMicrotask } = globalThis;

function makePC({ candidates = [], throwOnOffer = false } = {}) {
    const instances = [];
    class FakePC {
        constructor(config) {
            this.config = config;
            this.closed = false;
            this.onicecandidate = null;
            instances.push(this);
        }
        createDataChannel() {
            return {};
        }
        async createOffer() {
            if (throwOnOffer) throw new Error("offer failed");
            return { type: "offer", sdp: "x" };
        }
        async setLocalDescription() {
            for (const c of candidates) {
                queueMicrotask(() => this.onicecandidate?.({ candidate: c }));
            }
        }
        close() {
            this.closed = true;
        }
    }
    return { FakePC, instances };
}

const servers = [{ urls: "turn:turn.cloudflare.com:3478", username: "u", credential: "c" }];

describe("probeRelay", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("returns ok when a relay candidate is gathered", async () => {
        const { FakePC, instances } = makePC({
            candidates: [{ type: "host", candidate: "candidate:1 1 udp 1 1.1.1.1 1 typ host" }, { type: "relay", candidate: "candidate:2 1 udp 1 2.2.2.2 1 typ relay" }, null]
        });
        const res = await probeRelay({ iceServers: servers, turnConfigured: true, PeerConnection: FakePC });
        expect(res).toBe("ok");
        expect(instances[0].config.iceTransportPolicy).toBe("relay");
        expect(instances[0].config.iceServers).toBe(servers);
        expect(instances[0].closed).toBe(true);
    });

    it("detects a relay candidate from the candidate string when type is missing", async () => {
        const { FakePC, instances } = makePC({ candidates: [{ candidate: "candidate:2 1 udp 1 2.2.2.2 1 typ relay raddr 0.0.0.0" }] });
        const res = await probeRelay({ iceServers: servers, turnConfigured: true, PeerConnection: FakePC });
        expect(res).toBe("ok");
        expect(instances[0].closed).toBe(true);
    });

    it("returns blocked when gathering ends without a relay candidate", async () => {
        const { FakePC, instances } = makePC({ candidates: [{ type: "host", candidate: "candidate:1 1 udp 1 1.1.1.1 1 typ host" }, null] });
        const res = await probeRelay({ iceServers: servers, turnConfigured: true, PeerConnection: FakePC });
        expect(res).toBe("blocked");
        expect(instances[0].closed).toBe(true);
    });

    it("returns blocked on timeout", async () => {
        vi.useFakeTimers();
        const { FakePC, instances } = makePC({ candidates: [] });
        const pending = probeRelay({ iceServers: servers, turnConfigured: true, PeerConnection: FakePC, timeoutMs: 5000 });
        await vi.advanceTimersByTimeAsync(5001);
        await expect(pending).resolves.toBe("blocked");
        expect(instances[0].closed).toBe(true);
    });

    it("returns blocked when createOffer throws", async () => {
        const { FakePC, instances } = makePC({ throwOnOffer: true });
        const res = await probeRelay({ iceServers: servers, turnConfigured: true, PeerConnection: FakePC });
        expect(res).toBe("blocked");
        expect(instances[0].closed).toBe(true);
    });

    it("returns unsupported without RTCPeerConnection", async () => {
        const res = await probeRelay({ iceServers: servers, turnConfigured: true, PeerConnection: null });
        expect(res).toBe("unsupported");
    });

    it("returns no-turn without opening a connection when TURN is not configured", async () => {
        const { FakePC, instances } = makePC();
        const res = await probeRelay({ iceServers: servers, turnConfigured: false, PeerConnection: FakePC });
        expect(res).toBe("no-turn");
        expect(instances).toHaveLength(0);
    });
});
