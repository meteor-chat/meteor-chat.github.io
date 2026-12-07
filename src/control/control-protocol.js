export const HID_TYPE = Object.freeze({
    MOUSE_MOVE: 1,
    MOUSE_CLICK: 2,
    MOUSE_SCROLL: 3,
    KEY_PRESS: 4,
    MEDIA_CMD: 5,
    CLIPBOARD: 6,
    TELEPROMPTER: 7
});

export function clampInt16(v) {
    const n = Math.round(Number(v) || 0);
    if (n < -32768) return -32768;
    if (n > 32767) return 32767;
    return n;
}

export function encodeMouseDelta(type, dx, dy) {
    const buf = new ArrayBuffer(6);
    const view = new DataView(buf);
    view.setUint8(0, type & 0xff);
    view.setInt16(1, clampInt16(dx), true);
    view.setInt16(3, clampInt16(dy), true);
    view.setUint8(5, 0);
    return buf;
}

export function decodeMouseDelta(buf) {
    if (!buf || buf.byteLength < 6) return null;
    const view = new DataView(buf);
    return {
        type: view.getUint8(0),
        dx: view.getInt16(1, true),
        dy: view.getInt16(3, true)
    };
}

export function buildControlUrls(origin, roomCode, pin = "") {
    const cleanOrigin = String(origin || "").replace(/\/+$/, "");
    const code = encodeURIComponent(String(roomCode || "").trim().toUpperCase());
    const cleanPin = /^\d{4,8}$/.test(String(pin || "")) ? `&pin=${String(pin)}` : "";
    return {
        controllerUrl: `${cleanOrigin}/control?room=${code}${cleanPin}`,
        cleanViewUrl: `${cleanOrigin}/control?room=${code}&view=clean${cleanPin}`
    };
}
