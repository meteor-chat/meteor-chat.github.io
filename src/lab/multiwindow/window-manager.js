import {
    getWindowShape, calibrateChromeFromEvent, pruneStaleWindows, areWindowListsDifferent,
    mergeWindowsByNewest, isShapeDifferent, isNewerWindowRecord, createWindowStore
} from "./window-coords.js";
import { createPeerBridge } from "./window-peer-bridge.js";
import { createMotionTracker, buildPredictedScene, DEFAULT_LEAD_MS } from "./window-motion.js";

export { getWindowShape, calibrateChromeFromEvent, pruneStaleWindows, areWindowListsDifferent };

const STORAGE_KEY = "meteor_multiwindow_state";
const COUNT_KEY = "meteor_multiwindow_count";
const CHANNEL_NAME = "meteor_multiwindow_bus";
const HEARTBEAT_INTERVAL_MS = 800;
const MOVE_POLL_INTERVAL_MS = 8;
const PERSIST_DEBOUNCE_MS = 160;

export function createWindowManager(options = {}) {
    const hasBroadcast = typeof globalThis.BroadcastChannel !== "undefined";
    const getSelfWindow = options.getWindow || (() => (typeof window !== "undefined" ? window : null));
    let channel = hasBroadcast ? new globalThis.BroadcastChannel(CHANNEL_NAME) : null;
    const peerBridge = createPeerBridge({ getSelfWindow });
    const store = createWindowStore(STORAGE_KEY, COUNT_KEY, PERSIST_DEBOUNCE_MS);
    const motionTracker = createMotionTracker(options);
    const leadMs = options.leadMs ?? DEFAULT_LEAD_MS;
    let windows = [];
    let id = 0;
    let seq = 0;
    let metaData = options.metaData || {};
    let chromeCal = null;
    let shape = getWindowShape(chromeCal, getSelfWindow());
    let sceneOffset = { x: -shape.x, y: -shape.y };
    let sceneOffsetTarget = { x: -shape.x, y: -shape.y };
    let falloff = options.falloff ?? 0.08;
    let onWindowsChange = options.onWindowsChange || null;
    let onShapeChange = options.onShapeChange || null;
    let onImmediateRender = options.onImmediateRender || null;
    let heartbeatTimer = 0;
    let movePollTimer = 0;
    let listenersAttached = false;

    const getSelfRecord = () => windows.find((w) => w.id === id) || null;
    const persistWindows = () => store.write(windows);
    const schedulePersist = () => store.scheduleWrite(() => windows);

    const broadcast = (type, payload = {}) => {
        if (!channel) return;
        try {
            channel.postMessage({ type, id, payload, timestamp: Date.now() });
        } catch {}
    };

    const applyIncomingWindow = (incoming, triggerRender = false) => {
        if (!incoming || incoming.id === id) return false;
        const idx = windows.findIndex((w) => w.id === incoming.id);
        let shapeChanged = false;
        let metaChanged = false;
        if (idx >= 0) {
            const cur = windows[idx];
            if (!isNewerWindowRecord(incoming, cur)) return false;
            shapeChanged = isShapeDifferent(cur.shape, incoming.shape);
            const mvChanged = (incoming.motion?.vx || 0) !== (cur.motion?.vx || 0)
                || (incoming.motion?.vy || 0) !== (cur.motion?.vy || 0);
            metaChanged = (incoming.metaData?.metaUpdatedAt || 0) > (cur.metaData?.metaUpdatedAt || 0);
            windows[idx] = incoming;
            shapeChanged = shapeChanged || mvChanged;
        } else {
            shapeChanged = true;
            metaChanged = true;
            windows.push(incoming);
        }
        const beforeLen = windows.length;
        windows = pruneStaleWindows(windows);
        if ((shapeChanged || metaChanged || windows.length !== beforeLen) && onWindowsChange) {
            onWindowsChange(windows);
        }
        if (triggerRender && shapeChanged && onImmediateRender) onImmediateRender();
        return shapeChanged || metaChanged;
    };

    const removePeerWindow = (leftId) => {
        const before = windows.length;
        windows = windows.filter((w) => w.id !== leftId);
        if (windows.length !== before) {
            if (onWindowsChange) onWindowsChange(windows);
            if (onImmediateRender) onImmediateRender();
        }
    };

    const update = (easing = true, notifyPeers = true) => {
        const curShape = getWindowShape(chromeCal, getSelfWindow());
        const moved = isShapeDifferent(curShape, shape);
        const wasMoving = motionTracker.isMoving();
        const motion = motionTracker.sample(curShape.x, curShape.y, Date.now());
        shape = curShape;
        sceneOffsetTarget.x = -shape.x;
        sceneOffsetTarget.y = -shape.y;
        const rate = easing ? falloff : 1;
        sceneOffset.x += (sceneOffsetTarget.x - sceneOffset.x) * rate;
        sceneOffset.y += (sceneOffsetTarget.y - sceneOffset.y) * rate;
        if (moved || (wasMoving && !motion.moving)) {
            seq += 1;
            const rec = getSelfRecord();
            if (rec) {
                rec.shape = shape;
                rec.motion = { vx: motion.vx, vy: motion.vy, at: motion.at };
                rec.seq = seq;
                rec.timestamp = Date.now();
                schedulePersist();
                if (notifyPeers) {
                    broadcast("shape", { window: rec });
                    peerBridge.pushToPeers(rec, true);
                }
            }
            if (moved && onShapeChange) onShapeChange(shape);
        }
        return { shape, sceneOffset, motion };
    };

    const sampleSelf = () => {
        const prevX = shape.x;
        const prevY = shape.y;
        update(false, false);
        const rec = getSelfRecord();
        if (rec && (shape.x !== prevX || shape.y !== prevY)) {
            broadcast("shape", { window: rec });
            if (onImmediateRender) onImmediateRender();
        }
        return rec ? { ...rec, shape: { ...rec.shape } } : null;
    };

    const handleWindowResizeOrMove = () => update(false, true);

    const handlePointerCalibrate = (event) => {
        const nextCal = calibrateChromeFromEvent(event, getSelfWindow());
        if (nextCal) chromeCal = nextCal;
        update(false, true);
    };

    const handleStorageEvent = (event) => {
        if (event.key !== STORAGE_KEY || !event.newValue) return;
        try {
            const fresh = pruneStaleWindows(JSON.parse(event.newValue));
            const merged = mergeWindowsByNewest(windows, fresh, id);
            if (areWindowListsDifferent(windows, merged)) {
                windows = merged;
                if (onWindowsChange) onWindowsChange(windows);
            }
        } catch {}
    };

    const handleChannelMessage = (event) => {
        if (!event.data || event.data.id === id) return;
        const { type, payload } = event.data;
        if (type === "heartbeat" || type === "joined" || type === "shape") {
            if (type === "joined") peerBridge.discoverChain();
            applyIncomingWindow(payload.window, true);
        } else if (type === "left") {
            removePeerWindow(payload.id);
        } else if (type === "clear") {
            windows = windows.filter((w) => w.id === id);
            if (onWindowsChange) onWindowsChange(windows);
        }
    };

    const sendHeartbeat = () => {
        const rec = getSelfRecord();
        if (rec) {
            rec.timestamp = Date.now();
            rec.shape = shape;
            rec.seq = seq;
            rec.metaData = metaData;
        }
        const cleaned = pruneStaleWindows(windows);
        const changed = cleaned.length !== windows.length;
        windows = cleaned;
        persistWindows();
        if (changed && onWindowsChange) onWindowsChange(windows);
        broadcast("heartbeat", { window: rec });
    };

    const handleUnload = () => {
        windows = windows.filter((w) => w.id !== id);
        persistWindows();
        broadcast("left", { id });
        peerBridge.notifyLeft(id);
    };

    const clearTimers = () => {
        store.clearTimer();
        const selfWin = getSelfWindow();
        if (!selfWin || typeof selfWin.clearInterval !== "function") return;
        if (heartbeatTimer) selfWin.clearInterval(heartbeatTimer);
        if (movePollTimer) selfWin.clearInterval(movePollTimer);
        heartbeatTimer = 0;
        movePollTimer = 0;
    };

    const bindListeners = (attach) => {
        const selfWin = getSelfWindow();
        const op = selfWin && (attach ? selfWin.addEventListener : selfWin.removeEventListener);
        if (typeof op !== "function") return;
        const passive = attach ? { passive: true } : undefined;
        const pairs = [
            ["storage", handleStorageEvent], ["beforeunload", handleUnload], ["pagehide", handleUnload],
            ["resize", handleWindowResizeOrMove], ["pointermove", handlePointerCalibrate, passive],
            ["pointerdown", handlePointerCalibrate, passive], ["mousemove", handlePointerCalibrate, passive]
        ];
        for (const [ev, fn, opts] of pairs) op.call(selfWin, ev, fn, opts);
        listenersAttached = attach;
    };

    const init = (initialMeta = {}) => {
        clearTimers();
        if (id) peerBridge.disconnect();
        metaData = { ...metaData, ...initialMeta };
        id = store.nextId();
        seq = 1;
        motionTracker.reset();
        shape = getWindowShape(chromeCal, getSelfWindow());
        motionTracker.sample(shape.x, shape.y, Date.now());
        sceneOffset = { x: -shape.x, y: -shape.y };
        sceneOffsetTarget = { x: -shape.x, y: -shape.y };
        windows = store.read().filter((w) => w.id !== id);
        const thisWin = { id, seq, shape, metaData, timestamp: Date.now() };
        windows.push(thisWin);
        peerBridge.connect(id, {
            sampleSelf,
            applyPeerWindow: (rec) => applyIncomingWindow(rec, false),
            triggerRender: () => { if (onImmediateRender) onImmediateRender(); },
            onPeerLeft: removePeerWindow
        });
        for (const rec of peerBridge.collectLivePeers()) applyIncomingWindow(rec, false);
        persistWindows();
        broadcast("joined", { window: thisWin });
        peerBridge.pushToPeers(thisWin, true);
        if (!listenersAttached) bindListeners(true);
        const selfWin = getSelfWindow();
        if (selfWin && typeof selfWin.setInterval === "function") {
            heartbeatTimer = selfWin.setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);
            movePollTimer = selfWin.setInterval(handleWindowResizeOrMove, MOVE_POLL_INTERVAL_MS);
        }
        if (channel) channel.onmessage = handleChannelMessage;
    };

    const pollLivePeers = () => {
        update(false, true);
        for (const rec of peerBridge.collectLivePeers()) applyIncomingWindow(rec, false);
    };

    const setMetaData = (nextMeta, silent = false) => {
        const at = silent ? (nextMeta.metaUpdatedAt || metaData.metaUpdatedAt || 0) : Date.now();
        metaData = { ...metaData, ...nextMeta, metaUpdatedAt: at };
        const rec = getSelfRecord();
        if (!rec) return;
        rec.metaData = metaData;
        if (!silent) {
            seq += 1;
            rec.seq = seq;
            rec.timestamp = Date.now();
            persistWindows();
            broadcast("heartbeat", { window: rec });
            peerBridge.pushToPeers(rec, true);
        }
    };

    const clearAll = () => {
        store.reset();
        windows = [];
        broadcast("clear");
        init(metaData);
    };

    const destroy = () => {
        handleUnload();
        peerBridge.disconnect();
        clearTimers();
        if (listenersAttached) bindListeners(false);
        if (channel) channel.close();
        channel = null;
    };

    const getPredictedScene = (ms = leadMs) => buildPredictedScene(windows, id, shape, motionTracker.getMotion(), Date.now(), ms);

    return {
        init, update, pollLivePeers, clearAll, destroy, setMetaData, getPredictedScene,
        registerPeerWindow: (win) => peerBridge.registerPeerWindow(win),
        setOnImmediateRender: (fn) => { onImmediateRender = fn; },
        getWindows: () => [...windows].sort((a, b) => a.id - b.id),
        getThisWindowId: () => id,
        getThisWindowData: getSelfRecord,
        getShape: () => ({ ...shape }),
        getSceneOffset: () => ({ ...sceneOffset }),
        setOnWindowsChange: (fn) => { onWindowsChange = fn; },
        setOnShapeChange: (fn) => { onShapeChange = fn; }
    };
}
