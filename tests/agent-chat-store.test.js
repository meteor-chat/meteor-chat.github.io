import { describe, it, expect, beforeEach, vi } from "vitest";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { MAX_FEED_ENTRIES, MAX_STORED_TURNS, createChatStore } from "../src/agent/chat-store.js";

const { DOMException } = globalThis;

class FakeDir {
    constructor(name, fid) {
        this.kind = "directory";
        this.name = name;
        this.fid = fid;
    }

    isSameEntry(other) {
        return Promise.resolve(other?.fid === this.fid);
    }
}

const turn = (i) => ({ user: `u${i}`, text: `t${i}`, transcript: [{ role: "assistant", content: `x${i}` }], summary: "", checkpointId: null, compactOnly: false });

describe("createChatStore", () => {
    let store;

    beforeEach(() => {
        store = createChatStore({ idb: new IDBFactory() });
    });

    it("saves and loads a chat", async () => {
        const feed = [{ type: "turn", prompt: "halo", tools: [], answer: "hai", error: "", telemetry: null }];
        expect(await store.save("scratchpad", { label: "Scratch", turns: [turn(1)], feed })).toEqual({ ok: true });
        const rec = await store.load("scratchpad");
        expect(rec).toMatchObject({ key: "scratchpad", label: "Scratch", feed });
        expect(rec.turns[0].transcript).toHaveLength(1);
        expect(typeof rec.updatedAt).toBe("number");
        expect(await store.load("other")).toBeNull();
    });

    it("keeps only the newest turns and feed entries and the last full transcript", async () => {
        const turns = Array.from({ length: MAX_STORED_TURNS + 5 }, (_, i) => turn(i));
        const feed = Array.from({ length: MAX_FEED_ENTRIES + 3 }, (_, i) => ({ type: "note", text: `n${i}` }));
        await store.save("k", { label: "L", turns, feed });
        const rec = await store.load("k");
        expect(rec.turns).toHaveLength(MAX_STORED_TURNS);
        expect(rec.turns[0].user).toBe("u5");
        expect(rec.turns.slice(0, -1).every((t) => t.transcript.length === 0)).toBe(true);
        expect(rec.turns.at(-1).transcript).toHaveLength(1);
        expect(rec.feed).toHaveLength(MAX_FEED_ENTRIES);
        expect(rec.feed[0].text).toBe("n3");
        expect(turns[0].transcript).toHaveLength(1);
    });

    it("clears a chat", async () => {
        await store.save("k", { label: "L", turns: [turn(1)], feed: [] });
        await store.clear("k");
        expect(await store.load("k")).toBeNull();
    });

    it("gives the same folder the same key and different folders different keys", async () => {
        const a = await store.folderKey(new FakeDir("app", "A"));
        expect(a).toMatch(/^fsa:\d+$/);
        expect(await store.folderKey(new FakeDir("app", "A"))).toBe(a);
        const b = await store.folderKey(new FakeDir("app", "B"));
        expect(b).toMatch(/^fsa:\d+$/);
        expect(b).not.toBe(a);
    });

    it("falls back to the folder name when the handle cannot be stored or compared", async () => {
        expect(await store.folderKey({ kind: "directory", name: "proj", isSameEntry: async () => false })).toBe("fsa-name:proj");
        expect(await store.folderKey({ kind: "directory", name: "old" })).toBe("fsa-name:old");
    });

    it("reports a full quota instead of throwing", async () => {
        const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
            throw new DOMException("penuh", "QuotaExceededError");
        });
        try {
            expect(await store.save("k", { label: "L", turns: [], feed: [] })).toEqual({ ok: false, error: "quota" });
        } finally {
            spy.mockRestore();
        }
    });

    it("works without IndexedDB", async () => {
        const none = createChatStore({ idb: null });
        expect(await none.load("k")).toBeNull();
        expect(await none.save("k", { turns: [], feed: [] })).toEqual({ ok: false, error: "unavailable" });
        expect(await none.folderKey(new FakeDir("app", "A"))).toBe("fsa-name:app");
    });
});
