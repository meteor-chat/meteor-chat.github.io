import { describe, it, expect, vi } from "vitest";
import {
    PhoneMedia,
    QUALITY_PRESETS,
    buildConstraints,
    createWakeLock,
    describeMediaError,
    playWithAudioFallback
} from "../src/control/control-media.js";
import { ControlRtcPeer } from "../src/control/control-rtc.js";
import { FakePeerConnection, fakeStream } from "./helpers/rtc-mocks.js";

function namedError(name, message = "x") {
    const err = new Error(message);
    err.name = name;
    return err;
}

function makeStream() {
    const stream = fakeStream();
    for (const track of stream.getTracks()) {
        track.enabled = true;
        track.stopped = false;
        track.stop = () => {
            track.stopped = true;
        };
    }
    return stream;
}

describe("describeMediaError", () => {
    it.each([
        ["NotAllowedError", /Izin kamera/],
        ["SecurityError", /Izin kamera/],
        ["NotFoundError", /tidak ditemukan/],
        ["NotReadableError", /dipakai aplikasi lain/],
        ["OverconstrainedError", /tidak mendukung pengaturan/],
        ["AbortError", /dibatalkan/],
        ["TypeError", /tidak mendukung kamera/]
    ])("maps %s to an Indonesian message", (name, pattern) => {
        expect(describeMediaError(namedError(name))).toMatch(pattern);
    });

    it("falls back to the raw message for unknown errors", () => {
        expect(describeMediaError(namedError("Weird", "aneh"))).toBe("Gagal membuka kamera: aneh");
        expect(describeMediaError(null)).toContain("cek izin browser");
    });
});

describe("buildConstraints", () => {
    it("uses ideal values so unsupported devices do not fail outright", () => {
        const c720 = buildConstraints({ facingMode: "user", quality: "720" });
        expect(c720.video.facingMode).toEqual({ ideal: "user" });
        expect(c720.video.width).toEqual({ ideal: 1280 });
        expect(c720.video.height).toEqual({ ideal: 720 });
        const c1080 = buildConstraints({ quality: "1080" });
        expect(c1080.video.height).toEqual({ ideal: 1080 });
        expect(buildConstraints({ quality: "bogus" }).video.height).toEqual({ ideal: 720 });
        expect(QUALITY_PRESETS["1080"].maxBitrate).toBeGreaterThan(QUALITY_PRESETS["720"].maxBitrate);
    });
});

describe("PhoneMedia", () => {
    it("acquires a stream and reports it", async () => {
        const stream = makeStream();
        const onStream = vi.fn();
        const media = new PhoneMedia({ getUserMedia: async () => stream, onStream });
        expect(await media.start()).toBe(stream);
        expect(onStream).toHaveBeenCalledWith(stream);
    });

    it("retries with relaxed constraints after an overconstrained error", async () => {
        const stream = makeStream();
        const getUserMedia = vi.fn()
            .mockRejectedValueOnce(namedError("OverconstrainedError"))
            .mockResolvedValueOnce(stream);
        const media = new PhoneMedia({ getUserMedia });
        expect(await media.start()).toBe(stream);
        expect(getUserMedia).toHaveBeenCalledTimes(2);
        expect(getUserMedia.mock.calls[1][0]).toEqual({ video: true, audio: true });
    });

    it("does not retry after a permission error and explains it", async () => {
        const getUserMedia = vi.fn().mockRejectedValue(namedError("NotAllowedError"));
        const onError = vi.fn();
        const media = new PhoneMedia({ getUserMedia, onError });
        expect(await media.start()).toBe(null);
        expect(getUserMedia).toHaveBeenCalledTimes(1);
        expect(onError.mock.calls[0][0]).toMatch(/Izin kamera/);
    });

    it("keeps the mic muted when the camera is flipped", async () => {
        const first = makeStream();
        const second = makeStream();
        const getUserMedia = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
        const media = new PhoneMedia({ getUserMedia });
        await media.start();
        media.setMuted(true);
        expect(first.getAudioTracks()[0].enabled).toBe(false);
        await media.flip();
        expect(media.facingMode).toBe("user");
        expect(first.getTracks().every((t) => t.stopped)).toBe(true);
        expect(second.getAudioTracks()[0].enabled).toBe(false);
        expect(second.getVideoTracks()[0].enabled).toBe(true);
        media.setMuted(false);
        expect(second.getAudioTracks()[0].enabled).toBe(true);
    });

    it("does not open the camera on flip before it was started", async () => {
        const getUserMedia = vi.fn();
        const media = new PhoneMedia({ getUserMedia });
        expect(await media.flip()).toBe(null);
        expect(getUserMedia).not.toHaveBeenCalled();
    });

    it("reports when another app takes the camera away", async () => {
        const stream = makeStream();
        const onEnded = vi.fn();
        const media = new PhoneMedia({ getUserMedia: async () => stream, onEnded });
        await media.start();
        stream.getVideoTracks()[0].onended();
        expect(onEnded).toHaveBeenCalledWith("video");
    });

    it("does not report ended tracks that it stopped itself", async () => {
        const stream = makeStream();
        const onEnded = vi.fn();
        const media = new PhoneMedia({ getUserMedia: async () => stream, onEnded });
        await media.start();
        const track = stream.getVideoTracks()[0];
        media.stop();
        expect(track.onended).toBe(null);
        expect(onEnded).not.toHaveBeenCalled();
    });

    it("reacquires the stream when the quality changes", async () => {
        const getUserMedia = vi.fn().mockImplementation(async () => makeStream());
        const media = new PhoneMedia({ getUserMedia });
        await media.start();
        await media.setQuality("1080");
        expect(getUserMedia).toHaveBeenCalledTimes(2);
        expect(getUserMedia.mock.calls[1][0].video.height).toEqual({ ideal: 1080 });
        expect(media.maxBitrate).toBe(QUALITY_PRESETS["1080"].maxBitrate);
        expect(await media.setQuality("1080")).toBe(null);
        expect(await media.setQuality("nope")).toBe(null);
    });
});

describe("PhoneMedia.ensureLive", () => {
    it("does nothing before the user started the camera", async () => {
        const getUserMedia = vi.fn();
        const media = new PhoneMedia({ getUserMedia });
        expect(await media.ensureLive()).toBe(null);
        expect(getUserMedia).not.toHaveBeenCalled();
    });

    it("keeps a healthy stream and restarts one whose tracks ended", async () => {
        const first = makeStream();
        const second = makeStream();
        const getUserMedia = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
        const media = new PhoneMedia({ getUserMedia });
        await media.start();
        expect(await media.ensureLive()).toBe(null);
        first.getVideoTracks()[0].readyState = "ended";
        expect(await media.ensureLive()).toBe(second);
        expect(getUserMedia).toHaveBeenCalledTimes(2);
    });

    it("does not nag after the user denied permission", async () => {
        const stream = makeStream();
        const getUserMedia = vi.fn()
            .mockResolvedValueOnce(stream)
            .mockRejectedValue(namedError("NotAllowedError"));
        const media = new PhoneMedia({ getUserMedia });
        await media.start();
        stream.getVideoTracks()[0].readyState = "ended";
        await media.ensureLive();
        const calls = getUserMedia.mock.calls.length;
        await media.ensureLive();
        expect(getUserMedia.mock.calls.length).toBe(calls);
    });

    it("stops wanting the camera after an explicit stop", async () => {
        const getUserMedia = vi.fn().mockImplementation(async () => makeStream());
        const media = new PhoneMedia({ getUserMedia });
        await media.start();
        media.stop();
        expect(await media.ensureLive()).toBe(null);
        expect(getUserMedia).toHaveBeenCalledTimes(1);
    });
});

describe("createWakeLock", () => {
    function setup(visibility = "visible") {
        const doc = new EventTarget();
        doc.visibilityState = visibility;
        const locks = [];
        const nav = {
            wakeLock: {
                request: vi.fn(async () => {
                    const lock = new EventTarget();
                    lock.release = vi.fn(async () => lock.dispatchEvent(new Event("release")));
                    locks.push(lock);
                    return lock;
                })
            }
        };
        return { doc, nav, locks };
    }

    it("requests a screen lock and requests it again after the system drops it", async () => {
        const { doc, nav, locks } = setup();
        const wake = createWakeLock({ nav, doc });
        expect(await wake.enable()).toBe(true);
        locks[0].dispatchEvent(new Event("release"));
        doc.dispatchEvent(new Event("visibilitychange"));
        await Promise.resolve();
        await Promise.resolve();
        expect(nav.wakeLock.request).toHaveBeenCalledTimes(2);
    });

    it("waits until the page is visible", async () => {
        const { doc, nav } = setup("hidden");
        const wake = createWakeLock({ nav, doc });
        expect(await wake.enable()).toBe(false);
        expect(nav.wakeLock.request).not.toHaveBeenCalled();
        doc.visibilityState = "visible";
        doc.dispatchEvent(new Event("visibilitychange"));
        await Promise.resolve();
        expect(nav.wakeLock.request).toHaveBeenCalledTimes(1);
    });

    it("releases the lock and stops listening on disable", async () => {
        const { doc, nav, locks } = setup();
        const wake = createWakeLock({ nav, doc });
        await wake.enable();
        await wake.disable();
        expect(locks[0].release).toHaveBeenCalled();
        doc.dispatchEvent(new Event("visibilitychange"));
        await Promise.resolve();
        expect(nav.wakeLock.request).toHaveBeenCalledTimes(1);
    });

    it("does nothing on browsers without the Wake Lock API", async () => {
        const wake = createWakeLock({ nav: {}, doc: Object.assign(new EventTarget(), { visibilityState: "visible" }) });
        expect(await wake.enable()).toBe(false);
    });
});

describe("playWithAudioFallback", () => {
    it("plays with sound when the browser allows it", async () => {
        const video = { muted: true, play: vi.fn().mockResolvedValue(undefined) };
        expect(await playWithAudioFallback(video)).toBe("playing");
        expect(video.muted).toBe(false);
    });

    it("falls back to muted playback when autoplay with sound is blocked", async () => {
        const video = { muted: false, play: vi.fn().mockRejectedValueOnce(namedError("NotAllowedError")).mockResolvedValueOnce(undefined) };
        expect(await playWithAudioFallback(video)).toBe("muted");
        expect(video.muted).toBe(true);
    });

    it("reports blocked when even muted playback fails", async () => {
        const video = { muted: false, play: vi.fn().mockRejectedValue(namedError("NotAllowedError")) };
        expect(await playWithAudioFallback(video)).toBe("blocked");
    });
});

describe("video bitrate cap", () => {
    it("sets maxBitrate on video senders when the peer connects and when it changes", async () => {
        FakePeerConnection.reset();
        const rtc = new ControlRtcPeer({
            role: "offerer",
            sendSignal: () => {},
            createPeerConnection: (config) => new FakePeerConnection(config)
        });
        rtc.setSelfId("s");
        rtc.setLocalStream(fakeStream());
        await rtc.initiatePeer("laptop");
        const [videoSender] = FakePeerConnection.instances[0].senders;
        const applied = [];
        videoSender.getParameters = () => ({ encodings: [] });
        videoSender.setParameters = async (p) => {
            applied.push(p.encodings[0].maxBitrate);
        };
        rtc.setVideoBitrate(2500000);
        FakePeerConnection.instances[0].setState({ ice: "connected", conn: "connected" });
        expect(applied).toEqual([2500000, 2500000]);
    });
});
