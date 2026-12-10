import { describe, it, expect } from "vitest";
import { createFsaWorkspace } from "../src/agent/workspace-fsa.js";
import { createFakeFolder } from "./helpers/fake-folder.js";

describe("createFsaWorkspace readDataUrl", () => {
    it("returns a base64 data url with the file type", async () => {
        const folder = createFakeFolder("proj", {});
        folder.setFile("img/logo.png", new Uint8Array([137, 80, 78, 71]), "image/png");
        const ws = createFsaWorkspace(folder);
        expect(await ws.readDataUrl("img/logo.png")).toBe("data:image/png;base64,iVBORw==");
    });

    it("falls back to the extension when the file has no type", async () => {
        const folder = createFakeFolder("proj", {});
        folder.setFile("a.jpg", new Uint8Array([1, 2, 3]));
        folder.setFile("b.webp", new Uint8Array([1, 2, 3]));
        folder.setFile("c.dat", new Uint8Array([1, 2, 3]));
        const ws = createFsaWorkspace(folder);
        expect(await ws.readDataUrl("a.jpg")).toBe("data:image/jpeg;base64,AQID");
        expect(await ws.readDataUrl("b.webp")).toBe("data:image/webp;base64,AQID");
        expect(await ws.readDataUrl("c.dat")).toBe("data:application/octet-stream;base64,AQID");
    });

    it("encodes large files without hitting argument limits", async () => {
        const folder = createFakeFolder("proj", {});
        const bytes = new Uint8Array(300000).fill(65);
        folder.setFile("big.png", bytes, "image/png");
        const url = await createFsaWorkspace(folder).readDataUrl("big.png");
        const payload = url.slice(url.indexOf(",") + 1);
        expect(globalThis.atob(payload).length).toBe(300000);
    });

    it("refuses files above 2 MB and reports missing files", async () => {
        const folder = createFakeFolder("proj", {});
        folder.setFile("huge.png", new Uint8Array(2 * 1024 * 1024 + 1), "image/png");
        const ws = createFsaWorkspace(folder);
        await expect(ws.readDataUrl("huge.png")).rejects.toThrow("File terlalu besar untuk preview (> 2 MB).");
        await expect(ws.readDataUrl("nope.png")).rejects.toMatchObject({ name: "NotFoundError" });
    });
});
