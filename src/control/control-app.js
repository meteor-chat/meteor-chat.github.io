import { mountMeteorShell } from "../core/meteor-shell.js";
import { renderQrSvg } from "../drop/drop-qr.js";
import { HID_TYPE, encodeMouseDelta, decodeMouseDelta, buildControlUrls } from "./control-protocol.js";
import { ControlSignalClient, ControlRtcPeer } from "./control-rtc.js";

const params = new URLSearchParams(window.location.search);
const urlRoom = (params.get("room") || "").trim().toUpperCase();
const isCleanView = params.get("view") === "clean";
const isPhone = Boolean(urlRoom) && !isCleanView;

if (!isCleanView) {
    mountMeteorShell(document, { activeNav: "tools" });
}

function makeRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = "";
    for (let i = 0; i < 6; i++) {
        out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
}

const roomCode = urlRoom || makeRoomCode();
const urls = buildControlUrls(window.location.origin, roomCode);

const el = {
    app: document.getElementById("ctrl-app"),
    cleanStage: document.getElementById("ctrl-clean-stage"),
    cleanVideo: document.getElementById("ctrl-clean-video"),
    rtcDot: document.getElementById("ctrl-rtc-dot"),
    rtcText: document.getElementById("ctrl-rtc-text"),
    bridgePill: document.getElementById("ctrl-bridge-pill"),
    bridgeDot: document.getElementById("ctrl-bridge-dot"),
    bridgeText: document.getElementById("ctrl-bridge-text"),
    receiverView: document.getElementById("ctrl-receiver-view"),
    phoneView: document.getElementById("ctrl-phone-view"),
    remoteVideo: document.getElementById("ctrl-remote-video"),
    copyObs: document.getElementById("ctrl-copy-obs"),
    pipBtn: document.getElementById("ctrl-pip-btn"),
    fsBtn: document.getElementById("ctrl-fs-btn"),
    teleInput: document.getElementById("ctrl-tele-input"),
    qrBox: document.getElementById("ctrl-qr-box"),
    roomCodeEl: document.getElementById("ctrl-room-code"),
    copyLink: document.getElementById("ctrl-copy-link"),
    localVideo: document.getElementById("ctrl-local-video"),
    teleOverlay: document.getElementById("ctrl-tele-overlay"),
    startCam: document.getElementById("ctrl-start-cam"),
    flipCam: document.getElementById("ctrl-flip-cam"),
    muteMic: document.getElementById("ctrl-mute-mic"),
    trackpad: document.getElementById("ctrl-trackpad"),
    lclick: document.getElementById("ctrl-lclick"),
    rclick: document.getElementById("ctrl-rclick"),
    keyInput: document.getElementById("ctrl-key-input"),
    sendText: document.getElementById("ctrl-send-text"),
    clipInput: document.getElementById("ctrl-clip-input"),
    sendClip: document.getElementById("ctrl-send-clip")
};

let bridgeWs = null;
function connectBridge() {
    if (isPhone || isCleanView) return;
    el.bridgePill.classList.remove("hidden");
    try {
        const ws = new WebSocket("ws://127.0.0.1:47890");
        ws.onopen = () => {
            bridgeWs = ws;
            el.bridgeDot.classList.add("online");
            el.bridgeText.textContent = "OS Bridge: Aktif";
        };
        ws.onclose = () => {
            if (bridgeWs === ws) bridgeWs = null;
            el.bridgeDot.classList.remove("online");
            el.bridgeText.textContent = "Kontrol OS: Unduh (Klik 2x)";
            setTimeout(connectBridge, 5000);
        };
        ws.onerror = () => {};
    } catch {
        setTimeout(connectBridge, 5000);
    }
}

let vCursorEl = null;
let vx = window.innerWidth * 0.5;
let vy = window.innerHeight * 0.5;

function moveVirtualCursor(dx, dy) {
    if (!vCursorEl) {
        vCursorEl = document.createElement("div");
        vCursorEl.className = "ctrl-vcursor";
        document.body.appendChild(vCursorEl);
    }
    vx = Math.max(0, Math.min(window.innerWidth, vx + dx));
    vy = Math.max(0, Math.min(window.innerHeight, vy + dy));
    vCursorEl.style.left = `${vx}px`;
    vCursorEl.style.top = `${vy}px`;
}

function forwardToBridge(payload) {
    if (bridgeWs && bridgeWs.readyState === WebSocket.OPEN) {
        try {
            bridgeWs.send(JSON.stringify(payload));
        } catch {}
        return;
    }
    if (payload.cmd === "move") moveVirtualCursor(payload.dx, payload.dy);
    else if (payload.cmd === "scroll") window.scrollBy(0, payload.dy);
    else if (payload.cmd === "click" && vCursorEl) {
        vCursorEl.style.display = "none";
        const target = document.elementFromPoint(vx, vy);
        vCursorEl.style.display = "";
        target?.click?.();
    }
}

const signal = new ControlSignalClient({
    onStatus: (status) => {
        if (status === "online") {
            el.rtcText.textContent = isPhone ? "Terhubung ke Ruang" : "Menunggu HP...";
        }
    },
    onMessage: async (msg) => {
        if (msg.type === "welcome") {
            rtc.setSelfId(msg.selfId);
            for (const p of msg.peers || []) {
                if (isPhone) await rtc.initiatePeer(p.id);
            }
        } else if (msg.type === "peer-joined") {
            if (isPhone) await rtc.initiatePeer(msg.peer.id);
        } else if (msg.type === "peer-left") {
            rtc.removePeer(msg.peerId);
            el.rtcDot.classList.remove("online");
            el.rtcText.textContent = "Menunggu HP...";
        } else if (msg.type === "offer" || msg.type === "answer") {
            await rtc.handleOfferOrAnswer(msg.from, msg.sdp);
        } else if (msg.type === "ice") {
            await rtc.handleIceCandidate(msg.from, msg.candidate);
        }
    }
});

const rtc = new ControlRtcPeer({
    sendSignal: (payload) => signal.send(payload),
    onRemoteStream: (_peerId, stream) => {
        el.rtcDot.classList.add("online");
        el.rtcText.textContent = "HP Terhubung (Live)";
        if (isCleanView) {
            el.cleanVideo.srcObject = stream;
        } else {
            el.remoteVideo.srcObject = stream;
        }
    },
    onChannelOpen: () => {
        el.rtcDot.classList.add("online");
        el.rtcText.textContent = isPhone ? "Terhubung ke Laptop" : "HP Terhubung (Live)";
    },
    onBinaryMessage: (_peerId, buf) => {
        const pkt = decodeMouseDelta(buf);
        if (!pkt) return;
        if (pkt.type === HID_TYPE.MOUSE_MOVE) {
            forwardToBridge({ cmd: "move", dx: pkt.dx, dy: pkt.dy });
        } else if (pkt.type === HID_TYPE.MOUSE_SCROLL) {
            forwardToBridge({ cmd: "scroll", dx: pkt.dx, dy: pkt.dy });
        }
    },
    onJsonMessage: async (_peerId, msg) => {
        if (msg.type === "teleprompter") {
            el.teleOverlay.textContent = msg.text || "";
            el.teleOverlay.classList.toggle("hidden", !msg.text);
        } else if (msg.type === "click") {
            forwardToBridge({ cmd: "click", button: msg.button || "left" });
        } else if (msg.type === "key") {
            forwardToBridge({ cmd: "key", key: msg.key });
        } else if (msg.type === "text") {
            forwardToBridge({ cmd: "text", text: msg.text });
        } else if (msg.type === "media") {
            forwardToBridge({ cmd: "media", action: msg.action });
        } else if (msg.type === "clipboard") {
            try { await navigator.clipboard?.writeText(msg.text || ""); } catch {}
            forwardToBridge({ cmd: "clipboard", text: msg.text || "" });
        }
    }
});

if (isCleanView) {
    el.app.classList.add("hidden");
    el.cleanStage.classList.remove("hidden");
} else if (isPhone) {
    el.phoneView.classList.remove("hidden");
} else {
    el.receiverView.classList.remove("hidden");
    el.qrBox.innerHTML = renderQrSvg(urls.controllerUrl, 3);
    el.roomCodeEl.textContent = roomCode;
    connectBridge();
}

el.bridgePill?.addEventListener("click", async () => {
    if (bridgeWs && bridgeWs.readyState === WebSocket.OPEN) return;
    try {
        const res = await fetch("./bridge/meteor-control-bridge.ps1");
        const psCode = await res.text();
        const utf16 = new Uint8Array(psCode.length * 2);
        for (let i = 0; i < psCode.length; i++) {
            const code = psCode.charCodeAt(i);
            utf16[i * 2] = code & 0xff;
            utf16[i * 2 + 1] = (code >> 8) & 0xff;
        }
        let bin = "";
        for (let i = 0; i < utf16.length; i++) bin += String.fromCharCode(utf16[i]);
        const encoded = globalThis.btoa(bin);
        const bat = `@echo off\r\npowershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encoded}\r\n`;
        const blob = new Blob([bat], { type: "application/bat" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "Meteor-Control-Bridge.bat";
        a.click();
        URL.revokeObjectURL(url);
        el.bridgeText.textContent = "Terunduh! Klik 2x filenya";
    } catch {
        el.bridgeText.textContent = "Gagal mengunduh Bridge";
    }
});

el.copyObs?.addEventListener("click", async () => {
    await navigator.clipboard?.writeText(urls.cleanViewUrl);
    el.copyObs.textContent = "URL Clean View Disalin!";
    setTimeout(() => { el.copyObs.textContent = "Salin URL Clean View (OBS)"; }, 1800);
});

el.copyLink?.addEventListener("click", async () => {
    await navigator.clipboard?.writeText(urls.controllerUrl);
    el.copyLink.textContent = "Link Disalin!";
    setTimeout(() => { el.copyLink.textContent = "Salin Link Controller"; }, 1800);
});

el.pipBtn?.addEventListener("click", async () => {
    try {
        if (document.pictureInPictureElement) {
            await document.exitPictureInPicture();
        } else if (el.remoteVideo.requestPictureInPicture) {
            await el.remoteVideo.requestPictureInPicture();
        }
    } catch {}
});

el.fsBtn?.addEventListener("click", () => {
    el.remoteVideo.requestFullscreen?.().catch(() => {});
});

el.teleInput?.addEventListener("input", () => {
    rtc.sendHidJson({ type: "teleprompter", text: el.teleInput.value });
});

for (const tab of document.querySelectorAll(".ctrl-tab")) {
    tab.addEventListener("click", () => {
        for (const t of document.querySelectorAll(".ctrl-tab")) t.classList.remove("active");
        tab.classList.add("active");
        const target = tab.dataset.tab;
        document.getElementById("ctrl-tab-cam").classList.toggle("hidden", target !== "cam");
        document.getElementById("ctrl-tab-hid").classList.toggle("hidden", target !== "hid");
        document.getElementById("ctrl-tab-media").classList.toggle("hidden", target !== "media");
    });
}

let facingMode = "environment";
let micMuted = false;
let localStream = null;

async function startPhoneMedia() {
    if (localStream) {
        for (const t of localStream.getTracks()) t.stop();
    }
    try {
        localStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: { echoCancellation: true, noiseSuppression: true }
        });
        el.localVideo.srcObject = localStream;
        rtc.setLocalStream(localStream);
        el.startCam.textContent = "Kamera & Mic Aktif";
    } catch (err) {
        el.rtcText.textContent = `Izin Kamera/Mic ditolak: ${err?.message || "cek izin browser"}`;
    }
}

el.startCam?.addEventListener("click", () => startPhoneMedia());
el.flipCam?.addEventListener("click", () => {
    facingMode = facingMode === "environment" ? "user" : "environment";
    if (localStream) startPhoneMedia();
});
el.muteMic?.addEventListener("click", () => {
    micMuted = !micMuted;
    if (localStream) {
        for (const t of localStream.getAudioTracks()) t.enabled = !micMuted;
    }
    el.muteMic.textContent = micMuted ? "Unmute Mic" : "Mute Mic";
});

const tpPointers = new Map();
let tpLast = null;
let tpMoved = false;
let tpAccX = 0;
let tpAccY = 0;

el.trackpad?.addEventListener("pointerdown", (e) => {
    el.trackpad.setPointerCapture?.(e.pointerId);
    tpPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    tpLast = { x: e.clientX, y: e.clientY };
    tpMoved = false;
    tpAccX = 0;
    tpAccY = 0;
});

el.trackpad?.addEventListener("pointermove", (e) => {
    if (!tpPointers.has(e.pointerId) || !tpLast) return;
    tpPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const dx = (e.clientX - tpLast.x) * 1.8;
    const dy = (e.clientY - tpLast.y) * 1.8;
    tpLast = { x: e.clientX, y: e.clientY };
    if (Math.hypot(dx, dy) > 1) tpMoved = true;

    tpAccX += dx;
    tpAccY += dy;
    const sendX = Math.trunc(tpAccX);
    const sendY = Math.trunc(tpAccY);
    if (sendX === 0 && sendY === 0) return;
    tpAccX -= sendX;
    tpAccY -= sendY;

    if (tpPointers.size >= 2) {
        rtc.sendHidBinary(encodeMouseDelta(HID_TYPE.MOUSE_SCROLL, sendX, sendY));
    } else {
        rtc.sendHidBinary(encodeMouseDelta(HID_TYPE.MOUSE_MOVE, sendX, sendY));
    }
});

el.trackpad?.addEventListener("pointerup", (e) => {
    const count = tpPointers.size;
    tpPointers.delete(e.pointerId);
    if (!tpMoved && count === 1) {
        rtc.sendHidJson({ type: "click", button: "left" });
    } else if (!tpMoved && count === 2) {
        rtc.sendHidJson({ type: "click", button: "right" });
    }
    if (tpPointers.size === 0) tpLast = null;
});

el.lclick?.addEventListener("click", () => rtc.sendHidJson({ type: "click", button: "left" }));
el.rclick?.addEventListener("click", () => rtc.sendHidJson({ type: "click", button: "right" }));

for (const btn of document.querySelectorAll("[data-key]")) {
    btn.addEventListener("click", () => rtc.sendHidJson({ type: "key", key: btn.dataset.key }));
}

function sendKeyboardText() {
    const val = el.keyInput.value;
    if (!val) return;
    rtc.sendHidJson({ type: "text", text: val });
    el.keyInput.value = "";
}

el.sendText?.addEventListener("click", sendKeyboardText);
el.keyInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        e.preventDefault();
        sendKeyboardText();
    }
});

for (const btn of document.querySelectorAll("[data-media]")) {
    btn.addEventListener("click", () => rtc.sendHidJson({ type: "media", action: btn.dataset.media }));
}

el.sendClip?.addEventListener("click", () => {
    const val = el.clipInput.value;
    if (!val) return;
    rtc.sendHidJson({ type: "clipboard", text: val });
    el.sendClip.textContent = "Terkirim ke Laptop!";
    setTimeout(() => { el.sendClip.textContent = "Kirim ke Clipboard Laptop"; }, 1800);
});

(async function init() {
    await rtc.loadIceConfig();
    signal.connect({
        roomCode,
        name: isPhone ? "HP Controller" : "Laptop",
        device: isPhone ? "mobile" : "desktop"
    });
})();
