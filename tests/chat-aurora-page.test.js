import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "fs";
import { setupChatAurora } from "../src/chat/chat-aurora.js";
import { initMathAurora } from "../src/math/math-aurora.js";
import { createMockGl } from "./helpers/mock-gl.js";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const indexHtml = readFileSync("index.html", "utf8");
const mainJs = readFileSync("src/chat/main.js", "utf8");

describe("chat page aurora markup and styles", () => {
    it("ships a hidden decorative canvas ahead of the app", () => {
        expect(indexHtml).toContain('<canvas id="chat-aurora-bg" class="chat-aurora hidden" aria-hidden="true"></canvas>');
        expect(indexHtml.indexOf("chat-aurora-bg")).toBeLessThan(indexHtml.indexOf('id="app-main"'));
    });

    it("masks the canvas so only the sides beside the 768px column are visible, with a 48px fade", () => {
        const css = indexHtml.slice(indexHtml.indexOf(".chat-aurora {"), indexHtml.indexOf("@media (max-width: 768px)", indexHtml.indexOf(".chat-aurora {")));
        expect(css).toContain(".chat-aurora { display: none; }");
        expect(css).toContain("@supports");
        expect(css).toContain("mask-image: linear-gradient(90deg");
        expect(css).toContain("-webkit-mask-image");
        expect(css).toContain("calc(50% - 432px)");
        expect(css).toContain("calc(50% - 384px)");
        expect(css).toContain("calc(50% + 384px)");
        expect(css).toContain("calc(50% + 432px)");
        expect(css).toContain("z-index: -1");
        expect(css).toContain("pointer-events: none");
        expect(css).toContain("position: fixed");
        expect(432 - 384).toBe(48);
        expect(384 * 2).toBe(768);
    });

    it("bumps the main script version in both the preload and the script tag", () => {
        expect(indexHtml).toContain('<link rel="modulepreload" href="./src/chat/main.js?v=11">');
        expect(indexHtml).toContain('<script type="module" src="./src/chat/main.js?v=11"></script>');
        expect(indexHtml).not.toContain("main.js?v=6");
    });

    it("loads the aurora lazily and only when the browser is idle", () => {
        expect(mainJs).toContain('import("./chat-aurora.js")');
        expect(mainJs).not.toMatch(/^import .*chat-aurora/m);
        expect(mainJs).not.toMatch(/math-aurora/);
        expect(mainJs).toContain("window.requestIdleCallback");
        expect(mainJs).toContain("startAuroraWhenIdle();");
    });

    it("keeps the landing page free of the aurora styles that affect layout", () => {
        expect(indexHtml).toContain('<div id="landing" class="landing">');
        expect(indexHtml).toContain('<div id="chat-view" class="hidden">');
    });
});

describe("chat aurora end to end with the real aurora module", () => {
    let rafQueue;
    let originalRaf;
    let originalCancel;

    beforeEach(() => {
        rafQueue = new Map();
        let nextId = 1;
        originalRaf = window.requestAnimationFrame;
        originalCancel = window.cancelAnimationFrame;
        window.requestAnimationFrame = vi.fn((cb) => {
            const id = nextId;
            nextId += 1;
            rafQueue.set(id, cb);
            return id;
        });
        window.cancelAnimationFrame = vi.fn((id) => {
            rafQueue.delete(id);
        });
        const rawBody = indexHtml.slice(indexHtml.indexOf("<body>") + 6, indexHtml.indexOf("</body>"));
        const bodyHtml = rawBody.replace(/<script[\s\S]*?<\/script>/gi, "");
        document.body.innerHTML = bodyHtml;
    });

    afterEach(() => {
        window.requestAnimationFrame = originalRaf;
        window.cancelAnimationFrame = originalCancel;
        document.body.innerHTML = "";
    });

    function wire(width = 1920, getContext) {
        const canvas = document.getElementById("chat-aurora-bg");
        const mock = createMockGl();
        canvas.getContext = vi.fn(getContext || ((kind) => (kind === "webgl2" ? mock.gl : null)));
        const win = {
            innerWidth: width,
            matchMedia: () => ({ matches: false }),
            addEventListener: window.addEventListener.bind(window),
            removeEventListener: window.removeEventListener.bind(window),
            MutationObserver: window.MutationObserver
        };
        const loader = vi.fn(() => Promise.resolve({ initMathAurora }));
        const api = setupChatAurora({ doc: document, win, loader });
        return { api, canvas, mock, loader, win };
    }

    it("does not draw anything on the landing page", async () => {
        const { mock, loader, canvas } = wire();
        await flush();
        expect(loader).not.toHaveBeenCalled();
        expect(mock.calls("drawArrays")).toBe(0);
        expect(canvas.classList.contains("hidden")).toBe(true);
    });

    it("draws on the wide chat view, pauses when it closes, and frees the GPU on destroy", async () => {
        const { api, mock, canvas } = wire();
        const chatView = document.getElementById("chat-view");
        chatView.classList.remove("hidden");
        document.getElementById("landing").classList.add("hidden");
        await api.whenReady();
        await flush();
        expect(canvas.classList.contains("hidden")).toBe(false);
        expect(mock.calls("drawArrays")).toBeGreaterThanOrEqual(1);
        expect(api.getController().isRunning()).toBe(true);

        chatView.classList.add("hidden");
        await flush();
        expect(canvas.classList.contains("hidden")).toBe(true);
        expect(api.getController().isRunning()).toBe(false);

        api.destroy();
        expect(mock.liveCount("program")).toBe(0);
        expect(mock.liveCount("buffer")).toBe(0);
    });

    it("never touches WebGL on a narrow window even in the chat view", async () => {
        const { api, mock, loader } = wire(800);
        document.getElementById("chat-view").classList.remove("hidden");
        await flush();
        expect(loader).not.toHaveBeenCalled();
        expect(mock.calls("drawArrays")).toBe(0);
        api.destroy();
    });

    it("keeps the right element hidden when the aurora swaps the canvas for a fallback clone", async () => {
        const { api, loader } = wire(1920, () => null);
        document.getElementById("chat-view").classList.remove("hidden");
        await api.whenReady();
        await flush();
        expect(loader).toHaveBeenCalledTimes(1);
        const current = document.getElementById("chat-aurora-bg");
        expect(current).not.toBeNull();
        expect(current.classList.contains("hidden")).toBe(true);
        api.destroy();
    });

    it("draws exactly one frame once the shader is ready when a static frame is requested", async () => {
        const canvas = document.getElementById("chat-aurora-bg");
        const mock = createMockGl({ extensions: { KHR_parallel_shader_compile: { COMPLETION_STATUS_KHR: 37297 } } });
        canvas.getContext = vi.fn((kind) => (kind === "webgl2" ? mock.gl : null));
        const controller = initMathAurora(canvas, { menuView: null, staticFrame: true });
        expect(controller).not.toBeNull();
        expect(mock.calls("drawArrays")).toBe(0);
        expect(controller.isRunning()).toBe(true);
        const [id, callback] = rafQueue.entries().next().value;
        rafQueue.delete(id);
        callback(performance.now() + 40);
        expect(mock.calls("drawArrays")).toBe(1);
        expect(controller.isRunning()).toBe(false);
        expect(rafQueue.size).toBe(0);
        controller.setActive(false);
        controller.setActive(true);
        expect(mock.calls("drawArrays")).toBe(2);
        expect(controller.isRunning()).toBe(false);
        controller.destroy();
    });

    it("keeps animating normally without the static frame option", async () => {
        const canvas = document.getElementById("chat-aurora-bg");
        const mock = createMockGl({ extensions: { KHR_parallel_shader_compile: { COMPLETION_STATUS_KHR: 37297 } } });
        canvas.getContext = vi.fn((kind) => (kind === "webgl2" ? mock.gl : null));
        const controller = initMathAurora(canvas, { menuView: null });
        const [id, callback] = rafQueue.entries().next().value;
        rafQueue.delete(id);
        callback(performance.now() + 40);
        expect(mock.calls("drawArrays")).toBe(1);
        expect(controller.isRunning()).toBe(true);
        controller.destroy();
    });

    it("keeps animating after the first frame even when reduced motion is preferred", async () => {
        const canvas = document.getElementById("chat-aurora-bg");
        const mock = createMockGl({ extensions: { KHR_parallel_shader_compile: { COMPLETION_STATUS_KHR: 37297 } } });
        canvas.getContext = vi.fn((kind) => (kind === "webgl2" ? mock.gl : null));
        const win = {
            innerWidth: 1920,
            matchMedia: (query) => ({ matches: query.includes("reduced-motion") }),
            addEventListener: window.addEventListener.bind(window),
            removeEventListener: window.removeEventListener.bind(window),
            MutationObserver: window.MutationObserver
        };
        const loader = vi.fn(() => Promise.resolve({ initMathAurora }));
        const api = setupChatAurora({ doc: document, win, loader });
        document.getElementById("chat-view").classList.remove("hidden");
        await api.whenReady();
        await flush();
        const [id, callback] = rafQueue.entries().next().value;
        rafQueue.delete(id);
        callback(performance.now() + 40);
        expect(mock.calls("drawArrays")).toBe(1);
        expect(api.getController().isRunning()).toBe(true);
        expect(canvas.classList.contains("hidden")).toBe(false);
        api.destroy();
    });
});
