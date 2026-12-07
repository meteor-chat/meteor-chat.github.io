const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const VALID_CODE_RE = /^[A-Z0-9]{3,16}(?:-[A-Z0-9]{2,16}){0,2}$/;
const URL_SPLIT_RE = /(https?:\/\/[^\s<>"']+)/g;

export function generateRoomCode() {
    const bytes = new Uint8Array(6);
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
        crypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < bytes.length; i++) {
            bytes[i] = Math.floor(Math.random() * 256);
        }
    }
    let raw = "";
    for (let i = 0; i < 6; i++) {
        raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    return `${raw.slice(0, 3)}-${raw.slice(3, 6)}`;
}

export function normalizeCode(raw) {
    if (typeof raw !== "string") return "";
    const cleaned = raw
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, "")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");
    if (!cleaned || cleaned.length < 3 || cleaned.length > 32) return "";
    if (!VALID_CODE_RE.test(cleaned)) return "";
    return cleaned;
}

export function extractRoomCode(input) {
    if (typeof input !== "string") return "";
    const trimmed = input.trim();
    if (!trimmed) return "";

    if (/^https?:\/\//i.test(trimmed) || trimmed.includes("/meet")) {
        try {
            const parsed = new URL(trimmed, "https://meteor.local");
            const fromQuery = parsed.searchParams.get("room");
            if (fromQuery) return normalizeCode(fromQuery);
            const parts = parsed.pathname.split("/").filter(Boolean);
            const meetIdx = parts.indexOf("meet");
            if (meetIdx >= 0 && parts[meetIdx + 1] && parts[meetIdx + 1] !== "index.html") {
                return normalizeCode(parts[meetIdx + 1]);
            }
        } catch {
            return normalizeCode(trimmed);
        }
    }

    const stripped = trimmed.toUpperCase().replace(/[^A-Z0-9-]/g, "");
    if (/^[A-Z0-9]{6}$/.test(stripped)) {
        return `${stripped.slice(0, 3)}-${stripped.slice(3, 6)}`;
    }
    return normalizeCode(stripped);
}

export function getRoomCodeFromLocation(loc = window.location) {
    if (!loc) return "";
    const params = new URLSearchParams(loc.search || "");
    const fromQuery = params.get("room");
    if (fromQuery) return normalizeCode(fromQuery);
    const parts = (loc.pathname || "").split("/").filter(Boolean);
    const idx = parts.indexOf("meet");
    if (idx >= 0 && parts[idx + 1] && parts[idx + 1] !== "index.html") {
        return normalizeCode(parts[idx + 1]);
    }
    return "";
}

export function buildInviteUrl(roomCode, origin = window.location.origin) {
    const clean = normalizeCode(roomCode);
    if (!clean) return `${origin}/meet`;
    return `${origin}/meet?room=${encodeURIComponent(clean)}`;
}

export function getInitials(name) {
    if (typeof name !== "string" || !name.trim()) return "M";
    const words = name.trim().split(/\s+/).filter(Boolean);
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function formatDuration(totalSeconds) {
    const secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const hrs = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    const rem = secs % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(rem)}` : `${pad(mins)}:${pad(rem)}`;
}

export function formatTimeClock(ts = Date.now()) {
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function getAdaptiveVideoPreset(participantCount) {
    const count = Math.max(1, Number(participantCount) || 1);
    if (count <= 2) {
        return { width: 1280, height: 720, frameRate: 30, maxBitrate: 1200000 };
    }
    if (count <= 4) {
        return { width: 854, height: 480, frameRate: 24, maxBitrate: 550000 };
    }
    if (count <= 8) {
        return { width: 640, height: 360, frameRate: 20, maxBitrate: 280000 };
    }
    if (count <= 16) {
        return { width: 480, height: 270, frameRate: 20, maxBitrate: 220000 };
    }
    return { width: 320, height: 180, frameRate: 15, maxBitrate: 150000 };
}

export function paginateParticipants({
    participants = [],
    selfId = "",
    page = 0,
    pageSize = 9,
    pinnedId = null,
    screenSharerId = null,
    speakingIds = null
} = {}) {
    const list = Array.isArray(participants) ? participants : [];
    const score = (p) => {
        if (!p) return 99;
        if (screenSharerId && p.id === screenSharerId) return 0;
        if (pinnedId && p.id === pinnedId) return 1;
        if (speakingIds && typeof speakingIds.has === "function" && speakingIds.has(p.id)) return 2;
        if (p.cam) return 3;
        if (p.id === selfId) return 4;
        return 5;
    };
    const ordered = [...list].sort((a, b) => score(a) - score(b));
    const safeSize = Math.max(1, Number(pageSize) || 9);
    const totalPages = Math.max(1, Math.ceil(ordered.length / safeSize));
    const safePage = Math.max(0, Math.min(totalPages - 1, Math.floor(Number(page) || 0)));
    const visible = ordered.slice(safePage * safeSize, (safePage + 1) * safeSize);
    return {
        visible,
        page: safePage,
        totalPages,
        visibleIds: new Set(visible.map((p) => p.id))
    };
}

export function getCapturePreset(participantCount = 2, opts = {}) {
    const isMobile = Boolean(opts.isMobile);
    const saveData = Boolean(opts.saveData);
    const effectiveType = String(opts.effectiveType || "").toLowerCase();
    const slowNet = saveData || effectiveType === "slow-2g" || effectiveType === "2g" || effectiveType === "3g";

    if (slowNet) {
        return { width: 480, height: 360, frameRate: 20, maxBitrate: 240000 };
    }
    if (isMobile) {
        const count = Math.max(1, Number(participantCount) || 1);
        if (count <= 2) {
            return { width: 640, height: 480, frameRate: 24, maxBitrate: 650000 };
        }
        return { width: 480, height: 360, frameRate: 20, maxBitrate: 320000 };
    }
    return getAdaptiveVideoPreset(participantCount);
}

const QUALITY_TIER_ORDER = ["ultralow", "low", "medium", "high"];

export function getNetworkQualityProfile(tier = "high", participantCount = 2, isScreenShare = false) {
    const base = getAdaptiveVideoPreset(participantCount);
    const screenScale = isScreenShare ? 1 : null;
    const degradationPreference = isScreenShare ? "maintain-resolution" : "maintain-framerate";

    if (tier === "ultralow") {
        return {
            tier: "ultralow",
            scaleResolutionDownBy: screenScale || 3,
            maxBitrate: isScreenShare ? 220000 : 95000,
            maxFramerate: isScreenShare ? 8 : 12,
            audioBitrate: 24000,
            videoPriority: "very-low",
            degradationPreference
        };
    }
    if (tier === "low") {
        return {
            tier: "low",
            scaleResolutionDownBy: screenScale || 2.25,
            maxBitrate: Math.min(base.maxBitrate, isScreenShare ? 420000 : 180000),
            maxFramerate: isScreenShare ? 12 : 18,
            audioBitrate: 28000,
            videoPriority: "low",
            degradationPreference
        };
    }
    if (tier === "medium") {
        return {
            tier: "medium",
            scaleResolutionDownBy: screenScale || 1.5,
            maxBitrate: Math.min(base.maxBitrate, isScreenShare ? 800000 : 420000),
            maxFramerate: isScreenShare ? 15 : 24,
            audioBitrate: 32000,
            videoPriority: "medium",
            degradationPreference
        };
    }
    return {
        tier: "high",
        scaleResolutionDownBy: 1,
        maxBitrate: isScreenShare ? Math.max(base.maxBitrate, 1400000) : Math.min(base.maxBitrate, 1000000),
        maxFramerate: isScreenShare ? 20 : base.frameRate,
        audioBitrate: 32000,
        videoPriority: "medium",
        degradationPreference
    };
}

export function evaluateNetworkTier(currentTier = "high", metrics = {}, counters = { badStreak: 0, goodStreak: 0 }) {
    const idx = Math.max(0, QUALITY_TIER_ORDER.indexOf(currentTier));
    const rttMs = Number.isFinite(metrics.rttMs) ? metrics.rttMs : 0;
    const lossPct = Number.isFinite(metrics.lossPct) ? metrics.lossPct : 0;
    const bwLimited = metrics.qualityLimitationReason === "bandwidth";

    const severe = rttMs > 480 || lossPct > 10;
    const degraded = rttMs > 260 || lossPct > 4 || (bwLimited && (rttMs > 160 || lossPct > 2));
    const healthy = rttMs < 140 && lossPct < 1.5 && !bwLimited;

    let badStreak = Number(counters.badStreak) || 0;
    let goodStreak = Number(counters.goodStreak) || 0;
    let nextIdx = idx;

    if (severe) {
        badStreak += 2;
        goodStreak = 0;
    } else if (degraded) {
        badStreak += 1;
        goodStreak = 0;
    } else if (healthy) {
        goodStreak += 1;
        badStreak = 0;
    } else {
        badStreak = Math.max(0, badStreak - 1);
        goodStreak = 0;
    }

    if (badStreak >= 2 && nextIdx > 0) {
        nextIdx = severe && nextIdx > 1 ? nextIdx - 2 : nextIdx - 1;
        badStreak = 0;
    } else if (goodStreak >= 4 && nextIdx < QUALITY_TIER_ORDER.length - 1) {
        nextIdx += 1;
        goodStreak = 0;
    }

    return {
        tier: QUALITY_TIER_ORDER[nextIdx],
        badStreak,
        goodStreak
    };
}

export function tuneOpusSdp(sdp) {
    if (typeof sdp !== "string" || !sdp) return sdp;
    const lines = sdp.split(/\r?\n/);
    let opusPt = "";
    for (const line of lines) {
        const match = /^a=rtpmap:(\d+)\s+opus\/48000/i.exec(line);
        if (match) {
            opusPt = match[1];
            break;
        }
    }
    if (!opusPt) return sdp;

    const desired = [
        ["useinbandfec", "1"],
        ["usedtx", "1"],
        ["stereo", "0"],
        ["maxaveragebitrate", "32000"]
    ];
    const fmtpPrefix = `a=fmtp:${opusPt} `;
    let foundFmtp = false;

    const updated = lines.map((line) => {
        if (!line.startsWith(fmtpPrefix)) return line;
        foundFmtp = true;
        let result = line;
        for (const [key, val] of desired) {
            const re = new RegExp(`([;\\s])${key}=[^;\\s]+`, "i");
            if (re.test(result)) {
                result = result.replace(re, `$1${key}=${val}`);
            } else {
                result = `${result};${key}=${val}`;
            }
        }
        return result;
    });

    if (!foundFmtp) {
        const idx = updated.findIndex((l) => l.startsWith(`a=rtpmap:${opusPt} `));
        if (idx >= 0) {
            const params = desired.map(([k, v]) => `${k}=${v}`).join(";");
            updated.splice(idx + 1, 0, `a=fmtp:${opusPt} ${params}`);
        }
    }
    return updated.join("\r\n");
}

export function appendSafeLinkedText(container, text) {
    container.textContent = "";
    const parts = String(text || "").split(URL_SPLIT_RE);
    for (const part of parts) {
        if (!part) continue;
        if (/^https?:\/\//i.test(part)) {
            const a = document.createElement("a");
            a.href = part;
            a.textContent = part;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            container.appendChild(a);
        } else {
            container.appendChild(document.createTextNode(part));
        }
    }
}
