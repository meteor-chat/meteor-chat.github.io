export class FakeWS {
    static OPEN = 1;
    static CLOSED = 3;
    static instances = [];

    static reset() {
        FakeWS.instances = [];
    }

    constructor(url) {
        this.url = url;
        this.readyState = 0;
        this.sent = [];
        this.listeners = {};
        this.closeArgs = null;
        FakeWS.instances.push(this);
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

export const signalSocket = () => FakeWS.instances.filter((s) => s.url.includes("/api/control/room/")).at(-1);
export const bridgeSocket = () => FakeWS.instances.filter((s) => s.url.startsWith("ws://127.0.0.1:47890")).at(-1);
