import {
    generateDropRoomCode,
    extractDropRoomCode,
    getDropRoomFromLocation,
    buildDropInviteUrl,
    generateCosmicDeviceName,
    detectDeviceType,
    getDeviceIcon,
    getDeviceLabel,
    formatBytes,
    formatSpeed,
    formatEta,
    appendSafeDropText
} from "./drop-utils.js";
import { renderQrSvg } from "./drop-qr.js";
import { DropSignalClient } from "./drop-signal.js";
import { DropRtcMesh } from "./drop-rtc.js";
import { DropTransferEngine } from "./drop-transfer.js";

const STORAGE_DEVICE_NAME_KEY = "meteor_drop_device_name";

export function createDropApp(doc = document) {
    const el = {
        connDot: doc.getElementById("drop-conn-dot"),
        connText: doc.getElementById("drop-conn-text"),
        selfBtn: doc.getElementById("drop-self-btn"),
        selfIcon: doc.getElementById("drop-self-icon"),
        selfName: doc.getElementById("drop-self-name"),
        modeNearby: doc.getElementById("drop-mode-nearby"),
        modeRoom: doc.getElementById("drop-mode-room"),
        peersHeading: doc.getElementById("drop-peers-heading"),
        roomPanel: doc.getElementById("drop-room-panel"),
        qrBox: doc.getElementById("drop-qr-box"),
        roomCode: doc.getElementById("drop-room-code"),
        copyLinkBtn: doc.getElementById("drop-copy-link-btn"),
        newRoomBtn: doc.getElementById("drop-new-room-btn"),
        joinForm: doc.getElementById("drop-join-form"),
        joinInput: doc.getElementById("drop-join-input"),
        emptyRadar: doc.getElementById("drop-empty-radar"),
        emptyHint: doc.getElementById("drop-empty-hint"),
        peerList: doc.getElementById("drop-peer-list"),
        offerStack: doc.getElementById("drop-offer-stack"),
        targetHint: doc.getElementById("drop-target-hint"),
        dropZone: doc.getElementById("drop-zone"),
        fileInput: doc.getElementById("drop-file-input"),
        transferList: doc.getElementById("drop-transfer-list"),
        textForm: doc.getElementById("drop-text-form"),
        textInput: doc.getElementById("drop-text-input"),
        textSend: doc.getElementById("drop-text-send"),
        textList: doc.getElementById("drop-text-list"),
        toastLayer: doc.getElementById("drop-toast-layer")
    };

    const state = {
        mode: "nearby",
        roomCode: "",
        selfId: "",
        deviceType: detectDeviceType(),
        deviceName: loadSavedDeviceName(),
        peers: new Map(),
        channelStates: new Map(),
        selectedPeerId: null,
        transfers: new Map(),
        completedFiles: new Map(),
        offers: new Map(),
        texts: []
    };

    function loadSavedDeviceName() {
        try {
            const saved = localStorage.getItem(STORAGE_DEVICE_NAME_KEY);
            if (saved && saved.trim()) return saved.trim().slice(0, 40);
            const generated = generateCosmicDeviceName();
            localStorage.setItem(STORAGE_DEVICE_NAME_KEY, generated);
            return generated;
        } catch {
            return generateCosmicDeviceName();
        }
    }

    function showToast(text) {
        const node = doc.createElement("div");
        node.className = "drop-toast";
        node.textContent = text;
        el.toastLayer.appendChild(node);
        setTimeout(() => node.remove(), 3400);
    }

    async function copyText(text, label) {
        try {
            if (navigator?.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                const ta = doc.createElement("textarea");
                ta.value = text;
                ta.style.position = "fixed";
                ta.style.opacity = "0";
                doc.body.appendChild(ta);
                ta.select();
                doc.execCommand("copy");
                ta.remove();
            }
            showToast(label);
        } catch {
            showToast("Gagal menyalin ke clipboard.");
        }
    }

    function setConnStatus(status) {
        const labels = {
            connecting: { text: "Menghubungkan...", cls: "" },
            reconnecting: { text: "Menyambung ulang...", cls: "" },
            online: {
                text: state.mode === "room" ? `Ruang ${state.roomCode}` : "Radar Wi-Fi Aktif",
                cls: "online"
            },
            error: { text: "Terputus", cls: "error" },
            closed: { text: "Nonaktif", cls: "" }
        };
        const info = labels[status] || labels.connecting;
        el.connText.textContent = info.text;
        el.connDot.className = `drop-dot ${info.cls}`.trim();
    }

    function getPeerName(peerId) {
        return state.peers.get(peerId)?.name || "Perangkat";
    }

    function ensureSelectedPeer() {
        if (state.selectedPeerId && state.peers.has(state.selectedPeerId)) return;
        const ready = [...state.peers.keys()].find((id) => state.channelStates.get(id) === "open");
        state.selectedPeerId = ready || [...state.peers.keys()][0] || null;
    }

    function makeRi(cls) {
        const i = doc.createElement("i");
        i.className = cls;
        i.setAttribute("aria-hidden", "true");
        return i;
    }

    function updateTargetHint() {
        ensureSelectedPeer();
        if (!state.selectedPeerId) {
            el.targetHint.textContent = state.mode === "room"
                ? `Menunggu perangkat lain masuk ke ruang ${state.roomCode} (scan QR atau bagikan link).`
                : "Buka halaman ini di HP/laptop pada Wi-Fi yang sama, atau pindah ke mode Ruang Kode & QR.";
            return;
        }
        const peer = state.peers.get(state.selectedPeerId);
        const chState = state.channelStates.get(state.selectedPeerId) || "connecting";
        el.targetHint.textContent = "";
        const prefix = chState === "open" ? "Tujuan aktif: " : "Tujuan dipilih: ";
        const suffix = chState === "open" ? " (Siap kirim P2P E2EE)" : " (Menyambungkan jalur P2P...)";
        el.targetHint.append(prefix, makeRi(getDeviceIcon(peer.device)), ` ${peer.name}${suffix}`);
    }

    function renderPeers() {
        ensureSelectedPeer();
        const list = [...state.peers.values()];
        el.emptyRadar.classList.toggle("hidden", list.length > 0);
        el.peerList.classList.toggle("hidden", list.length === 0);
        el.peerList.textContent = "";

        for (const peer of list) {
            const btn = doc.createElement("button");
            btn.type = "button";
            const chState = state.channelStates.get(peer.id) || "connecting";
            btn.className = `drop-peer-item${state.selectedPeerId === peer.id ? " selected" : ""}`;

            const top = doc.createElement("div");
            top.className = "drop-peer-top";
            const nm = doc.createElement("span");
            nm.className = "drop-peer-name";
            nm.append(makeRi(getDeviceIcon(peer.device)), ` ${peer.name}`);
            const badge = doc.createElement("span");
            badge.className = `drop-peer-state ${chState === "open" ? "open" : (chState === "failed" ? "failed" : "")}`.trim();
            badge.textContent = chState === "open"
                ? "Siap P2P"
                : (chState === "failed" ? "Ulangi" : "Menyambung");
            top.append(nm, badge);

            const meta = doc.createElement("span");
            meta.className = "drop-peer-meta";
            meta.textContent = `${getDeviceLabel(peer.device)} • Ketuk pilih atau lepas file di sini`;

            btn.append(top, meta);
            btn.addEventListener("click", () => {
                state.selectedPeerId = peer.id;
                if (chState === "failed") {
                    showToast(`Menyambung ulang ke ${peer.name}...`);
                    rtc.reconnectPeer(peer.id);
                }
                renderPeers();
            });
            btn.addEventListener("dragover", (e) => {
                e.preventDefault();
                btn.classList.add("drag-over");
            });
            btn.addEventListener("dragleave", () => btn.classList.remove("drag-over"));
            btn.addEventListener("drop", (e) => {
                e.preventDefault();
                btn.classList.remove("drag-over");
                state.selectedPeerId = peer.id;
                renderPeers();
                if (e.dataTransfer?.files?.length) {
                    sendFilesToSelected(e.dataTransfer.files);
                }
            });
            el.peerList.appendChild(btn);
        }
        updateTargetHint();
    }

    function renderOffers() {
        el.offerStack.textContent = "";
        for (const offer of state.offers.values()) {
            const card = doc.createElement("div");
            card.className = "drop-offer-card";
            const title = doc.createElement("h3");
            title.append(makeRi("ri-download-line"), ` ${offer.peerName} ingin mengirim ${offer.metaFiles.length} file (${formatBytes(offer.totalBytes)})`);
            const names = doc.createElement("div");
            names.className = "drop-offer-files";
            const previewNames = offer.metaFiles.slice(0, 4).map((f) => `${f.name} (${formatBytes(f.size)})`).join(", ");
            names.textContent = offer.metaFiles.length > 4
                ? `${previewNames}, dan ${offer.metaFiles.length - 4} file lainnya`
                : previewNames;

            const actions = doc.createElement("div");
            actions.className = "drop-offer-actions";

            const canDirectDisk = typeof window.showSaveFilePicker === "function" && offer.metaFiles.length === 1;
            if (canDirectDisk) {
                const diskBtn = doc.createElement("button");
                diskBtn.type = "button";
                diskBtn.className = "drop-btn primary";
                diskBtn.textContent = "Simpan Langsung ke Disk (Multi-GB)";
                diskBtn.addEventListener("click", async () => {
                    try {
                        const handle = await window.showSaveFilePicker({
                            suggestedName: offer.metaFiles[0].name
                        });
                        state.offers.delete(offer.id);
                        renderOffers();
                        await transfer.acceptOffer(offer.id, { writableHandle: handle });
                    } catch (err) {
                        if (err?.name !== "AbortError") {
                            showToast("Gagal memilih lokasi simpan. Gunakan tombol Terima biasa.");
                        }
                    }
                });
                actions.appendChild(diskBtn);
            }

            const acceptBtn = doc.createElement("button");
            acceptBtn.type = "button";
            acceptBtn.className = canDirectDisk ? "drop-btn" : "drop-btn primary";
            acceptBtn.textContent = canDirectDisk ? "Terima (Unduh Browser)" : "Terima & Unduh";
            acceptBtn.addEventListener("click", async () => {
                state.offers.delete(offer.id);
                renderOffers();
                await transfer.acceptOffer(offer.id);
            });

            const declineBtn = doc.createElement("button");
            declineBtn.type = "button";
            declineBtn.className = "drop-btn danger";
            declineBtn.textContent = "Tolak";
            declineBtn.addEventListener("click", () => {
                state.offers.delete(offer.id);
                renderOffers();
                transfer.declineOffer(offer.id);
            });

            actions.append(acceptBtn, declineBtn);
            card.append(title, names, actions);
            el.offerStack.appendChild(card);
        }
    }

    function renderTransfers() {
        const items = [...state.transfers.values()].reverse();
        el.transferList.textContent = "";
        if (items.length === 0) {
            const empty = doc.createElement("p");
            empty.className = "drop-empty-note";
            empty.textContent = "Belum ada transfer file. Pilih perangkat lalu seret file Anda.";
            el.transferList.appendChild(empty);
            return;
        }

        const statusLabels = {
            waiting: "Menunggu persetujuan...",
            pending: "Menunggu Anda terima...",
            transferring: "Mengalir P2P...",
            done: "Selesai",
            declined: "Ditolak",
            cancelled: "Dibatalkan",
            error: "Gagal"
        };

        for (const t of items) {
            const box = doc.createElement("div");
            box.className = "drop-transfer-item";

            const top = doc.createElement("div");
            top.className = "drop-transfer-top";
            const name = doc.createElement("span");
            name.className = "drop-transfer-name";
            const arrow = t.direction === "send" ? "ri-upload-line" : "ri-download-line";
            const countTag = t.fileCount > 1 ? ` [${t.currentFileIndex + 1}/${t.fileCount}]` : "";
            name.append(makeRi(arrow), ` ${t.currentFileName}${countTag}`);
            const st = doc.createElement("span");
            st.textContent = t.error || statusLabels[t.status] || t.status;
            top.append(name, st);

            const track = doc.createElement("div");
            track.className = "drop-bar-track";
            const fill = doc.createElement("div");
            fill.className = "drop-bar-fill";
            fill.style.width = `${t.percent}%`;
            track.appendChild(fill);

            const stats = doc.createElement("div");
            stats.className = "drop-transfer-stats";
            const leftStat = doc.createElement("span");
            leftStat.textContent = `${formatBytes(t.transferredBytes)} / ${formatBytes(t.totalBytes)} (${t.percent}%)`;
            const rightStat = doc.createElement("span");
            rightStat.textContent = t.status === "transferring"
                ? `${formatSpeed(t.speedBps)} • ETA ${formatEta(t.etaSec)}`
                : `${t.direction === "send" ? "Ke" : "Dari"} ${t.peerName}`;
            stats.append(leftStat, rightStat);

            box.append(top, track, stats);

            const actions = doc.createElement("div");
            actions.className = "drop-transfer-actions";
            if (t.status === "transferring" || t.status === "waiting") {
                const cancelBtn = doc.createElement("button");
                cancelBtn.type = "button";
                cancelBtn.className = "drop-btn danger";
                cancelBtn.textContent = "Batalkan";
                cancelBtn.addEventListener("click", () => transfer.cancelTransfer(t.id));
                actions.appendChild(cancelBtn);
            }
            if (t.verified === true) {
                const tag = doc.createElement("span");
                tag.className = "drop-verified-tag";
                tag.textContent = "SHA-256 Terverifikasi ✓";
                actions.appendChild(tag);
            }
            const readyFiles = state.completedFiles.get(t.id) || [];
            for (const rf of readyFiles) {
                if (rf.url) {
                    const dl = doc.createElement("a");
                    dl.href = rf.url;
                    dl.download = rf.name;
                    dl.className = "drop-btn";
                    dl.textContent = `Simpan ${rf.name}`;
                    actions.appendChild(dl);
                }
            }
            if (actions.childNodes.length > 0) box.appendChild(actions);

            el.transferList.appendChild(box);
        }
    }

    function renderTexts() {
        el.textList.textContent = "";
        if (state.texts.length === 0) {
            const empty = doc.createElement("p");
            empty.className = "drop-empty-note";
            empty.textContent = "Belum ada teks dikirim atau diterima.";
            el.textList.appendChild(empty);
            return;
        }
        for (const item of [...state.texts].reverse().slice(0, 12)) {
            const box = doc.createElement("div");
            box.className = "drop-text-item";
            const meta = doc.createElement("div");
            meta.className = "drop-text-meta";
            const label = doc.createElement("span");
            label.textContent = item.outgoing ? `Dikirim ke ${item.peerName}` : `Dari ${item.peerName}`;
            const copyBtn = doc.createElement("button");
            copyBtn.type = "button";
            copyBtn.className = "drop-btn";
            copyBtn.textContent = "Salin";
            copyBtn.addEventListener("click", () => copyText(item.text, "Teks disalin ke clipboard!"));
            meta.append(label, copyBtn);

            const body = doc.createElement("div");
            body.className = "drop-text-body";
            appendSafeDropText(body, item.text);

            box.append(meta, body);
            el.textList.appendChild(box);
        }
    }

    function triggerBlobDownload(blob, name) {
        const url = URL.createObjectURL(blob);
        const a = doc.createElement("a");
        a.href = url;
        a.download = name;
        doc.body.appendChild(a);
        a.click();
        a.remove();
        return url;
    }

    const signal = new DropSignalClient({
        onStatus: (status) => setConnStatus(status),
        onFatalError: (message) => showToast(message),
        onMessage: (msg) => handleSignalMessage(msg)
    });

    const rtc = new DropRtcMesh({
        sendSignal: (payload) => signal.send(payload),
        onChannelState: (peerId, chState) => {
            state.channelStates.set(peerId, chState);
            renderPeers();
        },
        onJsonMessage: (peerId, msg) => {
            transfer.handleJsonMessage(peerId, msg, getPeerName(peerId));
        },
        onBinaryMessage: (peerId, buf) => {
            transfer.handleBinaryChunk(peerId, buf);
        }
    });

    const transfer = new DropTransferEngine({
        getChannel: (peerId) => rtc.getChannel(peerId),
        sendJson: (peerId, payload) => rtc.sendJson(peerId, payload),
        getChunkSize: (peerId) => rtc.getChunkSize(peerId),
        onTransferUpdate: (info) => {
            state.transfers.set(info.id, info);
            renderTransfers();
        },
        onIncomingOffer: (offer) => {
            state.offers.set(offer.id, offer);
            renderOffers();
            showToast(`${offer.peerName} mengirim ${offer.metaFiles.length} file (${formatBytes(offer.totalBytes)}).`);
        },
        onFileReady: ({ transferId, name, blob, streamedToDisk, verified }) => {
            let url = "";
            if (blob && !streamedToDisk) {
                url = triggerBlobDownload(blob, name);
            }
            const arr = state.completedFiles.get(transferId) || [];
            arr.push({ name, url, streamedToDisk, verified });
            state.completedFiles.set(transferId, arr);
            renderTransfers();
            showToast(
                streamedToDisk
                    ? `File ${name} tersimpan langsung ke disk!`
                    : `File ${name} berhasil diunduh!`
            );
        },
        onTextReceived: (item) => {
            state.texts.push({ ...item, outgoing: false });
            renderTexts();
            showToast(`Teks diterima dari ${item.peerName}.`);
        }
    });

    async function handleSignalMessage(msg) {
        if (msg.type === "welcome") {
            state.selfId = msg.selfId;
            rtc.setSelfId(msg.selfId);
            const incomingIds = new Set((msg.peers || []).map((p) => p.id));
            for (const existingId of [...state.peers.keys()]) {
                if (!incomingIds.has(existingId)) {
                    state.channelStates.delete(existingId);
                    rtc.removePeer(existingId);
                }
            }
            state.peers.clear();
            for (const peer of msg.peers || []) {
                state.peers.set(peer.id, peer);
                if (!state.channelStates.has(peer.id)) {
                    state.channelStates.set(peer.id, "connecting");
                }
            }
            renderPeers();
            for (const peer of msg.peers || []) {
                await rtc.initiatePeer(peer.id, true);
            }
            return;
        }

        if (msg.type === "peer-joined" && msg.peer) {
            state.peers.set(msg.peer.id, msg.peer);
            state.channelStates.set(msg.peer.id, "connecting");
            renderPeers();
            rtc.ensurePeer(msg.peer.id, false);
            showToast(`${msg.peer.name} terdeteksi.`);
            return;
        }

        if (msg.type === "peer-updated" && msg.peer) {
            if (msg.peer.id !== state.selfId) {
                state.peers.set(msg.peer.id, msg.peer);
                renderPeers();
            }
            return;
        }

        if (msg.type === "peer-left" && msg.peerId) {
            const left = state.peers.get(msg.peerId);
            state.peers.delete(msg.peerId);
            state.channelStates.delete(msg.peerId);
            if (state.selectedPeerId === msg.peerId) state.selectedPeerId = null;
            rtc.removePeer(msg.peerId);
            renderPeers();
            if (left) showToast(`${left.name} keluar.`);
            return;
        }

        if (msg.type === "offer" || msg.type === "answer") {
            await rtc.handleOfferOrAnswer(msg.from, msg.sdp);
            return;
        }

        if (msg.type === "ice") {
            await rtc.handleIceCandidate(msg.from, msg.candidate);
        }
    }

    function sendFilesToSelected(fileList) {
        ensureSelectedPeer();
        if (!state.selectedPeerId) {
            showToast("Belum ada perangkat tujuan. Buka Meteor Drop di perangkat lain terlebih dahulu.");
            return;
        }
        if (!rtc.isReady(state.selectedPeerId)) {
            showToast("Jalur P2P masih menyambung. Tunggu 1 sampai 2 detik lalu coba lagi.");
            return;
        }
        transfer.offerFiles(state.selectedPeerId, fileList, getPeerName(state.selectedPeerId));
    }

    function updateRoomPanel() {
        const isRoom = state.mode === "room";
        el.modeNearby.classList.toggle("active", !isRoom);
        el.modeNearby.setAttribute("aria-selected", String(!isRoom));
        el.modeRoom.classList.toggle("active", isRoom);
        el.modeRoom.setAttribute("aria-selected", String(isRoom));
        el.roomPanel.classList.toggle("hidden", !isRoom);
        el.peersHeading.textContent = isRoom ? `Perangkat di Ruang ${state.roomCode}` : "Radar Perangkat Sekitar";
        el.emptyHint.textContent = isRoom
            ? "Scan QR Code di atas dari HP atau kirim link ruang ke teman agar langsung terhubung lintas jaringan."
            : "Buka meteor.fqh.workers.dev/drop di HP atau laptop pada Wi-Fi yang sama agar otomatis muncul di sini.";

        if (isRoom) {
            el.roomCode.textContent = state.roomCode;
            const inviteUrl = buildDropInviteUrl(state.roomCode);
            el.qrBox.innerHTML = renderQrSvg(inviteUrl);
            if (window.history?.replaceState) {
                window.history.replaceState(null, "", `/drop?room=${encodeURIComponent(state.roomCode)}`);
            }
        } else if (window.history?.replaceState) {
            window.history.replaceState(null, "", "/drop");
        }
    }

    function switchMode(mode, customCode = "") {
        state.mode = mode === "room" ? "room" : "nearby";
        if (state.mode === "room") {
            state.roomCode = customCode || state.roomCode || generateDropRoomCode();
        }
        rtc.closeAll();
        state.peers.clear();
        state.channelStates.clear();
        state.selectedPeerId = null;
        updateRoomPanel();
        renderPeers();
        signal.connect({
            mode: state.mode,
            roomCode: state.roomCode,
            name: state.deviceName,
            device: state.deviceType
        });
    }

    function bindEvents() {
        el.modeNearby.addEventListener("click", () => {
            if (state.mode !== "nearby") switchMode("nearby");
        });
        el.modeRoom.addEventListener("click", () => {
            if (state.mode !== "room") switchMode("room");
        });

        el.selfBtn.addEventListener("click", () => {
            const next = window.prompt("Ubah nama perangkat Anda:", state.deviceName);
            if (!next || !next.trim()) return;
            state.deviceName = next.trim().slice(0, 40);
            el.selfName.textContent = state.deviceName;
            try {
                localStorage.setItem(STORAGE_DEVICE_NAME_KEY, state.deviceName);
            } catch {}
            signal.send({ type: "media-state", name: state.deviceName, mic: false, cam: false, screen: false });
            showToast(`Nama perangkat diubah menjadi ${state.deviceName}.`);
        });

        el.copyLinkBtn.addEventListener("click", () => {
            copyText(buildDropInviteUrl(state.roomCode), `Link ruang ${state.roomCode} disalin!`);
        });

        el.newRoomBtn.addEventListener("click", () => {
            switchMode("room", generateDropRoomCode());
            showToast(`Ruang baru ${state.roomCode} dibuat.`);
        });

        el.joinForm.addEventListener("submit", (e) => {
            e.preventDefault();
            const code = extractDropRoomCode(el.joinInput.value);
            if (!code) {
                showToast("Masukkan kode ruang minimal 3 karakter (contoh: K7M-4PX).");
                return;
            }
            el.joinInput.value = "";
            switchMode("room", code);
            showToast(`Bergabung ke ruang ${code}...`);
        });

        el.dropZone.addEventListener("click", () => el.fileInput.click());
        el.dropZone.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                el.fileInput.click();
            }
        });
        el.fileInput.addEventListener("change", () => {
            if (el.fileInput.files?.length) {
                sendFilesToSelected(el.fileInput.files);
                el.fileInput.value = "";
            }
        });

        el.dropZone.addEventListener("dragover", (e) => {
            e.preventDefault();
            el.dropZone.classList.add("drag-over");
        });
        el.dropZone.addEventListener("dragleave", () => el.dropZone.classList.remove("drag-over"));
        el.dropZone.addEventListener("drop", (e) => {
            e.preventDefault();
            el.dropZone.classList.remove("drag-over");
            if (e.dataTransfer?.files?.length) {
                sendFilesToSelected(e.dataTransfer.files);
            }
        });

        el.textForm.addEventListener("submit", (e) => {
            e.preventDefault();
            const raw = el.textInput.value.trim();
            if (!raw) return;
            ensureSelectedPeer();
            if (!state.selectedPeerId || !rtc.isReady(state.selectedPeerId)) {
                showToast("Belum ada perangkat P2P yang siap menerima teks.");
                return;
            }
            const sent = transfer.sendText(state.selectedPeerId, raw);
            if (sent) {
                state.texts.push({ ...sent, peerId: state.selectedPeerId, peerName: getPeerName(state.selectedPeerId), outgoing: true });
                el.textInput.value = "";
                renderTexts();
                showToast(`Teks terkirim ke ${getPeerName(state.selectedPeerId)}.`);
            }
        });

        window.addEventListener("online", () => {
            showToast("Jaringan kembali aktif, menyambung ulang Meteor Drop...");
            signal.reconnectNow();
            rtc.restartUnhealthyPeers();
        });

        const cleanup = () => {
            signal.disconnect(true);
            rtc.closeAll();
        };
        window.addEventListener("pagehide", cleanup);
        window.addEventListener("beforeunload", cleanup);
    }

    async function init() {
        el.selfIcon.textContent = "";
        el.selfIcon.appendChild(makeRi(getDeviceIcon(state.deviceType)));
        el.selfName.textContent = state.deviceName;
        bindEvents();
        await rtc.loadIceConfig();

        const fromUrl = getDropRoomFromLocation();
        if (fromUrl) {
            switchMode("room", fromUrl);
        } else {
            switchMode("nearby");
        }
    }

    return { init, state, switchMode };
}

if (typeof document !== "undefined" && document.getElementById("drop-app")) {
    const app = createDropApp(document);
    app.init();
}
