import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { ControlSignalClient } from "../src/control/control-signal.js";

class FakeSocket {
    static instances = [];

    constructor(url) {
        this.url = url;
        this.readyState = 0;
        this.sent = [];
        this.listeners = {};
        this.closeArgs = null;
        FakeSocket.instances.push(this);
    }

    addEventListener(type, fn) {
        if (!this.listeners[type]) this.listeners[type] = [];
        this.listeners[type].push(fn);
    }

    send(data) {
        this.sent.push(JSON.parse(data));
    }

    close(code, reason) {
        this.readyState = 3;
        this.closeArgs = { code, reason };
    }

    emit(type, event = {}) {
        for (const fn of this.listeners[type] || []) fn(event);
    }

    open() {
        this.readyState = 1;
        this.emit("open");
    }

    receive(payload) {
        this.emit("message", { data: typeof payload === "string" ? payload : JSON.stringify(payload) });
    }

    serverClose(code = 1006) {
        this.readyState = 3;
        this.emit("close", { code });
    }
}

function makeClient(overrides = {}) {
    const events = { messages: [], statuses: [], fatals: [] };
    const client = new ControlSignalClient({
        onMessage: (m) => events.messages.push(m),
        onStatus: (s) => events.statuses.push(s),
        onFatalError: (message, code) => events.fatals.push({ message, code }),
        createSocket: (url) => new FakeSocket(url),
        getSid: () => "sid-test",
        ...overrides
    });
    return { client, events };
}

const last = () => FakeSocket.instances[FakeSocket.instances.length - 1];

describe("ControlSignalClient", () => {
    beforeEach(() => {
        FakeSocket.instances = [];
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("connects to the control room endpoint with name, device and sid", () => {
        const { client, events } = makeClient();
        client.connect({ roomCode: "AB12CD", name: "Laptop", device: "desktop", pin: "123456" });
        const url = new URL(last().url);
        expect(url.pathname).toBe("/api/control/room/AB12CD");
        expect(url.searchParams.get("sid")).toBe("sid-test");
        expect(url.searchParams.get("device")).toBe("desktop");
        expect(url.searchParams.get("name")).toBe("Laptop");
        expect(events.statuses).toEqual(["connecting"]);
        last().open();
        expect(events.statuses).toEqual(["connecting", "online"]);
    });

    it("answers auth-required with the PIN exactly once", () => {
        const { client } = makeClient();
        client.connect({ roomCode: "AB12CD", pin: "123456" });
        last().open();
        last().receive({ type: "auth-required", mode: "pin" });
        last().receive({ type: "auth-required", mode: "pin" });
        expect(last().sent.filter((m) => m.type === "auth")).toEqual([{ type: "auth", pin: "123456" }]);
    });

    it("fails without reconnecting when the link has no PIN", () => {
        const { client, events } = makeClient();
        client.connect({ roomCode: "AB12CD", pin: "" });
        last().open();
        last().receive({ type: "auth-required", mode: "pin" });
        expect(events.fatals[0].code).toBe("NO_PIN");
        expect(events.statuses.at(-1)).toBe("closed");
        vi.advanceTimersByTime(60000);
        expect(FakeSocket.instances.length).toBe(1);
    });

    it.each(["BAD_PIN", "PIN_LOCKED", "DENIED", "ROOM_FULL", "RATE_LIMITED", "WEAK_CODE"])("treats %s as fatal and does not reconnect", (code) => {
        const { client, events } = makeClient();
        client.connect({ roomCode: "AB12CD", pin: "123456" });
        last().open();
        last().receive({ type: "error", code, message: "pesan" });
        expect(events.fatals).toEqual([{ message: "pesan", code }]);
        vi.advanceTimersByTime(60000);
        expect(FakeSocket.instances.length).toBe(1);
    });

    it("forwards ordinary messages and ignores pong", () => {
        const { client, events } = makeClient();
        client.connect({ roomCode: "AB12CD", pin: "123456" });
        last().open();
        last().receive({ type: "welcome", selfId: "a", peers: [] });
        last().receive({ type: "pong", ts: 1 });
        last().receive("pong");
        last().receive("not json");
        expect(events.messages).toEqual([{ type: "welcome", selfId: "a", peers: [] }]);
    });

    it("reconnects with backoff after an unexpected close and resets after reopening", () => {
        const { client, events } = makeClient();
        client.connect({ roomCode: "AB12CD", pin: "123456" });
        last().open();
        last().serverClose(1006);
        expect(events.statuses.at(-1)).toBe("reconnecting");
        expect(FakeSocket.instances.length).toBe(1);
        vi.advanceTimersByTime(700);
        expect(FakeSocket.instances.length).toBe(2);
        last().open();
        expect(events.statuses.at(-1)).toBe("online");
        expect(client.reconnectAttempts).toBe(0);
    });

    it.each([4001, 4003, 4004, 4005, 4006])("does not reconnect after close code %i", (code) => {
        const { client, events } = makeClient();
        client.connect({ roomCode: "AB12CD", pin: "123456" });
        last().open();
        last().serverClose(code);
        expect(events.statuses.at(-1)).toBe("closed");
        vi.advanceTimersByTime(60000);
        expect(FakeSocket.instances.length).toBe(1);
    });

    it("gives up after too many failed reconnects", () => {
        const { client, events } = makeClient();
        client.connect({ roomCode: "AB12CD", pin: "123456" });
        last().serverClose(1006);
        for (let i = 0; i < 30; i++) {
            vi.advanceTimersByTime(6000);
            if (events.fatals.length > 0) break;
            last().serverClose(1006);
        }
        expect(events.fatals[0].code).toBe("RECONNECT_EXHAUSTED");
        expect(client.ws).toBe(null);
    });

    it("sends heartbeats and closes the socket when pong never arrives", () => {
        const { client } = makeClient();
        client.connect({ roomCode: "AB12CD", pin: "123456" });
        last().open();
        vi.advanceTimersByTime(12000);
        expect(last().sent).toContainEqual({ type: "hb" });
        vi.advanceTimersByTime(6000);
        expect(last().closeArgs.code).toBe(4002);
    });

    it("keeps the connection when pong arrives in time", () => {
        const { client } = makeClient();
        client.connect({ roomCode: "AB12CD", pin: "123456" });
        last().open();
        vi.advanceTimersByTime(12000);
        last().receive({ type: "pong", ts: 1 });
        vi.advanceTimersByTime(6000);
        expect(last().closeArgs).toBe(null);
    });

    it("probe checks a possibly dead socket quickly", () => {
        const { client } = makeClient();
        client.connect({ roomCode: "AB12CD", pin: "123456" });
        last().open();
        client.probe();
        expect(last().sent).toContainEqual({ type: "hb" });
        vi.advanceTimersByTime(3000);
        expect(last().closeArgs.code).toBe(4002);
    });

    it("reconnectNow skips an open socket and restarts a closed one", () => {
        const { client } = makeClient();
        client.connect({ roomCode: "AB12CD", pin: "123456" });
        last().open();
        client.reconnectNow();
        expect(FakeSocket.instances.length).toBe(1);
        last().serverClose(1006);
        client.reconnectNow();
        expect(FakeSocket.instances.length).toBe(2);
    });

    it("retry reopens after a fatal error", () => {
        const { client, events } = makeClient();
        client.connect({ roomCode: "AB12CD", pin: "123456" });
        last().open();
        last().receive({ type: "error", code: "PIN_LOCKED", message: "x" });
        expect(events.fatals.length).toBe(1);
        client.retry();
        expect(FakeSocket.instances.length).toBe(2);
    });

    it("send only works on an open socket and disconnect says goodbye", () => {
        const { client } = makeClient();
        client.connect({ roomCode: "AB12CD", pin: "123456" });
        const socket = last();
        expect(client.send({ type: "x" })).toBe(false);
        socket.open();
        expect(client.send({ type: "x" })).toBe(true);
        client.disconnect();
        expect(socket.sent).toContainEqual({ type: "leave" });
        expect(socket.closeArgs.code).toBe(1000);
    });
});
