import { MeetRoomCore } from "../../worker/meet-room-core.js";

const { Request } = globalThis;

export function createMockState(storageMap = null) {
    const sockets = [];
    const tagMap = new Map();
    const state = {
        acceptWebSocket(ws, tags = []) {
            sockets.push(ws);
            for (const tag of tags) {
                if (!tagMap.has(tag)) tagMap.set(tag, []);
                tagMap.get(tag).push(ws);
            }
        },
        getWebSockets(tag) {
            if (tag) return (tagMap.get(tag) || []).filter((s) => !s.closed);
            return sockets.filter((s) => !s.closed);
        },
        setWebSocketAutoResponse() {}
    };
    if (storageMap) {
        state.storage = {
            async get(key) {
                return storageMap.get(key);
            },
            async put(key, value) {
                storageMap.set(key, JSON.parse(JSON.stringify(value)));
            }
        };
    }
    return state;
}

export function createFakeSocketPair() {
    const server = {
        sent: [],
        closed: false,
        closeCode: null,
        attachment: null,
        send(data) {
            this.sent.push(typeof data === "string" && data.startsWith("{") ? JSON.parse(data) : data);
        },
        close(code = 1000) {
            this.closed = true;
            this.closeCode = code;
        },
        serializeAttachment(obj) {
            this.attachment = JSON.parse(JSON.stringify(obj));
        },
        deserializeAttachment() {
            return this.attachment;
        }
    };
    return [{ peer: server }, server];
}

export const fakeUpgrade = (client) => ({ status: 101, webSocket: client });

export function makeRoom(storageMap = null) {
    const state = createMockState(storageMap);
    const pairs = [];
    const room = new MeetRoomCore(state, {}, () => {
        const p = createFakeSocketPair();
        pairs.push(p);
        return p;
    }, fakeUpgrade);
    return { state, pairs, room };
}

let sidCounter = 0;

export async function join(ctx, name, sid) {
    const useSid = sid || `sid-${name}-${++sidCounter}`;
    await ctx.room.fetch(new Request(
        `https://meteor.fqh.workers.dev/api/meet/room/K7M-4PX?name=${encodeURIComponent(name)}&sid=${useSid}`,
        { headers: { Upgrade: "websocket" } }
    ));
    const ws = ctx.pairs[ctx.pairs.length - 1][1];
    return { ws, sid: useSid, id: ws.sent[0]?.selfId || ws.deserializeAttachment()?.id };
}

export const msg = (ws, ctx, payload) => ctx.room.webSocketMessage(ws, JSON.stringify(payload));
