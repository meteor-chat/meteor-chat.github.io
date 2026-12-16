import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { MeetUI } from "../src/meet/meet-ui.js";

const MEET_HTML = readFileSync("meet.html", "utf8");

function renderFailedPeer(ui, turnConfigured) {
    ui.renderParticipants({
        participants: [
            { id: "self", name: "Ranu", mic: true, cam: false, screen: false, hand: false },
            { id: "atha", name: "Atha", mic: true, cam: true, screen: false, hand: false }
        ],
        streams: new Map(),
        peerStates: new Map([["atha", "failed"]]),
        turnConfigured,
        selfId: "self",
        pinnedId: null,
        maxParticipants: 8,
        stageMode: "auto",
        onTogglePin: () => {},
        onReconnect: () => {}
    });
    return ui.tileMap.get("atha").camLabel.textContent;
}

describe("meet tile label for a blocked peer", () => {
    let ui;

    beforeEach(() => {
        document.documentElement.innerHTML = MEET_HTML.replace(/^<!doctype html>/i, "");
        ui = new MeetUI(document);
    });

    it("tells the user what to do when no TURN relay is available", () => {
        expect(renderFailedPeer(ui, false)).toBe(
            "Jaringan memblokir koneksi ke peserta ini. Coba Sambung Ulang atau pindah jaringan (misalnya hotspot HP)."
        );
    });

    it("keeps the retry hint when TURN is configured", () => {
        expect(renderFailedPeer(ui, true)).toBe("Koneksi gagal. Coba Sambung Ulang.");
    });
});

describe("meet lobby network check banner", () => {
    let ui;
    const banner = () => document.getElementById("meet-lobby-netcheck");

    beforeEach(() => {
        document.documentElement.innerHTML = MEET_HTML.replace(/^<!doctype html>/i, "");
        ui = new MeetUI(document);
    });

    it("ships the banner in both meet.html and meet/index.html", () => {
        expect(MEET_HTML).toContain('id="meet-lobby-netcheck"');
        expect(readFileSync("meet/index.html", "utf8")).toContain('id="meet-lobby-netcheck"');
    });

    it.each([
        ["checking", "Checking network...", false],
        ["ok", "Network ready for meetings.", false],
        ["blocked", "This network blocks meeting connections. Switch networks (such as a mobile hotspot) and reload.", true],
        ["no-turn", "Relay fallback is currently unavailable. If other participants do not appear, switch networks.", false],
        ["unsupported", "This browser does not support video meetings. Open this link in the latest Chrome, Edge, or Firefox.", true]
    ])("shows the right text for %s", (result, text, isError) => {
        ui.setNetworkCheck(result);
        expect(banner().textContent).toBe(text);
        expect(banner().classList.contains("hidden")).toBe(false);
        expect(banner().classList.contains("error")).toBe(isError);
    });

    it("clears the error class when the result changes to ok", () => {
        ui.setNetworkCheck("blocked");
        ui.setNetworkCheck("ok");
        expect(banner().classList.contains("error")).toBe(false);
    });
});

describe("ultra minimalist lobby controls, audio meter, and speaker output", () => {
    let ui;

    beforeEach(() => {
        document.documentElement.innerHTML = MEET_HTML.replace(/^<!doctype html>/i, "");
        ui = new MeetUI(document);
    });

    it("populates Microphone, Headphones, and Camera selectors and strips verbose Windows prefixes/USB IDs on pill labels", () => {
        ui.populateDevices({
            microphones: [
                { deviceId: "m1", label: "Default - Microphone (Realtek(R) Audio)" },
                { deviceId: "m2", label: "Communications - Headset Mic (USB Audio)" }
            ],
            speakers: [{ deviceId: "s1", label: "Default - Speakers (Realtek(R) Audio)" }],
            cameras: [{ deviceId: "c1", label: "USB2.0 HD UVC WebCam (13d3:56a8)" }],
            selectedMicId: "m1",
            selectedSpeakerId: "s1",
            selectedCamId: "c1"
        });
        expect(document.getElementById("lobby-mic-select").selectedOptions[0].textContent).toBe("Default - Microphone (Realtek(R) Audio)");
        expect(document.getElementById("lobby-mic-label").textContent).toBe("Microphone (Realtek(R) Audio)");
        expect(document.getElementById("lobby-speaker-label").textContent).toBe("Speakers (Realtek(R) Audio)");
        expect(document.getElementById("lobby-cam-label").textContent).toBe("USB2.0 HD UVC WebCam");

        const micSelect = document.getElementById("lobby-mic-select");
        micSelect.value = "m2";
        micSelect.dispatchEvent(new Event("change"));
        expect(document.getElementById("lobby-mic-label").textContent).toBe("Headset Mic (USB Audio)");
    });

    it("swaps mic/cam off icons and drives the 3-bar circular audio indicator", () => {
        ui.updatePreview({ stream: null, camEnabled: false, micEnabled: false, name: "Aarif" });
        expect(document.getElementById("lobby-mic-btn").classList.contains("off")).toBe(true);
        expect(document.querySelector("#lobby-mic-btn i").className).toBe("ri-mic-off-line");
        expect(document.getElementById("lobby-cam-btn").classList.contains("off")).toBe(true);
        expect(document.querySelector("#lobby-cam-btn i").className).toBe("ri-camera-off-line");
        expect(document.getElementById("lobby-mic-meter").classList.contains("muted")).toBe(true);
        const bars = document.querySelectorAll("#lobby-mic-meter .meet-wave-bar");
        expect(bars).toHaveLength(3);
        expect(bars[0].style.height).toBe("3px");
        expect(bars[1].style.height).toBe("3px");
        expect(bars[2].style.height).toBe("3px");

        ui.updatePreview({ stream: null, camEnabled: true, micEnabled: true, name: "Aarif" });
        ui.updateLobbyMicLevel(0.01);
        expect(bars[0].style.height).toBe("3px");
        expect(bars[1].style.height).toBe("3px");
        expect(bars[2].style.height).toBe("3px");

        ui.updateLobbyMicLevel(1);
        expect(bars[0].style.height).toBe("12px");
        expect(bars[1].style.height).toBe("18px");
        expect(bars[2].style.height).toBe("12px");
    });

    it("routes selected speaker device via setSinkId when supported", () => {
        const tile = ui.ensureTile({ id: "peer-1", name: "Budi", mic: true, cam: false, screen: false, hand: false }, false);
        const calls = [];
        tile.audio.setSinkId = async (id) => {
            calls.push(id);
        };
        ui.applyAudioOutput("spk-usb");
        expect(calls).toEqual(["spk-usb"]);
    });
});
