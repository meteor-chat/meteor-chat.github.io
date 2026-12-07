const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_LENGTH = 6;
const PIN_LENGTH = 6;
const ROOM_KEY = "meteor_control_room";
const PIN_KEY = "meteor_control_pin";
const PHONE_PIN_PREFIX = "meteor_control_pin_";
const ROOM_PATTERN = /^[A-Z0-9]{6}$/;
const PIN_PATTERN = /^\d{4,8}$/;

function randomBytes(count) {
    const bytes = new Uint8Array(count);
    crypto.getRandomValues(bytes);
    return bytes;
}

export function isValidRoomCode(value) {
    return typeof value === "string" && ROOM_PATTERN.test(value);
}

export function isValidPin(value) {
    return typeof value === "string" && PIN_PATTERN.test(value);
}

export function generateRoomCode() {
    const bytes = randomBytes(ROOM_LENGTH);
    let out = "";
    for (let i = 0; i < ROOM_LENGTH; i++) {
        out += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
    }
    return out;
}

export function generatePin() {
    let out = "";
    while (out.length < PIN_LENGTH) {
        const bytes = randomBytes(PIN_LENGTH * 2);
        for (let i = 0; i < bytes.length && out.length < PIN_LENGTH; i++) {
            if (bytes[i] < 250) out += String(bytes[i] % 10);
        }
    }
    return out;
}

function readStorage(storage, key) {
    try {
        return storage?.getItem(key) || "";
    } catch {
        return "";
    }
}

function writeStorage(storage, key, value) {
    try {
        storage?.setItem(key, value);
    } catch {}
}

function safeSessionStorage() {
    try {
        return window.sessionStorage;
    } catch {
        return null;
    }
}

export function loadOrCreateHostSession(storage = safeSessionStorage()) {
    const storedRoom = readStorage(storage, ROOM_KEY);
    const storedPin = readStorage(storage, PIN_KEY);
    if (isValidRoomCode(storedRoom) && isValidPin(storedPin)) {
        return { roomCode: storedRoom, pin: storedPin };
    }
    return rotateHostSession(storage);
}

export function rotateHostSession(storage = safeSessionStorage()) {
    const session = { roomCode: generateRoomCode(), pin: generatePin() };
    writeStorage(storage, ROOM_KEY, session.roomCode);
    writeStorage(storage, PIN_KEY, session.pin);
    return session;
}

export function readPhoneSession(search, storage = safeSessionStorage()) {
    const params = new URLSearchParams(search || "");
    const roomCode = (params.get("room") || "").trim().toUpperCase();
    const urlPin = (params.get("pin") || "").trim();
    const pinKey = `${PHONE_PIN_PREFIX}${roomCode}`;
    if (roomCode && isValidPin(urlPin)) {
        writeStorage(storage, pinKey, urlPin);
        return { roomCode, pin: urlPin };
    }
    const storedPin = roomCode ? readStorage(storage, pinKey) : "";
    return { roomCode, pin: isValidPin(storedPin) ? storedPin : "" };
}

export function stripPinFromUrl(win = window) {
    try {
        const url = new URL(win.location.href);
        if (!url.searchParams.has("pin")) return false;
        url.searchParams.delete("pin");
        win.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
        return true;
    } catch {
        return false;
    }
}
