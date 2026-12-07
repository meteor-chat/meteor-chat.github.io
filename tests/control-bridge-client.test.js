import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
    BRIDGE_COMMAND,
    ControlBridgeClient,
    binaryToBridgeCommand,
    buildBridgeCommand,
    jsonToBridgeCommand
} from "../src/control/control-bridge-client.js";
import { HID_TYPE, encodeMouseDelta } from "../src/control/control-protocol.js";

class FakeSocket {
    static instances = [];

    constructor(url) {
        this.url = url;
        this.readyState = 1;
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

    hello(overrides = {}) {
        this.emit("message", {
            data: JSON.stringify({ type: "hello", app: "meteor-control-bridge", version: "1.0.0", protocol: 1, platform: "win32", ...overrides })
        });
    }

    serverClose(code = 1006) {
        this.readyState = 3;
        this.emit("close", { code });
    }
}

const last = () => FakeSocket.instances[FakeSocket.instances.length - 1];

function makeClient(createSocket = (url) => new FakeSocket(url)) {
    const states = [];
    const client = new ControlBridgeClient({ onState: (s) => states.push(s), createSocket });
    return { client, states };
}

describe("bridge command helpers", () => {
    it("shows the plain command on the default site and adds --origin elsewhere", () => {
        expect(buildBridgeCommand("https://meteor.fqh.workers.dev")).toBe(BRIDGE_COMMAND);
        expect(buildBridgeCommand("https://meteor.fqh.workers.dev/")).toBe(BRIDGE_COMMAND);
        expect(buildBridgeCommand("https://meteor-chat.github.io")).toBe(`${BRIDGE_COMMAND} --origin https://meteor-chat.github.io`);
        expect(buildBridgeCommand("https://meteor.example.workers.dev")).toBe(`${BRIDGE_COMMAND} --origin https://meteor.example.workers.dev`);
        expect(buildBridgeCommand("http://localhost:8787/")).toBe(`${BRIDGE_COMMAND} --origin http://localhost:8787`);
    });

    it("maps phone messages to bridge commands and ignores everything else", () => {
        expect(jsonToBridgeCommand({ type: "click", button: "right" })).toEqual({ cmd: "click", button: "right" });
        expect(jsonToBridgeCommand({ type: "click", button: "weird" })).toEqual({ cmd: "click", button: "left" });
        expect(jsonToBridgeCommand({ type: "key", key: "Escape" })).toEqual({ cmd: "key", key: "Escape" });
        expect(jsonToBridgeCommand({ type: "text", text: "hai" })).toEqual({ cmd: "text", text: "hai" });
        expect(jsonToBridgeCommand({ type: "media", action: "vol_up" })).toEqual({ cmd: "media", action: "vol_up" });
        expect(jsonToBridgeCommand({ type: "clipboard", text: "x" })).toEqual({ cmd: "clipboard", text: "x" });
        expect(jsonToBridgeCommand({ type: "teleprompter", text: "x" })).toBe(null);
        expect(jsonToBridgeCommand({ type: "key", key: 5 })).toBe(null);
        expect(jsonToBridgeCommand(null)).toBe(null);
    });

    it("decodes binary mouse packets", () => {
        expect(binaryToBridgeCommand(encodeMouseDelta(HID_TYPE.MOUSE_MOVE, 3, -4))).toEqual({ cmd: "move", dx: 3, dy: -4 });
        expect(binaryToBridgeCommand(encodeMouseDelta(HID_TYPE.MOUSE_SCROLL, 0, 9))).toEqual({ cmd: "scroll", dx: 0, dy: 9 });
        expect(binaryToBridgeCommand(encodeMouseDelta(HID_TYPE.KEY_PRESS, 1, 1))).toBe(null);
        expect(binaryToBridgeCommand(new ArrayBuffer(2))).toBe(null);
    });
});

describe("ControlBridgeClient", () => {
    beforeEach(() => {
        FakeSocket.instances = [];
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("becomes online only after a valid hello", () => {
        const { client, states } = makeClient();
        client.start();
        expect(last().url).toBe("ws://127.0.0.1:47890/");
        expect(states.at(-1).state).toBe("connecting");
        last().hello();
        expect(states.at(-1)).toMatchObject({ state: "online", info: { version: "1.0.0", platform: "win32" } });
        expect(client.isOnline()).toBe(true);
    });

    it("ignores messages that are not a bridge hello", () => {
        const { client, states } = makeClient();
        client.start();
        last().emit("message", { data: "bukan json" });
        last().emit("message", { data: JSON.stringify({ type: "hello", app: "layanan-lain", protocol: 1 }) });
        expect(states.at(-1).state).toBe("connecting");
    });

    it("flags a protocol mismatch and does not retry", () => {
        const { client, states } = makeClient();
        client.start();
        last().hello({ protocol: 2 });
        expect(states.at(-1).state).toBe("mismatch");
        expect(last().closeArgs.code).toBe(1000);
        vi.advanceTimersByTime(60000);
        expect(FakeSocket.instances.length).toBe(1);
    });

    it("reports blocked when the browser forbids the connection and does not retry", () => {
        const { client, states } = makeClient(() => {
            throw Object.assign(new Error("insecure"), { name: "SecurityError" });
        });
        client.start();
        expect(states.at(-1).state).toBe("blocked");
        vi.advanceTimersByTime(60000);
        expect(states.every((s) => s.state !== "offline")).toBe(true);
    });

    it("retries with backoff while the bridge is not running, then waits for a manual retry", () => {
        const { client, states } = makeClient();
        client.start();
        last().serverClose(1006);
        expect(states.at(-1)).toMatchObject({ state: "offline", gaveUp: false });
        vi.advanceTimersByTime(1000);
        expect(FakeSocket.instances.length).toBe(2);
        for (let i = 0; i < 10; i++) {
            last().serverClose(1006);
            vi.advanceTimersByTime(10000);
        }
        expect(states.at(-1)).toMatchObject({ state: "offline", gaveUp: true });
        const total = FakeSocket.instances.length;
        vi.advanceTimersByTime(60000);
        expect(FakeSocket.instances.length).toBe(total);
        client.retryNow();
        expect(FakeSocket.instances.length).toBe(total + 1);
        last().hello();
        expect(states.at(-1).state).toBe("online");
    });

    it("goes offline and reconnects by itself when the bridge restarts", () => {
        const { client, states } = makeClient();
        client.start();
        last().hello();
        last().serverClose(1006);
        expect(states.at(-1).state).toBe("offline");
        vi.advanceTimersByTime(1100);
        last().hello();
        expect(states.at(-1).state).toBe("online");
    });

    it("does not fight another tab when the bridge hands the connection over", () => {
        const { client, states } = makeClient();
        client.start();
        last().hello();
        last().serverClose(4000);
        expect(states.at(-1).state).toBe("replaced");
        vi.advanceTimersByTime(60000);
        expect(FakeSocket.instances.length).toBe(1);
        client.retryNow();
        expect(FakeSocket.instances.length).toBe(2);
    });

    it("refuses to send while offline", () => {
        const { client } = makeClient();
        client.start();
        expect(client.send({ cmd: "click", button: "left" })).toBe(false);
        expect(client.sendMotion("move", 1, 1)).toBe(false);
        expect(last().sent).toEqual([]);
    });

    it("merges bursts of motion into one message per frame", () => {
        const { client } = makeClient();
        client.start();
        last().hello();
        client.sendMotion("move", 2, 3);
        client.sendMotion("move", 4, -1);
        client.sendMotion("scroll", 0, 5);
        expect(last().sent).toEqual([]);
        vi.advanceTimersByTime(20);
        expect(last().sent).toEqual([{ cmd: "move", dx: 6, dy: 2 }, { cmd: "scroll", dx: 0, dy: 5 }]);
    });

    it("flushes pending motion before a click so the click lands where the cursor is", () => {
        const { client } = makeClient();
        client.start();
        last().hello();
        client.sendMotion("move", 5, 5);
        client.send({ cmd: "click", button: "left" });
        expect(last().sent).toEqual([{ cmd: "move", dx: 5, dy: 5 }, { cmd: "click", button: "left" }]);
        vi.advanceTimersByTime(50);
        expect(last().sent).toHaveLength(2);
    });

    it("drops motion that cancels out", () => {
        const { client } = makeClient();
        client.start();
        last().hello();
        client.sendMotion("move", 3, 0);
        client.sendMotion("move", -3, 0);
        vi.advanceTimersByTime(20);
        expect(last().sent).toEqual([]);
    });

    it("stop closes the socket and cancels timers", () => {
        const { client } = makeClient();
        client.start();
        last().hello();
        client.sendMotion("move", 1, 1);
        client.stop();
        expect(last().closeArgs.code).toBe(1000);
        vi.advanceTimersByTime(60000);
        expect(last().sent).toEqual([]);
        expect(FakeSocket.instances.length).toBe(1);
    });
});
