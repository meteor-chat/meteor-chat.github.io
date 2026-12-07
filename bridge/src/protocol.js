export const PROTOCOL_VERSION = 1;
export const APP_NAME = "meteor-control-bridge";
export const DEFAULT_PORT = 47890;
export const MAX_PAYLOAD_BYTES = 65536;
export const MAX_MOVE = 2000;
export const MAX_SCROLL = 400;
export const MAX_TEXT_LENGTH = 500;
export const MAX_CLIPBOARD_LENGTH = 20000;

export const BUTTONS = Object.freeze(["left", "right", "middle"]);

export const KEY_NAMES = Object.freeze({
    Escape: "escape",
    Enter: "enter",
    Tab: "tab",
    Backspace: "backspace",
    Delete: "delete",
    " ": "space",
    Space: "space",
    ArrowLeft: "left",
    ArrowRight: "right",
    ArrowUp: "up",
    ArrowDown: "down",
    PageUp: "pageup",
    PageDown: "pagedown",
    Home: "home",
    End: "end",
    F5: "f5"
});

export const MEDIA_ACTIONS = Object.freeze({
    vol_up: "audio_vol_up",
    vol_down: "audio_vol_down",
    vol_mute: "audio_mute",
    play_pause: "audio_play",
    next: "audio_next",
    prev: "audio_prev"
});

function toClampedInt(value, limit) {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    const rounded = Math.round(value);
    return Math.max(-limit, Math.min(limit, rounded));
}

function cleanText(value) {
    if (typeof value !== "string") return "";
    let out = "";
    for (const ch of value.replace(/\r\n?/g, "\n")) {
        const code = ch.codePointAt(0);
        if (code === 9 || code === 10 || (code >= 32 && code !== 127)) out += ch;
    }
    return out;
}

export function parseCommand(raw) {
    let msg;
    try {
        msg = JSON.parse(typeof raw === "string" ? raw : String(raw));
    } catch {
        return null;
    }
    if (!msg || typeof msg !== "object" || typeof msg.cmd !== "string") return null;

    if (msg.cmd === "move" || msg.cmd === "scroll") {
        const limit = msg.cmd === "move" ? MAX_MOVE : MAX_SCROLL;
        const dx = toClampedInt(msg.dx, limit);
        const dy = toClampedInt(msg.dy, limit);
        if (dx === null || dy === null) return null;
        if (dx === 0 && dy === 0) return null;
        return { cmd: msg.cmd, dx, dy };
    }

    if (msg.cmd === "click") {
        const button = msg.button === undefined ? "left" : msg.button;
        if (!BUTTONS.includes(button)) return null;
        return { cmd: "click", button };
    }

    if (msg.cmd === "key") {
        if (typeof msg.key !== "string" || !Object.hasOwn(KEY_NAMES, msg.key)) return null;
        return { cmd: "key", key: KEY_NAMES[msg.key] };
    }

    if (msg.cmd === "media") {
        if (typeof msg.action !== "string" || !Object.hasOwn(MEDIA_ACTIONS, msg.action)) return null;
        return { cmd: "media", action: MEDIA_ACTIONS[msg.action] };
    }

    if (msg.cmd === "text") {
        const text = cleanText(msg.text);
        if (!text || text.length > MAX_TEXT_LENGTH) return null;
        return { cmd: "text", text };
    }

    if (msg.cmd === "clipboard") {
        const text = cleanText(msg.text);
        if (!text || text.length > MAX_CLIPBOARD_LENGTH) return null;
        return { cmd: "clipboard", text };
    }

    return null;
}

export function buildHello({ version, platform }) {
    return { type: "hello", app: APP_NAME, version, protocol: PROTOCOL_VERSION, platform };
}
