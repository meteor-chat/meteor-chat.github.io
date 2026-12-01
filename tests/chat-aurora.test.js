import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "fs";
import { MIN_VIEWPORT_WIDTH, setupChatAurora, shouldShowAurora } from "../src/chat/chat-aurora.js";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeController() {
    let active = true;
    const controller = {
        setActive: vi.fn((value) => {
            active = value;
        }),
        stop: vi.fn(),
        isActive: () => active,
        destroy: vi.fn()
    };
    return controller;
}

function fakeWindow({ width = 1920, reduced = false } = {}) {
    const listeners = new Map();
    const win = {
        innerWidth: width,
        matchMedia: vi.fn((query) => ({ matches: reduced && query.includes("reduced-motion") })),
        addEventListener: vi.fn((name, fn) => listeners.set(name, fn)),
        removeEventListener: vi.fn((name) => listeners.delete(name)),
        resize(next) {
            win.innerWidth = next;
            const fn = listeners.get("resize");
            if (fn) fn();
        },
        hasListener: (name) => listeners.has(name)
    };
    return win;
}

function setup({ width, reduced, controller = fakeController(), initResult } = {}) {
    document.body.innerHTML = '<canvas id="chat-aurora-bg" class="chat-aurora hidden"></canvas><div id="landing"></div><div id="chat-view" class="hidden"></div>';
    const canvas = document.getElementById("chat-aurora-bg");
    const chatView = document.getElementById("chat-view");
    const init = vi.fn(() => (initResult === undefined ? controller : initResult));
    const loader = vi.fn(() => Promise.resolve({ initMathAurora: init }));
    const win = fakeWindow({ width, reduced });
    const api = setupChatAurora({ doc: document, win, loader });
    return { api, canvas, chatView, controller, init, loader, win };
}

const showChat = (chatView) => chatView.classList.remove("hidden");
const hideChat = (chatView) => chatView.classList.add("hidden");

describe("aurora visibility rule", () => {
    it("requires the chat view and enough room beside the column", () => {
        expect(shouldShowAurora({ viewportWidth: MIN_VIEWPORT_WIDTH, chatVisible: true })).toBe(true);
        expect(shouldShowAurora({ viewportWidth: MIN_VIEWPORT_WIDTH - 1, chatVisible: true })).toBe(false);
        expect(shouldShowAurora({ viewportWidth: 1920, chatVisible: false })).toBe(false);
        expect(shouldShowAurora({ viewportWidth: NaN, chatVisible: true })).toBe(false);
        expect(shouldShowAurora({ viewportWidth: undefined, chatVisible: true })).toBe(false);
        expect(MIN_VIEWPORT_WIDTH).toBe(960);
    });
});

describe("chat aurora lifecycle", () => {
    beforeEach(() => {
        document.body.innerHTML = "";
    });

    it("returns null when the page has no aurora canvas or chat view", () => {
        document.body.innerHTML = '<div id="chat-view"></div>';
        expect(setupChatAurora({ doc: document, win: fakeWindow(), loader: vi.fn() })).toBeNull();
        document.body.innerHTML = '<canvas id="chat-aurora-bg"></canvas>';
        expect(setupChatAurora({ doc: document, win: fakeWindow(), loader: vi.fn() })).toBeNull();
    });

    it("never loads the aurora while the landing page is showing", async () => {
        const { loader, canvas, win } = setup();
        await flush();
        expect(loader).not.toHaveBeenCalled();
        expect(canvas.classList.contains("hidden")).toBe(true);
        win.resize(2400);
        await flush();
        expect(loader).not.toHaveBeenCalled();
    });

    it("loads once and starts without a menu view when the chat appears on a wide screen", async () => {
        const { loader, init, chatView, canvas, controller } = setup();
        showChat(chatView);
        await flush();
        await flush();
        expect(loader).toHaveBeenCalledTimes(1);
        expect(init).toHaveBeenCalledTimes(1);
        expect(init.mock.calls[0][0]).toBe(canvas);
        expect(init.mock.calls[0][1]).toEqual({ menuView: null, staticFrame: false });
        expect(controller.setActive).not.toHaveBeenCalled();
        expect(controller.stop).not.toHaveBeenCalled();
    });

    it("pauses when the chat is hidden again and resumes without loading twice", async () => {
        const { loader, chatView, controller } = setup();
        showChat(chatView);
        await flush();
        await flush();
        hideChat(chatView);
        await flush();
        expect(controller.setActive).toHaveBeenLastCalledWith(false);
        showChat(chatView);
        await flush();
        expect(controller.setActive).toHaveBeenLastCalledWith(true);
        expect(loader).toHaveBeenCalledTimes(1);
    });

    it("stays off on narrow screens and does not touch the GPU", async () => {
        const { loader, chatView, canvas, init } = setup({ width: 800 });
        showChat(chatView);
        await flush();
        expect(loader).not.toHaveBeenCalled();
        expect(init).not.toHaveBeenCalled();
        expect(canvas.classList.contains("hidden")).toBe(true);
    });

    it("reacts when the window crosses the width threshold", async () => {
        const { loader, chatView, controller, win } = setup({ width: 800 });
        showChat(chatView);
        await flush();
        expect(loader).not.toHaveBeenCalled();
        win.resize(1280);
        await flush();
        await flush();
        expect(loader).toHaveBeenCalledTimes(1);
        win.resize(700);
        expect(controller.setActive).toHaveBeenLastCalledWith(false);
        win.resize(1500);
        expect(controller.setActive).toHaveBeenLastCalledWith(true);
    });

    it("does not restart an aurora that is already running when the window resizes", async () => {
        const { chatView, controller, win } = setup();
        showChat(chatView);
        await flush();
        await flush();
        win.resize(1600);
        win.resize(1700);
        expect(controller.setActive).not.toHaveBeenCalled();
    });

    it("asks for a single still frame when reduced motion is preferred without stopping early", async () => {
        const { chatView, controller, win, init } = setup({ reduced: true });
        showChat(chatView);
        await flush();
        await flush();
        expect(init.mock.calls[0][1]).toEqual({ menuView: null, staticFrame: true });
        expect(controller.stop).not.toHaveBeenCalled();
        win.resize(700);
        win.resize(1500);
        expect(controller.setActive).toHaveBeenLastCalledWith(true);
        expect(controller.stop).not.toHaveBeenCalled();
    });

    it("hides the canvas quietly when the aurora cannot be created", async () => {
        const { chatView, canvas, loader, win } = setup({ initResult: null });
        showChat(chatView);
        await flush();
        await flush();
        expect(canvas.classList.contains("hidden")).toBe(true);
        win.resize(1700);
        await flush();
        expect(loader).toHaveBeenCalledTimes(1);
    });

    it("hides the canvas when the aurora module fails to load", async () => {
        document.body.innerHTML = '<canvas id="chat-aurora-bg" class="chat-aurora"></canvas><div id="chat-view"></div>';
        const canvas = document.getElementById("chat-aurora-bg");
        const loader = vi.fn(() => Promise.reject(new Error("offline")));
        const api = setupChatAurora({ doc: document, win: fakeWindow(), loader });
        await api.whenReady();
        expect(canvas.classList.contains("hidden")).toBe(true);
        api.refresh();
        await flush();
        expect(loader).toHaveBeenCalledTimes(1);
    });

    it("goes inactive if the chat closed while the module was loading", async () => {
        const controller = fakeController();
        document.body.innerHTML = '<canvas id="chat-aurora-bg" class="chat-aurora hidden"></canvas><div id="chat-view"></div>';
        const chatView = document.getElementById("chat-view");
        let resolveLoad;
        const loader = vi.fn(() => new Promise((resolve) => {
            resolveLoad = resolve;
        }));
        const api = setupChatAurora({ doc: document, win: fakeWindow(), loader });
        hideChat(chatView);
        resolveLoad({ initMathAurora: () => controller });
        await api.whenReady();
        expect(controller.setActive).toHaveBeenCalledWith(false);
    });

    it("cleans up observers, listeners, and the aurora on destroy", async () => {
        const { api, chatView, controller, win, loader } = setup();
        showChat(chatView);
        await flush();
        await flush();
        api.destroy();
        api.destroy();
        expect(controller.destroy).toHaveBeenCalledTimes(1);
        expect(win.hasListener("resize")).toBe(false);
        hideChat(chatView);
        showChat(chatView);
        await flush();
        expect(loader).toHaveBeenCalledTimes(1);
    });

    it("falls back to the viewport width when matchMedia is missing", async () => {
        document.body.innerHTML = '<canvas id="chat-aurora-bg" class="chat-aurora hidden"></canvas><div id="chat-view"></div>';
        const win = fakeWindow();
        delete win.matchMedia;
        const controller = fakeController();
        const loader = vi.fn(() => Promise.resolve({ initMathAurora: () => controller }));
        const api = setupChatAurora({ doc: document, win, loader });
        await api.whenReady();
        expect(loader).toHaveBeenCalledTimes(1);
        expect(controller.stop).not.toHaveBeenCalled();
    });
});

describe("chat aurora source hygiene", () => {
    it("keeps the module small with no comments or em-dashes", () => {
        for (const file of ["src/chat/chat-aurora.js", "tests/chat-aurora.test.js"]) {
            const raw = readFileSync(file, "utf8");
            expect(raw.split(/\r?\n/).length, file).toBeLessThanOrEqual(300);
            expect(raw, file).not.toMatch(new RegExp("(^|\\s)/" + "/"));
            expect(raw, file).not.toMatch(new RegExp("/" + "\\*"));
            expect(raw, file).not.toContain("\u2014");
        }
    });
});
