import net from "node:net";
import dgram from "node:dgram";

function blocked() {
    const err = new Error("Akses jaringan diblokir selama eval Meteor Agent.");
    err.code = "ERR_ACCESS_DENIED";
    return err;
}

function deny() {
    throw blocked();
}

globalThis.fetch = async () => {
    throw blocked();
};

for (const name of ["WebSocket", "EventSource"]) {
    if (typeof globalThis[name] === "function") {
        globalThis[name] = class {
            constructor() {
                throw blocked();
            }
        };
    }
}

net.Socket.prototype.connect = deny;
dgram.Socket.prototype.send = deny;
dgram.Socket.prototype.connect = deny;
