import { mountMeteorShell } from "../core/meteor-shell.js";
import { renderQrSvg } from "../drop/drop-qr.js";
import { HID_TYPE, encodeMouseDelta, buildControlUrls } from "./control-protocol.js";
import { ControlRtcPeer } from "./control-rtc.js";
import { ControlSignalClient } from "./control-signal.js";
import { loadOrCreateHostSession, readPhoneSession, rotateHostSession, stripPinFromUrl } from "./control-session.js";
import { PhoneMedia, createWakeLock, playWithAudioFallback } from "./control-media.js";
import { TrackpadGestures, bindTrackpad } from "./control-trackpad.js";
import {
    ControlBridgeClient,
    binaryToBridgeCommand,
    buildBridgeCommand,
    jsonToBridgeCommand
} from "./control-bridge-client.js";

const LAPTOP_NAME = "Laptop";
const PHONE_NAME = "HP Controller";
const CLEAN_NAME = "OBS Clean View";
const NO_PIN_MESSAGE = "Link ini tidak memuat PIN. Scan ulang QR di laptop.";
const UNSAFE_MESSAGE = "Ruang ini tidak bisa dikunci dengan PIN. Klik Ruang Baru.";
const STATE_RANK = { connected: 4, reconnecting: 3, connecting: 2, failed: 1 };

const params = new URLSearchParams(window.location.search);
const urlRoom = (params.get("room") || "").trim().toUpperCase();
const isCleanView = params.get("view") === "clean";
const isPhone = Boolean(urlRoom) && !isCleanView;
const isLaptop = !urlRoom;
const targetRole = isPhone ? "laptop" : "phone";

if (!isCleanView) {
    mountMeteorShell(document, { activeNav: "tools" });
}

const session = urlRoom ? readPhoneSession(window.location.search) : loadOrCreateHostSession();
if (isPhone) stripPinFromUrl(window);

const roomCode = session.roomCode;
const roomPin = session.pin;
const urls = buildControlUrls(window.location.origin, roomCode, roomPin);

const el = {
    app: document.getElementById("ctrl-app"),
    cleanStage: document.getElementById("ctrl-clean-stage"),
    cleanVideo: document.getElementById("ctrl-clean-video"),
    cleanStatus: document.getElementById("ctrl-clean-status"),
    rtcDot: document.getElementById("ctrl-rtc-dot"),
    rtcText: document.getElementById("ctrl-rtc-text"),
    routePill: document.getElementById("ctrl-route-pill"),
    routeText: document.getElementById("ctrl-route-text"),
    receiverView: document.getElementById("ctrl-receiver-view"),
    phoneView: document.getElementById("ctrl-phone-view"),
    remoteVideo: document.getElementById("ctrl-remote-video"),
    videoEmpty: document.getElementById("ctrl-video-empty"),
    unmute: document.getElementById("ctrl-unmute"),
    copyObs: document.getElementById("ctrl-copy-obs"),
    pipBtn: document.getElementById("ctrl-pip-btn"),
    fsBtn: document.getElementById("ctrl-fs-btn"),
    teleInput: document.getElementById("ctrl-tele-input"),
    qrBox: document.getElementById("ctrl-qr-box"),
    roomCodeEl: document.getElementById("ctrl-room-code"),
    copyLink: document.getElementById("ctrl-copy-link"),
    newRoom: document.getElementById("ctrl-new-room"),
    bridgeDot: document.getElementById("ctrl-bridge-dot"),
    bridgeText: document.getElementById("ctrl-bridge-text"),
    bridgeHint: document.getElementById("ctrl-bridge-hint"),
    bridgeCmd: document.getElementById("ctrl-bridge-cmd"),
    bridgeCopy: document.getElementById("ctrl-bridge-copy"),
    bridgeRetry: document.getElementById("ctrl-bridge-retry"),
    hidToggle: document.getElementById("ctrl-hid-toggle"),
    hidActivity: document.getElementById("ctrl-hid-activity"),
    phoneNote: document.getElementById("ctrl-phone-note"),
    localVideo: document.getElementById("ctrl-local-video"),
    teleOverlay: document.getElementById("ctrl-tele-overlay"),
    startCam: document.getElementById("ctrl-start-cam"),
    flipCam: document.getElementById("ctrl-flip-cam"),
    muteMic: document.getElementById("ctrl-mute-mic"),
    quality: document.getElementById("ctrl-quality"),
    trackpad: document.getElementById("ctrl-trackpad"),
    lclick: document.getElementById("ctrl-lclick"),
    rclick: document.getElementById("ctrl-rclick"),
    keyInput: document.getElementById("ctrl-key-input"),
    sendText: document.getElementById("ctrl-send-text"),
    clipInput: document.getElementById("ctrl-clip-input"),
    sendClip: document.getElementById("ctrl-send-clip")
};

const view = {
    signal: "connecting",
    fatal: "",
    lockRetried: false,
    locked: false,
    selfId: "",
    rtc: "idle",
    route: "",
    bridge: { state: "idle", gaveUp: false, info: null },
    bridgeSlow: false,
    hidEnabled: true,
    audioBlocked: false,
    phoneNote: "",
    phoneBridge: null
};
const peerMeta = new Map();
const peerStates = new Map();

function roleOfPeer(peer) {
    if (peer?.device === "mobile") return "phone";
    return peer?.name === CLEAN_NAME ? "clean" : "laptop";
}

function rememberPeer(peer) {
    if (!peer || !peer.id) return;
    peerMeta.set(peer.id, { name: peer.name, device: peer.device, role: roleOfPeer(peer) });
}

function isPairedPhone(peerId) {
    return isLaptop && peerMeta.get(peerId)?.role === "phone";
}

function isFromLaptop(peerId) {
    return isPhone && peerMeta.get(peerId)?.role === "laptop";
}

function computeStatus() {
    if (view.fatal) return { text: view.fatal, online: false };
    if (view.signal === "connecting") return { text: "Menghubungkan ke server...", online: false };
    if (view.signal === "reconnecting") return { text: "Menyambung ulang ke server...", online: false };
    if (view.signal === "closed") return { text: "Koneksi ke server ditutup", online: false };
    if (isLaptop && !view.locked) return { text: "Mengamankan ruang...", online: false };
    const other = isPhone ? "laptop" : "HP";
    if (view.rtc === "connected") return { text: isPhone ? "Terhubung ke Laptop" : "HP Terhubung (Live)", online: true };
    if (view.rtc === "connecting") return { text: `Menyambungkan ke ${other}...`, online: false };
    if (view.rtc === "reconnecting") return { text: `Menyambung ulang ke ${other}...`, online: false };
    if (view.rtc === "failed") {
        return {
            text: rtc.turnConfigured
                ? `Koneksi ke ${other} gagal. Muat ulang halaman di kedua perangkat.`
                : "Koneksi gagal. Samakan Wi-Fi HP dan laptop, atau aktifkan server TURN.",
            online: false
        };
    }
    return { text: isPhone ? "Terhubung ke ruang, menunggu laptop..." : "Menunggu HP...", online: false };
}

function renderStatus() {
    const { text, online } = computeStatus();
    el.rtcText.textContent = text;
    el.rtcDot.classList.toggle("online", online);
    if (isCleanView) {
        el.cleanStatus.textContent = online ? (el.cleanVideo.srcObject ? "" : "Menunggu kamera HP...") : text;
    }
}

function renderRoute() {
    const labels = { direct: "Jalur langsung (P2P)", relay: "Jalur relay (TURN)" };
    const label = view.rtc === "connected" ? labels[view.route] : "";
    el.routePill?.classList.toggle("hidden", !label);
    if (el.routeText) el.routeText.textContent = label || "";
}

function recomputeRtc() {
    let best = "idle";
    for (const [id, meta] of peerMeta) {
        if (meta.role !== targetRole) continue;
        const state = peerStates.get(id) || "connecting";
        if ((STATE_RANK[state] || 0) > (STATE_RANK[best] || 0)) best = state;
    }
    view.rtc = best;
    if (best !== "connected") view.route = "";
    renderStatus();
    renderRoute();
}

async function refreshRoute() {
    if (view.rtc !== "connected") return;
    for (const [id, meta] of peerMeta) {
        if (meta.role !== targetRole || peerStates.get(id) !== "connected") continue;
        view.route = await rtc.getRoute(id);
        renderRoute();
        return;
    }
}

let qrRendered = false;
function renderQr() {
    if (!el.qrBox || qrRendered) return;
    qrRendered = true;
    el.qrBox.classList.remove("ctrl-qr-pending");
    try {
        el.qrBox.innerHTML = renderQrSvg(urls.controllerUrl, 3);
    } catch {
        el.qrBox.classList.add("ctrl-qr-pending");
        el.qrBox.textContent = "QR terlalu panjang untuk alamat ini. Pakai tombol Salin Link Controller.";
    }
}

function applyRoomState(room) {
    if (!isLaptop || !room) return;
    if (room.access === "pin") {
        view.locked = true;
        if (view.fatal === UNSAFE_MESSAGE) view.fatal = "";
        renderQr();
        renderStatus();
        return;
    }
    view.locked = false;
    if (room.hostId === view.selfId) {
        signal.send({ type: "set-access", mode: "pin", pin: roomPin });
        renderStatus();
        return;
    }
    view.fatal = UNSAFE_MESSAGE;
    renderStatus();
}

let lockTimer = null;
function startLockCountdown(seconds) {
    if (lockTimer) clearInterval(lockTimer);
    let left = seconds;
    const tick = () => {
        if (left <= 0) {
            clearInterval(lockTimer);
            lockTimer = null;
            view.fatal = "";
            renderStatus();
            signal.retry();
            return;
        }
        view.fatal = `Terlalu banyak PIN salah. Mencoba lagi dalam ${left} detik.`;
        renderStatus();
        left--;
    };
    tick();
    lockTimer = setInterval(tick, 1000);
}

function clearRemoteVideo() {
    const target = isCleanView ? el.cleanVideo : el.remoteVideo;
    if (target) target.srcObject = null;
    view.audioBlocked = false;
    renderVideoState();
}

function renderVideoState() {
    const target = isCleanView ? el.cleanVideo : el.remoteVideo;
    el.videoEmpty?.classList.toggle("hidden", Boolean(target?.srcObject));
    el.unmute?.classList.toggle("hidden", !view.audioBlocked);
    renderStatus();
}

async function attachRemoteStream(stream) {
    const target = isCleanView ? el.cleanVideo : el.remoteVideo;
    if (!target || isPhone) return;
    if (target.srcObject !== stream) target.srcObject = stream;
    const outcome = await playWithAudioFallback(target);
    view.audioBlocked = !isCleanView && outcome === "muted" && stream.getAudioTracks().length > 0;
    renderVideoState();
}

function sendToPhones(payload) {
    for (const [id, meta] of peerMeta) {
        if (meta.role === "phone") rtc.sendHidJsonTo(id, payload);
    }
}

function sendBridgeStatus(peerId) {
    rtc.sendHidJsonTo(peerId, {
        type: "bridge",
        state: view.bridge.state,
        enabled: view.hidEnabled,
        platform: view.bridge.info?.platform || ""
    });
}

function broadcastBridgeStatus() {
    for (const [id, meta] of peerMeta) {
        if (meta.role === "phone") sendBridgeStatus(id);
    }
}

function sendTeleprompter() {
    sendToPhones({ type: "teleprompter", text: el.teleInput?.value || "" });
}

function describeCommand(command) {
    if (command.cmd === "move" || command.cmd === "scroll") return `${command.cmd} ${command.dx},${command.dy}`;
    if (command.cmd === "click") return `klik ${command.button}`;
    if (command.cmd === "key") return `tombol ${command.key}`;
    if (command.cmd === "media") return `media ${command.action}`;
    if (command.cmd === "text") return `ketik ${command.text.length} karakter`;
    if (command.cmd === "clipboard") return `clipboard ${command.text.length} karakter`;
    return command.cmd;
}

let lastActivityAt = 0;
function noteActivity(command, outcome) {
    const now = performance.now();
    const motion = command.cmd === "move" || command.cmd === "scroll";
    if (outcome === "ok" && motion && now - lastActivityAt < 250) return;
    lastActivityAt = now;
    let suffix = "";
    if (outcome === "off") suffix = " (dimatikan di laptop)";
    else if (outcome === "offline") suffix = " (OS Bridge belum aktif)";
    else if (outcome === "browser") suffix = " (disalin ke clipboard browser)";
    if (el.hidActivity) el.hidActivity.textContent = `Aktivitas HP: ${describeCommand(command)}${suffix}`;
}

async function handleHidCommand(command) {
    if (!command || !bridge) return;
    if (!view.hidEnabled) {
        noteActivity(command, "off");
        return;
    }
    const motion = command.cmd === "move" || command.cmd === "scroll";
    const delivered = motion ? bridge.sendMotion(command.cmd, command.dx, command.dy) : bridge.send(command);
    if (delivered) {
        noteActivity(command, "ok");
        return;
    }
    if (command.cmd === "clipboard") {
        try {
            await navigator.clipboard.writeText(command.text);
            noteActivity(command, "browser");
            return;
        } catch {}
    }
    noteActivity(command, "offline");
}

function renderHidBanners() {
    const state = view.phoneBridge;
    let text = "";
    if (!state) text = "Menunggu status laptop...";
    else if (!state.enabled) text = "Kontrol OS dimatikan di laptop.";
    else if (state.state !== "online") text = "OS Bridge belum aktif di laptop. Jalankan perintah yang tampil di layar laptop.";
    for (const banner of document.querySelectorAll("[data-hid-banner]")) {
        banner.textContent = text;
        banner.classList.toggle("hidden", !text);
    }
}

function renderPhoneNote() {
    if (!el.phoneNote) return;
    el.phoneNote.textContent = view.phoneNote;
    el.phoneNote.classList.toggle("hidden", !view.phoneNote);
}

function renderBridge() {
    if (!isLaptop) return;
    const { state, gaveUp, info } = view.bridge;
    const labels = {
        idle: "OS Bridge: Memeriksa...",
        connecting: "OS Bridge: Memeriksa...",
        online: `OS Bridge: Aktif${info?.platform ? ` (${info.platform})` : ""}`,
        offline: gaveUp ? "OS Bridge: Belum aktif" : "OS Bridge: Mencari...",
        blocked: "OS Bridge: Diblokir browser",
        mismatch: "OS Bridge: Versi tidak cocok",
        replaced: "OS Bridge: Dipakai tab lain"
    };
    const hints = {
        online: "Siap. HP bisa mengontrol mouse, keyboard, media, dan clipboard laptop.",
        offline: "Jalankan perintah di bawah di terminal laptop dan biarkan jendelanya terbuka. Halaman ini tersambung otomatis.",
        blocked: "Browser ini memblokir koneksi ke bridge lokal. Pakai Chrome, Edge, atau Firefox di laptop.",
        mismatch: "Versi bridge tidak cocok dengan halaman ini. Jalankan ulang perintah di bawah untuk memperbarui.",
        replaced: "Bridge sedang dipakai tab Control lain. Tutup tab itu, lalu klik Sambungkan.",
        connecting: view.bridgeSlow ? "Jika Chrome meminta izin akses perangkat lokal, pilih Izinkan." : ""
    };
    el.bridgeDot.classList.toggle("online", state === "online");
    el.bridgeText.textContent = labels[state] || labels.idle;
    el.bridgeHint.textContent = hints[state] || "";
    el.bridgeRetry.classList.toggle("hidden", state === "online");
}

let bridgeSlowTimer = null;
function onBridgeState({ state, gaveUp, info }) {
    view.bridge = { state, gaveUp, info };
    if (bridgeSlowTimer) {
        clearTimeout(bridgeSlowTimer);
        bridgeSlowTimer = null;
    }
    view.bridgeSlow = false;
    if (state === "connecting") {
        bridgeSlowTimer = setTimeout(() => {
            view.bridgeSlow = true;
            renderBridge();
        }, 3000);
    }
    renderBridge();
    broadcastBridgeStatus();
}

const bridge = isLaptop ? new ControlBridgeClient({ onState: onBridgeState }) : null;

const signal = new ControlSignalClient({
    onStatus: (status) => {
        view.signal = status === "error" ? "closed" : status;
        if (status === "online" && !lockTimer && view.fatal !== UNSAFE_MESSAGE) view.fatal = "";
        renderStatus();
    },
    onFatalError: (message, code) => {
        view.fatal = message;
        renderStatus();
        if (code === "PIN_LOCKED" && !view.lockRetried) {
            view.lockRetried = true;
            startLockCountdown(60);
        }
    },
    onMessage: async (msg) => {
        try {
            await handleSignalMessage(msg);
        } catch {}
    }
});

async function handleSignalMessage(msg) {
    if (msg.type === "welcome") {
        view.selfId = msg.selfId;
        rtc.setSelfId(msg.selfId);
        peerMeta.clear();
        for (const peer of msg.peers || []) rememberPeer(peer);
        rtc.syncPeers([...peerMeta.keys()]);
        for (const id of [...peerStates.keys()]) {
            if (!peerMeta.has(id)) peerStates.delete(id);
        }
        view.phoneBridge = null;
        applyRoomState(msg.room);
        recomputeRtc();
        renderHidBanners();
        if (isPhone) {
            for (const [id, meta] of peerMeta) {
                if (meta.role !== "phone") await rtc.initiatePeer(id);
            }
        }
    } else if (msg.type === "room-state") {
        applyRoomState(msg);
    } else if (msg.type === "peer-joined") {
        rememberPeer(msg.peer);
        recomputeRtc();
        if (isPhone && roleOfPeer(msg.peer) !== "phone") await rtc.initiatePeer(msg.peer.id);
    } else if (msg.type === "peer-updated") {
        rememberPeer(msg.peer);
    } else if (msg.type === "peer-left") {
        const meta = peerMeta.get(msg.peerId);
        peerMeta.delete(msg.peerId);
        peerStates.delete(msg.peerId);
        rtc.removePeer(msg.peerId);
        if (meta?.role === "phone" && !isPhone) clearRemoteVideo();
        recomputeRtc();
    } else if (msg.type === "offer" || msg.type === "answer") {
        await rtc.handleOfferOrAnswer(msg.from, msg.sdp);
    } else if (msg.type === "ice") {
        await rtc.handleIceCandidate(msg.from, msg.candidate);
    } else if (msg.type === "error" && isLaptop && msg.message) {
        view.fatal = msg.message;
        renderStatus();
    }
}

const rtc = new ControlRtcPeer({
    role: isPhone ? "offerer" : "answerer",
    sendSignal: (payload) => signal.send(payload),
    onPeerState: (peerId, state) => {
        if (state === "closed") peerStates.delete(peerId);
        else peerStates.set(peerId, state);
        recomputeRtc();
        if (state === "connected") setTimeout(refreshRoute, 1500);
    },
    onRemoteStream: (_peerId, stream) => {
        attachRemoteStream(stream);
    },
    onChannelOpen: (peerId) => {
        if (!isPairedPhone(peerId)) return;
        sendTeleprompter();
        sendBridgeStatus(peerId);
    },
    onBinaryMessage: (peerId, buf) => {
        if (!isPairedPhone(peerId)) return;
        handleHidCommand(binaryToBridgeCommand(buf));
    },
    onJsonMessage: (peerId, msg) => {
        if (isPhone) {
            if (!isFromLaptop(peerId)) return;
            if (msg.type === "teleprompter") {
                el.teleOverlay.textContent = msg.text || "";
                el.teleOverlay.classList.toggle("hidden", !msg.text);
            } else if (msg.type === "bridge") {
                view.phoneBridge = { state: msg.state, enabled: msg.enabled !== false };
                renderHidBanners();
            }
            return;
        }
        if (!isPairedPhone(peerId)) return;
        handleHidCommand(jsonToBridgeCommand(msg));
    }
});

function copyText(button, text, doneLabel, idleLabel) {
    return Promise.resolve()
        .then(() => navigator.clipboard.writeText(text))
        .then(() => {
            button.textContent = doneLabel;
        })
        .catch(() => {
            button.textContent = "Gagal menyalin";
        })
        .finally(() => {
            setTimeout(() => {
                button.textContent = idleLabel;
            }, 1800);
        });
}

if (isCleanView) {
    el.app.classList.add("hidden");
    el.cleanStage.classList.remove("hidden");
    el.cleanVideo.addEventListener("playing", renderVideoState);
} else if (isPhone) {
    el.phoneView.classList.remove("hidden");
    renderHidBanners();
} else {
    el.receiverView.classList.remove("hidden");
    el.roomCodeEl.textContent = roomCode;
    el.bridgeCmd.textContent = buildBridgeCommand(window.location.origin);
    el.remoteVideo.addEventListener("playing", renderVideoState);
    renderBridge();
}

el.copyObs?.addEventListener("click", () => {
    copyText(el.copyObs, urls.cleanViewUrl, "URL Clean View Disalin!", "Salin URL Clean View (OBS)");
});

el.copyLink?.addEventListener("click", () => {
    copyText(el.copyLink, urls.controllerUrl, "Link Disalin!", "Salin Link Controller");
});

el.bridgeCopy?.addEventListener("click", () => {
    copyText(el.bridgeCopy, buildBridgeCommand(window.location.origin), "Perintah Disalin!", "Salin Perintah");
});

el.bridgeRetry?.addEventListener("click", () => bridge?.retryNow());

el.hidToggle?.addEventListener("change", () => {
    view.hidEnabled = el.hidToggle.checked;
    broadcastBridgeStatus();
});

el.newRoom?.addEventListener("click", () => {
    rotateHostSession();
    window.location.reload();
});

el.unmute?.addEventListener("click", () => {
    el.remoteVideo.muted = false;
    el.remoteVideo.play?.().catch(() => {});
    view.audioBlocked = false;
    renderVideoState();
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

el.teleInput?.addEventListener("input", sendTeleprompter);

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

const media = isPhone
    ? new PhoneMedia({
        onStream: (stream) => {
            el.localVideo.srcObject = stream;
            rtc.setLocalStream(stream);
            rtc.setVideoBitrate(media.maxBitrate);
            el.startCam.textContent = "Kamera & Mic Aktif";
            view.phoneNote = "";
            renderPhoneNote();
        },
        onError: (message) => {
            view.phoneNote = message;
            renderPhoneNote();
        },
        onEnded: (kind) => {
            view.phoneNote = kind === "video"
                ? "Kamera berhenti. Ketuk Aktifkan Kamera & Mic untuk memulai lagi."
                : "Mic berhenti. Ketuk Aktifkan Kamera & Mic untuk memulai lagi.";
            renderPhoneNote();
        }
    })
    : null;
const wake = isPhone ? createWakeLock() : null;

el.startCam?.addEventListener("click", () => media.start());
el.flipCam?.addEventListener("click", () => media.flip());
el.quality?.addEventListener("change", () => media.setQuality(el.quality.value));
el.muteMic?.addEventListener("click", () => {
    const muted = media.setMuted(!media.muted);
    el.muteMic.textContent = muted ? "Unmute Mic" : "Mute Mic";
});

if (isPhone) {
    const gestures = new TrackpadGestures({
        onMove: (dx, dy) => rtc.sendHidBinary(encodeMouseDelta(HID_TYPE.MOUSE_MOVE, dx, dy)),
        onScroll: (dx, dy) => rtc.sendHidBinary(encodeMouseDelta(HID_TYPE.MOUSE_SCROLL, dx, dy)),
        onClick: (button) => rtc.sendHidJson({ type: "click", button })
    });
    bindTrackpad(el.trackpad, gestures);
    wake.enable();
}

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

window.addEventListener("online", () => signal.reconnectNow());

document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    signal.reconnectNow();
    signal.probe();
    if (bridge && view.bridge.gaveUp) bridge.retryNow();
    media?.ensureLive();
});

window.addEventListener("pagehide", () => {
    signal.disconnect();
    rtc.closeAll();
    bridge?.stop();
    media?.stop();
    wake?.disable();
});

window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    signal.retry();
    bridge?.start();
    wake?.enable();
});

setInterval(refreshRoute, 5000);

(async function init() {
    renderStatus();
    renderVideoState();
    renderPhoneNote();
    if (isCleanView && !urlRoom) {
        view.fatal = "Link clean view tidak lengkap. Salin lagi dari halaman Meteor Control di laptop.";
        renderStatus();
        return;
    }
    if (!isLaptop && !roomPin) {
        view.fatal = NO_PIN_MESSAGE;
        renderStatus();
        return;
    }
    await rtc.loadIceConfig();
    const identity = isPhone
        ? { name: PHONE_NAME, device: "mobile" }
        : { name: isCleanView ? CLEAN_NAME : LAPTOP_NAME, device: "desktop" };
    signal.connect({ roomCode, name: identity.name, device: identity.device, pin: roomPin });
    bridge?.start();
})();
