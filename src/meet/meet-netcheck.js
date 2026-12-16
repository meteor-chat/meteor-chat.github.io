function isRelayCandidate(candidate) {
    if (!candidate) return false;
    if (candidate.type === "relay") return true;
    return typeof candidate.candidate === "string" && candidate.candidate.includes(" typ relay");
}

export async function probeRelay({
    iceServers,
    turnConfigured,
    PeerConnection = globalThis.RTCPeerConnection,
    timeoutMs = 8000
} = {}) {
    if (typeof PeerConnection !== "function") return "unsupported";
    if (!turnConfigured) return "no-turn";

    let pc = null;
    let timer = null;
    try {
        pc = new PeerConnection({ iceServers, iceTransportPolicy: "relay" });
        const result = new Promise((resolve) => {
            timer = setTimeout(() => resolve("blocked"), timeoutMs);
            pc.onicecandidate = (event) => {
                if (!event.candidate) {
                    resolve("blocked");
                } else if (isRelayCandidate(event.candidate)) {
                    resolve("ok");
                }
            };
        });
        pc.createDataChannel("probe");
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        return await result;
    } catch {
        return "blocked";
    } finally {
        if (timer) clearTimeout(timer);
        try {
            pc?.close();
        } catch {}
    }
}
