// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
    MAX_CLIPBOARD_LENGTH,
    MAX_MOVE,
    MAX_SCROLL,
    MAX_TEXT_LENGTH,
    PROTOCOL_VERSION,
    buildHello,
    parseCommand
} from "../bridge/src/protocol.js";
import { buildOriginSet, isHostAllowed, isOriginAllowed, normalizeOrigin } from "../bridge/src/origin.js";
import { createDispatcher, createRateLimiter } from "../bridge/src/dispatch.js";
import { clipboardCandidates, readClipboard, writeClipboard } from "../bridge/src/clipboard.js";
import { createDryRunDriver, createRobotDriver } from "../bridge/src/driver-robot.js";
import { formatSelfTest, runSelfTest } from "../bridge/src/selftest.js";
import { parseArgs, runCli } from "../bridge/src/cli.js";
import { createBridgeServer } from "../bridge/src/server.js";

const localRequire = createRequire(resolve(import.meta.dirname, "..", "bridge", "package.json"));
let WebSocketClient = null;
try {
    WebSocketClient = localRequire("ws");
} catch {}

function makeFakeDriver() {
    const calls = [];
    const record = (name) => (...args) => {
        calls.push([name, ...args]);
    };
    return {
        calls,
        driver: {
            name: "fake",
            platform: "win32",
            getPosition: () => ({ x: 0, y: 0 }),
            moveBy: record("moveBy"),
            click: record("click"),
            scroll: record("scroll"),
            key: record("key"),
            text: record("text"),
            media: record("media"),
            clipboard: async (text) => {
                calls.push(["clipboard", text]);
            }
        }
    };
}

describe("bridge protocol parsing", () => {
    it("accepts move and scroll, rounds values and clamps to limits", () => {
        expect(parseCommand(JSON.stringify({ cmd: "move", dx: 3.6, dy: -2.2 }))).toEqual({ cmd: "move", dx: 4, dy: -2 });
        expect(parseCommand(JSON.stringify({ cmd: "move", dx: 99999, dy: -99999 }))).toEqual({ cmd: "move", dx: MAX_MOVE, dy: -MAX_MOVE });
        expect(parseCommand(JSON.stringify({ cmd: "scroll", dx: 0, dy: 99999 }))).toEqual({ cmd: "scroll", dx: 0, dy: MAX_SCROLL });
    });

    it("drops empty or malformed movement", () => {
        expect(parseCommand(JSON.stringify({ cmd: "move", dx: 0, dy: 0 }))).toBe(null);
        expect(parseCommand(JSON.stringify({ cmd: "move", dx: "5", dy: 1 }))).toBe(null);
        expect(parseCommand(JSON.stringify({ cmd: "move", dx: null, dy: 1 }))).toBe(null);
        expect(parseCommand(JSON.stringify({ cmd: "scroll", dx: 1 }))).toBe(null);
    });

    it("accepts only known buttons and defaults to left", () => {
        expect(parseCommand(JSON.stringify({ cmd: "click" }))).toEqual({ cmd: "click", button: "left" });
        expect(parseCommand(JSON.stringify({ cmd: "click", button: "right" }))).toEqual({ cmd: "click", button: "right" });
        expect(parseCommand(JSON.stringify({ cmd: "click", button: "back" }))).toBe(null);
    });

    it("maps browser key names to robot key names and rejects everything else", () => {
        expect(parseCommand(JSON.stringify({ cmd: "key", key: "ArrowLeft" }))).toEqual({ cmd: "key", key: "left" });
        expect(parseCommand(JSON.stringify({ cmd: "key", key: " " }))).toEqual({ cmd: "key", key: "space" });
        expect(parseCommand(JSON.stringify({ cmd: "key", key: "Escape" }))).toEqual({ cmd: "key", key: "escape" });
        for (const key of ["Meta", "Control", "constructor", "__proto__", "toString", "", 5, null]) {
            expect(parseCommand(JSON.stringify({ cmd: "key", key }))).toBe(null);
        }
    });

    it("maps media actions and rejects unknown ones", () => {
        expect(parseCommand(JSON.stringify({ cmd: "media", action: "vol_up" }))).toEqual({ cmd: "media", action: "audio_vol_up" });
        expect(parseCommand(JSON.stringify({ cmd: "media", action: "play_pause" }))).toEqual({ cmd: "media", action: "audio_play" });
        expect(parseCommand(JSON.stringify({ cmd: "media", action: "shutdown" }))).toBe(null);
    });

    it("keeps typed text literal, including characters that SendKeys used to interpret", () => {
        const text = "100% + ^a ~ {ENTER} (x) [y] \u65e5\u672c \ud83d\ude80";
        expect(parseCommand(JSON.stringify({ cmd: "text", text }))).toEqual({ cmd: "text", text });
    });

    it("strips control characters, normalizes newlines and enforces length limits", () => {
        expect(parseCommand(JSON.stringify({ cmd: "text", text: "a\u0000b\u001bc\r\nd" }))).toEqual({ cmd: "text", text: "abc\nd" });
        expect(parseCommand(JSON.stringify({ cmd: "text", text: "" }))).toBe(null);
        expect(parseCommand(JSON.stringify({ cmd: "text", text: "x".repeat(MAX_TEXT_LENGTH + 1) }))).toBe(null);
        expect(parseCommand(JSON.stringify({ cmd: "text", text: "x".repeat(MAX_TEXT_LENGTH) }))).not.toBe(null);
        expect(parseCommand(JSON.stringify({ cmd: "clipboard", text: "x".repeat(MAX_CLIPBOARD_LENGTH + 1) }))).toBe(null);
        expect(parseCommand(JSON.stringify({ cmd: "clipboard", text: "salin" }))).toEqual({ cmd: "clipboard", text: "salin" });
    });

    it("rejects unknown commands and non-object payloads", () => {
        expect(parseCommand(JSON.stringify({ cmd: "run", command: "calc" }))).toBe(null);
        expect(parseCommand(JSON.stringify({ cmd: "exec" }))).toBe(null);
        expect(parseCommand("bukan json")).toBe(null);
        expect(parseCommand("[1,2]")).toBe(null);
        expect(parseCommand("null")).toBe(null);
        expect(parseCommand(JSON.stringify({ cmd: 5 }))).toBe(null);
    });

    it("builds a hello message with the protocol version", () => {
        expect(buildHello({ version: "1.2.3", platform: "win32" })).toEqual({
            type: "hello",
            app: "meteor-control-bridge",
            version: "1.2.3",
            protocol: PROTOCOL_VERSION,
            platform: "win32"
        });
    });
});

describe("buttons on the Control page stay compatible with the bridge", () => {
    const html = readFileSync(resolve(import.meta.dirname, "..", "control.html"), "utf8");
    const values = (attribute) => [...html.matchAll(new RegExp(`${attribute}="([^"]*)"`, "g"))].map((m) => m[1]);

    it("accepts every keyboard button", () => {
        const keys = values("data-key");
        expect(keys.length).toBeGreaterThan(5);
        for (const key of keys) {
            expect(parseCommand(JSON.stringify({ cmd: "key", key })), `tombol ${JSON.stringify(key)}`).not.toBe(null);
        }
    });

    it("accepts every media button", () => {
        const actions = values("data-media");
        expect(actions.length).toBe(4);
        for (const action of actions) {
            expect(parseCommand(JSON.stringify({ cmd: "media", action })), `media ${action}`).not.toBe(null);
        }
    });
});

describe("bridge origin policy", () => {
    it("normalizes origins", () => {
        expect(normalizeOrigin("https://meteor-chat.github.io/")).toBe("https://meteor-chat.github.io");
        expect(normalizeOrigin("https://x.test/path?q=1")).toBe("https://x.test");
        expect(normalizeOrigin("ftp://x.test")).toBe(null);
        expect(normalizeOrigin("bukan url")).toBe(null);
        expect(normalizeOrigin(undefined)).toBe(null);
    });

    it("allows the Meteor site by default and nothing else", () => {
        const policy = buildOriginSet();
        expect(isOriginAllowed("https://meteor.fqh.workers.dev", policy)).toBe(true);
        expect(isOriginAllowed("https://meteor.fqh.workers.dev.evil.test", policy)).toBe(false);
        expect(isOriginAllowed("http://meteor.fqh.workers.dev", policy)).toBe(false);
        expect(isOriginAllowed("https://evil.fqh.workers.dev", policy)).toBe(false);
        expect(isOriginAllowed("https://meteor-chat.github.io", policy)).toBe(false);
        expect(isOriginAllowed("https://evil.test", policy)).toBe(false);
        expect(isOriginAllowed("http://localhost:3000", policy)).toBe(false);
        expect(isOriginAllowed("null", policy)).toBe(false);
        expect(isOriginAllowed("", policy)).toBe(false);
        expect(isOriginAllowed(undefined, policy)).toBe(false);
    });

    it("supports extra origins and an explicit localhost switch", () => {
        const policy = buildOriginSet(["https://meteor.example.workers.dev/"]);
        expect(isOriginAllowed("https://meteor.example.workers.dev", policy)).toBe(true);
        const dev = buildOriginSet([], { allowLocalhost: true });
        expect(isOriginAllowed("http://localhost:8787", dev)).toBe(true);
        expect(isOriginAllowed("http://127.0.0.1:5173", dev)).toBe(true);
        expect(isOriginAllowed("http://localhost.evil.test", dev)).toBe(false);
    });

    it("accepts only loopback Host headers with the right port", () => {
        expect(isHostAllowed("127.0.0.1:47890", 47890)).toBe(true);
        expect(isHostAllowed("localhost:47890", 47890)).toBe(true);
        expect(isHostAllowed("evil.test:47890", 47890)).toBe(false);
        expect(isHostAllowed("127.0.0.1:1", 47890)).toBe(false);
        expect(isHostAllowed("127.0.0.1", 47890)).toBe(false);
        expect(isHostAllowed(undefined, 47890)).toBe(false);
    });
});

describe("bridge dispatcher", () => {
    it("routes every command type to the matching driver method", async () => {
        const { driver, calls } = makeFakeDriver();
        const dispatch = createDispatcher(driver);
        await dispatch({ cmd: "move", dx: 1, dy: 2 });
        await dispatch({ cmd: "scroll", dx: 3, dy: 4 });
        await dispatch({ cmd: "click", button: "left" });
        await dispatch({ cmd: "key", key: "left" });
        await dispatch({ cmd: "text", text: "hai" });
        await dispatch({ cmd: "media", action: "audio_mute" });
        await dispatch({ cmd: "clipboard", text: "isi" });
        expect(calls).toEqual([
            ["moveBy", 1, 2],
            ["scroll", 3, 4],
            ["click", "left"],
            ["key", "left"],
            ["text", "hai"],
            ["media", "audio_mute"],
            ["clipboard", "isi"]
        ]);
    });

    it("survives a driver error and reports it", async () => {
        const log = vi.fn();
        const dispatch = createDispatcher({ moveBy() {
            throw new Error("rusak");
        } }, { log });
        expect(await dispatch({ cmd: "move", dx: 1, dy: 1 })).toBe(false);
        expect(log.mock.calls[0][0]).toContain("rusak");
        expect(await dispatch({ cmd: "unknown" })).toBe(false);
    });

    it("rate limits bursts and refills over time", () => {
        let time = 0;
        const allow = createRateLimiter({ capacity: 3, refillPerSec: 2 }, () => time);
        expect([allow(), allow(), allow(), allow()]).toEqual([true, true, true, false]);
        time = 1000;
        expect([allow(), allow(), allow()]).toEqual([true, true, false]);
    });

    it("drops commands once the limit is exhausted", async () => {
        const { driver, calls } = makeFakeDriver();
        let time = 0;
        const dispatch = createDispatcher(driver, { rate: { capacity: 2, refillPerSec: 0 }, now: () => time });
        await dispatch({ cmd: "click", button: "left" });
        await dispatch({ cmd: "click", button: "left" });
        expect(await dispatch({ cmd: "click", button: "left" })).toBe(false);
        expect(calls).toHaveLength(2);
    });
});

function makeFakeSpawn(behavior = {}) {
    const calls = [];
    const spawnImpl = (command, args) => {
        const child = new EventEmitter();
        child.stdin = new EventEmitter();
        child.stdout = new EventEmitter();
        const entry = { command, args, input: null };
        calls.push(entry);
        child.stdin.end = (buffer) => {
            entry.input = buffer;
        };
        setTimeout(() => {
            const outcome = behavior[command] || { code: 0 };
            if (outcome.error) {
                child.emit("error", Object.assign(new Error("spawn gagal"), { code: "ENOENT" }));
                return;
            }
            if (outcome.stdout) child.stdout.emit("data", Buffer.from(outcome.stdout, "utf8"));
            child.emit("close", outcome.code);
        }, 0);
        return child;
    };
    return { spawnImpl, calls };
}

describe("bridge clipboard", () => {
    it("chooses the platform command", () => {
        expect(clipboardCandidates("win32")[0].command).toBe("clip.exe");
        expect(clipboardCandidates("darwin")[0].command).toBe("pbcopy");
        expect(clipboardCandidates("linux", {}).map((c) => c.command)).toEqual(["xclip", "xsel"]);
        expect(clipboardCandidates("linux", { WAYLAND_DISPLAY: "wayland-0" })[0].command).toBe("wl-copy");
    });

    it("sends UTF-16LE with a BOM to clip.exe so Unicode survives", async () => {
        const { spawnImpl, calls } = makeFakeSpawn();
        const used = await writeClipboard("a\u65e5", { platform: "win32", spawnImpl });
        expect(used).toBe("clip.exe");
        expect([...calls[0].input]).toEqual([0xff, 0xfe, 0x61, 0x00, 0xe5, 0x65]);
    });

    it("passes text through stdin and never through the command line", async () => {
        const { spawnImpl, calls } = makeFakeSpawn();
        await writeClipboard("rahasia && calc", { platform: "darwin", spawnImpl });
        expect(calls[0].args).toEqual([]);
        expect(calls[0].input.toString("utf8")).toBe("rahasia && calc");
    });

    it("falls back to the next Linux tool when one is missing", async () => {
        const { spawnImpl, calls } = makeFakeSpawn({ xclip: { error: true } });
        const used = await writeClipboard("x", { platform: "linux", env: {}, spawnImpl });
        expect(used).toBe("xsel");
        expect(calls.map((c) => c.command)).toEqual(["xclip", "xsel"]);
    });

    it("fails with a clear message when no tool works", async () => {
        const { spawnImpl } = makeFakeSpawn({ xclip: { error: true }, xsel: { code: 1 } });
        await expect(writeClipboard("x", { platform: "linux", env: {}, spawnImpl })).rejects.toThrow(/Clipboard tidak bisa ditulis/);
    });

    it("reads the clipboard back as UTF-8", async () => {
        const { spawnImpl } = makeFakeSpawn({ "powershell.exe": { stdout: "isi \u65e5", code: 0 } });
        expect(await readClipboard({ platform: "win32", spawnImpl })).toBe("isi \u65e5");
    });
});

function makeFakeRobot() {
    const calls = [];
    let pos = { x: 100, y: 100 };
    return {
        calls,
        robot: {
            setMouseDelay: (ms) => calls.push(["setMouseDelay", ms]),
            setKeyboardDelay: (ms) => calls.push(["setKeyboardDelay", ms]),
            getMousePos: () => ({ ...pos }),
            moveMouse: (x, y) => {
                pos = { x, y };
                calls.push(["moveMouse", x, y]);
            },
            mouseClick: (button) => calls.push(["mouseClick", button]),
            scrollMouse: (x, y) => calls.push(["scrollMouse", x, y]),
            keyTap: (name) => calls.push(["keyTap", name]),
            typeString: (text) => calls.push(["typeString", text])
        }
    };
}

const robotCalls = (calls) => calls.filter((c) => !c[0].startsWith("set"));

describe("bridge robot driver", () => {
    it("removes the default per-call delays that make the cursor laggy", async () => {
        const { robot, calls } = makeFakeRobot();
        await createRobotDriver({ loadRobot: async () => robot });
        expect(calls).toContainEqual(["setMouseDelay", 0]);
    });

    it("moves relative to the current position and carries fractions with a scale", async () => {
        const { robot, calls } = makeFakeRobot();
        const driver = await createRobotDriver({ loadRobot: async () => robot, moveScale: 1.5 });
        driver.moveBy(3, -2);
        driver.moveBy(1, 0);
        expect(robotCalls(calls)).toEqual([["moveMouse", 104, 97], ["moveMouse", 106, 97]]);
    });

    it("skips a move that rounds to nothing and keeps the remainder", async () => {
        const { robot, calls } = makeFakeRobot();
        const driver = await createRobotDriver({ loadRobot: async () => robot, moveScale: 0.5 });
        driver.moveBy(1, 0);
        expect(robotCalls(calls)).toEqual([]);
        driver.moveBy(1, 0);
        expect(robotCalls(calls)).toEqual([["moveMouse", 101, 100]]);
    });

    it("converts scroll units per platform with finger-down meaning scroll down", async () => {
        const win = makeFakeRobot();
        const winDriver = await createRobotDriver({ platform: "win32", loadRobot: async () => win.robot });
        winDriver.scroll(0, 10);
        expect(robotCalls(win.calls)).toEqual([["scrollMouse", 0, -30]]);

        const mac = makeFakeRobot();
        const macDriver = await createRobotDriver({ platform: "darwin", loadRobot: async () => mac.robot });
        macDriver.scroll(-4, 6);
        expect(robotCalls(mac.calls)).toEqual([["scrollMouse", 4, -6]]);

        const linux = makeFakeRobot();
        const linuxDriver = await createRobotDriver({ platform: "linux", loadRobot: async () => linux.robot });
        linuxDriver.scroll(0, 30);
        expect(robotCalls(linux.calls)).toEqual([]);
        linuxDriver.scroll(0, 30);
        expect(robotCalls(linux.calls)).toEqual([["scrollMouse", 0, -1]]);
    });

    it("forwards clicks, keys, media keys and text to robotjs", async () => {
        const { robot, calls } = makeFakeRobot();
        const driver = await createRobotDriver({ loadRobot: async () => robot });
        driver.click("right");
        driver.key("escape");
        driver.media("audio_vol_up");
        driver.text("halo \u65e5");
        expect(robotCalls(calls)).toEqual([
            ["mouseClick", "right"],
            ["keyTap", "escape"],
            ["keyTap", "audio_vol_up"],
            ["typeString", "halo \u65e5"]
        ]);
    });

    it("writes the clipboard through the injected writer with the platform", async () => {
        const { robot } = makeFakeRobot();
        const writeClip = vi.fn().mockResolvedValue("clip.exe");
        const driver = await createRobotDriver({ platform: "win32", loadRobot: async () => robot, writeClip });
        await driver.clipboard("isi");
        expect(writeClip).toHaveBeenCalledWith("isi", { platform: "win32" });
    });

    it("explains when robotjs cannot be loaded", async () => {
        await expect(createRobotDriver({ loadRobot: async () => {
            throw new Error("tidak ada");
        } })).rejects.toThrow(/tidak ada/);
    });

    it("dry-run driver logs without exposing typed text", () => {
        const lines = [];
        const driver = createDryRunDriver((line) => lines.push(line));
        driver.moveBy(1, 2);
        driver.text("kata sandi");
        expect(lines).toEqual(["[dry-run] move 1,2", "[dry-run] text (10 karakter)"]);
    });
});

function makeProbeDriver({ scale = 1, startX = 500 } = {}) {
    let x = startX;
    const calls = [];
    return {
        calls,
        driver: {
            getPosition: () => ({ x, y: 0 }),
            moveBy: (dx) => {
                x += dx * scale;
            },
            media: (name) => calls.push(["media", name])
        }
    };
}

describe("bridge self test", () => {
    it("passes when the cursor moves exactly as requested and restores its position", async () => {
        const { driver } = makeProbeDriver();
        const results = await runSelfTest(driver, { wait: async () => {} });
        expect(results[0]).toMatchObject({ name: "Mouse relatif", ok: true });
        expect(driver.getPosition().x).toBe(500);
    });

    it("suggests a move scale when the display scaling distorts movement", async () => {
        const { driver } = makeProbeDriver({ scale: 1.25 });
        const results = await runSelfTest(driver, { wait: async () => {} });
        expect(results[0].ok).toBe(false);
        expect(results[0].detail).toContain("--move-scale 0.80");
    });

    it("probes in the other direction near the left edge", async () => {
        const { driver } = makeProbeDriver({ startX: 10 });
        const results = await runSelfTest(driver, { wait: async () => {} });
        expect(results[0].ok).toBe(true);
    });

    it("sends volume up then down only when asked", async () => {
        const quiet = makeProbeDriver();
        await runSelfTest(quiet.driver, { wait: async () => {} });
        expect(quiet.calls).toEqual([]);
        const loud = makeProbeDriver();
        await runSelfTest(loud.driver, { media: true, wait: async () => {} });
        expect(loud.calls).toEqual([["media", "audio_vol_up"], ["media", "audio_vol_down"]]);
    });

    it("round trips Unicode through the clipboard and restores the previous content", async () => {
        const { driver } = makeProbeDriver();
        let clip = "isi lama";
        const writes = [];
        const results = await runSelfTest(driver, {
            clipboard: true,
            wait: async () => {},
            readClip: async () => clip,
            writeClip: async (text) => {
                writes.push(text);
                clip = text;
            }
        });
        const entry = results.find((r) => r.name === "Clipboard Unicode");
        expect(entry.ok).toBe(true);
        expect(clip).toBe("isi lama");
        expect(writes).toHaveLength(2);
    });

    it("reports a clipboard mismatch", async () => {
        const { driver } = makeProbeDriver();
        const results = await runSelfTest(driver, {
            clipboard: true,
            wait: async () => {},
            readClip: async () => "???",
            writeClip: async () => {}
        });
        expect(results.find((r) => r.name === "Clipboard Unicode").ok).toBe(false);
        expect(formatSelfTest(results).some((line) => line.startsWith("[GAGAL]"))).toBe(true);
    });
});

describe("bridge command line", () => {
    it("has safe defaults", () => {
        const options = parseArgs([], {});
        expect(options).toMatchObject({ port: 47890, allowLocalhost: false, dryRun: false, moveScale: 1, errors: [] });
        expect(options.origins).toEqual([]);
    });

    it("parses flags and repeated origins and reads origins from the environment", () => {
        const options = parseArgs(
            ["--port", "5000", "--origin", "https://a.test/", "--origin", "https://b.test", "--allow-localhost", "--dry-run", "--move-scale", "0.8", "--verbose"],
            { METEOR_BRIDGE_ORIGINS: "https://env.test, bukan-url" }
        );
        expect(options.port).toBe(5000);
        expect(options.origins).toEqual(["https://env.test", "https://a.test", "https://b.test"]);
        expect(options).toMatchObject({ allowLocalhost: true, dryRun: true, moveScale: 0.8, verbose: true });
    });

    it("reports invalid values and unknown flags", () => {
        const options = parseArgs(["--port", "99999", "--origin", "ftp://x", "--move-scale", "0", "--wat"], {});
        expect(options.errors).toHaveLength(4);
    });

    it("prints help and version without starting anything", async () => {
        const out = [];
        expect((await runCli(["--help"], { out: (l) => out.push(l) })).code).toBe(0);
        expect(out.join("\n")).toContain("--dry-run");
        const versionOut = [];
        expect((await runCli(["--version"], { out: (l) => versionOut.push(l) })).code).toBe(0);
        expect(versionOut[0]).toMatch(/^\d+\.\d+\.\d+$/);
    });

    it("exits with code 2 on bad arguments", async () => {
        const err = [];
        const result = await runCli(["--port", "abc"], { err: (l) => err.push(l) });
        expect(result.code).toBe(2);
        expect(err[0]).toContain("--port");
    });

    it("starts the server in dry-run mode and announces the allowed origins", async () => {
        const out = [];
        const server = { ready: Promise.resolve(47890), port: 47890, close: vi.fn() };
        const makeServer = vi.fn(() => server);
        const result = await runCli(["--dry-run", "--origin", "https://x.test"], {
            out: (l) => out.push(l),
            createBridgeServer: makeServer,
            env: {}
        });
        expect(result.code).toBe(null);
        expect(result.server).toBe(server);
        const config = makeServer.mock.calls[0][0];
        expect(config.driver.name).toBe("dry-run");
        expect(config.policy.origins.has("https://x.test")).toBe(true);
        expect(config.policy.origins.has("https://meteor.fqh.workers.dev")).toBe(true);
        expect(out.join("\n")).toContain("ws://127.0.0.1:47890");
    });

    it("explains when the port is already in use", async () => {
        const err = [];
        const server = { ready: Promise.reject(Object.assign(new Error("dipakai"), { code: "EADDRINUSE" })), port: 0 };
        const result = await runCli(["--dry-run"], { err: (l) => err.push(l), createBridgeServer: () => server, env: {} });
        expect(result.code).toBe(1);
        expect(err[0]).toContain("sudah dipakai");
    });

    it("stops with a clear message when robotjs cannot load", async () => {
        const err = [];
        const result = await runCli([], {
            err: (l) => err.push(l),
            createRobotDriver: async () => {
                throw new Error("robotjs hilang");
            },
            env: {}
        });
        expect(result.code).toBe(1);
        expect(err[0]).toContain("robotjs hilang");
    });

    it("runs the self test and returns a failing code when a check fails", async () => {
        const out = [];
        const { driver } = makeProbeDriver({ scale: 2 });
        driver.name = "fake";
        driver.platform = "win32";
        const result = await runCli(["--selftest"], { out: (l) => out.push(l), createRobotDriver: async () => driver, env: {} });
        expect(result.code).toBe(1);
        expect(out.some((line) => line.includes("[GAGAL]"))).toBe(true);
    });
});

describe.skipIf(!WebSocketClient)("bridge server over a real WebSocket", () => {
    const allowedOrigin = "https://meteor.fqh.workers.dev";

    async function startServer(extra = {}) {
        const { driver, calls } = makeFakeDriver();
        const server = createBridgeServer({
            port: 0,
            policy: buildOriginSet(),
            driver,
            version: "9.9.9",
            ...extra
        });
        await server.ready;
        return { server, calls };
    }

    function connect(port, options = {}) {
        return new Promise((resolve) => {
            const ws = new WebSocketClient(`ws://127.0.0.1:${port}/`, options);
            const messages = [];
            ws.on("message", (data) => messages.push(data.toString()));
            ws.on("open", () => resolve({ ok: true, ws, messages }));
            ws.on("unexpected-response", (_req, res) => {
                res.resume();
                resolve({ ok: false, status: res.statusCode });
            });
            ws.on("error", () => resolve({ ok: false, status: 0 }));
        });
    }

    const settle = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

    it("greets an allowed origin with hello and executes valid commands only", async () => {
        const { server, calls } = await startServer();
        const client = await connect(server.port, { headers: { Origin: allowedOrigin } });
        expect(client.ok).toBe(true);
        await settle();
        expect(JSON.parse(client.messages[0])).toMatchObject({ type: "hello", protocol: 1, version: "9.9.9" });
        client.ws.send(JSON.stringify({ cmd: "move", dx: 4, dy: 5 }));
        client.ws.send(JSON.stringify({ cmd: "key", key: "Meta" }));
        client.ws.send(JSON.stringify({ cmd: "shell", run: "calc" }));
        client.ws.send("bukan json");
        client.ws.send(Buffer.from([1, 2, 3]));
        client.ws.send(JSON.stringify({ cmd: "click", button: "left" }));
        await settle();
        expect(calls).toEqual([["moveBy", 4, 5], ["click", "left"]]);
        client.ws.close();
        await server.close();
    });

    it("rejects foreign, missing and localhost origins with 403", async () => {
        const { server, calls } = await startServer();
        expect((await connect(server.port, { headers: { Origin: "https://evil.test" } })).status).toBe(403);
        expect((await connect(server.port)).status).toBe(403);
        expect((await connect(server.port, { headers: { Origin: "http://localhost:3000" } })).status).toBe(403);
        expect(calls).toEqual([]);
        await server.close();
    });

    it("rejects a rebinding style Host header even with an allowed Origin", async () => {
        const { server } = await startServer();
        const result = await connect(server.port, { headers: { Origin: allowedOrigin, Host: "evil.test" } });
        expect(result.status).toBe(403);
        await server.close();
    });

    it("lets a new client replace the old one", async () => {
        const { server } = await startServer();
        const first = await connect(server.port, { headers: { Origin: allowedOrigin } });
        const closed = new Promise((resolve) => first.ws.on("close", (code) => resolve(code)));
        const second = await connect(server.port, { headers: { Origin: allowedOrigin } });
        expect(second.ok).toBe(true);
        expect(await closed).toBe(4000);
        second.ws.close();
        await server.close();
    });

    it("closes connections that send oversized frames", async () => {
        const { server, calls } = await startServer();
        const client = await connect(server.port, { headers: { Origin: allowedOrigin } });
        const closed = new Promise((resolve) => client.ws.on("close", (code) => resolve(code)));
        client.ws.send(JSON.stringify({ cmd: "text", text: "x".repeat(70000) }));
        expect(await closed).toBe(1009);
        expect(calls).toEqual([]);
        await server.close();
    });

    it("reports a port that is already taken", async () => {
        const { server } = await startServer();
        const { driver } = makeFakeDriver();
        const clash = createBridgeServer({ port: server.port, policy: buildOriginSet(), driver });
        await expect(clash.ready).rejects.toMatchObject({ code: "EADDRINUSE" });
        await clash.close();
        await server.close();
    });
});
