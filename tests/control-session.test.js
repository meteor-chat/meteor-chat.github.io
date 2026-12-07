import { describe, it, expect } from "vitest";
import {
    generatePin,
    generateRoomCode,
    isValidPin,
    isValidRoomCode,
    loadOrCreateHostSession,
    readPhoneSession,
    rotateHostSession,
    stripPinFromUrl
} from "../src/control/control-session.js";
import { buildControlUrls } from "../src/control/control-protocol.js";

function makeStorage(seed = {}) {
    const map = new Map(Object.entries(seed));
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v)),
        map
    };
}

describe("control session codes", () => {
    it("generates 6 character room codes from the unambiguous alphabet", () => {
        const seen = new Set();
        for (let i = 0; i < 300; i++) {
            const code = generateRoomCode();
            expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
            expect(isValidRoomCode(code)).toBe(true);
            seen.add(code);
        }
        expect(seen.size).toBeGreaterThan(290);
    });

    it("generates 6 digit PINs that use every digit", () => {
        const digits = new Set();
        for (let i = 0; i < 400; i++) {
            const pin = generatePin();
            expect(pin).toMatch(/^\d{6}$/);
            expect(isValidPin(pin)).toBe(true);
            for (const d of pin) digits.add(d);
        }
        expect(digits.size).toBe(10);
    });

    it("rejects malformed codes and PINs", () => {
        expect(isValidRoomCode("abc123")).toBe(false);
        expect(isValidRoomCode("ABC12")).toBe(false);
        expect(isValidRoomCode(123456)).toBe(false);
        expect(isValidPin("123")).toBe(false);
        expect(isValidPin("12a456")).toBe(false);
        expect(isValidPin("123456789")).toBe(false);
    });
});

describe("host session persistence", () => {
    it("keeps the same room and PIN across reloads in the same tab", () => {
        const storage = makeStorage();
        const first = loadOrCreateHostSession(storage);
        const second = loadOrCreateHostSession(storage);
        expect(second).toEqual(first);
    });

    it("replaces corrupt stored values", () => {
        const storage = makeStorage({ meteor_control_room: "bad", meteor_control_pin: "x" });
        const session = loadOrCreateHostSession(storage);
        expect(isValidRoomCode(session.roomCode)).toBe(true);
        expect(isValidPin(session.pin)).toBe(true);
        expect(storage.getItem("meteor_control_room")).toBe(session.roomCode);
    });

    it("rotates to a new room and PIN", () => {
        const storage = makeStorage();
        const first = loadOrCreateHostSession(storage);
        const next = rotateHostSession(storage);
        expect(next.roomCode).not.toBe(first.roomCode);
        expect(loadOrCreateHostSession(storage)).toEqual(next);
    });

    it("still returns a session when storage throws", () => {
        const broken = {
            getItem() {
                throw new Error("blocked");
            },
            setItem() {
                throw new Error("blocked");
            }
        };
        const session = loadOrCreateHostSession(broken);
        expect(isValidRoomCode(session.roomCode)).toBe(true);
        expect(isValidPin(session.pin)).toBe(true);
    });
});

describe("phone session", () => {
    it("reads room and PIN from the URL and remembers the PIN for reconnects", () => {
        const storage = makeStorage();
        const first = readPhoneSession("?room=ab12cd&pin=123456", storage);
        expect(first).toEqual({ roomCode: "AB12CD", pin: "123456" });
        const again = readPhoneSession("?room=AB12CD", storage);
        expect(again).toEqual({ roomCode: "AB12CD", pin: "123456" });
    });

    it("does not share a PIN between rooms", () => {
        const storage = makeStorage();
        readPhoneSession("?room=AB12CD&pin=123456", storage);
        expect(readPhoneSession("?room=ZZ99YY", storage)).toEqual({ roomCode: "ZZ99YY", pin: "" });
    });

    it("ignores a malformed PIN in the URL", () => {
        const storage = makeStorage();
        expect(readPhoneSession("?room=AB12CD&pin=12", storage).pin).toBe("");
        expect(readPhoneSession("", storage)).toEqual({ roomCode: "", pin: "" });
    });

    it("removes the PIN from the address bar but keeps other parameters", () => {
        window.history.replaceState(null, "", "/control?room=AB12CD&pin=123456&view=x");
        expect(stripPinFromUrl(window)).toBe(true);
        expect(window.location.search).toBe("?room=AB12CD&view=x");
        expect(stripPinFromUrl(window)).toBe(false);
    });
});

describe("control urls with PIN", () => {
    it("adds the PIN to both controller and clean view URLs", () => {
        const urls = buildControlUrls("https://meteor-chat.github.io/", "ab12cd", "123456");
        expect(urls.controllerUrl).toBe("https://meteor-chat.github.io/control?room=AB12CD&pin=123456");
        expect(urls.cleanViewUrl).toBe("https://meteor-chat.github.io/control?room=AB12CD&view=clean&pin=123456");
    });

    it("drops an invalid PIN", () => {
        const urls = buildControlUrls("https://x.test", "ab12cd", "12");
        expect(urls.controllerUrl).toBe("https://x.test/control?room=AB12CD");
    });
});
