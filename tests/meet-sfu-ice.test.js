import { describe, it, expect, vi, afterEach } from "vitest";
import { MeetSfuClient } from "../src/meet/meet-sfu.js";

const callbacks = {
    sendSignal: () => {},
    getLocalTracks: () => [],
    onRemoteStream: () => {},
    onPeerConnectionState: () => {},
    onNetworkStats: () => {},
    onDataChannelOpen: () => {},
    onBoardSyncJson: () => {},
    onBoardEphemeralBinary: () => {},
    onBoardFileBinary: () => {}
};

describe("MeetSfuClient.loadIceConfig", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("calls the global fetch without a client receiver, as browsers require", async () => {
        const turnServers = [{ urls: ["turn:turn.cloudflare.com:3478"], username: "u", credential: "c" }];
        vi.stubGlobal("fetch", function strictFetch(url) {
            if (this !== undefined && this !== globalThis) {
                throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
            }
            return Promise.resolve({
                ok: true,
                json: async () => ({ iceServers: turnServers, turnConfigured: true, sfuEnabled: false, stageMode: true })
            });
        });
        const client = new MeetSfuClient(callbacks);
        const info = await client.loadIceConfig();
        expect(client.turnConfigured).toBe(true);
        expect(client.iceServers).toBe(turnServers);
        expect(info.turnConfigured).toBe(true);
    });
});
