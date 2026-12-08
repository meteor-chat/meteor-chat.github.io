import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";
import { buildOriginSet } from "../agent-bridge/src/origin.js";
import { createAgentBridgeServer } from "../agent-bridge/src/server.js";
import { grepFiles, listTree, patchSafeFile, readFileRange, resolveSafePath, writeSafeFile } from "../agent-bridge/src/sandbox.js";

function waitMessage(ws) {
    return new Promise((resolve, reject) => {
        const onMsg = (raw) => {
            cleanup();
            resolve(JSON.parse(raw.toString("utf8")));
        };
        const onErr = (err) => {
            cleanup();
            reject(err);
        };
        const cleanup = () => {
            ws.off("message", onMsg);
            ws.off("error", onErr);
        };
        ws.on("message", onMsg);
        ws.on("error", onErr);
    });
}

describe("meteor agent bridge sandbox and websocket security", () => {
    let tmpDir;
    let server;

    beforeEach(async () => {
        tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "meteor-agent-test-"));
        await fsp.mkdir(path.join(tmpDir, "src"), { recursive: true });
        await fsp.writeFile(path.join(tmpDir, "src/demo.js"), "export const value = 1;\nexport const two = 2;\n", "utf8");
        server = null;
    });

    afterEach(async () => {
        if (server) await server.close();
        await fsp.rm(tmpDir, { recursive: true, force: true });
    });

    it("enforces strict workspace root jail and blocks path traversal", async () => {
        expect(() => resolveSafePath(tmpDir, "../outside.txt")).toThrow(/luar workspace/i);
        expect(() => resolveSafePath(tmpDir, "/etc/passwd")).toThrow(/relatif/i);
        const tree = await listTree(tmpDir);
        expect(tree.items.some((i) => i.path === "src/demo.js")).toBe(true);
        const hits = await grepFiles(tmpDir, { query: "value" });
        expect(hits.matches).toEqual([{ path: "src/demo.js", line: 1, text: "export const value = 1;" }]);
        await patchSafeFile(tmpDir, { path: "src/demo.js", search: "value = 1", replace: "value = 42" });
        const read = await readFileRange(tmpDir, { path: "src/demo.js" });
        expect(read.content).toContain("1: export const value = 42;");
        await writeSafeFile(tmpDir, { path: "nested/new.txt", content: "hello" });
        expect(fs.existsSync(path.join(tmpDir, "nested/new.txt"))).toBe(true);
    });

    it("rejects disallowed origins and requires valid cryptographic token before executing RPCs or shell commands", async () => {
        const policy = buildOriginSet([], { allowLocalhost: false });
        server = createAgentBridgeServer({
            port: 0,
            rootDir: tmpDir,
            policy,
            token: "secret-agent-token-123"
        });
        const port = await server.ready;

        await expect(
            new Promise((resolve, reject) => {
                const bad = new WebSocket(`ws://127.0.0.1:${port}/`, { origin: "https://evil.example" });
                bad.on("open", () => reject(new Error("Should not allow evil origin")));
                bad.on("error", () => resolve(true));
            })
        ).resolves.toBe(true);

        const ws = new WebSocket(`ws://127.0.0.1:${port}/`, { origin: "https://meteor.fqh.workers.dev" });
        const first = await waitMessage(ws);
        expect(first.type).toBe("auth_required");

        ws.send(JSON.stringify({ id: "unauth-1", method: "fs.tree", params: {} }));
        const unauthRes = await waitMessage(ws);
        expect(unauthRes.ok).toBe(false);

        ws.send(JSON.stringify({ type: "auth", token: "wrong-token" }));
        const badAuth = await waitMessage(ws);
        expect(badAuth.type).toBe("auth_error");

        ws.send(JSON.stringify({ type: "auth", token: "secret-agent-token-123" }));
        const hello = await waitMessage(ws);
        expect(hello.type).toBe("hello");

        ws.send(JSON.stringify({ id: "cmd-1", method: "shell.exec", params: { command: "node -e \"console.log('bridge-ok')\"" } }));
        let resultMsg = null;
        let streamedOut = "";
        for (let i = 0; i < 10; i++) {
            const msg = await waitMessage(ws);
            if (msg.type === "shell_chunk") streamedOut += msg.data;
            if (msg.type === "rpc_result" && msg.id === "cmd-1") {
                resultMsg = msg;
                break;
            }
        }
        expect(resultMsg?.ok).toBe(true);
        expect(resultMsg?.result?.exitCode).toBe(0);
        expect(`${streamedOut}${resultMsg?.result?.output}`).toContain("bridge-ok");
        ws.close();
    });
});
