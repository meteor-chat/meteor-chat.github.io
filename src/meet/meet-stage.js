export const DEFAULT_STAGE_CAMERAS = 6;

export function countActiveCameras(participants = [], excludeId = "") {
    if (!Array.isArray(participants)) return 0;
    let count = 0;
    for (const p of participants) {
        if (!p || p.id === excludeId) continue;
        if (p.cam) count++;
    }
    return count;
}

export function canEnableCamera({ participants = [], selfId = "", maxCameras = DEFAULT_STAGE_CAMERAS } = {}) {
    const cap = Math.max(1, Number(maxCameras) || DEFAULT_STAGE_CAMERAS);
    return countActiveCameras(participants, selfId) < cap;
}

export function formatStageLimitToast(maxCameras = DEFAULT_STAGE_CAMERAS) {
    const cap = Math.max(1, Number(maxCameras) || DEFAULT_STAGE_CAMERAS);
    return `Maksimal ${cap} kamera aktif bersamaan di mode P2P. Suara, chat, dan papan tetap aktif.`;
}

export function formatTransportLabel({ sfuEnabled, stageMode, maxParticipants, maxCameras } = {}) {
    if (sfuEnabled) {
        return `SFU • ${Number(maxParticipants) || 50}`;
    }
    if (stageMode) {
        const cap = Number(maxParticipants) || 25;
        const camCap = Number(maxCameras) || DEFAULT_STAGE_CAMERAS;
        return `P2P • ${cap} (${camCap} Cam)`;
    }
    return `P2P • ${Number(maxParticipants) || 8}`;
}

export function disableLocalCamTrack(media) {
    if (!media) return;
    media.camEnabled = false;
    const tracks = media.cameraStream?.getVideoTracks?.() || [];
    for (const track of tracks) {
        track.enabled = false;
    }
}

export function syncTransportState({ state, ui, info = {} } = {}) {
    if (!state) return;
    state.sfuEnabled = Boolean(info.sfuEnabled ?? state.sfuEnabled);
    state.stageMode = state.sfuEnabled ? false : Boolean(info.stageMode ?? state.stageMode);
    state.maxParticipants = Number(info.maxParticipants) || (state.sfuEnabled ? 50 : (state.stageMode ? 25 : 8));
    state.maxCameras = Number(info.maxCameras) || (state.sfuEnabled ? 50 : (state.stageMode ? DEFAULT_STAGE_CAMERAS : state.maxParticipants));
    ui?.setTransportMode?.({
        sfuEnabled: state.sfuEnabled,
        stageMode: state.stageMode,
        maxParticipants: state.maxParticipants,
        maxCameras: state.maxCameras
    });
}

export async function applyStageCameraLimit({
    media,
    rtc,
    ui,
    syncLocalMediaState,
    maxCameras = DEFAULT_STAGE_CAMERAS
} = {}) {
    disableLocalCamTrack(media);
    if (rtc && !media?.screenActive) {
        try {
            await rtc.replaceVideoTrack(null, media?.cameraStream || null);
        } catch {}
    }
    if (typeof syncLocalMediaState === "function") {
        syncLocalMediaState();
    }
    ui?.showToast?.(formatStageLimitToast(maxCameras));
}
