import { getInitials, formatTimeClock, appendSafeLinkedText, paginateParticipants } from "./meet-utils.js";
import { formatTransportLabel } from "./meet-stage.js";
import { filterVisibleParticipants, resolveEffectiveLayout, pickSpotlightPeerId, DEFAULT_LAYOUT } from "./meet-layout.js";

export function formatDeviceLabel(raw, fallback) {
    const text = String(raw || "")
        .replace(/^(?:Default|Communications)\s*-\s*/i, "")
        .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, "")
        .trim();
    return text || fallback;
}

export class MeetUI {
    constructor(doc = document) {
        this.doc = doc;
        this.el = {
            lobby: doc.getElementById("meet-lobby"),
            stage: doc.getElementById("meet-stage"),
            previewVideo: doc.getElementById("meet-preview-video"),
            previewAvatar: doc.getElementById("meet-preview-avatar"),
            previewInitials: doc.getElementById("meet-preview-initials"),
            previewCamLabel: doc.getElementById("meet-preview-cam-label"),
            lobbyMicMeter: doc.getElementById("lobby-mic-meter"),
            lobbyMicBtn: doc.getElementById("lobby-mic-btn"),
            lobbyCamBtn: doc.getElementById("lobby-cam-btn"),
            lobbyCamSelect: doc.getElementById("lobby-cam-select"),
            lobbyMicSelect: doc.getElementById("lobby-mic-select"),
            lobbySpeakerSelect: doc.getElementById("lobby-speaker-select"),
            lobbyCamLabel: doc.getElementById("lobby-cam-label"),
            lobbyMicLabel: doc.getElementById("lobby-mic-label"),
            lobbySpeakerLabel: doc.getElementById("lobby-speaker-label"),
            lobbyMediaHint: doc.getElementById("lobby-media-hint"),
            nameInput: doc.getElementById("meet-name-input"),
            roomInput: doc.getElementById("meet-room-input"),
            randomBtn: doc.getElementById("meet-random-btn"),
            joinForm: doc.getElementById("meet-join-form"),
            joinBtn: doc.getElementById("meet-join-btn"),
            copyLobbyBtn: doc.getElementById("meet-copy-lobby-btn"),
            lobbyStatus: doc.getElementById("meet-lobby-status"),
            lobbyNetcheck: doc.getElementById("meet-lobby-netcheck"),
            connDot: doc.getElementById("meet-conn-dot"),
            connStatus: doc.getElementById("meet-conn-status"),
            roomBadge: doc.getElementById("meet-room-badge"),
            copyLinkBtn: doc.getElementById("meet-copy-link-btn"),
            modeBadge: doc.getElementById("meet-mode-badge"),
            lobbyCapChip: doc.getElementById("meet-lobby-cap-chip"),
            netBadge: doc.getElementById("meet-net-badge"),
            timer: doc.getElementById("meet-timer"),
            countBadge: doc.getElementById("meet-count-badge"),
            mainArea: doc.getElementById("meet-main-area"),
            spotlight: doc.getElementById("meet-spotlight"),
            grid: doc.getElementById("meet-grid"),
            gridPager: doc.getElementById("meet-grid-pager"),
            gridPrev: doc.getElementById("meet-grid-prev"),
            gridNext: doc.getElementById("meet-grid-next"),
            gridPageLabel: doc.getElementById("meet-grid-page-label"),
            reactionsLayer: doc.getElementById("meet-reactions-layer"),
            toastLayer: doc.getElementById("meet-toast-layer"),
            drawer: doc.getElementById("meet-drawer"),
            tabChat: doc.getElementById("meet-tab-chat"),
            tabPeople: doc.getElementById("meet-tab-people"),
            drawerClose: doc.getElementById("meet-drawer-close"),
            panelChat: doc.getElementById("meet-panel-chat"),
            panelPeople: doc.getElementById("meet-panel-people"),
            aiSummaryBtn: doc.getElementById("meet-ai-summary-btn"),
            aiSummaryBox: doc.getElementById("meet-ai-summary-box"),
            aiSummaryContent: doc.getElementById("meet-ai-summary-content"),
            aiCopyBtn: doc.getElementById("meet-ai-copy-btn"),
            aiCloseBtn: doc.getElementById("meet-ai-close-btn"),
            chatList: doc.getElementById("meet-chat-list"),
            chatForm: doc.getElementById("meet-chat-form"),
            chatInput: doc.getElementById("meet-chat-input"),
            peopleCopyBtn: doc.getElementById("meet-people-copy-btn"),
            peopleList: doc.getElementById("meet-people-list"),
            reactPopover: doc.getElementById("meet-react-popover"),
            ctrlMicBtn: doc.getElementById("ctrl-mic-btn"),
            ctrlCamBtn: doc.getElementById("ctrl-cam-btn"),
            ctrlScreenBtn: doc.getElementById("ctrl-screen-btn"),
            ctrlBoardBtn: doc.getElementById("ctrl-board-btn"),
            ctrlRecBtn: doc.getElementById("ctrl-rec-btn"),
            ctrlHandBtn: doc.getElementById("ctrl-hand-btn"),
            ctrlReactBtn: doc.getElementById("ctrl-react-btn"),
            ctrlChatBtn: doc.getElementById("ctrl-chat-btn"),
            ctrlChatBadge: doc.getElementById("ctrl-chat-badge"),
            ctrlPeopleBtn: doc.getElementById("ctrl-people-btn"),
            ctrlSaverBtn: doc.getElementById("ctrl-saver-btn"),
            ctrlLeaveBtn: doc.getElementById("ctrl-leave-btn")
        };
        this.tileMap = new Map();
        this.hostId = "";
        this.selectedSpeakerId = "";
        for (const sel of [this.el.lobbyMicSelect, this.el.lobbySpeakerSelect, this.el.lobbyCamSelect]) {
            sel?.addEventListener("change", () => this.syncDeviceLabels());
        }
    }

    showLobby() {
        this.el.lobby.classList.remove("hidden");
        this.el.stage.classList.add("hidden");
    }

    showStage() {
        this.el.lobby.classList.add("hidden");
        this.el.stage.classList.remove("hidden");
    }

    setLobbyStatus(message, isError = false) {
        if (!message) {
            this.el.lobbyStatus.classList.add("hidden");
            this.el.lobbyStatus.textContent = "";
            return;
        }
        this.el.lobbyStatus.textContent = message;
        this.el.lobbyStatus.classList.toggle("error", isError);
        this.el.lobbyStatus.classList.remove("hidden");
    }

    setNetworkCheck(result) {
        const box = this.el.lobbyNetcheck;
        if (!box) return;
        const map = {
            checking: { text: "Checking network...", error: false },
            ok: { text: "Network ready for meetings.", error: false },
            blocked: { text: "This network blocks meeting connections. Switch networks (such as a mobile hotspot) and reload.", error: true },
            "no-turn": { text: "Relay fallback is currently unavailable. If other participants do not appear, switch networks.", error: false },
            unsupported: { text: "This browser does not support video meetings. Open this link in the latest Chrome, Edge, or Firefox.", error: true }
        };
        const info = map[result];
        if (!info) {
            box.classList.add("hidden");
            box.textContent = "";
            return;
        }
        box.textContent = info.text;
        box.classList.toggle("error", info.error);
        box.classList.remove("hidden");
    }

    updatePreview({ stream, camEnabled, micEnabled, name, hint }) {
        if (hint !== undefined && this.el.lobbyMediaHint) this.el.lobbyMediaHint.textContent = hint;
        if (this.el.previewInitials) this.el.previewInitials.textContent = getInitials(name);
        if (stream && camEnabled && stream.getVideoTracks().length > 0) {
            if (this.el.previewVideo.srcObject !== stream) {
                this.el.previewVideo.srcObject = stream;
            }
            this.el.previewVideo.classList.remove("hidden");
            this.el.previewAvatar.classList.add("hidden");
        } else {
            this.el.previewVideo.classList.add("hidden");
            this.el.previewAvatar.classList.remove("hidden");
            if (this.el.previewCamLabel) this.el.previewCamLabel.textContent = "Camera off";
        }
        this.el.lobbyMicBtn.classList.toggle("off", !micEnabled);
        this.el.lobbyMicBtn.classList.toggle("active", Boolean(micEnabled));
        this.el.lobbyMicBtn.setAttribute("aria-pressed", String(micEnabled));
        const micIcon = this.el.lobbyMicBtn.querySelector("i");
        if (micIcon) micIcon.className = micEnabled ? "ri-mic-line" : "ri-mic-off-line";

        this.el.lobbyCamBtn.classList.toggle("off", !camEnabled);
        this.el.lobbyCamBtn.classList.toggle("active", Boolean(camEnabled));
        this.el.lobbyCamBtn.setAttribute("aria-pressed", String(camEnabled));
        const camIcon = this.el.lobbyCamBtn.querySelector("i");
        if (camIcon) camIcon.className = camEnabled ? "ri-camera-line" : "ri-camera-off-line";

        if (this.el.lobbyMicMeter) {
            this.el.lobbyMicMeter.classList.toggle("muted", !micEnabled);
            if (!micEnabled) this.updateLobbyMicLevel(0);
        }
    }

    updateLobbyMicLevel(level) {
        const meter = this.el.lobbyMicMeter;
        if (!meter) return;
        const v = Math.max(0, Math.min(1, Number(level) || 0));
        const bars = meter.querySelectorAll(".meet-wave-bar");
        if (bars.length >= 3) {
            if (v <= 0.02) {
                bars[0].style.height = "3px";
                bars[1].style.height = "3px";
                bars[2].style.height = "3px";
                return;
            }
            const side = `${Math.round(3 + v * 9)}px`;
            const mid = `${Math.round(3 + v * 15)}px`;
            bars[0].style.height = side;
            bars[1].style.height = mid;
            bars[2].style.height = side;
            return;
        }
        meter.style.width = `${Math.round(v * 100)}%`;
    }

    syncRoomInputWidth() {
        const input = this.el.roomInput;
        if (!input) return;
        const len = Math.max(6, Math.min(20, (input.value || input.placeholder || "").trim().length));
        input.style.width = `${Math.max(88, len * 13 + 12)}px`;
    }

    applyAudioOutput(deviceId) {
        this.selectedSpeakerId = deviceId || "";
        for (const tile of this.tileMap.values()) {
            if (tile.audio && typeof tile.audio.setSinkId === "function") {
                tile.audio.setSinkId(this.selectedSpeakerId).catch(() => {});
            }
        }
    }

    populateDevices({ cameras = [], microphones = [], speakers = [], selectedCamId, selectedMicId, selectedSpeakerId = "" }) {
        const fill = (select, list, fallback, selectedId) => {
            if (!select) return;
            select.textContent = "";
            if (list.length === 0) {
                const opt = this.doc.createElement("option");
                opt.value = "";
                opt.textContent = fallback;
                select.appendChild(opt);
                return;
            }
            list.forEach((dev, idx) => {
                const opt = this.doc.createElement("option");
                opt.value = dev.deviceId;
                opt.textContent = dev.label || `${fallback} ${idx + 1}`;
                if (dev.deviceId === selectedId) opt.selected = true;
                select.appendChild(opt);
            });
        };
        fill(this.el.lobbyCamSelect, cameras, "Camera", selectedCamId);
        fill(this.el.lobbyMicSelect, microphones, "Microphone", selectedMicId);
        fill(this.el.lobbySpeakerSelect, speakers, "Headphones", selectedSpeakerId);
        this.syncDeviceLabels();
    }

    syncDeviceLabels() {
        const syncOne = (select, labelEl, fallback) => {
            if (!select || !labelEl) return;
            const opt = select.selectedOptions?.[0] || select.options?.[select.selectedIndex];
            const raw = opt?.textContent || fallback;
            labelEl.textContent = formatDeviceLabel(raw, fallback);
            if (select.parentElement) select.parentElement.title = raw;
        };
        syncOne(this.el.lobbyMicSelect, this.el.lobbyMicLabel, "Microphone");
        syncOne(this.el.lobbySpeakerSelect, this.el.lobbySpeakerLabel, "Headphones");
        syncOne(this.el.lobbyCamSelect, this.el.lobbyCamLabel, "Camera");
    }

    setConnectionStatus(status) {
        const map = {
            ready: { text: "Ready (waiting for others)", cls: "online" },
            connecting: { text: "Connecting P2P...", cls: "connecting" },
            online: { text: "Connected P2P", cls: "online" },
            reconnecting: { text: "Reconnecting...", cls: "connecting" },
            stalled: { text: "Network blocked (NAT)", cls: "error" },
            error: { text: "Disconnected", cls: "error" },
            closed: { text: "Left", cls: "" }
        };
        const info = map[status] || map.connecting;
        this.el.connStatus.textContent = info.text;
        this.el.connDot.className = `meet-conn-dot ${info.cls}`.trim();
    }

    setTransportMode({ sfuEnabled, stageMode, maxParticipants, maxCameras } = {}) {
        const cap = Math.min(8, Number(maxParticipants) || 8);
        if (this.el.lobbyCapChip) {
            this.el.lobbyCapChip.textContent = `Max ${cap} participants`;
        }
        if (this.el.modeBadge) {
            this.el.modeBadge.textContent = formatTransportLabel({ sfuEnabled, stageMode, maxParticipants: cap, maxCameras });
            this.el.modeBadge.className = "meet-net-pill hidden";
        }
    }

    setNetworkQuality({ tier, rttMs, lossPct, dataSaver } = {}) {
        const badge = this.el.netBadge;
        if (!badge) return;
        if (!tier || tier === "idle") {
            if (dataSaver) {
                badge.textContent = "Data saver";
                badge.className = "meet-net-pill saver";
                return;
            }
            badge.classList.add("hidden");
            return;
        }
        const rttPart = typeof rttMs === "number" && rttMs > 0 ? ` ${rttMs}ms` : "";
        const lossPart = typeof lossPct === "number" && lossPct >= 3 ? ` (${Math.round(lossPct)}%)` : "";
        if (dataSaver) {
            badge.textContent = `Saver${rttPart}`;
            badge.className = "meet-net-pill saver";
        } else if (tier === "high") {
            badge.textContent = `Good${rttPart}`;
            badge.className = "meet-net-pill good";
        } else if (tier === "medium") {
            badge.textContent = `Fair${rttPart}${lossPart}`;
            badge.className = "meet-net-pill fair";
        } else {
            badge.textContent = `Poor${rttPart}${lossPart}`;
            badge.className = "meet-net-pill poor";
        }
    }

    updateControlButtons({ mic, cam, screen, hand, saver, board }) {
        this.el.ctrlMicBtn.classList.toggle("off", !mic);
        this.el.ctrlMicBtn.classList.toggle("active", Boolean(mic));
        this.el.ctrlMicBtn.setAttribute("aria-pressed", String(mic));
        const micIcon = this.el.ctrlMicBtn.querySelector("i");
        if (micIcon) micIcon.className = mic ? "ri-mic-line" : "ri-mic-off-line";

        this.el.ctrlCamBtn.classList.toggle("off", !cam);
        this.el.ctrlCamBtn.classList.toggle("active", Boolean(cam));
        this.el.ctrlCamBtn.setAttribute("aria-pressed", String(cam));
        const camIcon = this.el.ctrlCamBtn.querySelector("i");
        if (camIcon) camIcon.className = cam ? "ri-camera-line" : "ri-camera-off-line";

        this.el.ctrlScreenBtn.classList.toggle("highlight", screen);
        this.el.ctrlScreenBtn.setAttribute("aria-pressed", String(screen));
        if (this.el.ctrlBoardBtn && typeof board === "boolean") {
            this.el.ctrlBoardBtn.classList.toggle("highlight", board);
            this.el.ctrlBoardBtn.setAttribute("aria-pressed", String(board));
        }
        this.el.ctrlHandBtn.classList.toggle("highlight", hand);
        this.el.ctrlHandBtn.setAttribute("aria-pressed", String(hand));
        if (this.el.ctrlSaverBtn && typeof saver === "boolean") {
            this.el.ctrlSaverBtn.classList.toggle("highlight", saver);
            this.el.ctrlSaverBtn.setAttribute("aria-pressed", String(saver));
        }
    }

    renderParticipants({ participants, streams, peerStates, turnConfigured, selfId, pinnedId, maxParticipants, stageMode, page = 0, pageSize, speakingIds, layout = DEFAULT_LAYOUT, onTogglePin, onReconnect }) {
        this.el.countBadge.textContent = `${participants.length}/${maxParticipants}`;

        const activeIds = new Set(participants.map((p) => p.id));
        for (const [id, tile] of this.tileMap) {
            if (!activeIds.has(id)) {
                if (tile.audio) tile.audio.srcObject = null;
                tile.video.srcObject = null;
                tile.root.remove();
                this.tileMap.delete(id);
            }
        }

        const displayParticipants = filterVisibleParticipants({
            participants,
            hideNoVideo: Boolean(layout?.hideNoVideo),
            pinnedId
        });
        const displayIds = new Set(displayParticipants.map((p) => p.id));
        const screenSharerId = participants.find((p) => p.screen)?.id || null;
        const resolvedLayout = resolveEffectiveLayout({
            mode: layout?.mode || "auto",
            stageMode,
            participantCount: displayParticipants.length,
            hasScreenSharer: Boolean(screenSharerId),
            hasPinned: Boolean(pinnedId && activeIds.has(pinnedId))
        });

        const spotlightTargetId = resolvedLayout.useSpotlight
            ? pickSpotlightPeerId({
                participants: displayParticipants,
                pinnedId,
                screenSharerId,
                speakingIds,
                selfId
            })
            : null;
        const useSpotlight = Boolean(resolvedLayout.useSpotlight && spotlightTargetId);
        const useStrip = resolvedLayout.useStrip;
        const hideStrip = resolvedLayout.hideStrip;

        this.el.mainArea?.classList.toggle("layout-sidebar", resolvedLayout.sidebarMode);
        this.el.spotlight.classList.toggle("hidden", !useSpotlight);
        this.el.grid.classList.toggle("strip-mode", useStrip);
        this.el.grid.classList.toggle("hidden", hideStrip);

        const defaultSize = typeof window !== "undefined" && window.innerWidth <= 820 ? 4 : 8;
        const layoutMax = Number(layout?.maxTiles) || defaultSize;
        const effectiveSize = useStrip ? Math.max(8, displayParticipants.length) : (pageSize || Math.min(defaultSize, layoutMax));
        const gridPeers = displayParticipants.filter((p) => !(useSpotlight && p.id === spotlightTargetId));
        const paged = paginateParticipants({
            participants: gridPeers,
            selfId,
            page,
            pageSize: effectiveSize,
            pinnedId,
            screenSharerId,
            speakingIds
        });
        const visibleVideoIds = new Set(paged.visibleIds);
        if (useSpotlight && spotlightTargetId) {
            visibleVideoIds.add(spotlightTargetId);
        }

        for (const peer of participants) {
            const isSelf = peer.id === selfId;
            const tile = this.ensureTile(peer, isSelf, onTogglePin, onReconnect);
            const bundle = streams.get(peer.id) || null;
            const videoStream = bundle?.videoStream || null;
            const audioStream = bundle?.audioStream || null;
            const liveVideoTracks = videoStream ? videoStream.getVideoTracks().filter((t) => t.readyState !== "ended") : [];
            const liveAudioTracks = audioStream ? audioStream.getAudioTracks().filter((t) => t.readyState !== "ended") : [];

            if (!isSelf && tile.audio && audioStream && liveAudioTracks.length > 0) {
                const audioChanged = tile.audio.srcObject !== audioStream;
                if (audioChanged) {
                    tile.audio.srcObject = audioStream;
                }
                if (audioChanged || tile.audio.paused) {
                    const playRes = tile.audio.play?.();
                    if (playRes && typeof playRes.catch === "function") {
                        playRes.catch(() => this.showAudioUnlockBanner());
                    }
                }
            }

            if (videoStream && liveVideoTracks.length > 0) {
                const videoChanged = tile.video.srcObject !== videoStream;
                if (videoChanged) {
                    tile.hasFrame = false;
                    tile.video.srcObject = videoStream;
                }
                if (videoChanged || tile.video.paused) {
                    tile.video.play?.().catch?.(() => {});
                }
            } else {
                tile.hasFrame = false;
            }

            const pState = !isSelf ? peerStates?.get(peer.id) : "connected";
            const frameReady = isSelf || tile.hasFrame || (tile.video.videoWidth > 0 && tile.video.readyState >= 2);
            const showVideo = Boolean(liveVideoTracks.length > 0 && (peer.cam || peer.screen) && frameReady);

            if (showVideo) {
                tile.video.classList.remove("video-off");
                tile.video.classList.toggle("mirrored", isSelf && !peer.screen);
                tile.video.classList.toggle("contain", Boolean(peer.screen));
                tile.avatar.classList.add("hidden");
                tile.retryBtn.classList.add("hidden");
            } else {
                tile.video.classList.add("video-off");
                tile.avatar.classList.remove("hidden");
                tile.initials.textContent = getInitials(peer.name);
                const blocked = !isSelf && (pState === "failed" || pState === "stalled");
                tile.retryBtn.classList.toggle("hidden", !blocked);
                if (blocked) {
                    tile.camLabel.textContent = turnConfigured
                        ? "Connection failed. Try Reconnect."
                        : "Network blocked connection to this participant. Try Reconnect or switch networks.";
                } else if (!isSelf && (pState === "connected" || pState === "completed")) {
                    tile.camLabel.textContent = peer.cam || peer.screen
                        ? "Connected, waiting for video..."
                        : (peer.mic ? "Audio active" : "Mic & camera off");
                } else if (!isSelf) {
                    tile.camLabel.textContent = "Connecting...";
                } else {
                    tile.camLabel.textContent = peer.mic ? "Audio active" : "Mic & camera off";
                }
            }

            const suffix = isSelf ? " (You)" : "";
            const micCls = peer.mic ? "ri-mic-line" : "ri-mic-off-line";
            tile.nameEl.textContent = "";
            const micEl = this.doc.createElement("i");
            micEl.className = micCls;
            micEl.setAttribute("aria-hidden", "true");
            tile.nameEl.append(micEl, ` ${peer.name}${suffix}`);
            if (peer.screen) {
                const scrEl = this.doc.createElement("i");
                scrEl.className = "ri-computer-line";
                scrEl.setAttribute("aria-hidden", "true");
                tile.nameEl.append(" • ", scrEl, " Screen");
            }
            tile.handBadge.classList.toggle("hidden", !peer.hand);
            tile.pinBtn.textContent = pinnedId === peer.id ? "Unpin" : "Pin";

            const isSpotlightTile = useSpotlight && peer.id === spotlightTargetId;
            const targetContainer = isSpotlightTile ? this.el.spotlight : this.el.grid;
            if (tile.root.parentElement !== targetContainer) {
                targetContainer.appendChild(tile.root);
            }
            tile.root.classList.toggle("hidden", !displayIds.has(peer.id) || (!isSpotlightTile && (hideStrip || !paged.visibleIds.has(peer.id))));
        }

        if (this.el.gridPager) {
            this.el.gridPager.classList.toggle("hidden", useStrip || hideStrip || paged.totalPages <= 1);
            if (this.el.gridPageLabel) {
                this.el.gridPageLabel.textContent = `Page ${paged.page + 1} / ${paged.totalPages}`;
            }
            if (this.el.gridPrev) this.el.gridPrev.disabled = paged.page <= 0;
            if (this.el.gridNext) this.el.gridNext.disabled = paged.page >= paged.totalPages - 1;
        }

        this.el.grid.setAttribute("data-count", String(Math.max(1, paged.visible.length)));
        this.renderPeopleList(participants, selfId);
        return { visibleIds: visibleVideoIds, page: paged.page, totalPages: paged.totalPages };
    }

    ensureTile(peer, isSelf, onTogglePin, onReconnect) {
        if (this.tileMap.has(peer.id)) return this.tileMap.get(peer.id);
        const root = this.doc.createElement("div");
        root.className = "meet-tile";
        root.dataset.peerId = peer.id;

        const video = this.doc.createElement("video");
        video.className = "meet-video video-off";
        video.autoplay = true;
        video.playsInline = true;
        video.muted = true;

        let audio = null;
        if (!isSelf) {
            audio = this.doc.createElement("audio");
            audio.autoplay = true;
            audio.playsInline = true;
            if (this.selectedSpeakerId && typeof audio.setSinkId === "function") {
                audio.setSinkId(this.selectedSpeakerId).catch(() => {});
            }
            root.appendChild(audio);
        }

        const avatar = this.doc.createElement("div");
        avatar.className = "meet-avatar-placeholder";
        const initials = this.doc.createElement("span");
        const camLabel = this.doc.createElement("small");
        const retryBtn = this.doc.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "meet-retry-btn hidden";
        retryBtn.textContent = "Reconnect";
        retryBtn.addEventListener("click", () => onReconnect?.(peer.id));
        avatar.append(initials, camLabel, retryBtn);

        const badges = this.doc.createElement("div");
        badges.className = "meet-tile-badges";
        const handBadge = this.doc.createElement("span");
        handBadge.className = "meet-tile-hand hidden";
        const handIcon = this.doc.createElement("i");
        handIcon.className = "ri-hand";
        handIcon.setAttribute("aria-hidden", "true");
        handBadge.append(handIcon, " Hand raised");
        const pinBtn = this.doc.createElement("button");
        pinBtn.type = "button";
        pinBtn.className = "meet-tile-pin";
        pinBtn.textContent = "Pin";
        pinBtn.addEventListener("click", () => onTogglePin?.(peer.id));
        badges.append(handBadge, pinBtn);

        const footer = this.doc.createElement("div");
        footer.className = "meet-tile-footer";
        const nameEl = this.doc.createElement("span");
        nameEl.className = "meet-tile-name";
        footer.appendChild(nameEl);

        root.append(video, avatar, badges, footer);
        const tile = { root, video, audio, avatar, initials, camLabel, retryBtn, handBadge, pinBtn, nameEl, hasFrame: isSelf, isSpeaking: false };

        const markFrame = () => {
            if (video.videoWidth > 0) {
                tile.hasFrame = true;
                video.classList.remove("video-off");
                avatar.classList.add("hidden");
                retryBtn.classList.add("hidden");
            }
        };
        video.addEventListener("loadeddata", markFrame);
        video.addEventListener("playing", markFrame);

        this.tileMap.set(peer.id, tile);
        return tile;
    }

    showAudioUnlockBanner() {
        if (this.doc.getElementById("meet-unlock-audio-btn")) return;
        const btn = this.doc.createElement("button");
        btn.id = "meet-unlock-audio-btn";
        btn.type = "button";
        btn.className = "meet-unlock-btn";
        const volIcon = this.doc.createElement("i");
        volIcon.className = "ri-volume-up-line";
        volIcon.setAttribute("aria-hidden", "true");
        btn.append(volIcon, " Tap to enable participant audio");
        btn.addEventListener("click", () => {
            this.unlockAllMedia();
            btn.remove();
        });
        this.el.toastLayer.appendChild(btn);
    }

    unlockAllMedia() {
        for (const tile of this.tileMap.values()) {
            if (tile.audio && tile.audio.srcObject) {
                tile.audio.play?.().catch?.(() => {});
            }
            if (tile.video && tile.video.srcObject) {
                tile.video.play?.().catch?.(() => {});
            }
        }
    }

    setSpeaking(peerId, isSpeaking) {
        const tile = this.tileMap.get(peerId);
        const next = Boolean(isSpeaking);
        if (tile && tile.isSpeaking !== next) {
            tile.isSpeaking = next;
            tile.root.classList.toggle("speaking", next);
        }
    }

    renderPeopleList(participants, selfId) {
        this.el.peopleList.textContent = "";
        for (const p of participants) {
            const li = this.doc.createElement("li");
            li.className = "meet-person-item";
            const left = this.doc.createElement("div");
            left.className = "meet-person-left";
            const av = this.doc.createElement("span");
            av.className = "meet-person-avatar";
            av.textContent = getInitials(p.name);
            const nm = this.doc.createElement("span");
            nm.className = "meet-person-name";
            const isHost = Boolean(this.hostId) && p.id === this.hostId;
            const tags = [];
            if (p.id === selfId) tags.push("You");
            if (isHost) tags.push("Host");
            nm.textContent = tags.length > 0 ? `${p.name} (${tags.join(", ")})` : p.name;
            left.append(av, nm);

            const icons = this.doc.createElement("div");
            icons.className = "meet-person-icons";
            const addRi = (cls) => {
                const i = this.doc.createElement("i");
                i.className = cls;
                i.setAttribute("aria-hidden", "true");
                icons.appendChild(i);
            };
            if (isHost) addRi("ri-vip-crown-line");
            if (p.hand) addRi("ri-hand");
            if (p.screen) addRi("ri-computer-line");
            addRi(p.mic ? "ri-mic-line" : "ri-mic-off-line");
            addRi(p.cam ? "ri-camera-line" : "ri-camera-off-line");

            li.append(left, icons);
            this.el.peopleList.appendChild(li);
        }
    }

    appendChatMessage(msg, isSelf) {
        const empty = this.el.chatList.querySelector(".meet-chat-empty");
        if (empty) empty.remove();
        const box = this.doc.createElement("div");
        box.className = `meet-chat-msg${isSelf ? " self" : ""}`;
        const meta = this.doc.createElement("div");
        meta.className = "meet-chat-meta";
        const sender = this.doc.createElement("strong");
        sender.textContent = isSelf ? `${msg.name} (You)` : msg.name;
        const time = this.doc.createElement("span");
        time.textContent = formatTimeClock(msg.ts);
        meta.append(sender, time);

        const body = this.doc.createElement("div");
        body.className = "meet-chat-text";
        appendSafeLinkedText(body, msg.text);

        box.append(meta, body);
        this.el.chatList.appendChild(box);
        this.el.chatList.scrollTop = this.el.chatList.scrollHeight;
    }

    clearChat() {
        this.el.chatList.textContent = "";
        const empty = this.doc.createElement("p");
        empty.className = "meet-chat-empty";
        empty.textContent = "No messages yet. Share notes or links here.";
        this.el.chatList.appendChild(empty);
        this.el.aiSummaryBox.classList.add("hidden");
        this.el.aiSummaryContent.textContent = "";
    }

    setUnreadCount(count) {
        if (count > 0) {
            this.el.ctrlChatBadge.textContent = count > 99 ? "99+" : String(count);
            this.el.ctrlChatBadge.classList.remove("hidden");
        } else {
            this.el.ctrlChatBadge.classList.add("hidden");
        }
    }

    openDrawer(tab) {
        this.el.drawer.classList.remove("hidden");
        const isChat = tab === "chat";
        this.el.tabChat.classList.toggle("active", isChat);
        this.el.tabChat.setAttribute("aria-selected", String(isChat));
        this.el.tabPeople.classList.toggle("active", !isChat);
        this.el.tabPeople.setAttribute("aria-selected", String(!isChat));
        this.el.panelChat.classList.toggle("hidden", !isChat);
        this.el.panelPeople.classList.toggle("hidden", isChat);
        this.el.ctrlChatBtn.classList.toggle("highlight", isChat);
        this.el.ctrlPeopleBtn.classList.toggle("highlight", !isChat);
    }

    closeDrawer() {
        this.el.drawer.classList.add("hidden");
        this.el.ctrlChatBtn.classList.remove("highlight");
        this.el.ctrlPeopleBtn.classList.remove("highlight");
    }

    spawnReaction(emoji, senderName) {
        const node = this.doc.createElement("div");
        node.className = "meet-floating-emoji";
        node.style.left = `${15 + Math.random() * 70}%`;
        const ch = this.doc.createElement("span");
        ch.className = "emoji-char";
        ch.textContent = emoji;
        const label = this.doc.createElement("span");
        label.className = "emoji-sender";
        label.textContent = senderName;
        node.append(ch, label);
        this.el.reactionsLayer.appendChild(node);
        setTimeout(() => node.remove(), 2700);
    }

    showToast(text) {
        const toast = this.doc.createElement("div");
        toast.className = "meet-toast";
        toast.textContent = text;
        this.el.toastLayer.appendChild(toast);
        setTimeout(() => toast.remove(), 3200);
    }

    clearTiles() {
        for (const tile of this.tileMap.values()) {
            tile.root.remove();
        }
        this.tileMap.clear();
    }
}
