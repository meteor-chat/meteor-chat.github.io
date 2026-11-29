const REGISTRY_KEY = "__meteorMultiwindowPeers";
const PEER_SET_KEY = "__meteorMultiwindowPeerSet";

export function isWindowAccessible(win) {
    if (!win) return false;
    try {
        return Boolean(!win.closed && typeof win.screenX === "number");
    } catch {
        return false;
    }
}

function getWinRegistry(win) {
    if (!isWindowAccessible(win)) return null;
    try {
        const cur = win[REGISTRY_KEY];
        if (!cur || typeof cur.get !== "function" || typeof cur.values !== "function") {
            const MapCtor = typeof win.Map === "function" ? win.Map : Map;
            win[REGISTRY_KEY] = new MapCtor();
        }
        return win[REGISTRY_KEY];
    } catch {
        return null;
    }
}

function getWinPeerSet(win) {
    if (!isWindowAccessible(win)) return null;
    try {
        const cur = win[PEER_SET_KEY];
        if (!cur || typeof cur.add !== "function" || typeof cur.has !== "function") {
            const SetCtor = typeof win.Set === "function" ? win.Set : Set;
            win[PEER_SET_KEY] = new SetCtor();
        }
        return win[PEER_SET_KEY];
    } catch {
        return null;
    }
}

export function createPeerBridge(options) {
    const getSelfWindow = options.getSelfWindow || (() => (typeof window !== "undefined" ? window : null));
    let selfId = 0;
    let entry = null;
    let peerWindows = new Set();
    let activePushDepth = 0;

    const addPeerWindow = (win) => {
        const selfWin = getSelfWindow();
        if (!win || win === selfWin || !isWindowAccessible(win)) return;
        peerWindows.add(win);
        const selfSet = getWinPeerSet(selfWin);
        if (selfSet) selfSet.add(win);
        const remoteSet = getWinPeerSet(win);
        if (remoteSet && selfWin) {
            remoteSet.add(selfWin);
            for (const extra of remoteSet) {
                if (extra && extra !== selfWin && !peerWindows.has(extra) && isWindowAccessible(extra)) {
                    peerWindows.add(extra);
                }
            }
        }
    };

    const discoverChain = () => {
        const selfWin = getSelfWindow();
        if (!selfWin) return;
        try {
            if (selfWin.opener && isWindowAccessible(selfWin.opener)) {
                addPeerWindow(selfWin.opener);
            }
        } catch {}
        const remoteList = Array.from(peerWindows);
        for (const pw of remoteList) {
            if (!isWindowAccessible(pw)) {
                peerWindows.delete(pw);
                continue;
            }
            const rSet = getWinPeerSet(pw);
            if (rSet) {
                for (const cand of rSet) {
                    if (cand !== selfWin && isWindowAccessible(cand)) {
                        peerWindows.add(cand);
                        const candSet = getWinPeerSet(cand);
                        if (candSet) candSet.add(selfWin);
                    }
                }
            }
        }
    };

    const connect = (id, handlers) => {
        selfId = id;
        const selfWin = getSelfWindow();
        const reg = getWinRegistry(selfWin);
        if (reg) {
            entry = {
                id,
                ownerWin: selfWin,
                sampleSelf: handlers.sampleSelf,
                applyPeerWindow: handlers.applyPeerWindow,
                triggerRender: handlers.triggerRender,
                onPeerLeft: handlers.onPeerLeft
            };
            reg.set(id, entry);
        }
        discoverChain();
    };

    const collectLivePeers = () => {
        discoverChain();
        const selfWin = getSelfWindow();
        const collected = [];
        for (const pw of Array.from(peerWindows)) {
            if (!isWindowAccessible(pw)) {
                peerWindows.delete(pw);
                continue;
            }
            if (pw === selfWin) continue;
            const reg = getWinRegistry(pw);
            if (!reg) continue;
            for (const peerEntry of reg.values()) {
                if (!peerEntry || peerEntry.id === selfId || peerEntry.ownerWin === selfWin) continue;
                try {
                    const liveRec = peerEntry.sampleSelf ? peerEntry.sampleSelf() : null;
                    if (liveRec) collected.push(liveRec);
                } catch {}
            }
        }
        return collected;
    };

    const pushToPeers = (winRecord, renderNow = true) => {
        if (!winRecord || activePushDepth > 2) return;
        discoverChain();
        const selfWin = getSelfWindow();
        activePushDepth += 1;
        try {
            const toRender = [];
            for (const pw of Array.from(peerWindows)) {
                if (!isWindowAccessible(pw)) {
                    peerWindows.delete(pw);
                    continue;
                }
                if (pw === selfWin) continue;
                const reg = getWinRegistry(pw);
                if (!reg) continue;
                for (const peerEntry of reg.values()) {
                    if (!peerEntry || peerEntry.id === selfId || peerEntry.ownerWin === selfWin) continue;
                    try {
                        const changed = peerEntry.applyPeerWindow ? peerEntry.applyPeerWindow(winRecord) : false;
                        if (changed && renderNow && peerEntry.triggerRender) {
                            toRender.push(peerEntry.triggerRender);
                        }
                    } catch {}
                }
            }
            for (const fn of toRender) {
                try {
                    fn();
                } catch {}
            }
        } finally {
            activePushDepth -= 1;
        }
    };

    const notifyLeft = (leftId) => {
        const selfWin = getSelfWindow();
        for (const pw of Array.from(peerWindows)) {
            if (!isWindowAccessible(pw) || pw === selfWin) continue;
            const reg = getWinRegistry(pw);
            if (!reg) continue;
            for (const peerEntry of reg.values()) {
                if (peerEntry && peerEntry.id !== leftId && peerEntry.ownerWin !== selfWin && peerEntry.onPeerLeft) {
                    try {
                        peerEntry.onPeerLeft(leftId);
                    } catch {}
                }
            }
        }
    };

    const disconnect = () => {
        const selfWin = getSelfWindow();
        let remaining = 0;
        const reg = selfWin ? selfWin[REGISTRY_KEY] : null;
        if (reg && typeof reg.delete === "function" && selfId) {
            reg.delete(selfId);
            remaining = reg.size || 0;
        }
        if (remaining === 0) {
            const selfSet = selfWin ? selfWin[PEER_SET_KEY] : null;
            if (selfSet && typeof selfSet.clear === "function") selfSet.clear();
        }
        peerWindows.clear();
        entry = null;
    };

    return {
        connect,
        registerPeerWindow: addPeerWindow,
        discoverChain,
        collectLivePeers,
        pushToPeers,
        notifyLeft,
        disconnect
    };
}
