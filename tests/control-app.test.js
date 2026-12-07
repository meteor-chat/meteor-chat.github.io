import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { FakeWS, bridgeSocket, signalSocket } from "./helpers/ws-mocks.js";
import { FakeChannel, FakePeerConnection, fakeStream } from "./helpers/rtc-mocks.js";
import { HID_TYPE, encodeMouseDelta } from "../src/control/control-protocol.js";

vi.mock("../src/core/meteor-shell.js", () => ({ mountMeteorShell: vi.fn() }));

const ROOT = resolve(import.meta.dirname, "..");
const PAGE = readFileSync(resolve(ROOT, "control.html"), "utf8");
const BODY = PAGE.slice(PAGE.indexOf("<body"), PAGE.indexOf("</body>")).replace(/<script[\s\S]*?<\/script>/g, "");

const text = (id) => document.getElementById(id).textContent;
const lastPc = () => FakePeerConnection.instances.at(-1);
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

async function boot(search = "") {
    vi.resetModules();
    document.body.innerHTML = BODY.slice(BODY.indexOf(">") + 1);
    window.history.replaceState(null, "", `/control${search}`);
    await import("../src/control/control-app.js");
    await settle(0);
}

function connectLaptop() {
    const sock = signalSocket();
    sock.open();
    sock.receive({ type: "welcome", selfId: "laptop1", peers: [], room: { access: "open", hostId: "laptop1" } });
    return sock;
}

async function pairPhone(sock, { name = "HP Controller", device = "mobile", id = "phone1" } = {}) {
    sock.receive({ type: "peer-joined", peer: { id, name, device } });
    sock.receive({ type: "offer", from: id, sdp: { type: "offer", sdp: "o" } });
    await settle(0);
    const pc = lastPc();
    pc.setState({ ice: "connected", conn: "connected" });
    const hid = new FakeChannel("hid");
    const move = new FakeChannel("move");
    pc.ondatachannel({ channel: hid });
    pc.ondatachannel({ channel: move });
    hid.open();
    move.open();
    return { pc, hid, move };
}

describe("Meteor Control page", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        FakeWS.reset();
        FakePeerConnection.reset();
        window.sessionStorage.clear();
        vi.stubGlobal("WebSocket", FakeWS);
        vi.stubGlobal("RTCPeerConnection", FakePeerConnection);
        vi.stubGlobal("fetch", async () => ({
            ok: true,
            json: async () => ({ iceServers: [{ urls: "stun:stun.example:3478" }], turnConfigured: false })
        }));
        Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
        Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: vi.fn(async () => fakeStream()) }, configurable: true });
        window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    describe("as the laptop", () => {
        it("creates a stable room, locks it with a PIN and only then shows the QR", async () => {
            await boot();
            const room = window.sessionStorage.getItem("meteor_control_room");
            const pin = window.sessionStorage.getItem("meteor_control_pin");
            expect(room).toMatch(/^[A-Z0-9]{6}$/);
            expect(pin).toMatch(/^\d{6}$/);
            expect(new URL(signalSocket().url).pathname).toBe(`/api/control/room/${room}`);
            expect(text("ctrl-room-code")).toBe(room);
            expect(text("ctrl-rtc-text")).toBe("Menghubungkan ke server...");

            const sock = connectLaptop();
            expect(sock.sent).toContainEqual({ type: "set-access", mode: "pin", pin });
            expect(text("ctrl-rtc-text")).toBe("Mengamankan ruang...");
            expect(document.getElementById("ctrl-qr-box").querySelector("svg")).toBe(null);

            sock.receive({ type: "room-state", access: "pin", hostId: "laptop1" });
            expect(document.getElementById("ctrl-qr-box").querySelector("svg")).not.toBe(null);
            expect(text("ctrl-rtc-text")).toBe("Menunggu HP...");
        });

        it("keeps the same room after a reload", async () => {
            await boot();
            const first = window.sessionStorage.getItem("meteor_control_room");
            await boot();
            expect(window.sessionStorage.getItem("meteor_control_room")).toBe(first);
            expect(text("ctrl-room-code")).toBe(first);
        });

        it("does not show a QR for a room it cannot lock", async () => {
            await boot();
            const sock = signalSocket();
            sock.open();
            sock.receive({ type: "welcome", selfId: "laptop1", peers: [], room: { access: "open", hostId: "someone-else" } });
            expect(document.getElementById("ctrl-qr-box").querySelector("svg")).toBe(null);
            expect(text("ctrl-rtc-text")).toContain("Ruang Baru");
        });

        it("shows the connection lifecycle from waiting to live", async () => {
            await boot();
            const sock = connectLaptop();
            sock.receive({ type: "room-state", access: "pin", hostId: "laptop1" });
            sock.receive({ type: "peer-joined", peer: { id: "phone1", name: "HP Controller", device: "mobile" } });
            expect(text("ctrl-rtc-text")).toBe("Menyambungkan ke HP...");
            sock.receive({ type: "offer", from: "phone1", sdp: { type: "offer", sdp: "o" } });
            await settle(0);
            expect(sock.sent.some((m) => m.type === "answer" && m.to === "phone1")).toBe(true);
            lastPc().setState({ ice: "connected", conn: "connected" });
            expect(text("ctrl-rtc-text")).toBe("HP Terhubung (Live)");
            expect(document.getElementById("ctrl-rtc-dot").classList.contains("online")).toBe(true);
            lastPc().setState({ ice: "disconnected", conn: "disconnected" });
            expect(text("ctrl-rtc-text")).toBe("Menyambung ulang ke HP...");
            sock.receive({ type: "peer-left", peerId: "phone1" });
            expect(text("ctrl-rtc-text")).toBe("Menunggu HP...");
        });

        it("reconnects to the server by itself and says so", async () => {
            await boot();
            const first = connectLaptop();
            first.receive({ type: "room-state", access: "pin", hostId: "laptop1" });
            first.serverClose(1006);
            expect(text("ctrl-rtc-text")).toBe("Menyambung ulang ke server...");
            await settle(1000);
            expect(FakeWS.instances.filter((s) => s.url.includes("/api/control/room/"))).toHaveLength(2);
        });

        it("shows the OS Bridge command and its status", async () => {
            await boot();
            expect(text("ctrl-bridge-cmd")).toBe("npx meteor-control-bridge@1 --origin http://localhost:3000");
            expect(bridgeSocket().url).toBe("ws://127.0.0.1:47890/");
            bridgeSocket().open();
            bridgeSocket().receive({ type: "hello", app: "meteor-control-bridge", version: "1.0.0", protocol: 1, platform: "win32" });
            expect(text("ctrl-bridge-text")).toBe("OS Bridge: Aktif (win32)");
            expect(document.getElementById("ctrl-bridge-retry").classList.contains("hidden")).toBe(true);
            bridgeSocket().serverClose(1006);
            expect(text("ctrl-bridge-text")).toBe("OS Bridge: Mencari...");
        });

        it("forwards commands from the paired phone to the bridge", async () => {
            await boot();
            const sock = connectLaptop();
            sock.receive({ type: "room-state", access: "pin", hostId: "laptop1" });
            bridgeSocket().open();
            bridgeSocket().receive({ type: "hello", app: "meteor-control-bridge", version: "1.0.0", protocol: 1, platform: "win32" });
            const { hid, move } = await pairPhone(sock);

            move.receive(encodeMouseDelta(HID_TYPE.MOUSE_MOVE, 3, 4));
            move.receive(encodeMouseDelta(HID_TYPE.MOUSE_MOVE, 2, 1));
            hid.receive(JSON.stringify({ type: "click", button: "right" }));
            hid.receive(JSON.stringify({ type: "key", key: "Escape" }));
            hid.receive(JSON.stringify({ type: "text", text: "100% {ENTER}" }));
            hid.receive(JSON.stringify({ type: "media", action: "vol_up" }));
            await settle(30);
            expect(bridgeSocket().sent).toEqual([
                { cmd: "move", dx: 5, dy: 5 },
                { cmd: "click", button: "right" },
                { cmd: "key", key: "Escape" },
                { cmd: "text", text: "100% {ENTER}" },
                { cmd: "media", action: "vol_up" }
            ]);
            expect(text("ctrl-hid-activity")).toContain("media");
        });

        it("ignores commands from peers that are not the paired phone", async () => {
            await boot();
            const sock = connectLaptop();
            sock.receive({ type: "room-state", access: "pin", hostId: "laptop1" });
            bridgeSocket().open();
            bridgeSocket().receive({ type: "hello", app: "meteor-control-bridge", version: "1.0.0", protocol: 1, platform: "win32" });
            const { hid } = await pairPhone(sock, { name: "OBS Clean View", device: "desktop", id: "obs1" });
            hid.receive(JSON.stringify({ type: "click", button: "left" }));
            await settle(30);
            expect(bridgeSocket().sent).toEqual([]);
        });

        it("stops forwarding when the kill switch is turned off and tells the phone", async () => {
            await boot();
            const sock = connectLaptop();
            sock.receive({ type: "room-state", access: "pin", hostId: "laptop1" });
            bridgeSocket().open();
            bridgeSocket().receive({ type: "hello", app: "meteor-control-bridge", version: "1.0.0", protocol: 1, platform: "win32" });
            const { hid } = await pairPhone(sock);
            const toggle = document.getElementById("ctrl-hid-toggle");
            toggle.checked = false;
            toggle.dispatchEvent(new Event("change"));
            hid.receive(JSON.stringify({ type: "click", button: "left" }));
            await settle(30);
            expect(bridgeSocket().sent).toEqual([]);
            expect(text("ctrl-hid-activity")).toContain("dimatikan");
            const statusMessages = hid.sent.map((raw) => JSON.parse(raw)).filter((m) => m.type === "bridge");
            expect(statusMessages.at(-1)).toMatchObject({ enabled: false, state: "online" });
        });

        it("falls back to the browser clipboard when the bridge is not running", async () => {
            await boot();
            const sock = connectLaptop();
            sock.receive({ type: "room-state", access: "pin", hostId: "laptop1" });
            const { hid } = await pairPhone(sock);
            hid.receive(JSON.stringify({ type: "clipboard", text: "salin ini" }));
            await settle(0);
            expect(navigator.clipboard.writeText).toHaveBeenCalledWith("salin ini");
            expect(text("ctrl-hid-activity")).toContain("clipboard browser");
        });

        it("sends the teleprompter text and bridge status when the phone channel opens", async () => {
            await boot();
            const sock = connectLaptop();
            sock.receive({ type: "room-state", access: "pin", hostId: "laptop1" });
            document.getElementById("ctrl-tele-input").value = "Halo semua";
            const { hid } = await pairPhone(sock);
            const sent = hid.sent.map((raw) => JSON.parse(raw));
            expect(sent).toContainEqual({ type: "teleprompter", text: "Halo semua" });
            expect(sent.some((m) => m.type === "bridge")).toBe(true);
        });

        it("offers an unmute button when the browser blocks sound and clears it after a click", async () => {
            await boot();
            const sock = connectLaptop();
            sock.receive({ type: "room-state", access: "pin", hostId: "laptop1" });
            const { pc } = await pairPhone(sock);
            window.HTMLMediaElement.prototype.play = vi.fn().mockRejectedValueOnce(new Error("blocked")).mockResolvedValue(undefined);
            pc.ontrack({ streams: [fakeStream()], track: { kind: "video" } });
            await settle(0);
            const button = document.getElementById("ctrl-unmute");
            expect(button.classList.contains("hidden")).toBe(false);
            expect(document.getElementById("ctrl-remote-video").muted).toBe(true);
            button.click();
            expect(document.getElementById("ctrl-remote-video").muted).toBe(false);
            expect(button.classList.contains("hidden")).toBe(true);
        });

        it("rotates to a new room on request", async () => {
            const reload = vi.fn();
            const original = window.location;
            Object.defineProperty(window, "location", { value: { ...original, search: "", href: original.href, origin: original.origin, protocol: original.protocol, host: original.host, reload }, configurable: true, writable: true });
            try {
                await boot();
                const first = window.sessionStorage.getItem("meteor_control_room");
                document.getElementById("ctrl-new-room").click();
                expect(window.sessionStorage.getItem("meteor_control_room")).not.toBe(first);
                expect(reload).toHaveBeenCalled();
            } finally {
                Object.defineProperty(window, "location", { value: original, configurable: true, writable: true });
            }
        });
    });

    describe("as the phone", () => {
        it("removes the PIN from the address bar, authenticates and starts the call to the laptop", async () => {
            await boot("?room=AB23CD&pin=482913");
            expect(window.location.search).toBe("?room=AB23CD");
            expect(document.getElementById("ctrl-phone-view").classList.contains("hidden")).toBe(false);
            const sock = signalSocket();
            expect(new URL(sock.url).searchParams.get("device")).toBe("mobile");
            sock.open();
            sock.receive({ type: "auth-required", mode: "pin" });
            expect(sock.sent).toContainEqual({ type: "auth", pin: "482913" });
            sock.receive({
                type: "welcome",
                selfId: "phone1",
                peers: [{ id: "laptop1", name: "Laptop", device: "desktop" }],
                room: { access: "pin", hostId: "laptop1" }
            });
            await settle(0);
            expect(sock.sent.some((m) => m.type === "offer" && m.to === "laptop1")).toBe(true);
            expect(lastPc().channels.map((c) => c.label)).toEqual(["hid", "move"]);
            lastPc().setState({ ice: "connected", conn: "connected" });
            expect(text("ctrl-rtc-text")).toBe("Terhubung ke Laptop");
        });

        it("reuses the remembered PIN after a refresh", async () => {
            await boot("?room=AB23CD&pin=482913");
            FakeWS.reset();
            await boot("?room=AB23CD");
            const sock = signalSocket();
            sock.open();
            sock.receive({ type: "auth-required", mode: "pin" });
            expect(sock.sent).toContainEqual({ type: "auth", pin: "482913" });
        });

        it("refuses to connect without a PIN", async () => {
            await boot("?room=AB23CD");
            expect(signalSocket()).toBeUndefined();
            expect(text("ctrl-rtc-text")).toContain("PIN");
        });

        it("explains a wrong PIN instead of retrying forever", async () => {
            await boot("?room=AB23CD&pin=000000");
            const sock = signalSocket();
            sock.open();
            sock.receive({ type: "auth-required", mode: "pin" });
            sock.receive({ type: "error", code: "BAD_PIN", message: "PIN salah." });
            expect(text("ctrl-rtc-text")).toBe("PIN salah.");
            await settle(60000);
            expect(FakeWS.instances.filter((s) => s.url.includes("/api/control/room/"))).toHaveLength(1);
        });

        it("counts down and retries once after the PIN lock", async () => {
            await boot("?room=AB23CD&pin=000000");
            const sock = signalSocket();
            sock.open();
            sock.receive({ type: "error", code: "PIN_LOCKED", message: "Terkunci." });
            expect(text("ctrl-rtc-text")).toContain("60 detik");
            await settle(61000);
            expect(FakeWS.instances.filter((s) => s.url.includes("/api/control/room/"))).toHaveLength(2);
        });

        it("starts the camera, keeps it muted when requested and renegotiates after the first answer", async () => {
            await boot("?room=AB23CD&pin=482913");
            const sock = signalSocket();
            sock.open();
            sock.receive({
                type: "welcome",
                selfId: "phone1",
                peers: [{ id: "laptop1", name: "Laptop", device: "desktop" }],
                room: { access: "pin", hostId: "laptop1" }
            });
            await settle(0);
            document.getElementById("ctrl-mute-mic").click();
            document.getElementById("ctrl-start-cam").click();
            await settle(0);
            expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
            expect(document.getElementById("ctrl-start-cam").textContent).toBe("Kamera & Mic Aktif");
            const stream = document.getElementById("ctrl-local-video").srcObject;
            expect(stream.getAudioTracks()[0].enabled).toBe(false);
            expect(lastPc().senders).toHaveLength(2);
            sock.receive({ type: "answer", from: "laptop1", sdp: { type: "answer", sdp: "a" } });
            await settle(0);
            expect(sock.sent.filter((m) => m.type === "offer")).toHaveLength(2);
        });

        it("shows a clear message when camera permission is denied", async () => {
            navigator.mediaDevices.getUserMedia = vi.fn().mockRejectedValue(Object.assign(new Error("x"), { name: "NotAllowedError" }));
            await boot("?room=AB23CD&pin=482913");
            document.getElementById("ctrl-start-cam").click();
            await settle(0);
            const note = document.getElementById("ctrl-phone-note");
            expect(note.classList.contains("hidden")).toBe(false);
            expect(note.textContent).toContain("Izin kamera");
        });

        it("tells the phone when the laptop has no OS Bridge or switched control off", async () => {
            await boot("?room=AB23CD&pin=482913");
            const sock = signalSocket();
            sock.open();
            sock.receive({
                type: "welcome",
                selfId: "phone1",
                peers: [{ id: "laptop1", name: "Laptop", device: "desktop" }],
                room: { access: "pin", hostId: "laptop1" }
            });
            await settle(0);
            const banner = document.querySelector("[data-hid-banner]");
            expect(banner.textContent).toContain("Menunggu status laptop");
            const hid = lastPc().channels[0];
            hid.receive(JSON.stringify({ type: "bridge", state: "offline", enabled: true }));
            expect(banner.textContent).toContain("OS Bridge belum aktif");
            hid.receive(JSON.stringify({ type: "bridge", state: "online", enabled: false }));
            expect(banner.textContent).toContain("dimatikan");
            hid.receive(JSON.stringify({ type: "bridge", state: "online", enabled: true }));
            expect(banner.classList.contains("hidden")).toBe(true);
        });

        it("sends one click for a tap on the trackpad over the reliable channel", async () => {
            await boot("?room=AB23CD&pin=482913");
            const sock = signalSocket();
            sock.open();
            sock.receive({
                type: "welcome",
                selfId: "phone1",
                peers: [{ id: "laptop1", name: "Laptop", device: "desktop" }],
                room: { access: "pin", hostId: "laptop1" }
            });
            await settle(0);
            const [hid, move] = lastPc().channels;
            hid.open();
            move.open();
            const pad = document.getElementById("ctrl-trackpad");
            const fire = (type, props) => {
                const event = new Event(type);
                for (const [key, value] of Object.entries(props)) Object.defineProperty(event, key, { value });
                pad.dispatchEvent(event);
            };
            fire("pointerdown", { pointerId: 1, clientX: 50, clientY: 50, timeStamp: 0 });
            fire("pointerup", { pointerId: 1, clientX: 50, clientY: 50, timeStamp: 90 });
            expect(hid.sent.map((raw) => JSON.parse(raw))).toEqual([{ type: "click", button: "left" }]);
            expect(move.sent).toEqual([]);
        });
    });

    describe("as the OBS clean view", () => {
        it("joins as a viewer with the PIN and hides the controls", async () => {
            await boot("?room=AB23CD&view=clean&pin=482913");
            expect(document.getElementById("ctrl-clean-stage").classList.contains("hidden")).toBe(false);
            expect(document.getElementById("ctrl-app").classList.contains("hidden")).toBe(true);
            const sock = signalSocket();
            expect(new URL(sock.url).searchParams.get("name")).toBe("OBS Clean View");
            sock.open();
            sock.receive({ type: "auth-required", mode: "pin" });
            expect(sock.sent).toContainEqual({ type: "auth", pin: "482913" });
            expect(bridgeSocket()).toBeUndefined();
            expect(text("ctrl-clean-status")).toBe("Menunggu HP...");
        });

        it("explains an incomplete link", async () => {
            await boot("?view=clean");
            expect(text("ctrl-clean-status")).toContain("tidak lengkap");
        });
    });
});
