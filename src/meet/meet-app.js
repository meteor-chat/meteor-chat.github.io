import {
    generateRoomCode,
    extractRoomCode,
    getRoomCodeFromLocation,
    buildInviteUrl,
    formatDuration
} from "./meet-utils.js";
import { MeetMediaManager } from "./meet-media.js";
import { MeetSignalClient } from "./meet-signal.js";
import { MeetRtcMesh } from "./meet-rtc.js";
import { MeetSfuClient } from "./meet-sfu.js";
import { summarizeMeetingChat } from "./meet-ai.js";
import { MeetUI } from "./meet-ui.js";
import { probeRelay } from "./meet-netcheck.js";
import { MeetAccessUI } from "./meet-access-ui.js";
import { MeetBoardController } from "./meet-board.js";
import { MeetRecordController } from "./meet-record.js";
import { MeetLayoutUI } from "./meet-layout.js";
import {
    canEnableCamera,
    disableLocalCamTrack,
    applyStageCameraLimit,
    formatStageLimitToast,
    syncTransportState
} from "./meet-stage.js";

const STORAGE_NAME_KEY = "meteor_meet_display_name";
const ACCESS_ERROR_CODES = new Set(["NOT_HOST", "BAD_PIN_FORMAT", "BAD_MODE"]);

export function createMeetApp(doc = document) {
    const ui = new MeetUI(doc);
    const access = new MeetAccessUI(doc);
    const layoutUi = new MeetLayoutUI(doc, { onChange: (prefs) => { state.layout = prefs; state.gridPage = 0; if (state.inCall) refreshGrid(); } });
    const media = new MeetMediaManager();
    const recorder = new MeetRecordController({ btnEl: ui.el.ctrlRecBtn, getRoomCode: () => state.roomCode, getMicStream: () => media.cameraStream, onToast: (m) => ui.showToast(m), doc });

    const state = {
        inCall: false,
        roomCode: "",
        selfId: "local",
        displayName: "",
        maxParticipants: 8,
        stageMode: false,
        maxCameras: 8,
        pinnedId: null,
        gridPage: 0,
        layout: layoutUi.getPrefs(),
        sfuEnabled: false,
        speakingIds: new Set(),
        handRaised: false,
        dataSaver: false,
        drawerTab: null,
        unreadChat: 0,
        startedAt: 0,
        timerHandle: null,
        netChangeTimer: null,
        peers: new Map(),
        streams: new Map(),
        peerStates: new Map(),
        signalStatus: "connecting",
        chatMessages: [],
        room: { access: "open", hostId: "" },
        knocks: new Map()
    };

    function isSelfHost() {
        return Boolean(state.room.hostId) && state.room.hostId === state.selfId;
    }

    function hostName() {
        if (isSelfHost()) return state.displayName;
        return state.peers.get(state.room.hostId)?.name || "";
    }

    function syncAccessUi() {
        ui.hostId = state.room.hostId;
        if (!isSelfHost() || state.room.access !== "approval") state.knocks.clear();
        access.setAccess({ access: state.room.access, isHost: isSelfHost(), hostName: hostName() });
        access.renderKnocks([...state.knocks.values()]);
        board?.syncRole();
    }

    function setRoomState(room) {
        state.room = {
            access: typeof room?.access === "string" ? room.access : "open",
            hostId: typeof room?.hostId === "string" ? room.hostId : ""
        };
    }

    function updateHeaderStatus() {
        if (state.signalStatus !== "online") {
            ui.setConnectionStatus(state.signalStatus);
            return;
        }
        if (state.peers.size === 0) {
            ui.setConnectionStatus("ready");
            return;
        }
        const vals = [...state.peerStates.values()];
        if (vals.some((s) => s === "connected" || s === "completed")) {
            ui.setConnectionStatus("online");
        } else if (vals.some((s) => s === "reconnecting")) {
            ui.setConnectionStatus("reconnecting");
        } else if (vals.length > 0 && vals.every((s) => s === "failed" || s === "stalled")) {
            ui.setConnectionStatus("stalled");
        } else {
            ui.setConnectionStatus("connecting");
        }
    }

    const signal = new MeetSignalClient({
        onStatus: (status) => {
            state.signalStatus = status;
            updateHeaderStatus();
        },
        onFatalError: (message) => {
            leaveCall(message);
        },
        onMessage: (msg) => {
            handleSignalMessage(msg);
        }
    });

    const rtcCallbacks = {
        sendSignal: (payload) => signal.send(payload),
        getLocalTracks: () => ({
            audioTrack: media.getActiveAudioTrack(),
            audioStream: media.cameraStream,
            videoTrack: (media.camEnabled || media.screenActive) ? media.getActiveVideoTrack() : null,
            videoStream: media.getDisplayStream()
        }),
        onRemoteStream: (peerId, bundle) => {
            state.streams.set(peerId, bundle);
            if (bundle.audioStream && bundle.audioStream.getAudioTracks().length > 0) {
                media.startMeter(peerId, bundle.audioStream, (level) => {
                    const speaking = level > 0.14;
                    if (speaking) state.speakingIds.add(peerId);
                    else state.speakingIds.delete(peerId);
                    ui.setSpeaking(peerId, speaking);
                });
            }
            refreshGrid();
        },
        onPeerConnectionState: (peerId, connState) => {
            state.peerStates.set(peerId, connState);
            updateHeaderStatus();
            refreshGrid();
        },
        onNetworkStats: (stats) => {
            ui.setNetworkQuality(stats);
        },
        onDataChannelOpen: (peerId) => {
            board.handlePeerChannelOpen(peerId);
        },
        onBoardSyncJson: (peerId, msg) => {
            board.handleSyncMessage(peerId, msg);
        },
        onBoardEphemeralBinary: (peerId, buf) => {
            board.handleEphemeralBinary(peerId, buf);
        },
        onBoardFileBinary: (peerId, buf) => {
            board.handleFileBinary(peerId, buf);
        }
    };

    const rtcMesh = new MeetRtcMesh(rtcCallbacks);
    const sfuClient = new MeetSfuClient(rtcCallbacks);
    const rtc = {
        get peers() {
            return state.sfuEnabled ? sfuClient.peers : rtcMesh.peers;
        },
        get turnConfigured() {
            return state.sfuEnabled ? sfuClient.turnConfigured : rtcMesh.turnConfigured;
        },
        loadIceConfig: async () => {
            const info = await sfuClient.loadIceConfig();
            rtcMesh.iceServers = sfuClient.iceServers;
            rtcMesh.turnConfigured = sfuClient.turnConfigured;
            syncTransportState({ state, ui, info });
            return info;
        },
        setSelfId: (id) => {
            rtcMesh.setSelfId(id);
            sfuClient.setSelfId(id);
        },
        setDataSaver: (v) => (state.sfuEnabled ? sfuClient : rtcMesh).setDataSaver(v),
        setScreenShareActive: (v) => (state.sfuEnabled ? sfuClient : rtcMesh).setScreenShareActive(v),
        replaceVideoTrack: (t, s) => (state.sfuEnabled ? sfuClient : rtcMesh).replaceVideoTrack(t, s),
        replaceAudioTrack: (t, s) => (state.sfuEnabled ? sfuClient : rtcMesh).replaceAudioTrack(t, s),
        restartUnhealthyPeers: (f) => (state.sfuEnabled ? sfuClient : rtcMesh).restartUnhealthyPeers(f),
        reconnectPeer: (id) => (state.sfuEnabled ? sfuClient : rtcMesh).reconnectPeer(id),
        ensurePeer: (id, i) => (state.sfuEnabled ? null : rtcMesh.ensurePeer(id, i)),
        initiatePeer: (id, o) => (state.sfuEnabled ? null : rtcMesh.initiatePeer(id, o)),
        handleOfferOrAnswer: (id, s) => (state.sfuEnabled ? null : rtcMesh.handleOfferOrAnswer(id, s)),
        handleIceCandidate: (id, c) => (state.sfuEnabled ? null : rtcMesh.handleIceCandidate(id, c)),
        removePeer: (id) => {
            rtcMesh.removePeer(id);
            sfuClient.removePeer(id);
        },
        closeAll: () => {
            rtcMesh.closeAll();
            sfuClient.closeAll();
        },
        sendBoardSync: (id, o) => (state.sfuEnabled ? sfuClient : rtcMesh).sendBoardSync(id, o),
        broadcastBoardSync: (o) => (state.sfuEnabled ? sfuClient : rtcMesh).broadcastBoardSync(o),
        broadcastBoardEphemeral: (b) => (state.sfuEnabled ? sfuClient : rtcMesh).broadcastBoardEphemeral(b),
        streamBoardFile: (id, b, fn, c) => (state.sfuEnabled ? sfuClient : rtcMesh).streamBoardFile(id, b, fn, c)
    };

    const board = new MeetBoardController(doc, {
        rtc,
        getContext: () => ({
            selfId: state.selfId,
            selfName: state.displayName,
            hostId: state.room.hostId,
            isHost: isSelfHost(),
            peers: state.peers,
            participants: getAllParticipants(),
            pinnedId: state.pinnedId
        }),
        onToast: (message) => ui.showToast(message),
        onStageChange: () => {
            ui.updateControlButtons({
                mic: media.micEnabled,
                cam: media.camEnabled,
                screen: media.screenActive,
                hand: state.handRaised,
                saver: state.dataSaver,
                board: board.getStageMode() === "board"
            });
            refreshGrid();
        }
    });

    function getSelfPeer() {
        return {
            id: state.selfId,
            name: state.displayName,
            mic: media.micEnabled,
            cam: media.camEnabled,
            screen: media.screenActive,
            hand: state.handRaised
        };
    }

    function getAllParticipants() {
        return [getSelfPeer(), ...state.peers.values()];
    }

    function refreshGrid() {
        board.syncStage();
        state.streams.set(state.selfId, {
            audioStream: media.cameraStream,
            videoStream: media.getDisplayStream()
        });
        const res = ui.renderParticipants({
            participants: getAllParticipants(),
            streams: state.streams,
            peerStates: state.peerStates,
            turnConfigured: rtc.turnConfigured,
            selfId: state.selfId,
            pinnedId: state.pinnedId,
            maxParticipants: state.maxParticipants,
            stageMode: board.getStageMode(),
            page: state.gridPage,
            layout: state.layout,
            speakingIds: state.speakingIds,
            onTogglePin: (peerId) => {
                state.pinnedId = state.pinnedId === peerId ? null : peerId;
                refreshGrid();
            },
            onReconnect: (peerId) => {
                ui.showToast("Reconnecting P2P...");
                rtc.reconnectPeer(peerId);
            }
        });
        state.gridPage = res.page;
        if (state.sfuEnabled && sfuClient.sessionId) {
            sfuClient.syncSubscriptions({ visibleVideoPeerIds: res.visibleIds, peers: state.peers });
        }
    }

    function syncLocalMediaState() {
        ui.updateControlButtons({
            mic: media.micEnabled,
            cam: media.camEnabled,
            screen: media.screenActive,
            hand: state.handRaised,
            saver: state.dataSaver
        });
        if (state.inCall) {
            signal.send({
                type: "media-state",
                mic: media.micEnabled,
                cam: media.camEnabled,
                screen: media.screenActive,
                name: state.displayName
            });
            refreshGrid();
        } else {
            ui.updatePreview({
                stream: media.cameraStream,
                camEnabled: media.camEnabled,
                micEnabled: media.micEnabled,
                name: ui.el.nameInput.value.trim() || "Meteor"
            });
        }
    }

    async function handleSignalMessage(msg) {
        if (msg.type === "welcome") {
            const oldSelf = state.selfId;
            state.selfId = msg.selfId;
            syncTransportState({ state, ui, info: msg });
            if (msg.self?.cam === false && media.camEnabled) {
                disableLocalCamTrack(media);
                ui.updateControlButtons({ mic: media.micEnabled, cam: false, screen: media.screenActive, hand: state.handRaised, saver: state.dataSaver });
            }
            rtc.setSelfId(msg.selfId);
            if (oldSelf !== state.selfId) {
                state.streams.delete(oldSelf);
            }
            const incomingIds = new Set((msg.peers || []).map((p) => p.id));
            for (const existingId of [...state.peers.keys()]) {
                if (!incomingIds.has(existingId)) {
                    state.streams.delete(existingId);
                    media.stopMeter(existingId);
                    rtc.removePeer(existingId);
                }
            }
            state.peers.clear();
            state.peerStates.clear();
            for (const peer of msg.peers || []) {
                state.peers.set(peer.id, peer);
                state.peerStates.set(peer.id, "checking");
            }
            const wasGated = access.isGateOpen();
            access.hideGate();
            if (wasGated) {
                state.startedAt = Date.now();
                ui.showToast("You were admitted to the meeting.");
            }
            state.knocks.clear();
            setRoomState(msg.room);
            syncAccessUi();
            updateHeaderStatus();
            refreshGrid();
            if (state.sfuEnabled) {
                await sfuClient.connectSession();
                refreshGrid();
            } else {
                for (const peer of msg.peers || []) {
                    await rtc.initiatePeer(peer.id, { forceIceRestart: true });
                }
            }
            return;
        }

        if (msg.type === "peer-joined" && msg.peer) {
            if (state.peers.size >= state.maxParticipants - 1) return;
            state.peers.set(msg.peer.id, msg.peer);
            state.peerStates.set(msg.peer.id, "checking");
            ui.showToast(`${msg.peer.name} joined the room.`);
            updateHeaderStatus();
            refreshGrid();
            if (state.sfuEnabled) {
                board.handlePeerChannelOpen(msg.peer.id);
            } else {
                rtc.ensurePeer(msg.peer.id, false);
            }
            return;
        }

        if (msg.type === "peer-updated" && msg.peer) {
            if (msg.peer.id === state.selfId) {
                state.handRaised = Boolean(msg.peer.hand);
                ui.updateControlButtons({
                    mic: media.micEnabled,
                    cam: media.camEnabled,
                    screen: media.screenActive,
                    hand: state.handRaised
                });
            } else {
                const prev = state.peers.get(msg.peer.id);
                state.peers.set(msg.peer.id, msg.peer);
                if (msg.peer.hand && !prev?.hand) {
                    ui.showToast(`${msg.peer.name} raised their hand.`);
                }
            }
            refreshGrid();
            return;
        }

        if (msg.type === "peer-left" && msg.peerId) {
            const left = state.peers.get(msg.peerId);
            state.peers.delete(msg.peerId);
            state.streams.delete(msg.peerId);
            state.peerStates.delete(msg.peerId);
            media.stopMeter(msg.peerId);
            rtc.removePeer(msg.peerId);
            board.handlePeerLeft(msg.peerId);
            if (state.pinnedId === msg.peerId) state.pinnedId = null;
            if (left) ui.showToast(`${left.name} left the room.`);
            updateHeaderStatus();
            refreshGrid();
            return;
        }

        if (msg.type === "board-relay") {
            sfuClient.handleBoardRelay(msg);
            return;
        }

        if (msg.type === "offer" || msg.type === "answer") {
            await rtc.handleOfferOrAnswer(msg.from, msg.sdp);
            return;
        }

        if (msg.type === "ice") {
            await rtc.handleIceCandidate(msg.from, msg.candidate);
            return;
        }

        if (msg.type === "reaction") {
            ui.spawnReaction(msg.emoji, msg.name || "Guest");
            return;
        }

        if (msg.type === "chat") {
            state.chatMessages.push(msg);
            ui.appendChatMessage(msg, msg.from === state.selfId);
            if (state.drawerTab !== "chat") {
                state.unreadChat++;
                ui.setUnreadCount(state.unreadChat);
            }
            return;
        }

        if (msg.type === "stage-cam-limit") {
            await applyStageCameraLimit({ media, rtc, ui, syncLocalMediaState, maxCameras: msg.maxCameras || state.maxCameras });
            return;
        }

        handleAccessMessage(msg);
    }

    function handleAccessMessage(msg) {
        if (msg.type === "auth-required" || msg.type === "waiting") {
            access.showGate(msg.type === "auth-required" ? "pin" : "approval", state.roomCode);
            return;
        }

        if (msg.type === "room-state") {
            const wasHost = isSelfHost();
            setRoomState(msg);
            syncAccessUi();
            refreshGrid();
            if (!wasHost && isSelfHost()) ui.showToast("You are now the host.");
            return;
        }

        if (msg.type === "knock" && msg.peer?.id) {
            if (!isSelfHost()) return;
            const isNew = !state.knocks.has(msg.peer.id);
            state.knocks.set(msg.peer.id, { id: msg.peer.id, name: msg.peer.name, device: msg.peer.device });
            syncAccessUi();
            if (isNew && state.drawerTab !== "people") {
                ui.showToast(`${msg.peer.name || "Guest"} is waiting to join. Open People to admit.`);
            }
            return;
        }

        if (msg.type === "knock-cancel" && msg.id) {
            if (state.knocks.delete(msg.id)) syncAccessUi();
            return;
        }

        if (msg.type === "error") {
            const text = msg.message || "Request rejected by server.";
            if (msg.code === "BAD_PIN" && access.isGateOpen()) {
                access.showGateError(`${text} Try again.`);
            } else if (ACCESS_ERROR_CODES.has(msg.code)) {
                access.setAccessStatus(text, true);
                ui.showToast(text);
            } else {
                ui.showToast(text);
            }
        }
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
            if (state.inCall) ui.showToast(label);
            else ui.setLobbyStatus(label, false);
        } catch {
            if (state.inCall) ui.showToast("Failed to copy to clipboard.");
            else ui.setLobbyStatus("Failed to copy to clipboard.", true);
        }
    }

    async function joinRoom() {
        const rawName = ui.el.nameInput.value.trim();
        const displayName = rawName || "Guest";
        const rawRoom = ui.el.roomInput.value.trim();
        const code = rawRoom ? extractRoomCode(rawRoom) : generateRoomCode();
        if (!code || code.replace(/-/g, "").length < 6) {
            ui.setLobbyStatus("Room code must be at least 6 characters.", true);
            ui.el.roomInput.focus();
            return;
        }
        ui.el.roomInput.value = code.replace(/-/g, "");
        ui.syncRoomInputWidth();
        state.displayName = displayName;
        state.roomCode = code;
        state.handRaised = false;
        state.pinnedId = null;
        state.unreadChat = 0;
        state.chatMessages = [];
        state.knocks.clear();
        setRoomState(null);
        syncAccessUi();
        ui.clearChat();
        ui.setUnreadCount(0);
        ui.setLobbyStatus("");

        try {
            localStorage.setItem(STORAGE_NAME_KEY, displayName);
        } catch {}

        const newUrl = `/meet?room=${encodeURIComponent(code)}`;
        if (window.history?.replaceState) {
            window.history.replaceState(null, "", newUrl);
        }

        ui.el.roomBadge.textContent = code;
        state.inCall = true;
        state.startedAt = Date.now();
        ui.el.timer.textContent = "00:00";
        state.timerHandle = setInterval(() => {
            const elapsed = Math.floor((Date.now() - state.startedAt) / 1000);
            ui.el.timer.textContent = formatDuration(elapsed);
        }, 1000);

        ui.showStage();
        ui.closeDrawer();
        state.drawerTab = null;
        syncLocalMediaState();

        await rtc.loadIceConfig();
        signal.connect({
            roomCode: code,
            name: displayName,
            mic: media.micEnabled,
            cam: media.camEnabled
        });
    }

    function leaveCall(errorMessage = "") {
        state.inCall = false;
        if (state.timerHandle) {
            clearInterval(state.timerHandle);
            state.timerHandle = null;
        }
        if (state.netChangeTimer) {
            clearTimeout(state.netChangeTimer);
            state.netChangeTimer = null;
        }
        state.dataSaver = false;
        rtc.setDataSaver(false);
        rtc.setScreenShareActive(false);
        media.dataSaver = false;
        signal.disconnect();
        rtc.closeAll();
        media.stopScreenShare();
        recorder.stop();
        for (const peerId of state.peers.keys()) {
            media.stopMeter(peerId);
        }
        state.peers.clear();
        state.streams.clear();
        state.peerStates.clear();
        state.pinnedId = null;
        state.gridPage = 0;
        state.speakingIds.clear();
        state.handRaised = false;
        board.reset();
        access.hideGate();
        state.knocks.clear();
        setRoomState(null);
        syncAccessUi();
        ui.clearTiles();
        ui.setNetworkQuality({ tier: "idle", dataSaver: false });
        ui.closeDrawer();
        state.drawerTab = null;
        ui.showLobby();
        ui.updatePreview({
            stream: media.cameraStream,
            camEnabled: media.camEnabled,
            micEnabled: media.micEnabled,
            name: state.displayName || "Meteor"
        });
        if (errorMessage) {
            ui.setLobbyStatus(errorMessage, true);
        } else {
            ui.setLobbyStatus("");
        }
    }

    async function handleToggleMic() {
        const res = await media.toggleMic((level) => {
            if (state.inCall) ui.setSpeaking(state.selfId, level > 0.14 && media.micEnabled);
            else ui.updateLobbyMicLevel(media.micEnabled ? level : 0);
        });
        if (res.error) {
            if (state.inCall) ui.showToast(res.error);
            else ui.setLobbyStatus(res.error, true);
        }
        if (res.newTrack && state.inCall) {
            await rtc.replaceAudioTrack(res.newTrack, media.cameraStream);
        }
        syncLocalMediaState();
    }

    async function handleToggleCam() {
        const camBlocked = state.inCall && state.stageMode && !state.sfuEnabled && !media.camEnabled
            && !canEnableCamera({ participants: getAllParticipants(), selfId: state.selfId, maxCameras: state.maxCameras });
        if (camBlocked) {
            ui.showToast(formatStageLimitToast(state.maxCameras));
            return;
        }
        const res = await media.toggleCam(getAllParticipants().length);
        if (res.error) {
            if (state.inCall) ui.showToast(res.error);
            else ui.setLobbyStatus(res.error, true);
        }
        if (state.inCall && !media.screenActive) {
            await rtc.replaceVideoTrack(media.camEnabled ? media.getActiveVideoTrack() : null, media.cameraStream);
        }
        syncLocalMediaState();
    }

    async function handleToggleScreen() {
        if (media.screenActive) {
            media.stopScreenShare();
            rtc.setScreenShareActive(false);
            await rtc.replaceVideoTrack(media.getActiveVideoTrack(), media.cameraStream);
            syncLocalMediaState();
            return;
        }
        try {
            const screenStream = await media.startScreenShare(async () => {
                rtc.setScreenShareActive(false);
                await rtc.replaceVideoTrack(media.getActiveVideoTrack(), media.cameraStream);
                syncLocalMediaState();
            });
            const screenTrack = screenStream.getVideoTracks()[0];
            if (screenTrack) {
                rtc.setScreenShareActive(true);
                await rtc.replaceVideoTrack(screenTrack, screenStream);
            }
            syncLocalMediaState();
        } catch (err) {
            if (err?.name !== "NotAllowedError") {
                ui.showToast(err?.message || "Failed to start screen share.");
            }
        }
    }

    async function handleToggleSaver() {
        state.dataSaver = !state.dataSaver;
        rtc.setDataSaver(state.dataSaver);
        await media.applyDataSaverConstraints(state.dataSaver, getAllParticipants().length);
        ui.updateControlButtons({
            mic: media.micEnabled,
            cam: media.camEnabled,
            screen: media.screenActive,
            hand: state.handRaised,
            saver: state.dataSaver
        });
        ui.showToast(
            state.dataSaver
                ? "Data saver on: audio prioritized, video adjusted for stability."
                : "Data saver off: video adapts automatically."
        );
    }

    function scheduleNetworkRecovery(forceAll = false) {
        if (!state.inCall) return;
        if (state.netChangeTimer) clearTimeout(state.netChangeTimer);
        state.netChangeTimer = setTimeout(async () => {
            state.netChangeTimer = null;
            if (!state.inCall) return;
            signal.reconnectNow();
            await rtc.restartUnhealthyPeers(forceAll);
        }, 400);
    }

    function handleToggleHand() {
        state.handRaised = !state.handRaised;
        signal.send({ type: "hand", raised: state.handRaised });
        ui.updateControlButtons({
            mic: media.micEnabled,
            cam: media.camEnabled,
            screen: media.screenActive,
            hand: state.handRaised
        });
        refreshGrid();
    }

    function toggleDrawerTab(tab) {
        if (state.drawerTab === tab) {
            ui.closeDrawer();
            state.drawerTab = null;
            return;
        }
        state.drawerTab = tab;
        ui.openDrawer(tab);
        if (tab === "chat") {
            state.unreadChat = 0;
            ui.setUnreadCount(0);
            ui.el.chatInput.focus();
        }
    }

    async function handleAiSummary() {
        ui.el.aiSummaryBtn.disabled = true;
        ui.el.aiSummaryBox.classList.remove("hidden");
        ui.el.aiSummaryContent.textContent = "Summarizing meeting discussion...";
        try {
            const elapsed = state.startedAt ? Math.floor((Date.now() - state.startedAt) / 1000) : 0;
            const summary = await summarizeMeetingChat({
                roomCode: state.roomCode,
                durationSec: elapsed,
                participants: getAllParticipants(),
                chatMessages: state.chatMessages,
                onChunk: (partial) => {
                    ui.el.aiSummaryContent.textContent = partial;
                }
            });
            ui.el.aiSummaryContent.textContent = summary;
        } catch (err) {
            ui.el.aiSummaryContent.textContent = err?.message || "Failed to generate AI summary.";
        } finally {
            ui.el.aiSummaryBtn.disabled = false;
        }
    }

    function bindAccessEvents() {
        access.bind({
            onSubmitPin: (pin) => {
                if (!signal.send({ type: "auth", pin })) access.showGateError("Connection not ready. Try again.");
            },
            onCancel: () => {
                leaveCall();
                ui.setLobbyStatus("Join request cancelled.", false);
            },
            onSetMode: (mode, pin) => {
                const payload = mode === "pin" ? { type: "set-access", mode, pin } : { type: "set-access", mode };
                if (!signal.send(payload)) ui.showToast("Connection not ready. Try again.");
            },
            onAdmit: (id) => {
                if (!signal.send({ type: "admit", id })) return;
                state.knocks.delete(id);
                syncAccessUi();
            },
            onDeny: (id) => {
                if (!signal.send({ type: "deny", id })) return;
                state.knocks.delete(id);
                syncAccessUi();
            }
        });
    }

    function bindEvents() {
        bindAccessEvents();
        layoutUi.bind();
        ui.el.nameInput.addEventListener("input", () => {
            ui.updatePreview({
                stream: media.cameraStream,
                camEnabled: media.camEnabled,
                micEnabled: media.micEnabled,
                name: ui.el.nameInput.value.trim() || "Meteor"
            });
        });

        ui.el.roomInput.addEventListener("input", () => {
            ui.syncRoomInputWidth();
            ui.setLobbyStatus("");
        });

        ui.el.joinForm.addEventListener("submit", (e) => {
            e.preventDefault();
            ui.unlockAllMedia();
            joinRoom();
        });

        ui.el.lobbyMicBtn.addEventListener("click", handleToggleMic);
        ui.el.lobbyCamBtn.addEventListener("click", handleToggleCam);

        ui.el.lobbyCamSelect?.addEventListener("change", async () => {
            try {
                await media.switchCamera(ui.el.lobbyCamSelect.value, 2);
                syncLocalMediaState();
            } catch {
                ui.setLobbyStatus("Failed to switch camera.", true);
            }
        });

        ui.el.lobbyMicSelect?.addEventListener("change", async () => {
            try {
                await media.switchMicrophone(ui.el.lobbyMicSelect.value, (lvl) => {
                    ui.updateLobbyMicLevel(media.micEnabled ? lvl : 0);
                });
                syncLocalMediaState();
            } catch {
                ui.setLobbyStatus("Failed to switch microphone.", true);
            }
        });

        ui.el.lobbySpeakerSelect?.addEventListener("change", () => {
            const id = media.setSpeaker(ui.el.lobbySpeakerSelect.value);
            ui.applyAudioOutput(id);
        });

        ui.el.copyLinkBtn.addEventListener("click", () => {
            copyText(buildInviteUrl(state.roomCode), `Invite link copied for ${state.roomCode}!`);
        });
        ui.el.peopleCopyBtn.addEventListener("click", () => {
            copyText(buildInviteUrl(state.roomCode), `Invite link copied for ${state.roomCode}!`);
        });

        ui.el.ctrlMicBtn.addEventListener("click", handleToggleMic);
        ui.el.ctrlCamBtn.addEventListener("click", handleToggleCam);
        ui.el.ctrlScreenBtn.addEventListener("click", handleToggleScreen);
        ui.el.ctrlBoardBtn?.addEventListener("click", () => board.handleFooterBoardClick());
        ui.el.ctrlRecBtn?.addEventListener("click", () => recorder.toggle());
        ui.el.gridPrev?.addEventListener("click", () => {
            if (state.gridPage > 0) {
                state.gridPage--;
                refreshGrid();
            }
        });
        ui.el.gridNext?.addEventListener("click", () => {
            state.gridPage++;
            refreshGrid();
        });
        ui.el.ctrlHandBtn.addEventListener("click", handleToggleHand);
        ui.el.ctrlLeaveBtn.addEventListener("click", () => leaveCall());

        ui.el.ctrlReactBtn.addEventListener("click", () => {
            const open = ui.el.reactPopover.classList.toggle("hidden");
            ui.el.ctrlReactBtn.setAttribute("aria-expanded", String(!open));
        });

        ui.el.reactPopover.addEventListener("click", (e) => {
            const btn = e.target.closest(".meet-react-item");
            if (!btn) return;
            const emoji = btn.dataset.emoji;
            if (emoji) signal.send({ type: "reaction", emoji });
            ui.el.reactPopover.classList.add("hidden");
            ui.el.ctrlReactBtn.setAttribute("aria-expanded", "false");
        });

        ui.el.ctrlChatBtn.addEventListener("click", () => toggleDrawerTab("chat"));
        ui.el.ctrlPeopleBtn.addEventListener("click", () => toggleDrawerTab("people"));
        if (ui.el.ctrlSaverBtn) {
            ui.el.ctrlSaverBtn.addEventListener("click", handleToggleSaver);
        }
        ui.el.tabChat.addEventListener("click", () => {
            state.drawerTab = "chat";
            ui.openDrawer("chat");
            state.unreadChat = 0;
            ui.setUnreadCount(0);
        });
        ui.el.tabPeople.addEventListener("click", () => {
            state.drawerTab = "people";
            ui.openDrawer("people");
        });
        ui.el.drawerClose.addEventListener("click", () => {
            ui.closeDrawer();
            state.drawerTab = null;
        });

        ui.el.chatForm.addEventListener("submit", (e) => {
            e.preventDefault();
            const text = ui.el.chatInput.value.trim();
            if (!text) return;
            if (signal.send({ type: "chat", text })) {
                ui.el.chatInput.value = "";
            }
        });

        ui.el.aiSummaryBtn.addEventListener("click", handleAiSummary);
        ui.el.aiCopyBtn.addEventListener("click", () => {
            const text = ui.el.aiSummaryContent.textContent.trim();
            if (text) copyText(text, "Meeting summary copied!");
        });
        ui.el.aiCloseBtn.addEventListener("click", () => {
            ui.el.aiSummaryBox.classList.add("hidden");
        });

        doc.addEventListener("keydown", (e) => {
            if (!state.inCall) return;
            const tag = e.target?.tagName;
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
            const key = e.key.toLowerCase();
            if (key === "m") handleToggleMic();
            else if (key === "v") handleToggleCam();
            else if (key === "h") handleToggleHand();
            else if (key === "b") board.handleFooterBoardClick();
        });

        const cleanupOnExit = () => {
            signal.disconnect();
            rtc.closeAll();
            media.stopAll();
        };
        window.addEventListener("online", () => {
            if (state.inCall) {
                ui.showToast("Back online, restoring call...");
                scheduleNetworkRecovery(false);
            }
        });
        window.addEventListener("offline", () => {
            if (state.inCall) {
                ui.setConnectionStatus("reconnecting");
                ui.showToast("Connection lost, waiting to reconnect...");
            }
        });
        if (navigator?.connection && typeof navigator.connection.addEventListener === "function") {
            navigator.connection.addEventListener("change", () => {
                if (state.inCall) scheduleNetworkRecovery(true);
            });
        }
        window.addEventListener("pagehide", cleanupOnExit);
        window.addEventListener("beforeunload", cleanupOnExit);
    }

    async function init() {
        try {
            const savedName = localStorage.getItem(STORAGE_NAME_KEY);
            if (savedName) ui.el.nameInput.value = savedName;
        } catch {}

        const fromUrl = getRoomCodeFromLocation();
        ui.el.roomInput.value = (fromUrl || generateRoomCode()).replace(/-/g, "");
        ui.syncRoomInputWidth();

        bindEvents();
        ui.setNetworkCheck("checking");
        rtc.loadIceConfig()
            .then(() => probeRelay({ iceServers: sfuClient.iceServers, turnConfigured: rtc.turnConfigured }))
            .then((result) => ui.setNetworkCheck(result))
            .catch(() => ui.setNetworkCheck(""));
        const preview = await media.initPreview((level) => {
            if (state.inCall) ui.setSpeaking(state.selfId, level > 0.14 && media.micEnabled);
            else ui.updateLobbyMicLevel(media.micEnabled ? level : 0);
        });
        ui.updatePreview({
            stream: preview.stream,
            camEnabled: media.camEnabled,
            micEnabled: media.micEnabled,
            name: ui.el.nameInput.value.trim() || "Meteor",
            hint: preview.hint
        });
        const devices = await media.listDevices();
        ui.populateDevices({
            cameras: devices.cameras,
            microphones: devices.microphones,
            speakers: devices.speakers,
            selectedCamId: media.selectedCamId,
            selectedMicId: media.selectedMicId,
            selectedSpeakerId: media.selectedSpeakerId
        });
    }

    return { init, joinRoom, leaveCall, state };
}

if (typeof document !== "undefined" && document.getElementById("meet-app")) {
    const app = createMeetApp(document);
    app.init();
}
