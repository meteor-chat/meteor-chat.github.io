import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { createMemoryWorkspace } from "../src/agent/workspace-idb.js";

async function fileNames(ws) {
    const res = await ws.listFiles({ dir: ".", maxDepth: 4 });
    return res.items.filter((i) => i.type === "file").map((i) => i.path).sort();
}

describe("scratchpad persistence across reloads", () => {
    beforeEach(() => {
        window.indexedDB = new IDBFactory();
    });

    afterEach(() => {
        delete window.indexedDB;
    });

    it("keeps starter files after the agent writes files and the page reloads", async () => {
        const first = createMemoryWorkspace();
        await first.init();
        await first.writeFile({ path: "index.html", content: "<h1>x</h1>\n" });
        await first.writeFile({ path: "style.css", content: "h1{}\n" });

        const reloaded = createMemoryWorkspace();
        await reloaded.init();
        expect(await fileNames(reloaded)).toEqual(["README.md", "index.html", "src/app.js", "style.css"]);
    });

    it("makes a write visible to a new instance as soon as writeFile resolves", async () => {
        const first = createMemoryWorkspace();
        await first.init();
        await first.writeFile({ path: "src/app.js", content: "export const v = 2;\n" });

        const reloaded = createMemoryWorkspace();
        await reloaded.init();
        expect((await reloaded.readFile({ path: "src/app.js" })).raw).toBe("export const v = 2;\n");
    });

    it("does not drop files when init runs again on the same instance", async () => {
        const ws = createMemoryWorkspace();
        await ws.init();
        await ws.writeFile({ path: "index.html", content: "a\n" });
        await ws.init();
        expect(await fileNames(ws)).toEqual(["README.md", "index.html", "src/app.js"]);
    });

    it("keeps starter files when a write happens before init finishes", async () => {
        const ws = createMemoryWorkspace();
        await ws.writeFile({ path: "index.html", content: "a\n" });
        await ws.init();

        const reloaded = createMemoryWorkspace();
        await reloaded.init();
        expect(await fileNames(reloaded)).toEqual(["README.md", "index.html", "src/app.js"]);
    });

    it("remembers deletions after reload", async () => {
        const first = createMemoryWorkspace();
        await first.init();
        await first.writeFile({ path: "index.html", content: "a\n" });
        await first.deleteFile("README.md");

        const reloaded = createMemoryWorkspace();
        await reloaded.init();
        expect(await fileNames(reloaded)).toEqual(["index.html", "src/app.js"]);
    });

    it("works in memory when IndexedDB is unavailable", async () => {
        delete window.indexedDB;
        const ws = createMemoryWorkspace();
        await ws.init();
        await ws.writeFile({ path: "index.html", content: "a\n" });
        expect(await fileNames(ws)).toEqual(["README.md", "index.html", "src/app.js"]);
    });
});
